# Security

## Threat model in brief

Credo holds personal health and training data (bodyweight, body metrics, workouts, protein,
health markers) and sells a subscription. Assets, in order: users' data and sessions, their
connected-app tokens (MCP), billing state, and the operator's paid APIs (Anthropic, Stripe).

| Adversary | Can | Must not be able to |
|---|---|---|
| Anonymous internet | Call every public endpoint; register OAuth clients; open share links | Read or write anyone's data; enumerate share links; burn the AI budget; get Pro without paying |
| Malicious website the user visits | Make the user's browser send requests; frame pages; open popups | Act with the user's session (CSRF), clickjack the consent screen, use Credo as an open redirector |
| Malicious MCP client / phishing OAuth client | Register with any name and an https redirect URI; send users a consent link | Get tokens without the user's informed consent, get tokens for another user, keep access after revocation |
| Signed-in user (Free or Pro) | Send arbitrary JSON to their own endpoints | Reach another user's data, bypass Pro gates or AI quotas, exhaust shared resources |
| Someone with a database copy | Read rows | Use stored tokens or codes (only SHA-256 digests are stored) |

Out of scope: a compromised device or browser profile (local data is in IndexedDB by design), a
compromised hosting account, and Stripe/Anthropic themselves.

Design properties the review relied on: the user id comes only from the session or the bearer
token (no endpoint takes a user parameter); every query is scoped by it; every request body is
size-capped and validated with strict Zod schemas; errors never include stack traces or internal
messages; untrusted text is rendered only as React text (never HTML); the server makes no
outbound requests to user-supplied URLs (no SSRF surface).

## What the review covered (2026-11)

The whole internet-facing surface, not a diff: `src/server/**`, every route under `src/app/api/**`,
`src/app/oauth`, `src/app/.well-known`, `src/app/s`, the auth pages, the sync client and schemas,
`next.config.ts` and the service worker route. Checked against RFC 6749, 7636, 7591, 7009, 8414,
8707, 9207, 9728, the OAuth 2.0 Security BCP (RFC 9700) and the MCP authorization spec.

- **OAuth authorization server** (`src/server/mcp/oauth.ts`): redirect URI rules (exact match,
  loopback port rule, no fragments/credentials, scheme allowlist), error redirects, PKCE (S256
  only, verifier format, comparison), code single use and binding (client, redirect URI, PKCE,
  user via grant, resource), code/token entropy (256 bits) and hashed storage, expiry, refresh
  rotation and reuse detection under concurrency (`SELECT … FOR UPDATE`), `state` and `iss`,
  consent CSRF (same-origin + session) and clickjacking, consent phishing (client name, redirect
  host), registration abuse, audience binding, public-client authentication, error bodies,
  metadata.
- **MCP endpoint**: authentication on every request, Origin policy and DNS rebinding, CORS,
  body limits, batches, per-tool input validation, cross-user access through tool parameters,
  the 24-hour `delete_record` rule, rate limits, day/time-zone handling.
- **Accounts**: cookie flags, session rotation on sign-in, CSRF on every state-changing route,
  user enumeration, password policy, rate limits and client-IP resolution behind proxies, the
  `?next=` redirect (only same-origin `/app…` paths are followed).
- **Sync**: per-user isolation, strict schemas, size and count limits, the 409 cross-account
  guard, LWW and `seq` ordering under concurrency (per-user advisory lock), cursor correctness
  after a database reset, storage growth.
- **Billing**: webhook signature over the raw body, replay (Stripe's timestamp tolerance +
  processed-event table), idempotency, state re-read from Stripe instead of trusting events or
  clients, checkout/portal authorization, the fake provider in production.
