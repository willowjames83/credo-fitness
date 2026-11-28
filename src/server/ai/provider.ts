/**
 * The small interface every AI feature talks to. Two implementations:
 *
 *  - `anthropic.ts` — Claude through `@anthropic-ai/sdk` (needs `ANTHROPIC_API_KEY`).
 *  - `fake.ts` — deterministic, offline, used by tests and whenever `CREDO_AI_FAKE=1`.
 *
 * Callers never see SDK types or SDK errors: failures arrive as `AiError` with a stable `code`
 * that routes map to a user-facing message.
 */

export interface AiTextBlock {
  text: string;
  /** Mark the end of a stable prefix for prompt caching (ignored by the fake). */
  cache?: boolean;
}

export interface AiMessage {
  role: "user" | "assistant";
  content: string;
}

export type AiEffort = "low" | "medium" | "high";

export interface AiRequest {
  /** System prompt blocks, stable first, volatile last. */
  system: AiTextBlock[];
  messages: AiMessage[];
  maxTokens: number;
  effort: AiEffort;
  signal?: AbortSignal;
}

export interface AiJsonRequest extends AiRequest {
  /** JSON Schema (structured-outputs subset: no numeric/string constraints, `additionalProperties: false`). */
  schema: Record<string, unknown>;
}

export type AiErrorCode =
  /** The provider is overloaded (529) or had a server error; try again shortly. */
  | "overloaded"
  /** The provider rate limited us (429). */
  | "rate_limited"
  /** The request took too long. */
  | "timeout"
  /** The client went away; nothing to report. */
  | "aborted"
  /** The model declined (safety classifiers or the model itself). */
  | "refused"
  /** The answer hit the token limit before finishing. */
  | "truncated"
  /** Output was not valid JSON for the schema. */
  | "invalid_output"
  /** Misconfiguration (bad key, bad request) or anything else unexpected. */
  | "unavailable";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string = code,
    /** Seconds the provider asked us to wait, when known. */
    readonly retryAfterS: number | null = null,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export interface AiProvider {
  readonly id: "anthropic" | "fake";
  /** Model id used for chat, for logs and the status endpoint. */
  readonly chatModel: string;
  /** Stream assistant text. Throws `AiError` (also mid-stream). */
  streamText(request: AiRequest): AsyncIterable<string>;
  /** One structured answer, parsed as JSON (not yet validated beyond the schema). Throws `AiError`. */
  generateJson(request: AiJsonRequest): Promise<unknown>;
}

/** User-facing copy for each failure. Short, plain, no blame. */
export const AI_ERROR_MESSAGES: Record<AiErrorCode, string> = {
  overloaded: "The coach is very busy right now. Try again in a minute.",
  rate_limited: "The coach is getting a lot of questions right now. Try again in a minute.",
  timeout: "That took too long to answer. Try again, or ask a shorter question.",
  aborted: "Stopped.",
  refused: "The coach can't help with that one. Try asking it differently.",
  truncated: "The answer was cut short. Ask the coach to continue.",
  invalid_output: "The coach gave an answer Credo could not read. Try again.",
  unavailable: "The coach is unavailable right now. Try again later.",
};
