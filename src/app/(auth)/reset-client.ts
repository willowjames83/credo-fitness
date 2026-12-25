import { normaliseEmail } from "@/data/sync/auth-client";

/** The two password reset calls (Better Auth under `/api/auth`). Nothing throws. */

export type ResetResult = { ok: true } | { ok: false; error: string; expired?: boolean };

const UNREACHABLE = "Can't reach Credo right now. Check your connection and try again.";
const BUSY = "Too many attempts. Wait a minute and try again.";
const OURS = "Something went wrong on our side. Try again.";

async function post(path: string, body: unknown): Promise<{ status: number; code?: string }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as { code?: string } | null;
    return { status: res.status, code: data?.code };
  } catch {
    return { status: 0 };
  }
}

function failure(status: number, fallback: string): ResetResult {
  return { ok: false, error: status === 0 ? UNREACHABLE : status === 429 ? BUSY : status >= 500 ? OURS : fallback };
}

/** Ask for a reset link. The server answers the same whether or not the address has an account. */
export async function requestReset(email: string): Promise<ResetResult> {
  const r = await post("/api/auth/request-password-reset", { email: normaliseEmail(email) });
  return r.status === 200 ? { ok: true } : failure(r.status, "Check the email address and try again.");
}

/** Set a new password with the token from the link. `expired`: the link is old, used or not ours. */
export async function resetPassword(token: string, newPassword: string): Promise<ResetResult> {
  const r = await post("/api/auth/reset-password", { token, newPassword });
  if (r.status === 200) return { ok: true };
  // 404: this server no longer offers resets.
  if (r.code === "INVALID_TOKEN" || r.code === "USER_NOT_FOUND" || r.status === 404) {
    return { ok: false, error: "This link no longer works.", expired: true };
  }
  return failure(r.status, "We couldn't save this password. Try another one.");
}
