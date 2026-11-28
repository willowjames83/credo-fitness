import { z } from "zod";
import type { Features } from "@/lib/features";
import { siteOrigin } from "./site-origin";

/**
 * Server environment, parsed once with Zod. Every variable is optional: with none set, Credo runs
 * fully local (no accounts, no sync, no AI, billing off = everything unlocked).
 *
 * Read it through `getEnv()` / `getFeatures()` at request time, never at module scope, so builds
 * made without variables still pick up the runtime values.
 */

/** Empty strings in `.env` files mean "not set". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const envSchema = z.object({
  NODE_ENV: optional(z.enum(["development", "production", "test"])),
  DATABASE_URL: optional(z.string().regex(/^postgres(ql)?:\/\//, "must be a postgres:// URL")),
  BETTER_AUTH_SECRET: optional(z.string().min(16, "must be at least 16 characters")),
  NEXT_PUBLIC_APP_URL: optional(z.url()),
  ANTHROPIC_API_KEY: optional(z.string()),
  STRIPE_SECRET_KEY: optional(z.string()),
  STRIPE_WEBHOOK_SECRET: optional(z.string()),
  STRIPE_PRICE_PRO_MONTHLY: optional(z.string()),
  STRIPE_PRICE_PRO_YEARLY: optional(z.string()),
  STRIPE_PRICE_PRO_LIFETIME: optional(z.string()),
  /** Comma-separated headers that carry the client IP (see `ip.ts`). Default `x-forwarded-for`. */
  CREDO_CLIENT_IP_HEADERS: optional(z.string().max(500)),
  /** Comma-separated IPs/CIDRs of proxies that append to `X-Forwarded-For` (see `ip.ts`). */
  CREDO_TRUSTED_PROXIES: optional(z.string().max(2_000)),
});

export type ServerEnv = z.infer<typeof envSchema>;

type EnvSource = Record<string, string | undefined>;

let cached: { source: EnvSource; env: ServerEnv } | null = null;

/**
 * The parsed environment. An invalid value is logged (by name only, never the value) and treated
 * as unset, so a typo disables a feature instead of crashing every route.
 */
export function getEnv(source: EnvSource = process.env): ServerEnv {
  if (cached && cached.source === source) return cached.env;
  const raw: Record<string, unknown> = {};
  for (const key of Object.keys(envSchema.shape)) raw[key] = source[key];
  // With no address configured, a host that knows its own (Vercel) supplies it.
  raw.NEXT_PUBLIC_APP_URL = siteOrigin(source);
  const result = envSchema.safeParse(raw);
  let env: ServerEnv;
  if (result.success) {
    env = result.data;
  } else {
    const bad = new Set(result.error.issues.map((i) => String(i.path[0])));
    console.error(`[credo] Ignoring invalid environment variables: ${[...bad].join(", ")}`);
    for (const key of bad) delete raw[key];
    env = envSchema.parse(raw);
  }
  cached = { source, env };
  return env;
}

/** Forget the parsed environment (tests that change `process.env`). */
export function resetEnvForTests(): void {
  cached = null;
}

/**
 * Feature flags derived from the environment.
 * - `accounts`: `DATABASE_URL` and `BETTER_AUTH_SECRET` (accounts, sync, account screen).
 * - `ai`: `ANTHROPIC_API_KEY` (coach, AI plans).
 * - `billing`: Stripe secret, webhook secret and all three price ids. Off = every feature unlocked.
 */
export function getFeatures(env: ServerEnv = getEnv()): Features {
  return {
    accounts: Boolean(env.DATABASE_URL && env.BETTER_AUTH_SECRET),
    ai: Boolean(env.ANTHROPIC_API_KEY),
    billing: Boolean(
      env.STRIPE_SECRET_KEY &&
        env.STRIPE_WEBHOOK_SECRET &&
        env.STRIPE_PRICE_PRO_MONTHLY &&
        env.STRIPE_PRICE_PRO_YEARLY &&
        env.STRIPE_PRICE_PRO_LIFETIME,
    ),
  };
}

export function isProduction(env: ServerEnv = getEnv()): boolean {
  return env.NODE_ENV === "production";
}