- **Coach / AI**: prompt-injection exposure (only the user's own data and text), output handling
  (rendered as plain text and a minimal Markdown subset without links or images), quotas and
  their bypasses, request size caps, streaming abort, the fake in production.
- **Share links**: code entropy (12 characters of a 57-letter alphabet ≈ 70 bits, rejection
  sampled), enumeration, view-count abuse, snapshot validation and contents, stored XSS on the
  public page and the Open Graph image.
- **General**: secrets in logs and responses, error shapes, SSRF, path traversal, prototype
  pollution in JSON handling, dependency audit, dev-only routes in production builds, security
  headers.

## Findings

Severity is for this app's context. Every fix has a test.

### Fixed

| # | Severity | Finding | Fix | Test |
|---|---|---|---|---|
| 1 | High | Pro features were not enforced server-side: any signed-in user could use the coach, AI plans, share links and MCP. | `assertCan` on `POST /api/coach` (`coach`), `POST /api/programs/generate` (`ai_plans`), `POST /api/share` (`share_links`); `assertMcpAllowed` on every MCP tool call, OAuth consent, every token issuance (code and refresh) and PAT creation. Billing off ⇒ all allowed. | `src/server/entitlements.integration.test.ts` |
| 2 | Medium | **Open redirect** through the consent page: with open dynamic registration anyone can register any https redirect URI, and an invalid authorization request (e.g. missing PKCE) was redirected there automatically. | Invalid requests from registered clients are shown on Credo (`fatal`) and never redirected; only Allow/Cancel by the signed-in user on a valid request redirects (RFC 9700 §4.11.2). | `oauth.integration.test.ts` "rejects bad PKCE…", production browser check |
| 3 | Medium | Clickjacking defence of the consent screen was JavaScript frame detection only. | `frame-ancestors 'none'` and `X-Frame-Options: DENY` as real headers on every response. | `security.test.ts`, production browser check (framed page renders nothing) |
| 4 | Medium | No Content-Security-Policy or other security headers. | CSP, nosniff, Referrer-Policy (`no-referrer` on `/oauth`, `/login`, `/signup`), Permissions-Policy, COOP, HSTS (`src/server/security-headers.ts`). | `security.test.ts`, production browser check (no violations) |
| 5 | Medium | Rate limits keyed on the **leftmost `X-Forwarded-For`** entry (OAuth register/token/revoke, public share reads), which the client controls: unlimited registrations and token attempts by rotating the header. Better Auth's IP handling was not configured for proxies. | `src/server/ip.ts`: one rule for Credo's and Better Auth's limiters — configured header(s) only, single-address `X-Forwarded-For` by default, right-to-left with `CREDO_TRUSTED_PROXIES`. Documented in `docs/DEPLOY.md`. | `security.test.ts` "client IP" |
| 6 | Medium | **AI quota bypass**: a request aborted by the client before the first token was refunded, so a script could make unlimited model calls (the upstream call had already started and is billed). Same for aborted plan generation. | Client aborts are never refunded; provider failures still are. | `coach.test.ts` "does not refund a client abort" |
| 7 | Medium | After a server database reset or restore, devices kept a cursor beyond the server's data: they pulled nothing and never re-pushed records the server had lost. | A per-database **sync epoch** (migration 0004) returned with every sync; a different epoch, or a cursor beyond the account's highest `seq`, answers `cursorReset: true` with a page from zero, and the client marks everything dirty and re-pushes. | `sync.integration.test.ts`, `engine.test.ts` |
| 8 | Low | MCP JSON-RPC batches (up to 100 calls) multiplied the work of one rate-limited request. | At most 10 tool calls per request; the rest answer a tool error. | `mcp.integration.test.ts` "a JSON-RPC batch…" |
| 9 | Low | No per-account storage ceiling: one account could push millions of records. | 250 000 records per account (413 beyond; pulls keep working). | `sync.integration.test.ts` |
| 10 | Low | OAuth client names could carry bidi overrides and zero-width characters to impersonate another app; the consent API did not say the name is unverified. | Names are NFKC-normalised, stripped of control/format characters, capped at 60; the consent API returns `verified: false`, `redirectHost` and `redirectScheme`. | `mcp.test.ts`, `oauth.integration.test.ts` |
| 11 | Low | `CREDO_AI_FAKE=1` was honoured in production (the billing fake already was not). | Ignored when `NODE_ENV=production`; `/api/features` reports the provider that actually answers. | `security.test.ts` "the fakes can never run in production" (also every `/api/billing/fake/*` route → 404) |
| 12 | Low | Better Auth skips its Origin/CSRF checks under `NODE_ENV=test` by default, so the suites never exercised them. | `disableOriginCheck: false`, `disableCSRFCheck: false` set explicitly. | `accounts.integration.test.ts` (cross-site change-password, sign-out, account deletion → 403) |
| 13 | Low | Session and account answers from `/api/auth/*` had no `Cache-Control`. | `no-store` added when Better Auth sets none. | `accounts.integration.test.ts`, production check of every API route |
| 14 | Low | Share-link view counts could be inflated by reloading or scripting. | One view per viewer (hashed IP) per link per 6 h. | `coach.integration.test.ts` |
| 15 | Low | MCP tools defaulting to "today" used the server's calendar day: users ahead of UTC were told their today was "in the future", and entries landed on the wrong day. | `timezone` input (IANA) on `log_protein`, `log_body_metric`, `get_protein`; without one, a day up to UTC+14 is accepted. | `mcp.test.ts`, `mcp.integration.test.ts` |
| 16 | Low | Registrations that never led to a grant accumulated forever. | Pruned after 30 days on each registration. | `oauth.integration.test.ts` |
| 17 | Low | `POST /api/programs/generate` had no burst limit (only the daily quota). | 6 per minute per user. | covered by the route tests |
| 18 | Info | AS metadata lacked `authorization_response_iss_parameter_supported` although `iss` is sent. PKCE comparison was not constant time. | Both fixed. | `mcp.test.ts` |

### Accepted, with reasoning

| Item | Why it is acceptable now |
|---|---|
| CSP `script-src 'self' 'unsafe-inline'` | Next streams the RSC payload in per-page inline scripts and the layout has an inline theme script. Nonces require dynamic rendering of every page, which disables the static prerendering and Partial Prerendering the app is built on (`cacheComponents`); hashes cannot cover per-page payloads. Everything else is locked down (`object-src`/`frame-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `connect-src 'self'`, no third-party origins at all), there is no `'unsafe-eval'` in production, and there is no HTML sink for untrusted data (React text only; blog HTML is first-party content). Zod's JIT is disabled in the browser so it never probes `eval`. |
| CSP `style-src 'unsafe-inline'` | Inline style attributes (animation, measured layouts). Style injection without script injection is low impact here. |
| Sign-up reveals that an email is registered (422) | Fixing it needs email verification (a generic response and a "you already have an account" email), which is not built. Mitigated by the sign-up rate limit (10 per 10 minutes per IP). Sign-in errors are identical for unknown email and wrong password, with equalised timing. |
| A password reset leaves connected apps (MCP grants, access tokens) connected | It ends every session, as changing the password ends the others. Connections are listed and revoked separately in You → Connect Claude. |
| Password policy 8–128 characters, no breached-password check | NIST-aligned minimum; a breach check needs an outbound service. Sign-in is rate limited per IP. |
| Concurrent refreshes with the same refresh token revoke the connection | Reuse detection cannot tell a racing legitimate client from a thief; revoking is the safe choice (RFC 9700 §4.14). The client reconnects. |
| An access token stays valid for up to 1 hour after its refresh token rotates | Standard; revocation and disconnect take effect immediately (checked on every request). |
| Public clients only; any https redirect URI can be registered | Required for MCP clients (claude.ai registers dynamically). PKCE binds the code to the client instance; the consent screen shows the redirect host and that the name is unverified. Client ID Metadata Documents are not implemented (they would add an SSRF surface). |
| Concurrent duplicate webhook deliveries may both run | Processing re-reads the user's state from Stripe, so running it twice converges to the same row. |
| `npm audit`: 4 moderate (esbuild ≤ 0.24.2 via `drizzle-kit` → `@esbuild-kit/*`) | The advisory concerns esbuild's development `serve` mode reading responses cross-origin. drizzle-kit only uses esbuild to load its config file and never serves; it is a CLI that is not part of the deployed app. The only "fix" is a downgrade to drizzle-kit 0.18 (breaking). Revisit when drizzle-kit drops `@esbuild-kit`. |
| Without `NEXT_PUBLIC_APP_URL` the origin comes from the `Host` header | Local development convenience. Production must set it (`docs/DEPLOY.md` checklist); OAuth tokens are then bound to the configured resource. |
| Share snapshots contain what the user chose to share | A snapshot is a self-contained copy built on the device (workout or program name, exercise names and best sets, dates, program notes). It has no account id, email or other records. Re-validated with a strict schema on write and before every render. |
| Coach prompt injection | The model only sees the signed-in user's own data and messages, has no tools and no network, and its output is rendered as text (no links, images or HTML). Worst case: odd advice to the user who wrote the injected text. |

### Follow-ups

- Email: verification, and then a generic sign-up response (closes enumeration).
- Client (consent screen): show an explicit "Unverified app" badge next to the client name using
  `client.verified`, and the plan state from `entitlement` before the user presses Allow.
- Revisit a nonce-based CSP if Next gains hash/nonce support for prerendered flight scripts.
- Prune expired rows from the `rate_limit` table (Credo's `app:` keys are never deleted; each
  share viewer adds one per link per 6 h).
- Optional: a short grace period for refresh-token reuse caused by network retries.
- Verify the MCP OAuth flow against the hosted Claude clients (verified so far with the official
  TypeScript SDK client).

## Password reset (2026-12)

Better Auth's reset flow, on only when mail is configured (`passwordResetAvailable` in
`src/server/auth.ts`; the endpoints answer 404 otherwise). Tests:
`src/server/mail/password-reset.integration.test.ts`.

- **Token**: 24 random characters, single use, 30 minutes, stored as a SHA-256 digest. Using one
  link ends the account's other links. It travels in the URL fragment, so it reaches no server log,
  cache or `Referer`.
- **Enumeration**: the answer is the same for every address, and the mail is sent after the
  response, so its timing does not give the account away.
- **Link address**: always the configured origin. Production without one offers no reset, because a
  forged `Host` header would otherwise put an attacker's site in the mail. `redirectTo` is ignored.
- **After a reset**: every session of the account ends.
- **Limits**: 10 requests and 10 attempts per minute per IP, as sign-in; 3 mails per account per 10
  minutes from anywhere, silently.
- **Logs**: a failed send logs the provider's status, never the address, link or token. The
  development stand-in prints the link, and never runs in production.

## Reporting a vulnerability

Please report privately through the repository's GitHub **Security → Report a vulnerability**
(private security advisory), with steps to reproduce. Do not open a public issue or test against
other people's accounts. We aim to acknowledge within three working days.
