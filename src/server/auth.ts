import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getDb, type Database } from "./db";
import * as authSchema from "./db/schema/auth";
import { getEnv, getFeatures, isProduction, type ServerEnv } from "./env";
import { ipConfig } from "./ip";
import { recordServerEvent } from "./growth/counters";
import { afterResponse, getMailer, sendMail } from "./mail";
import { passwordResetMail } from "./mail/messages";
import { checkRateLimit, type RateLimitRule } from "./rate-limit";

/**
 * Better Auth: email + password, database sessions, Drizzle adapter, mounted at
 * `/api/auth/[...all]`. Created lazily on first use; `getAuth()` is `null` when accounts are
 * disabled (no `DATABASE_URL` / `BETTER_AUTH_SECRET`), so nothing touches the database at import.
 *
 * Session cookie: `credo.session_token`, httpOnly, SameSite=Lax, Secure when the app URL is
 * https (or in production without an app URL). 30-day sessions, refreshed daily.
 *
 * Password reset is offered only when the server can send mail (`passwordResetAvailable`); its
 * endpoints answer 404 otherwise. Reset tokens are single use, expire after 30 minutes and are
 * stored as SHA-256 digests.
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** How long a reset link works. The pages and the mail say so too. */
export const RESET_TOKEN_MINUTES = 30;

/**
 * Reset mails per account, whatever address asks, so nobody can fill someone's inbox. Requests over
 * it get the usual answer. Better Auth prunes `rate_limit` rows after its longest window (10
 * minutes), so a longer one here would not hold.
 */
const RESET_MAIL_LIMIT: RateLimitRule = { windowMs: 10 * 60_000, max: 3 };

const RESET_PATHS = ["/request-password-reset", "/reset-password"];

/** Paths of Better Auth endpoints we do not offer (no email verification, no profile edits here). */
const DISABLED_PATHS = [
  "/send-verification-email",
  "/verify-email",
  "/change-email",
  "/update-user",
  "/delete-user",
  "/link-social",
  "/unlink-account",
];

/** Trim + lowercase. Better Auth lowercases but does not trim. */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

const EMAIL_PATHS = ["/sign-up/email", "/sign-in/email", "/request-password-reset"];

const normaliseEmailHook = createAuthMiddleware(async (ctx) => {
  if (!EMAIL_PATHS.includes(ctx.path)) return;
  const body = ctx.body as Record<string, unknown> | undefined;
  if (!body || typeof body.email !== "string") return;
  const next: Record<string, unknown> = { ...body, email: normaliseEmail(body.email) };
  if (ctx.path === "/sign-up/email" && (typeof body.name !== "string" || body.name.trim() === "")) {
    // We do not ask for a name at sign-up (the profile holds it); Better Auth requires one.
    next.name = normaliseEmail(body.email).split("@")[0] ?? "";
  }
  return { context: { body: next } };
});

function secureCookies(env: ServerEnv): boolean {
  if (env.NEXT_PUBLIC_APP_URL) return env.NEXT_PUBLIC_APP_URL.startsWith("https:");
  return isProduction(env);
}

/**
 * Whether a forgotten password can be reset by mail: accounts are on, mail can be sent, and the link
 * has a trustworthy address. In production that address must be configured: taken from the request's
 * `Host` header, it would let an attacker have a working token mailed with a link to their site.
 */
export function passwordResetAvailable(env: ServerEnv = getEnv()): boolean {
  return getFeatures(env).accounts && getMailer(env) !== null && (env.NEXT_PUBLIC_APP_URL !== undefined || !isProduction(env));
}

async function sendResetLink(db: Database, user: { id: string; email: string }, origin: string, token: string) {
  const limit = await checkRateLimit(`reset-mail:${user.id}`, RESET_MAIL_LIMIT, Date.now(), db);
  if (!limit.allowed) return;
  // In the fragment, the token never reaches a server log, a cache or a Referer header.
  const url = `${origin}/reset-password#token=${encodeURIComponent(token)}`;
  await sendMail(passwordResetMail({ to: user.email, url, minutes: RESET_TOKEN_MINUTES }));
}

function createAuth(db: Database, env: ServerEnv, reset: boolean) {
  const secure = secureCookies(env);
  const appUrl = env.NEXT_PUBLIC_APP_URL ? new URL(env.NEXT_PUBLIC_APP_URL).origin : undefined;
  return betterAuth({
    appName: "Credo",
    baseURL: appUrl,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      autoSignIn: true,
      requireEmailVerification: false,
      resetPasswordTokenExpiresIn: RESET_TOKEN_MINUTES * 60,
      revokeSessionsOnPasswordReset: true,
      // After the response, so its timing does not tell whether the account exists.
      sendResetPassword: async ({ user, token }, request) => {
        const origin = appUrl ?? (request ? new URL(request.url).origin : undefined);
        if (origin) afterResponse(() => sendResetLink(db, user, origin, token));
      },
      // Any other link still in the inbox stops working with the one that was used.
      onPasswordReset: async ({ user }) => {
        await db.delete(authSchema.verification).where(eq(authSchema.verification.value, user.id));
      },
    },
    verification: { storeIdentifier: "hashed" },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 10 * 60, max: 10 },
        "/change-password": { window: 60, max: 5 },
        "/request-password-reset": { window: 60, max: 10 },
        "/reset-password": { window: 60, max: 10 },
      },
    },
    advanced: {
      // Rate limits key on the client IP: read it only from headers the platform controls.
      ipAddress: ipConfig(env),
      // Explicit, so every environment (tests included: Better Auth skips both under
      // NODE_ENV=test by default) checks Origin on cookie-carrying state changes.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      cookiePrefix: "credo",
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure, path: "/" },
    },
    trustedOrigins: appUrl ? [appUrl] : undefined,
    disabledPaths: reset ? DISABLED_PATHS : [...DISABLED_PATHS, ...RESET_PATHS],
    hooks: { before: normaliseEmailHook },
    // A daily total only (docs/GROWTH.md); it never throws.
    databaseHooks: { user: { create: { after: () => recordServerEvent("account_created", db) } } },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & {
  __credoAuth?: { db: Database; reset: boolean; auth: Auth };
};

/** The Better Auth instance, or `null` when accounts are disabled. */
export function getAuth(): Auth | null {
  const env = getEnv();
  if (!getFeatures(env).accounts) return null;
  const db = getDb();
  if (!db) return null;
  const reset = passwordResetAvailable(env);
  const cached = globalForAuth.__credoAuth;
  if (cached && cached.db === db && cached.reset === reset) return cached.auth;
  const auth = createAuth(db, env, reset);
  globalForAuth.__credoAuth = { db, reset, auth };
  return auth;
}
