# Deploying Credo

Credo is one Next.js 16 app (Node runtime) plus, optionally, a Postgres database. With no
environment it deploys as a fully local, offline-capable PWA. Each group of variables below
turns on a server feature.

- **Runtime**: Node 22. Any host that runs `next start` works (Vercel, Render, Fly.io, a VM or
  container behind a reverse proxy). No edge runtime: route handlers use Node APIs.
- **Database**: Postgres 15 or newer, managed (Neon, Supabase, RDS, Cloud SQL, …). On serverless
  hosts use the provider's **pooled** connection string; the client runs with `prepare: false`
  so PgBouncer-style pooling works. Pool size per instance: `DATABASE_POOL_MAX` (default 5).

## Environment variables

`NEXT_PUBLIC_APP_URL` is read **at build time** too (it is inlined into client code and decides
whether the security headers include `upgrade-insecure-requests`), so set it for the build as
well as at runtime. Everything else is read per request at runtime (a build without it still
picks it up).

| Variable | Required for | Notes |
|---|---|---|
| `NEXT_PUBLIC_APP_URL` | production (always; automatic on Vercel) | Public origin, e.g. `https://credo.example` — scheme + host, no path, no trailing slash. Trusted origin for auth and CSRF checks, `Secure` cookies when https, share URLs, Stripe return URLs, canonical links and structured data, and the MCP resource + OAuth issuer. Without it the server falls back to the request's `Host` header, which is only acceptable locally. |
| `DATABASE_URL` | accounts, sync, coach, share links, billing, MCP | `postgres://…` (pooled URL on serverless). |
| `BETTER_AUTH_SECRET` | accounts | ≥ 32 random characters (`openssl rand -base64 32`). Signs session cookies. Rotating it signs everyone out. |
| `DATABASE_POOL_MAX` | — | Connections per server instance (default 5). |
| `ANTHROPIC_API_KEY` | the coach, AI plans | Server-side only; never sent to the browser. Without it the coach explains it is unavailable and the rule-based plan builder still works. Quotas: 50 coach messages and 6 plans per user per rolling day. |
| `RESEND_API_KEY`, `CREDO_MAIL_FROM` | password reset | A Resend key with sending access, and the sender (`hello@credo.example` or `Credo <hello@credo.example>`) on a domain verified there. Both are needed; with either missing, production shows no "Forgot password?" and its endpoints answer 404. Under `next dev` without them the mail, link included, is printed to the terminal. Also needs accounts and a known site address (`NEXT_PUBLIC_APP_URL`, automatic on Vercel). See "Mail". |
| `STRIPE_SECRET_KEY` | billing | `sk_live_…` (or a restricted key, see `docs/BILLING.md`). |
| `STRIPE_WEBHOOK_SECRET` | billing | `whsec_…` of the endpoint below. |
| `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_PRO_LIFETIME` | billing | Price ids. With any of the five Stripe variables missing, billing is **off** and every Pro feature is unlocked for everyone. |
| `CREDO_BILLING_LAUNCHED_AT` | the day billing goes live | ISO date or datetime (UTC unless it has an offset), e.g. `2027-01-10T09:00-05:00`. No trial counts from before it, so people who onboarded while everything was free get the full 14 days from launch instead of dropping to Free at once. Set it once and leave it. Unset or invalid: trials run from onboarding. See `docs/BILLING.md` → "Trial". |
| `CREDO_CLIENT_IP_HEADERS` | — | Header(s) that carry the client IP for rate limits. Default `x-forwarded-for`. See "Client IP". |
| `CREDO_TRUSTED_PROXIES` | — | IPs/CIDRs of your own proxies that append to `X-Forwarded-For`. See "Client IP". |
| `CREDO_GROWTH_TOKEN` | the usage summary | ≥ 32 random characters (`openssl rand -hex 32`). Bearer token for `GET /api/growth/summary`; unset or shorter, the route answers 404. Counting itself needs only `DATABASE_URL`. See `docs/GROWTH.md`. |
| `CREDO_AI_FAKE`, `CREDO_BILLING_FAKE` | never in production | Development and test fakes. Ignored when `NODE_ENV=production` (`next build`/`next start` set it); do not set them on a production deployment anyway. |

`NODE_ENV` is set by Next (`production` for `next build`/`next start`); do not override it.

