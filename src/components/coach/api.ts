"use client";

import type { Program } from "@/domain";
import type { CoachContext, PlanRequest } from "@/domain/coach";

/**
 * Browser client for the coach and plan endpoints. Never throws for expected failures: every
 * call resolves to a result the UI can render.
 */

export interface QuotaState {
  kind: "coach" | "plan";
  limit: number;
  used: number;
  remaining: number;
  resetAt: number | null;
}

export interface CoachStatus {
  available: boolean;
  accounts: boolean;
  signedIn: boolean;
  quota: { coach: QuotaState; plan: QuotaState } | null;
  /** The signed-in user's plan as the server sees it (null when signed out). */
  entitlement?: {
    plan: "free" | "trial" | "pro";
    billingEnabled: boolean;
    coach: boolean;
    aiPlans: boolean;
    upgradeUrl: string;
  } | null;
}

export type CoachFailure = {
  ok: false;
  /**
   * `offline`, `unauthorized`, `payment_required` (a Pro feature on Free: show the upgrade prompt,
   * never an error), `ai_unavailable`, `quota_exceeded`, `network`, or a stream error code.
   */
  code: string;
  message: string;
  retryable: boolean;
  quota?: QuotaState;
};

export async function fetchCoachStatus(signal?: AbortSignal): Promise<CoachStatus | null> {
  try {
    const res = await fetch("/api/coach", {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as CoachStatus;
  } catch {
    return null;
  }
}

async function failureFrom(res: Response): Promise<CoachFailure> {
  let body: { error?: string; message?: string; quota?: QuotaState } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    // not JSON
  }
  const code = res.status === 402 ? "payment_required" : (body.error ?? `http_${res.status}`);
  const message =
    code === "unauthorized"
      ? "Sign in again to keep talking to the coach."
      : code === "rate_limited"
        ? "Slow down a little — try again in a moment."
        : (body.message ?? "Something went wrong. Try again.");
  const retryable =
    code !== "quota_exceeded" && code !== "ai_unavailable" && code !== "payment_required";
  return { ok: false, code, message, retryable, quota: body.quota };
}

const remainingFrom = (res: Response): number | null => {
  const v = res.headers.get("X-Credo-Quota-Remaining");
  return v === null ? null : Number(v);
};

export type StreamResult = { ok: true; remaining: number | null } | CoachFailure;

/** Send the conversation and stream the answer through `onDelta`. Abort with `signal` (Stop). */
export async function streamCoach(input: {
  messages: { role: "user" | "assistant"; content: string }[];
  context: CoachContext | null;
  signal: AbortSignal;
  onDelta: (text: string) => void;
  onRemaining?: (remaining: number | null) => void;
}): Promise<StreamResult> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      ok: false,
      code: "offline",
      message: "You're offline. The coach needs a connection.",
      retryable: true,
    };
  }
  let res: Response;
  try {
    res = await fetch("/api/coach", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: input.messages, context: input.context }),
      signal: input.signal,
    });
  } catch {
    if (input.signal.aborted)
      return { ok: false, code: "aborted", message: "Stopped.", retryable: true };
    return {
      ok: false,
      code: "network",
      message: "Couldn't reach the coach. Check your connection and try again.",
      retryable: true,
    };
  }
  if (!res.ok || !res.body) return failureFrom(res);
  const remaining = remainingFrom(res);
  input.onRemaining?.(remaining);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        const event = JSON.parse(line) as
          | { t: "delta"; text: string }
          | { t: "done" }
          | { t: "error"; code: string; message: string; retryable: boolean };
        if (event.t === "delta") input.onDelta(event.text);
        else if (event.t === "done") return { ok: true, remaining };
        else
          return {
            ok: false,
            code: event.code,
            message: event.message,
            retryable: event.retryable,
          };
      }
    }
  } catch {
    if (input.signal.aborted)
      return { ok: false, code: "aborted", message: "Stopped.", retryable: true };
    return {
      ok: false,
      code: "network",
      message: "The connection dropped mid-answer. Try again.",
      retryable: true,
    };
  }
  if (input.signal.aborted)
    return { ok: false, code: "aborted", message: "Stopped.", retryable: true };
  return {
    ok: false,
    code: "network",
    message: "The answer stopped early. Try again.",
    retryable: true,
  };
}

export type PlanResponse =
  | {
      ok: true;
      program: Program;
      origin: "ai" | "repaired" | "fallback";
      notice: string | null;
      warnings: string[];
      quota: QuotaState | null;
    }
  | CoachFailure;

export async function requestPlan(
  request: PlanRequest,
  context: CoachContext | null,
  signal: AbortSignal,
): Promise<PlanResponse> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      ok: false,
      code: "offline",
      message: "You're offline. Plan generation needs a connection.",
      retryable: true,
    };
  }
  try {
    const res = await fetch("/api/programs/generate", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request, context }),
      signal,
    });
    if (!res.ok) return failureFrom(res);
    const body = (await res.json()) as Omit<Extract<PlanResponse, { ok: true }>, "ok">;
    return { ok: true, ...body };
  } catch {
    if (signal.aborted)
      return { ok: false, code: "aborted", message: "Cancelled.", retryable: true };
    return {
      ok: false,
      code: "network",
      message: "Couldn't reach Credo. Check your connection and try again.",
      retryable: true,
    };
  }
}
