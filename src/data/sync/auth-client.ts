/**
 * Thin client for the account endpoints (Better Auth under `/api/auth`, plus `/api/account`).
 * Every call resolves to `{ ok: true, ... }` or `{ ok: false, error }` with a user-facing message;
 * nothing throws. Messages stay generic so they never reveal whether an email is registered.
 */

export interface AuthUser {
  id: string;
  email: string;
}

export type AuthResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; status: number };

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Inline validation for the forms. `null` = valid. */
export function emailProblem(email: string): string | null {
  const v = normaliseEmail(email);
  if (!v) return "Enter your email.";
  if (v.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return "Enter a valid email address.";
  return null;
}

export function passwordProblem(password: string): string | null {
  if (!password) return "Enter a password.";
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return null;
}

const NETWORK_ERROR = "Can't reach Credo right now. Check your connection and try again.";

async function call<T>(
  path: string,
  init: { method: string; body?: unknown },
  messages: { fallback: string; byStatus?: Record<number, string> },
): Promise<AuthResult<{ data: T }>> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method,
      credentials: "same-origin",
      cache: "no-store",
      headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, error: NETWORK_ERROR, status: 0 };
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // Empty body.
  }
  if (res.ok) return { ok: true, data: data as T };
  const code = (data as { error?: string } | null)?.error;
  if (res.status === 503 && code === "accounts_disabled") {
    return { ok: false, error: "Accounts are not available on this server. Credo keeps working on this device.", status: 503 };
  }
  if (res.status === 429) {
    return { ok: false, error: "Too many attempts. Wait a minute and try again.", status: 429 };
  }
  const message = messages.byStatus?.[res.status] ?? (res.status >= 500 ? "Something went wrong on our side. Try again." : messages.fallback);
  return { ok: false, error: message, status: res.status };
}

export async function signUp(email: string, password: string): Promise<AuthResult<{ user: AuthUser }>> {
  const r = await call<{ user: AuthUser }>(
    "/api/auth/sign-up/email",
    { method: "POST", body: { email: normaliseEmail(email), password, name: "" } },
    {
      fallback: "We couldn't create an account with these details. If you already have one, sign in instead.",
    },
  );
  return r.ok ? { ok: true, user: { id: r.data.user.id, email: r.data.user.email } } : r;
}

export async function signIn(email: string, password: string): Promise<AuthResult<{ user: AuthUser }>> {
  const r = await call<{ user: AuthUser }>(
    "/api/auth/sign-in/email",
    { method: "POST", body: { email: normaliseEmail(email), password, rememberMe: true } },
    { fallback: "That email and password don't match. Check them and try again." },
  );
  return r.ok ? { ok: true, user: { id: r.data.user.id, email: r.data.user.email } } : r;
}

export async function signOutRequest(): Promise<AuthResult> {
  const r = await call("/api/auth/sign-out", { method: "POST", body: {} }, { fallback: "Couldn't sign out. Try again." });
  // Already signed out counts as success.
  return r.ok || r.status === 401 ? { ok: true } : r;
}

export async function getSession(): Promise<AuthResult<{ user: AuthUser | null }>> {
  const r = await call<{ user?: AuthUser } | null>("/api/auth/get-session", { method: "GET" }, { fallback: "Couldn't check your session." });
  if (!r.ok) return r;
  const u = r.data?.user;
  return { ok: true, user: u?.id ? { id: u.id, email: u.email } : null };
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<AuthResult> {
  const r = await call(
    "/api/auth/change-password",
    { method: "POST", body: { currentPassword, newPassword, revokeOtherSessions: true } },
    { fallback: "Your current password is not correct.", byStatus: { 401: "Your session has ended. Sign in again." } },
  );
  return r.ok ? { ok: true } : r;
}

export async function deleteAccountRequest(password: string): Promise<AuthResult> {
  const r = await call(
    "/api/account",
    { method: "DELETE", body: { password, confirm: "DELETE" } },
    {
      fallback: "Couldn't delete the account. Try again.",
      byStatus: { 403: "That password is not correct.", 401: "Your session has ended. Sign in again." },
    },
  );
  return r.ok ? { ok: true } : r;
}
