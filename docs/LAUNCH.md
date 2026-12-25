# Launch: what a human must configure and verify

The code is built and tested, but nothing below has been done against real services. Each item
needs a person with the accounts and the authority. Details for most of them are in
`docs/DEPLOY.md` (environment, hosting, the go-live checklist), `docs/BILLING.md` (Stripe) and
`docs/MCP.md` (OAuth and the MCP server).

## Domain and hosting
- [ ] Choose the domain. On Vercel the site address is taken from the project's production
      domain automatically; elsewhere set `NEXT_PUBLIC_APP_URL` to the https origin **before
      building** (it is inlined at build time) and at runtime. Rebuild after changing it.
- [ ] Deploy (Vercel or any Node 22 host). Confirm `curl -sI https://<domain>/` shows the
      security headers and that `/app/dev/seed` and `/api/billing/fake/control` answer 404.
- [ ] Not on Vercel: set `CREDO_CLIENT_IP_HEADERS` / `CREDO_TRUSTED_PROXIES` for your proxy and
      check rate limits per client (DEPLOY.md → "Client IP"). Getting this wrong either rate-limits
      everyone together or lets one client spoof its address.

## Database
- [x] Provision Postgres 15+ (a pooled URL on serverless) and set `DATABASE_URL`: Neon via the
      Vercel Marketplace, connected to the project for Production and Preview (2026-11-28).
- [ ] Deploy once and confirm the build log shows `drizzle-kit migrate` applying the migrations
      (the `vercel-build` script; not on Vercel, run `npm run db:migrate` as a release step).
- [ ] Turn on backups with point-in-time recovery in the Neon console.
- [x] Set a fresh `BETTER_AUTH_SECRET` (≥ 32 random characters) in the host's secrets (Vercel,
      Production and Preview, 2026-11-28).

## Stripe (test mode first, then live)
- [ ] In test mode: create the Pro product and three prices ($19.99/month, $149.99/year,
      $299.99 one-time lifetime), set the five `STRIPE_*` variables, create the webhook endpoint
      `https://<domain>/api/billing/webhook` with the events listed in BILLING.md, and configure
      the customer portal (cancel at period end, switch monthly/yearly, update card).
- [ ] Run a full cycle with test cards: trial → monthly → renewal → cancel → lapse to Free;
      yearly; lifetime; a failed payment (`past_due` keeps Pro with a notice); a refund.
- [ ] Repeat the setup in live mode with live keys; make one real purchase and refund it.
- [ ] Check the trial with a real device: onboard as a guest, wait a day, sign up; the account's
      trial must continue from the device's onboarding day, not restart.

## Anthropic (coach and AI plans)
- [ ] Set `ANTHROPIC_API_KEY` with a workspace spend limit. Everything in the test suites used the
      deterministic fake (`CREDO_AI_FAKE`); **the real API has not been exercised by this build.**
- [ ] With the real key: ask the coach several questions (answers stream, cite the user's
      numbers, stay in scope); generate AI plans for each focus, 2–4 days, 30–90 minutes, each
      superset style and a gym with little equipment. Each must come back as "ai" or "repaired",
      not routinely as the engine fallback, and its preview must show a sensible volume table.
      Watch latency and cost per plan.

## MCP and OAuth
- [ ] On a Pro account, connect from claude.ai (custom connector at `https://<domain>/api/mcp`)
      and from Claude Code (`claude mcp add --transport http credo https://<domain>/api/mcp`);
      complete OAuth, call a read tool and a write tool, then disconnect in You → Connect Claude.
- [ ] Create a personal access token in the app and call a tool with it.
- [ ] Confirm `/.well-known/oauth-authorization-server` shows the production issuer.

## Not built (decide before launch)
- **Email verification and password reset are not built.** A user who forgets their password
  cannot recover the account (their data is still on their devices). Add an email provider and
  Better Auth's verification and reset flows, or launch knowing this.
- No transactional email of any kind (receipts come from Stripe).

## Content and legal
- [ ] Legal review of the Privacy Policy and Terms (`/privacy`, `/terms`): they were written for
      the product as built, not by a lawyer. Check data retention, deletion, the AI processor
      (Anthropic) and payments (Stripe) disclosures for your jurisdictions.
- [ ] Benchmark norm tables in `src/domain/scoring/norms.ts` are marked `estimate: true` where
      they are estimates; the app says so. The **VO₂ max table is an approximate transcription**
      of the FRIEND registry (Kaminsky et al. 2015, as in ACSM's Guidelines 10th ed.): verify every
      row against the source before quoting percentiles as exact.
- [ ] Proofread the blog for claims you are comfortable standing behind.

## CI
- [ ] Automatic checks are off until launch (owner's choice): `.github/workflows/ci.yml` runs only
      by hand, from the Actions tab. Before going live, run it once on `main`, see all three jobs
      (check + build, production smoke, end-to-end in both billing modes) go green, and put `push`
      and `pull_request` back under `on:`.

## On the day
- [ ] `GET /api/features` shows the expected `{ accounts, ai, billing }` and neither fake is set.
- [ ] Sign up on a phone, onboard, log a workout, open it on a second device (sync), share a
      workout link and open it signed out (the preview image renders), install the PWA and reload
      it offline in airplane mode.
- [ ] Alerts on 5xx from `/api/billing/webhook` and on error rates; logs collected.
