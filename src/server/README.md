# `src/server` — database, accounts, sync (server only)

Never import anything here from a client component. Route handlers live in `src/app/api/**` and
stay thin: they call the helpers below.

## Environment and feature flags

All variables are optional (`src/server/env.ts`, Zod-parsed at request time; invalid values are
logged by name and treated as unset). See `.env.example`.

| Variable | Enables |
|---|---|
| `DATABASE_URL` + `BETTER_AUTH_SECRET` | `accounts`: sign-up/in, sync, account screen |
| `NEXT_PUBLIC_APP_URL` | Canonical origin: trusted origin for auth + CSRF checks; `https` ⇒ Secure cookies |
| `ANTHROPIC_API_KEY` | `ai`: coach, AI plans |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_{MONTHLY,YEARLY,LIFETIME}` | `billing` (off ⇒ everything unlocked) |
| `CREDO_BILLING_FAKE=1` | Development/tests only: the fake Stripe in `billing/fake.ts` (see `docs/BILLING.md`); ignored in production |
| `CREDO_AI_FAKE=1` | Development/tests only: the deterministic AI provider in `ai/fake.ts`; ignored in production |
| `CREDO_BILLING_LAUNCHED_AT` | When billing went live; no trial counts from earlier (`docs/BILLING.md`) |
| `CREDO_GROWTH_TOKEN` | Bearer token for `GET /api/growth/summary` (`docs/GROWTH.md`) |
| `CREDO_CLIENT_IP_HEADERS`, `CREDO_TRUSTED_PROXIES` | Where the client IP for rate limits comes from (`ip.ts`, `docs/DEPLOY.md`) |
| `DATABASE_POOL_MAX` | Pool size per instance (default 5) |

```ts
import { getEnv, getFeatures } from "@/server/env";   // server: { accounts, ai, billing, mail? }
import { useFeatures } from "@/lib/features";          // client: { accounts, ai, billing, loading } via GET /api/features
```

With no env the app builds and runs in local-only mode: nothing connects at import time, and
every account route answers **503 `{ "error": "accounts_disabled" }`**. Follow the same rule in new
routes: `if (!getFeatures().accounts) throw accountsDisabled();` (or `getFeatures().ai`, …).

## Writing a route handler

```ts
import { assertSameOrigin, handle, json, readJson, HttpError } from "@/server/http";
import { requireUser } from "@/server/session";
import { enforceRateLimit } from "@/server/rate-limit";

export async function POST(request: Request) {
  return handle(async () => {                 // HttpError → JSON response; anything else → generic 500
    assertSameOrigin(request);                // CSRF: Origin (or Sec-Fetch-Site) must be the app
    const user = await requireUser(request);  // 503 accounts_disabled / 401 unauthorized
    await enforceRateLimit(`thing:${user.id}`, { windowMs: 60_000, max: 30 });  // 429 + Retry-After
    const body = await readJson(request, 64_000);   // 415 / 413 / 400, streamed size cap
    return json({ ok: true });
  });
}
```

- `getSessionUser(source?)` → `SessionUser | null` (`{ id, email, name, createdAt }`). Pass the
  `Request` in route handlers; with no argument it reads `headers()` (server components — put
  them inside `<Suspense>`, they read cookies at request time).
- `requireUser(source?)` → `SessionUser`, or throws `HttpError` 401/503.
- Take the user id **only** from the session. Every query must filter by it.
- Rate limits keyed on an address use `clientIp(request)` from `ip.ts`, never a raw
  `X-Forwarded-For` (its leftmost entry is client-controlled).
- Security headers (CSP, framing, HSTS, …) come from `next.config.ts` via `security-headers.ts`;
  `json()` adds `Cache-Control: no-store` and `nosniff` to every JSON answer.
- Responses never include stack traces or internal messages; error bodies are
  `{ error: <code>, ...details }` with codes from `ErrorCode` in `http.ts`.

## Data helpers (`src/server/records.ts`)

```ts
readUserData(userId): Promise<UserData>                // domain shape, soft-deleted excluded (no coachMessages)
readCollection(userId, "workouts"): Promise<Workout[]> // live records of one collection
readRecord(userId, "programs", id): Promise<Program | null>
writeRecords(userId, { workouts: [w], proteinEntries: [e] }): Promise<{ accepted, rejected }>
deleteAllUserData(userId)                              // synced records only
deleteAccount(userId)                                  // user row + everything that cascades
```

`writeRecords` is the same path as `POST /api/sync`: Zod validation (`src/data/schemas.ts`,
throws `RecordValidationError`/`ChangeSetError` and writes nothing), a per-user advisory lock,
last-write-wins on `updatedAt` (ties keep the server row), and a fresh global `seq` on each
stored row, so devices pick the change up on their next sync. **Stamp `updatedAt: Date.now()`**
(and keep `createdAt`) on records you create or change server-side, or they lose to the devices'
copies. Soft-delete by writing the record with `deletedAt` set; never hard-delete one record.

## Billing and entitlements (`billing/`)

Who has Pro, for any route that serves a Pro feature. Full model, Stripe setup and testing:
`docs/BILLING.md`. Enforced server-side today:

| Surface | Feature | Where |
|---|---|---|
| `POST /api/coach` (`GET` reports `entitlement`) | `coach` | route |
| `POST /api/programs/generate` | `ai_plans` | route |
| `POST /api/share` (reading and revoking stay open) | `share_links` | route |
| MCP tool calls, OAuth consent, OAuth code exchange and refresh, PAT creation | `mcp` | `assertMcpAllowed` in `mcp/entitlement.ts` |

Everything else Pro (scores, warm-ups, guided cardio, …) is computed on the device and gated in
the UI; the server never serves it.

```ts
import { assertCan, getEntitlement, userCan } from "@/server/billing";

