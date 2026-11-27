import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { getDb, type Database } from "./db";
import * as authSchema from "./db/schema/auth";
import { getEnv, getFeatures, isProduction, type ServerEnv } from "./env";
import { ipConfig } from "./ip";

/**
 * Better Auth: email + password, database sessions, Drizzle adapter, mounted at
 * `/api/auth/[...all]`. Created lazily on first use; `getAuth()` is `null` when accounts are
 * disabled (no `DATABASE_URL` / `BETTER_AUTH_SECRET`), so nothing touches the database at import.
 *
 * Session cookie: `credo.session_token`, httpOnly, SameSite=Lax, Secure when the app URL is
 * https (or in production without an app URL). 30-day sessions, refreshed daily.
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Paths of Better Auth endpoints we do not offer (no email sending, no profile edits here). */
const DISABLED_PATHS = [
  "/request-password-reset",
  "/reset-password",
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

const normaliseEmailHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-up/email" && ctx.path !== "/sign-in/email") return;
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

function createAuth(db: Database, env: ServerEnv) {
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
    },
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
    disabledPaths: DISABLED_PATHS,
    hooks: { before: normaliseEmailHook },
    telemetry: { enabled: false },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as typeof globalThis & { __credoAuth?: { db: Database; auth: Auth } };

/** The Better Auth instance, or `null` when accounts are disabled. */
export function getAuth(): Auth | null {
  const env = getEnv();
  if (!getFeatures(env).accounts) return null;
  const db = getDb();
  if (!db) return null;
  const cached = globalForAuth.__credoAuth;
  if (cached && cached.db === db) return cached.auth;
  const auth = createAuth(db, env);
  globalForAuth.__credoAuth = { db, auth };
  return auth;
}
