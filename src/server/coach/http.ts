import { json } from "../http";
import { getAiProvider } from "../ai";
import { AI_ERROR_MESSAGES, AiError, type AiProvider, type AiRequest } from "../ai/provider";
import { quotaHeaders, type QuotaState } from "./usage";

/**
 * Response helpers shared by the coach and plan routes. Error bodies follow the server
 * convention `{ error: <code>, message, ...details }`; these codes are specific to AI routes.
 */

export type AiRouteErrorCode = "ai_unavailable" | "quota_exceeded" | "ai_error";

export function aiRouteError(
  status: number,
  code: AiRouteErrorCode,
  details: Record<string, unknown>,
  headers: Record<string, string> = {},
): Response {
  return json({ error: code, ...details }, { status, headers });
}

/** The provider, or a thrown 503 `ai_unavailable` response (caught by `handle`). */
export function requireAi(): AiProvider {
  const provider = getAiProvider();
  if (!provider) {
    throw aiRouteError(503, "ai_unavailable", {
      message: "The coach isn't set up on this server. Everything else in Credo works as usual.",
    });
  }
  return provider;
}

const QUOTA_COPY = {
  coach: "You've used today's coach messages.",
  plan: "You've generated the most plans Credo allows in a day.",
} as const;

export function quotaExceeded(state: QuotaState): Response {
  const retryAfterS = state.resetAt ? Math.max(1, Math.ceil((state.resetAt - Date.now()) / 1000)) : 3_600;
  return aiRouteError(
    429,
    "quota_exceeded",
    { message: `${QUOTA_COPY[state.kind]} It resets within 24 hours.`, quota: state, retryAfterS },
    { ...quotaHeaders(state), "Retry-After": String(retryAfterS) },
  );
}

/** Stream events, one JSON object per line. */
export type CoachStreamEvent =
  | { t: "delta"; text: string }
  | { t: "done" }
  | { t: "error"; code: AiError["code"]; message: string; retryable: boolean };

const RETRYABLE = new Set<AiError["code"]>(["overloaded", "rate_limited", "timeout", "invalid_output", "unavailable"]);

/** Hard ceiling on one coach answer, end to end. */
export const COACH_STREAM_TIMEOUT_MS = 120_000;

/**
 * Stream a coach answer as NDJSON. Aborts the upstream request when the client disconnects or
 * the stream times out. If the provider fails before any text arrives, `onEmptyFailure` runs
 * (the route refunds the user's quota slot).
 */
export function streamCoachReply(input: {
  provider: AiProvider;
  request: Omit<AiRequest, "signal">;
  clientSignal: AbortSignal;
  headers?: Record<string, string>;
  onEmptyFailure?: () => Promise<void>;
  timeoutMs?: number;
}): Response {
  const encoder = new TextEncoder();
  const upstream = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    upstream.abort();
  }, input.timeoutMs ?? COACH_STREAM_TIMEOUT_MS);
  const onClientAbort = () => upstream.abort();
  input.clientSignal.addEventListener("abort", onClientAbort, { once: true });

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: CoachStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // The client went away; nothing more to send.
        }
      };
      let sent = 0;
      try {
        for await (const text of input.provider.streamText({ ...input.request, signal: upstream.signal })) {
          if (!text) continue;
          sent += text.length;
          send({ t: "delta", text });
        }
        send({ t: "done" });
      } catch (error) {
        let err = error instanceof AiError ? error : new AiError("unavailable");
        if (err.code === "aborted" && timedOut) err = new AiError("timeout");
        if (err.code !== "aborted") {
          if (sent === 0 || err.code === "refused") await input.onEmptyFailure?.().catch(() => {});
          send({ t: "error", code: err.code, message: AI_ERROR_MESSAGES[err.code], retryable: RETRYABLE.has(err.code) });
        }
        // A client abort (Stop, or a closed tab) is never refunded, even before the first
        // token: the upstream request already started (and is billed), and refunding it would
        // let a script send unlimited requests by disconnecting just before text arrives.
      } finally {
        clearTimeout(timer);
        input.clientSignal.removeEventListener("abort", onClientAbort);
        try {
          controller.close();
        } catch {
          // already closed by a cancelled reader
        }
      }
    },
    cancel() {
      upstream.abort();
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no",
      ...input.headers,
    },
  });
}
