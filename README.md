# Credo

Credo is a longevity fitness app: strength, cardio, stability and protein, scored into one Credo
Score and turned into a training plan that adapts to what you actually log. It is one Next.js app
that is the marketing site, the blog and the product. The product is a local-first, installable
PWA: it works offline in a gym and every tap is instant. An account adds sync across devices;
Pro adds adaptive and AI programming, the full scores, the coach, share links and MCP access for
Claude.

## Architecture

```
Browser (PWA)                                   Server (Next.js route handlers, Node)
┌──────────────────────────────────┐            ┌──────────────────────────────────────────┐
│ React 19 UI  ──  src/components  │            │ /api/auth/*        Better Auth sessions  │
│      │                           │   HTTPS    │ /api/sync          push/pull, LWW, seq   │
│ src/domain   pure TS engine      │ ─────────▶ │ /api/coach         Claude, streamed      │
│ (scores, plans, progression)     │            │ /api/programs/generate   AI plans        │
│      │                           │            │ /api/share, /s/[code]    public links    │
│ src/data   Dexie (IndexedDB) is  │            │ /api/billing/*     Stripe Checkout/hooks │
│ the source of truth; sync client │            │ /api/mcp + /oauth  MCP server + OAuth AS │
│ pushes dirty records, pulls      │            │            │                             │
│ everything after its cursor      │            │ src/server  Drizzle ─▶ Postgres          │
└──────────────────────────────────┘            └──────────────────────────────────────────┘
```

- **Local-first.** IndexedDB is the source of truth for the UI; the server is a sync target.
  Derived numbers (1RMs, PRs, scores, trends) are computed from records, never stored.
- **One engine.** All training logic lives once in `src/domain` (pure TypeScript, unit tested),
  used by the app, the server (MCP tools) and the AI plan validator.
- **Zero configuration.** With no environment variables the whole app runs in the browser.
  Each variable group turns on a server feature: accounts and sync, AI, billing.
- **Server-side gates.** Pro features are enforced on the server (`assertCan` in
  `src/server/billing`); with billing unconfigured everything is unlocked.

More: `docs/PLAN.md` (the build record: scope as shipped, architecture, design system),
`docs/PROGRAMMING.md` (the strength engine), `docs/BILLING.md`, `docs/MCP.md`, `docs/DEPLOY.md`,
`docs/SECURITY.md`, and `docs/LAUNCH.md` (what a human must configure and verify before going
live).

## Local development

Requirements: Node 22, npm. Postgres 15+ only if you want accounts.

### Zero-config local mode

```bash
npm ci
PORT=3000 npm run dev        # http://localhost:3000 — onboarding, logging, scores, plans, offline
```

Everything is stored in the browser. Account, sync, coach and billing screens explain that they
are not configured on this server.

### With accounts, sync, the coach and billing (all local)

```bash
cp .env.example .env.local   # then edit it
# DATABASE_URL=postgres://postgres:postgres@localhost:5432/credo
# BETTER_AUTH_SECRET=$(openssl rand -base64 32)
# NEXT_PUBLIC_APP_URL=http://localhost:3000
# CREDO_AI_FAKE=1          # deterministic offline coach and AI plans (no key needed)
# CREDO_BILLING_FAKE=1     # fake Stripe: Checkout, portal, webhooks in-process
createdb credo               # or: psql -c 'create database credo'
DATABASE_URL=postgres://postgres:postgres@localhost:5432/credo npm run db:migrate
PORT=3000 npm run dev
```

`npm run db:migrate` reads `DATABASE_URL` from the shell (not from `.env.local`). Use a real
`ANTHROPIC_API_KEY` instead of `CREDO_AI_FAKE` to talk to Claude, and Stripe test keys instead of
`CREDO_BILLING_FAKE` to use Stripe test mode (`docs/BILLING.md`).

### The fakes

| Variable | What it does | Production |
|---|---|---|
| `CREDO_AI_FAKE=1` | `src/server/ai/fake.ts`: a deterministic, offline coach and plan generator. Used by tests and e2e. | Ignored when `NODE_ENV=production` |
| `CREDO_BILLING_FAKE=1` | `src/server/billing/fake.ts`: a fake Stripe with test Checkout and portal pages under `/api/billing/fake/*` and signed in-process webhooks. Needs accounts. | Ignored; the fake routes answer 404 |

Development-only screens: `/app/dev/seed` (replaces local data with an eight-week demo user),
`/app/dev/ui` (component kitchen sink), `/app/dev/share`. All are 404 in production builds.

## Scripts

| Script | |
|---|---|
| `npm run dev` | Dev server (Turbopack). Pass `PORT=…`. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run check` | Typecheck (with Next route types) + ESLint + all unit and integration tests. Run before every commit. |
| `npm test` / `npm run test:watch` | Vitest only. |
| `npm run test:e2e` | Playwright (phone viewport) against the dev server on `PORT` (default 3100). |
| `npm run db:generate` | New SQL migration in `drizzle/` from a schema change (commit it). |
| `npm run db:migrate` | Apply pending migrations to `$DATABASE_URL`. |
| `npm run format` | Prettier. |

## Testing

- **Unit** (`*.test.ts` next to the code): the domain engine, scoring, the data layer (with
  `fake-indexeddb`), the sync engine against an in-memory server, the coach prompt and stream,
  OAuth helpers, security headers and production guards.
- **Integration** (`*.integration.test.ts`): real Postgres. Each file creates and drops its own
  throwaway database from `TEST_DATABASE_URL` (default
  `postgres://postgres:postgres@localhost:5432/credo_test`), so suites run in parallel. They call
  the real route handlers: sync, accounts and CSRF, MCP over the SDK client, the full OAuth flow,
  billing with the fake and with signed Stripe events, entitlements. Without Postgres they are
  skipped with a message.
- **End to end** (`e2e/`): Playwright with the preinstalled Chromium (never run
  `playwright install` on the shared dev machine). It uses dev-only routes (`/app/dev/seed`), so
  it runs against `next dev`, with `CREDO_AI_FAKE=1`. Run `e2e/billing.spec.ts` with
  `CREDO_BILLING_FAKE=1` and the other specs without it (they assume billing off; they also pass
  with the fake on, as every spec seeds its plan). CI does both; it runs by hand until launch, see `.github/workflows/ci.yml`.
  `e2e/a11y.spec.ts` runs axe-core (WCAG 2.1 A/AA) over the public and app routes in both themes;
  `src/app/contrast.test.ts` computes AA contrast for the real token pairs.

## Where things live

| | |
|---|---|
| `src/domain` | The engine: data model (`types.ts`), units, catalog, scoring, session generator, progression. `src/domain/README.md`. |
| `src/data` | Dexie database, repositories, live queries, export/import, sync client. `src/data/README.md`. |
| `src/components` | Design system (`ui/`) and feature components. `src/components/README.md`. |
| `src/server` | Database, auth, sync, billing, coach, MCP and OAuth (server only). `src/server/README.md`. |
| `src/app` | Routes: marketing, blog, `/app` product, `/api`, `/oauth`, `/s/[code]`. |
| `docs/` | Build record (PLAN), programming, billing, MCP, deployment, security, launch checklist. |
| `ios/` | The previous native app, kept as read-only reference. |