const user = await requireUser(request);
await assertCan(user.id, "coach");        // throws HttpError 402 payment_required
const ent = await getEntitlement(user.id); // { plan: "free"|"trial"|"pro", source, interval, currentPeriodEnd, … }
if (await userCan(user.id, "share_links")) { … }
```

- Features: `"adaptive_plans" | "ai_plans" | "coach" | "credo_score" | "pillar_scores" |
  "generated_warmups" | "guided_cardio" | "credo_ten" | "long_trends" | "unlimited_programs" |
  "share_links" | "mcp"` (`Feature` in `src/lib/entitlements.ts`).
- The 402 body is `{ error: "payment_required", feature, message, upgradeUrl: "/app/you/plan" }`.
- Billing off (no Stripe env and no `CREDO_BILLING_FAKE=1`, or no accounts) ⇒ every check passes
  and nothing touches the database.
- `getEntitlement` creates the user's `billing_accounts` row on first sight, which starts their
  14-day trial. Pass `{ now }` in tests.
- `cancelBillingForUser(userId)` cancels live subscriptions (called by `DELETE /api/account`).
- Tables: `billing_accounts`, `billing_events` (`schema/billing.ts`, migration `0001_billing`).
- Error codes added for billing: `payment_required` (402), `already_subscribed` (409),
  `billing_unavailable` (503/502).

## Schema (`src/server/db/`)

- `getDb()` → lazy Drizzle (postgres-js) singleton or `null` without `DATABASE_URL`; cached on
  `globalThis` for dev hot reload; `prepare: false` so pooled serverless URLs work.
- `schema/auth.ts` — Better Auth tables (`user`, `session`, `account`, `verification`,
  `rate_limit`), from Better Auth's Drizzle generator.
- `schema/sync.ts` — `sync_records(user_id, collection, id, data jsonb, updated_at, deleted_at,
  seq)`, PK `(user_id, collection, id)`, index `(user_id, seq)`, global sequence `sync_seq`.
- Add a table: create `schema/<area>.ts`, re-export it from `schema/index.ts` (which lists the
  planned ones: entitlements, api tokens, shares, coach usage), reference `user.id` with
  `onDelete: "cascade"`, then `npm run db:generate` and commit the SQL in `drizzle/`.

## Accounts (Better Auth, `auth.ts`)

Email + password, Drizzle adapter, database sessions (30 days, refreshed daily), mounted at
`/api/auth/[...all]`. Cookie `credo.session_token`: httpOnly, SameSite=Lax, Secure when the app URL
is https (or in production without one). Emails are trimmed + lowercased in a `before` hook;
passwords 8–128 chars. Built-in rate limiting stored in Postgres: sign-in 10/min, sign-up
10/10 min, change-password 5/min per IP, 100/min otherwise. Password reset by email is on only when mail is
configured (`mail/`). Email verification, change email and Better Auth's own delete-user are disabled; account deletion is
`DELETE /api/account { password, confirm: "DELETE" }`. `getAuth()` returns the instance (or
`null`), e.g. `getAuth()?.api.getSession({ headers })`.

## Sync protocol (`sync.ts`, `POST /api/sync`)

Request `{ cursor, changes?: { [collection]: Record[] }, userId?, epoch? }` (≤ 5 MB, ≤ 1000
records, 120 requests/min per user, ≤ 250 000 stored records per account). One transaction:
validate all (400 `invalid_record` with `collection, id, index, path, message` on the first bad
one), lock the user, LWW upsert, then return `{ cursor, changes, accepted, hasMore, userId,
epoch, cursorReset? }`: rows with `seq > cursor` (≤ 500 rows / ~2 MB per page) minus this
request's own stored rows, plus the server copy of every pushed record that lost. `userId` ≠
session ⇒ 409 `user_mismatch`. `epoch` names the database (`sync_epoch`, migration 0004); a
client epoch that differs, or a cursor beyond the account's highest `seq`, answers
`cursorReset: true` with a page from zero, and the client re-pushes everything. Client:
`src/data/sync/`.

## Migrations

```bash
npm run db:generate   # schema change → new SQL file in drizzle/ (commit it)
npm run db:migrate    # apply pending migrations to $DATABASE_URL (export it; .env.local is not read)
```

Locally: `DATABASE_URL=postgres://postgres:postgres@localhost:5432/credo npm run db:migrate`
(the config falls back to that URL; it prefers `DATABASE_URL_UNPOOLED` when set). On Vercel the
`vercel-build` script runs `drizzle-kit migrate` before `next build` whenever `DATABASE_URL` is
set, so every deploy (preview and production share the Neon database) applies pending migrations
before the new build takes traffic; a failed migration fails the deploy. Elsewhere run
`npm run db:migrate` as a release step. Migrations are additive; never edit an applied one.
Tests migrate `credo_test` themselves.

## Tests

- `lww.test.ts`, `local-mode.test.ts`, `security.test.ts` (headers, client IP, the fakes in
  production) — pure / no database.
- `entitlements.integration.test.ts` — every Pro gate through the real routes (Free after the
  trial, trial, Pro, billing off). `accounts.integration.test.ts` — CSRF, cookies, session
  rotation, caching.
- `sync.integration.test.ts` — real Postgres (`credo_test`, override with `TEST_DATABASE_URL`);
  skipped with a message when Postgres is unreachable.
- `e2e/sync.spec.ts` — Playwright against the dev server + dev database.