## Vercel

1. Import the repository. Framework preset: Next.js. Install `npm ci`, build `npm run build`.
   With no variables at all this deploys the local-mode app. The site address needs no setting:
   when `NEXT_PUBLIC_APP_URL` is unset, the build and the server take it from Vercel
   (`VERCEL_PROJECT_PRODUCTION_URL` in production, the branch address on previews; see
   `src/server/site-origin.ts`). Set `NEXT_PUBLIC_APP_URL` yourself only to pin a different
   address than the project's main production domain.
2. Add the variables above for **Production** (and, if you want, a separate database and test
   Stripe keys for **Preview**; never point previews at the production database).
3. Database: create the managed Postgres, copy its pooled URL into `DATABASE_URL`.
4. Migrations: run them before the new build takes traffic (see below).
5. Domain: add it in Vercel and redeploy (the address is inlined at build time). The new domain
   becomes the site address on its own once it is the project's main production domain.
6. Client IP: nothing to do. Vercel overwrites `X-Forwarded-For` with the single client address,
   which is what the default configuration reads. (Alternatively set
   `CREDO_CLIENT_IP_HEADERS=x-vercel-forwarded-for`.)

## Any Node host

```bash
npm ci
NEXT_PUBLIC_APP_URL=https://credo.example npm run build
DATABASE_URL=… npm run db:migrate            # release step, see below
PORT=3000 npm start                          # behind TLS termination
```

Put it behind a reverse proxy or load balancer that terminates TLS and forwards to `PORT`.
HSTS is sent by the app on every response (`max-age` two years, `includeSubDomains`): only serve
the domain over https. Configure the proxy's client-IP header as described next.

## Client IP (rate limits behind a proxy)

Sign-in, sign-up and password changes (Better Auth) and Credo's own limits on the OAuth
endpoints, public share reads and share view counting key on the client IP. Both read the same
configuration (`src/server/ip.ts`):

- The leftmost `X-Forwarded-For` entry is client-controlled and is **never** trusted on its own.
- Default: read `X-Forwarded-For` and use it only when it holds exactly one address. Correct on
  Vercel, Netlify, Render, Railway and other platforms that overwrite the header.
- Behind Cloudflare: `CREDO_CLIENT_IP_HEADERS=cf-connecting-ip`. Fly.io: `fly-client-ip`. Any
  platform with a single trusted header: name it there.
- Behind your own nginx/HAProxy/ALB that *appends* to `X-Forwarded-For`: set
  `CREDO_TRUSTED_PROXIES` to their addresses or CIDRs (e.g. `10.0.0.0/8`); the chain is then read
  from the right and the first untrusted hop is the client.
- If no address can be resolved, those requests share one stricter bucket. Check the logs for
  Better Auth's "Rate limiting could not determine a client IP" warning after go-live.

## Migrations

SQL migrations live in `drizzle/` and are additive. Apply them with the production
`DATABASE_URL` as a release step **before** the new build serves traffic:

```bash
DATABASE_URL='postgres://…' npm run db:migrate
```

From CI, a release job, or your machine. Never edit an applied migration; schema changes go
through `npm run db:generate`. The app tolerates a missing `sync_epoch` table (migration 0004)
during a rollout but every other table must exist.

### Backups and restores

Devices remember a sync cursor and the database's **sync epoch** (`sync_epoch` table). A brand
new or reset database has a new epoch, so devices re-pull and push their local data again
automatically. After **restoring an older backup into production**, rotate the epoch so every
device does the same (otherwise records written after the backup could stay only on devices):

```sql
update sync_epoch set epoch = md5(random()::text || clock_timestamp()::text),
  created_at = (extract(epoch from now()) * 1000)::bigint where id = 1;
```

## Stripe

Products, prices, the webhook endpoint `https://<domain>/api/billing/webhook` with its event
list, the customer portal and key permissions: `docs/BILLING.md` → "Stripe setup". Use live keys
only on the production deployment.

## Anthropic

Create a key in the Anthropic Console for the production workspace, set a spend limit there, and
put it in `ANTHROPIC_API_KEY`. The coach uses `claude-opus-5-5` (`src/server/ai/anthropic.ts`).

## Mail

