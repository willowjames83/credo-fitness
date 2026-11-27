import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageStreamParams, BetaTextBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { AiError, type AiJsonRequest, type AiProvider, type AiRequest } from "./provider";

/**
 * Claude, through the official SDK.
 *
 * - Model: Claude Opus 5.5 (`claude-opus-5-5`), the current default Claude model, for both the
 *   coach and plan generation. Thinking is always on for this model; `output_config.effort` is
 *   the latency/quality control (the coach runs at `low` so a phone chat starts answering fast,
 *   plan generation at `high`).
 * - Server-side refusal fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`):
 *   if a safety classifier declines, the API retries on its default fallback model inside the
 *   same call/stream. A final `stop_reason: "refusal"` means the whole chain declined.
 * - Prompt caching: the stable system prompt carries a `cache_control` breakpoint, the per-user
 *   context comes after it.
 * - Every request streams (`messages.stream`), honours the caller's `AbortSignal` and has a
 *   bounded timeout; SDK errors are mapped to `AiError` codes.
 */

export const CLAUDE_MODEL = "claude-opus-5-5";
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Per-attempt timeout. The SDK retries connection errors, 408/409/429/5xx up to `maxRetries`. */
const CHAT_TIMEOUT_MS = 90_000;
const JSON_TIMEOUT_MS = 180_000;

function systemBlocks(blocks: AiRequest["system"]): BetaTextBlockParam[] {
  return blocks.map((b) => ({
    type: "text",
    text: b.text,
    ...(b.cache ? { cache_control: { type: "ephemeral" as const } } : {}),
  }));
}

function params(request: AiRequest): BetaMessageStreamParams {
  return {
    model: CLAUDE_MODEL,
    max_tokens: request.maxTokens,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    system: systemBlocks(request.system),
    messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
    output_config: { effort: request.effort },
  };
}

/** Map an SDK error (or anything thrown while streaming) to an `AiError`. */
export function toAiError(error: unknown, signal?: AbortSignal): AiError {
  if (error instanceof AiError) return error;
  if (signal?.aborted || error instanceof Anthropic.APIUserAbortError) return new AiError("aborted");
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new AiError("timeout");
  if (error instanceof Anthropic.RateLimitError) {
    const retry = Number(error.headers?.get("retry-after"));
    return new AiError("rate_limited", "rate limited", Number.isFinite(retry) ? retry : null);
  }
  // OverloadedError (529) extends InternalServerError (5xx).
  if (error instanceof Anthropic.InternalServerError) return new AiError("overloaded", `upstream ${error.status}`);
  if (error instanceof Anthropic.APIConnectionError) return new AiError("unavailable", "connection error");
  if (error instanceof Anthropic.APIError) {
    // 400/401/403/404/413…: a configuration or request problem on our side. Log, never echo.
    console.error(`[credo] Claude API error ${error.status ?? ""} ${error.type ?? ""}`.trim());
    return new AiError("unavailable", `api ${error.status ?? "error"}`);
  }
  console.error("[credo] Unexpected AI provider error", error);
  return new AiError("unavailable");
}

export function createAnthropicProvider(apiKey: string): AiProvider {
  const client = new Anthropic({ apiKey, maxRetries: 2 });

  return {
    id: "anthropic",
    chatModel: CLAUDE_MODEL,

    async *streamText(request: AiRequest) {
      const stream = client.beta.messages.stream(params(request), {
        signal: request.signal,
        timeout: CHAT_TIMEOUT_MS,
      });
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            yield event.delta.text;
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") throw new AiError("refused");
        if (final.stop_reason === "max_tokens") throw new AiError("truncated");
      } catch (error) {
        throw toAiError(error, request.signal);
      } finally {
        // Stops the upstream request if the consumer bailed out early (client disconnect).
        stream.abort();
      }
    },

    async generateJson(request: AiJsonRequest) {
      const stream = client.beta.messages.stream(
        { ...params(request), output_config: { effort: request.effort, format: { type: "json_schema", schema: request.schema } } },
        { signal: request.signal, timeout: JSON_TIMEOUT_MS },
      );
      let final;
      try {
        final = await stream.finalMessage();
      } catch (error) {
        throw toAiError(error, request.signal);
      }
      if (final.stop_reason === "refusal") throw new AiError("refused");
      if (final.stop_reason === "max_tokens") throw new AiError("truncated");
      const text = final.content
        .filter((b): b is Extract<typeof b, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("");
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new AiError("invalid_output", "response was not JSON");
      }
    },
  };
}
