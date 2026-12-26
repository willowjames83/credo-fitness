# Credo MCP server

Credo exposes a remote [Model Context Protocol](https://modelcontextprotocol.io) server so a user
can connect Claude (claude.ai, Claude Desktop, Claude Code, or any MCP client) to **their own**
Credo data: ask about training, log sessions by talking, review progress. It replaces the old
local stdio server of the previous app (now removed), which could read any account by email.

| | |
|---|---|
| Endpoint | `POST {APP_URL}/api/mcp` |
| Transport | Streamable HTTP, **stateless** (no `Mcp-Session-Id`, JSON responses, no SSE stream) |
| Protocol | `2025-11-25` (latest of SDK 1.32.2); also negotiates `2025-06-18`, `2025-03-26`, `2024-11-05` |
| SDK | `@modelcontextprotocol/sdk` 1.32.2 (`McpServer` + `WebStandardStreamableHTTPServerTransport`) |
| Server info | name `credo`, version = `package.json` version, `instructions` describe Credo |
| Auth | `Authorization: Bearer` — personal access token (`credo_pat_…`) or OAuth access token (`credo_oat_…`) |
| Availability | Needs accounts (`DATABASE_URL` + `BETTER_AUTH_SECRET`); otherwise every route answers 503 |

Source: `src/server/mcp/` (server, tools, auth, OAuth), routes in `src/app/api/mcp/**`,
`src/app/.well-known/**` and the consent page `src/app/oauth/authorize`. The user manages
connections in **You → Connect Claude** (`/app/you/connections`).

## Transport behaviour

- `POST /api/mcp` — JSON-RPC request, notification or batch. Requests are answered with
  `Content-Type: application/json`; notifications with `202`. Each POST builds a fresh server
  bound to the authenticated user, so the route is serverless-friendly (no affinity, nothing in
  memory between requests). The client must send `Accept: application/json, text/event-stream`;
  after `initialize`, an unsupported `MCP-Protocol-Version` header gets `400`.
- `GET` / `DELETE /api/mcp` — `405` with `Allow: POST, OPTIONS` (no server-initiated stream, no
  sessions to end). The SDK clients handle this.
- `Origin` is validated (DNS-rebinding defence required by the spec): absent (non-browser
  clients), the app's own origin, `https://claude.ai`, `https://claude.com`, and `localhost`
  outside production are allowed; anything else gets `403`. Allowed browser origins get CORS
  headers and a preflight (`OPTIONS`).
- Bodies over 256 KB → `413`. Errors before the MCP layer use JSON-RPC-shaped bodies
  (`{"jsonrpc":"2.0","error":{"code":-32001,"message":…},"id":null}`) with the HTTP status:
  `401` (+ `WWW-Authenticate`), `429` (+ `Retry-After`), `503` accounts disabled.

## Authentication and authorization

Every tool runs as the user the token belongs to. **No tool takes a user, email or account
parameter**; every read goes through `readUserData(userId)` and every write through
`writeRecords(userId, …)`.

### Scopes

| Scope | Allows |
|---|---|
| `read` | All read tools and prompts. Write tools answer a tool error explaining the connection is read-only. |
| `read_write` | Everything. |

OAuth clients request the scopes `read` and/or `write` (`write` = `read_write`).

### Personal access tokens

Created in You → Connect Claude (name, *Read only* / *Read and write*, optional expiry of 30 days,
90 days or a year; at most 20 active per user). The secret is shown once.

- Format `credo_pat_` + 43 base64url characters (256 random bits). Only the SHA-256 hex digest is
  stored (`mcp_tokens.token_hash`, unique); lookups go by hash and the stored hash is compared
  again with `timingSafeEqual`. The list shows the last four characters only.
- `last_used_at` is written at most every 5 minutes per token, with a conditional update.
- Revoked or expired tokens get `401`, as do malformed ones and unknown ones.

Missing credentials:

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer realm="credo", resource_metadata="https://credo.fit/.well-known/oauth-protected-resource/api/mcp", scope="read write"
```

A presented but bad token adds `error="invalid_token", error_description="…"`.

### OAuth 2.1 (for claude.ai custom connectors and other OAuth clients)

Credo is its own authorization server for MCP clients, implemented in `src/server/mcp/oauth.ts`.
The installed Better Auth (1.7.28) ships no MCP / OIDC-provider plugin in the core package; the
separate `@better-auth/mcp` + `@better-auth/oauth-provider` packages require changing the shared
Better Auth instance and its schema (JWT plugin, new auth tables) and target the 2026-07-28 MCP
spec with SDK v2, so a small, self-contained server was built instead, reusing the Better Auth
**session** only for the consent screen.

| Spec | Implementation |
|---|---|
| RFC 9728 protected resource metadata | `GET /.well-known/oauth-protected-resource/api/mcp` (and the root form) → `resource`, `authorization_servers: [APP_URL]`, `scopes_supported` |
| RFC 8414 AS metadata | `GET /.well-known/oauth-authorization-server` (issuer = app origin) |
| RFC 7591 dynamic registration | `POST /api/mcp/oauth/register` — public clients only (`token_endpoint_auth_method: "none"`); redirect URIs must be https, `http://localhost`/`127.0.0.1`/`[::1]`, or a reverse-domain private-use scheme; 20 per hour per IP |
| Authorization endpoint | `GET /oauth/authorize` — the consent page (sign in, choose read or read and write, Allow / Cancel); validation happens server-side in `POST /api/mcp/oauth/authorize` (same-origin, session cookie) |
| PKCE | Required, `S256` only |
| Redirect URIs | Exact match; loopback URIs match on any port (RFC 8252 §7.3). An unknown client, an unregistered redirect URI, **and an invalid request from a registered client** are shown as an error on Credo, never redirected to (open registration makes a registered URI untrusted; RFC 9700 §4.11.2). Only Allow / Cancel by the signed-in user redirects |
| RFC 8707 resource indicators | `resource` must be `APP_URL/api/mcp`; every code and token is bound to it and checked on use |
| Token endpoint | `POST /api/mcp/oauth/token` — `authorization_code` and `refresh_token`; access tokens 1 h (`credo_oat_…`), refresh tokens 30 days (`credo_ort_…`), codes 10 min, single use (`credo_oac_…`); all stored hashed |
| Refresh rotation | Every refresh issues a new pair; reusing a rotated-out refresh token, or replaying a used code, revokes the whole connection |
| RFC 7009 revocation | `POST /api/mcp/oauth/revoke` |
| Redirect response | `code`, `state` and `iss` (RFC 9207) |

Each approval is a *grant* (`mcp_oauth_grants`); You → Connect Claude lists grants that have
tokens as "Connected apps" and can disconnect them (revokes every token of the grant).

Not implemented: Client ID Metadata Documents (CIMD, the 2025-11-25 alternative to dynamic
registration), confidential clients, OpenID Connect, consent remembering (each authorization
asks again).

### Rate limits and gates

- 120 MCP requests per minute **per token / OAuth grant** (`enforceRateLimit("mcp:<principal>")`,
  Postgres-backed, holds across instances) → `429` with `Retry-After`.
- OAuth endpoints: register 20/h, token 60/min, revoke 60/min per IP; consent approvals 20/min per
  user; token creation 20/h per user.
- At most 10 tool calls per HTTP request (a JSON-RPC batch); the rest answer a tool error.
- MCP is a Pro feature (`assertMcpAllowed` in `src/server/mcp/entitlement.ts`; billing off ⇒
  everyone). Authentication does not check the plan, so a Free user's client still connects and
  lists tools; **every tool call** answers a tool error explaining that MCP is part of Pro, with
  the upgrade URL. OAuth consent answers 402 (`entitlement` in the `inspect` answer lets the screen
  say so first), and the token endpoint refuses code exchange and refresh with `invalid_grant`
  and the same message (a refused refresh token is not consumed, so it works again after
  upgrading). Creating a personal access token answers 402; listing and revoking stay open.

## Units and time

Credo stores SI. Tools speak the user's profile units (`lb`/`kg`, `mi`/`km`) and accept
`unit` / `distance_unit` overrides; conversions go through `src/domain/units`. Carry and set
distances are always metres; body-metric waist is cm, or inches when the weight unit is lb.
Timestamps are ISO 8601 UTC. Day inputs (`YYYY-MM-DD`) are the user's local date. Tools that
default to "today" (`log_protein`, `log_body_metric`, `get_protein`) also take `timezone` (IANA,
e.g. `America/New_York`): "today" is then the user's date there. Without either, "today" is the
server's calendar day; a day up to UTC+14 ahead of the server is still accepted as not in the
future.

## Tools

Read tools are annotated `readOnlyHint: true, destructiveHint: false, idempotentHint: true`;
write tools `readOnlyHint: false`, with `destructiveHint: true` only on `delete_record`. Every
tool has a Zod input schema, an output schema (`structuredContent`) and a short text rendering
(capped at 12 000 characters). Lists page with `limit` and an opaque `cursor` (`nextCursor`).
Problems (unknown id, bad combination, future date) come back as tool errors (`isError: true`)
with a message the model can act on; unknown exercise ids include suggestions.

### Read

| Tool | Inputs | Returns |
|---|---|---|
| `get_profile` | `unit?` | profile (age, sex, height, current bodyweight, experience, goal), preferences, targets (protein g/day, Zone 2 min/week, max HR), gyms, units |
| `get_scores` | — | Credo Score + tier, the four pillars with weight, tier, week-over-week delta and components, weakest pillar |
| `get_score_history` | `weeks?` (1–52, 12) | weekly Credo + pillar scores, oldest first |
| `get_strength_breakdown` | `unit?` | Strength Score, demographic, 8 subscores (key lift, e1RM, relative strength, percentile), best e1RM per lift (90 days) |
| `list_workouts` | `from?`, `to?` (30 days), `include_active?`, `limit?` (≤ 50), `cursor?`, `unit?` | workouts: duration, exercises, working sets, volume, PRs |
| `get_workout` | `workout_id`, `unit?` | every exercise and set, notes, volume, PRs |
| `get_exercise_history` | `exercise_id`, `limit?`, `unit?` | sessions (best set, e1RM, top weight, volume, RIR), all-time best, next recommended weight with rationale |
| `get_personal_records` | `exercise_id?`, `since?`, `limit?`, `unit?` | PRs newest first |
| `get_program` | `unit?` | active program, week/day/deload and block position, next session built by the engine: recommended weights, warm-ups, rationale, role and progression mode, and per-set targets (`workingSets`: top/back-off/straight, weight, target reps or seconds or metres, `targetRir` and the effort phrase) |
| `get_volume` | `from?`, `to?`, `unit?` | per ISO week (default last 4, max 26): hard sets per muscle against the user's band (status below / in / above), sets per movement pattern, working sets and volume load; plus this week's planned vs logged vs still-to-come sets for the active program |
| `get_block_status` | — | the active program's block: week in block, weeks until the deload, deload now and why (scheduled / regression / readiness), skipped or moved deloads with Credo's explanation, recent weeks (training / light / deload / empty), and any layoff in progress |
| `list_programs` | — | the user's programs (active marked) and the library templates |
| `get_recovery` | — | six regions: fatigue, status, last trained, ready at |
| `get_progression_insights` | `limit?`, `unit?` | PRs, increases, deloads, plateaus, milestones |
| `list_cardio_sessions` | `from?`, `to?`, `limit?`, `cursor?`, `distance_unit?` | sessions with Zone 2+ minutes |
| `get_cardio_summary` | `weeks?` (4) | this week's Zone 2+ vs target and suggestion, weekly history, VO₂ max + percentile, HR zones, Cardio Score components |
| `get_stability_summary` | — | Stability Score components, mobility/warm-up sessions (14 days) |
| `get_protein` | `day?` or `from?`/`to?` (≤ 90 days), `timezone?` | grams per day, target, % and hit, entries (single day), streak, average |
| `list_benchmarks` | `unit?` | all 13 benchmarks: latest and best result, percentile, how to test |
| `search_exercises` | `query?`, `muscle?`, `include_secondary?`, `equipment?`, `pattern?`, `at_my_gym?`, `favorites_only?`, `limit?`, `cursor?` | exercises with favourite / don't-recommend flags |
| `get_exercise` | `exercise_id`, `unit?` | cues, mistakes, note, best e1RM, alternatives at the user's gym, similar exercises |

### Write

All writes go through `writeRecords` (same Zod schemas, last-write-wins and `seq` as
`POST /api/sync`) with fresh ids and `updatedAt: Date.now()` (`import_history` keeps the records' own), so devices receive them on their
next sync.

| Tool | Inputs | Notes |
|---|---|---|
| `log_workout` | `exercises[{exercise_id, sets[{weight?, reps?, duration_s?, distance_m?, rir?, warmup?}], rir?, notes?}]`, `name?`, `started_at?`, `duration_min?`, `notes?`, `program_day_id?`, `unit?` | Sets validated per tracking mode; completed workout with bodyweight at the time; returns PRs; advances the program when `program_day_id` is its next day |
| `log_cardio_session` | `type`, `duration_min`, `protocol?`, `started_at?`, `distance?`, `avg_hr?`, `max_hr?`, `rpe?`, `avg_watts?`, `calories?`, `notes?`, `distance_unit?` | Returns this week's Zone 2+ minutes |
| `log_protein` | `grams`, `label?`, `day?`, `timezone?` | Returns the day's total vs target |
| `log_benchmark` | `benchmark_id`, `value?`, `weight?`, `reps?`, `tested_at?`, `notes?`, `unit?` | Lifts: weight × reps → Epley e1RM; farmer carry: weight per hand; others: `value` in the benchmark's unit. Returns the percentile |
| `log_body_metric` | `kind`, `value`, `day?`, `timezone?`, `unit?` | weight, body_fat, waist, resting_hr, hrv, sleep, sleep_quality (1–4), steps, with range checks |
| `set_exercise_preference` | `exercise_id`, `favorite?`, `avoid?`, `note?` (null clears) | Favourite and avoid are mutually exclusive |
| `set_active_program` | `program_id` | A user program or a library template id (copied into the user's programs); starts at week 1 |
| `create_program` | `name`, `days[{label, exercises[{exercise_id, sets, rep_min, rep_max, rest_s?, superset_group?, notes?}]}]`, `summary?`, `goal?`, `difficulty?`, `progression?`, `block_weeks?`, `activate?` | Unknown exercise ids rejected with suggestions |
| `import_history` | `custom_exercises?`, `workouts?`, `cardio_sessions?` (records in the export format, ≤ 100 per call) | Past training from another app. Adds only: an id already in the account (live or deleted) is left as it is, so calls can be repeated. All or nothing on invalid records; completed workouts only, nothing in the future, every exercise known. Keeps the given ids and `updatedAt` |
| `delete_record` | `kind` (workouts, cardioSessions, proteinEntries, benchmarkResults, bodyMetrics, programs), `id` | Soft-deletes only records created through MCP by this user in the last 24 hours |

`delete_record`'s limit is enforced server-side: every record a write tool *creates* is recorded
in `mcp_writes (user_id, collection, record_id, principal, tool, created_at)`; `delete_record`
requires a matching row for the same user younger than 24 hours. Updates of existing records
(preferences, program state) are not marked and cannot be deleted.

Example (`tools/call`):

```json
{ "name": "log_workout", "arguments": {
  "name": "Upper A",
  "exercises": [
    { "exercise_id": "bench_press", "sets": [{ "weight": 185, "reps": 5 }, { "weight": 185, "reps": 5, "rir": 1 }] },
    { "exercise_id": "plank", "sets": [{ "duration_s": 60 }] }
  ] } }
```

→ `structuredContent: { workoutId, prs: [{ exercise: "Bench Press", e1rm: 215.8, previousE1rm: 210, … }], summary: { … , unit: "lb" } }`
and text `Logged "Upper A" on 2026-11-27: 2 exercises, 3 working sets (id …). New PRs: Bench Press e1RM 215.8 lb (was 210). …`

### Prompts

`weekly_review`, `plan_next_session` (`minutes?`), `why_score_changed`, `log_from_notes`
(`notes`). They only instruct the model which tools to use; no data is embedded.

## Data model

Migration `drizzle/0001_mcp.sql` (schema `src/server/db/schema/mcp.ts`); every table references
`user.id` with `on delete cascade`.

| Table | Purpose |
|---|---|
| `mcp_tokens` | Personal access tokens: hash, hint, name, scope, created/last used/expires/revoked |
| `mcp_oauth_clients` | Registered OAuth clients (name, redirect URIs) |
| `mcp_oauth_grants` | User approvals (scope, last used, revoked) |
| `mcp_oauth_codes` | Authorization codes (hash, PKCE challenge, redirect URI, resource, expiry, used) |
| `mcp_oauth_tokens` | Access and refresh tokens (hash, kind, resource, expiry, revoked) |
| `mcp_writes` | Records created through MCP (the `delete_record` window) |

## Security model

- The user id comes only from the bearer token; there is no way to name another user.
- Secrets are random 256-bit values; only SHA-256 digests are stored; comparisons are constant
  time. Tokens never appear in logs or responses after creation.
- Write tools need `read_write`; deletion is limited to the caller's own recent MCP writes.
- Writes use the sync validation path: unknown fields, out-of-range values and malformed records
  are rejected before anything is written.
- Per-token rate limiting; IP limits on the unauthenticated OAuth endpoints.
- `Origin` validation on `/api/mcp`; the consent API is same-origin + session cookie (CSRF-safe);
  the consent page refuses to render inside a frame and does not send a referrer.
- OAuth: PKCE S256 mandatory, exact redirect URIs registered by the client, resource-bound
  tokens, short-lived access tokens, rotating refresh tokens with reuse detection.
- Consent shows the client's self-declared name **and** the redirect host it returns to; the
  name alone is not trusted (`verified: false` in the consent API). Names are normalised and
  stripped of control and bidi/zero-width characters at registration and display.
- Registrations that never led to a grant are deleted after 30 days.
- Revoking a token or disconnecting an app takes effect on the next request.

## Testing locally

```bash
PORT=3208 npm run dev                     # with DATABASE_URL + BETTER_AUTH_SECRET in .env.local
# Sign in, open /app/you/connections, create a token.
curl -s http://localhost:3208/api/mcp \
  -H "Authorization: Bearer credo_pat_…" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_profile","arguments":{}}}'
```

- **MCP Inspector**: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP",
  URL `http://localhost:3208/api/mcp`, and either an `Authorization: Bearer …` header or the
  Inspector's OAuth flow (it registers itself, opens `/oauth/authorize`, and exchanges the code).
- **Claude Code**: `claude mcp add --transport http credo http://localhost:3208/api/mcp --header "Authorization: Bearer credo_pat_…"`,
  or without the header and authenticate with `/mcp`.
- **SDK client**: see `src/server/mcp/test/harness.ts` (`StreamableHTTPClientTransport` with a
  bearer header or an `OAuthClientProvider`).

Automated tests:

| Test | What it covers |
|---|---|
| `src/server/mcp/mcp.test.ts` | Token generation/hashing/parsing, scopes, OAuth helpers (redirect rules, PKCE vector), unit conversions, date parsing, paging, every tool's input validation, 503 without a database |
| `src/server/mcp/mcp.integration.test.ts` | Real Postgres; the SDK client over the actual route handler: initialize, tools/prompts list, every read and write tool on a seeded user, records schema-valid and in a sync pull, read-only scope, cross-user isolation, 401 cases, transport rules, rate limit, delete window |
| `src/server/mcp/oauth.integration.test.ts` | The SDK client's OAuth flow end to end: 401 → discovery → dynamic registration → consent → PKCE token → tools; refresh rotation and reuse detection; code replay; bad redirect/PKCE/CSRF; disconnect |
| `e2e/connections.spec.ts` | Sign up, create a token (shown once), call `/api/mcp` with it, revoke, 401 |

## Not yet verified

- Against real Claude clients (claude.ai custom connector, Claude Desktop, Claude Code): the
  flows were verified with the official TypeScript SDK client (1.32.2), which implements the same
  discovery, registration and PKCE steps, but not with the hosted products.
- Clients that only speak the 2026-07-28 revision without a legacy fallback: the v2 SDK client
  falls back to the 2025 handshake by default, but it was not exercised here.