The only mail Credo sends is the password reset link, through Resend's HTTP API
(`src/server/mail`). In Resend: add the sending domain, publish the DNS records it lists (SPF, DKIM,
and a DMARC policy), create a key limited to sending, and leave **click and open tracking off** for
the domain: tracking rewrites the link, and the link carries a one-time token. A send that fails is
logged as `[credo] Mail "password-reset" failed: …` without the address or the link; the person sees
the usual answer and can ask again.

## MCP server and OAuth

With accounts on, Claude and other MCP clients connect to:

| | URL |
|---|---|
| MCP endpoint (Streamable HTTP) | `https://<domain>/api/mcp` |
| Protected resource metadata (RFC 9728) | `https://<domain>/.well-known/oauth-protected-resource/api/mcp` |
| Authorization server metadata (RFC 8414) | `https://<domain>/.well-known/oauth-authorization-server` |
| Authorization (consent page) | `https://<domain>/oauth/authorize` |
| Token | `https://<domain>/api/mcp/oauth/token` |
| Dynamic client registration (RFC 7591) | `https://<domain>/api/mcp/oauth/register` |
| Revocation (RFC 7009) | `https://<domain>/api/mcp/oauth/revoke` |

Users add `https://<domain>/api/mcp` as a custom connector in Claude; personal access tokens
from You → Connect Claude work for clients without OAuth. MCP is a Pro feature when billing is
on. Details: `docs/MCP.md`.

Tokens are bound to `NEXT_PUBLIC_APP_URL/api/mcp`. **Changing the domain** therefore invalidates
every OAuth connection (users reconnect) and every session cookie (users sign in again); personal
access tokens keep working at the new URL.

## Security headers

`next.config.ts` sends a Content-Security-Policy, `X-Frame-Options: DENY`, `frame-ancestors
'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and
HSTS on every response (`src/server/security-headers.ts`, rationale in `docs/SECURITY.md`). If
you put a CDN in front, let these headers through and do not cache `/api/*` (they answer
`Cache-Control: no-store`).

## Go-live checklist

- [ ] `NEXT_PUBLIC_APP_URL` is the https production origin, set for build and runtime; the build
      was made after setting it.
- [ ] `BETTER_AUTH_SECRET` is fresh and random (≥ 32 chars), stored only in the host's secrets.
- [ ] `DATABASE_URL` points at production (pooled URL on serverless); `npm run db:migrate` ran
      against it; backups and point-in-time recovery are on.
- [ ] `CREDO_AI_FAKE` and `CREDO_BILLING_FAKE` are **not** set; `GET /api/features` shows the
      expected `{ accounts, ai, billing, mail }`.
- [ ] Stripe live keys, the three live price ids and the live webhook secret are set; the webhook
      endpoint is subscribed to the events in `docs/BILLING.md`; a test purchase and refund went
      through (`/app/you/plan` shows Pro, then Free).
- [ ] `CREDO_BILLING_LAUNCHED_AT` is set to the time billing goes live, and
      `GET /api/billing/status` returns it as `billingLaunchedAt` (`null` means it was not read).
- [ ] `ANTHROPIC_API_KEY` is set with a workspace spend limit; the coach answers.
- [ ] `RESEND_API_KEY` and `CREDO_MAIL_FROM` are set and `GET /api/features` shows `mail: true`; a
      reset mail arrives in Gmail and Outlook (not in spam) and its link works.
- [ ] Client IP: on Vercel nothing to do; elsewhere `CREDO_CLIENT_IP_HEADERS` /
      `CREDO_TRUSTED_PROXIES` match the proxy setup: more than ten sign-in attempts in a minute
      from one network get 429 while another network is unaffected.
- [ ] `curl -sI https://<domain>/` shows `content-security-policy`, `strict-transport-security`,
      `x-frame-options: DENY`; `/app/dev/seed` and `/api/billing/fake/control` answer 404.
- [ ] MCP: `https://<domain>/.well-known/oauth-authorization-server` has the production issuer;
      connecting from claude.ai completes and a tool call works (on a Pro account).
- [ ] A share link opens signed out at `https://<domain>/s/<code>` and its preview image renders.
- [ ] `npm audit --omit=dev` reviewed (see `docs/SECURITY.md` for accepted items).
- [ ] Monitoring: logs collected (`[credo]` prefixes), alerts on 5xx from `/api/billing/webhook`
      (Stripe retries, but a persistent failure means lost entitlement updates).
