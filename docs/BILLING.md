# Billing and plans

Credo has two plans. **Free** is a complete logger; **Pro** adds the programming, the scores and
the AI. Stripe Checkout sells Pro, the Stripe customer portal manages it, and Stripe webhooks are
the only thing that changes what a user has paid for.

| | Price | Stripe |
|---|---|---|
| Pro monthly | $19.99 / month | recurring price, `STRIPE_PRICE_PRO_MONTHLY` |
| Pro yearly | $149.99 / year | recurring price, `STRIPE_PRICE_PRO_YEARLY` |
| Pro lifetime | $299.99 once | one-time price, `STRIPE_PRICE_PRO_LIFETIME` |

Display prices and the "what's included" lists live in one place, `PRO_PRICING`,
`FREE_INCLUDES` and `PRO_INCLUDES` in `src/lib/entitlements.ts`, shared by the plan page and the
marketing pricing section. Keep them in step with the Stripe prices.

## Plans and features

| Free (always) | Pro (adds) — `Feature` |
|---|---|
| Logging workouts, cardio, mobility, protein | Adaptive plan generation and refresh — `adaptive_plans` |
| Exercise library and favourites | AI plan generation — `ai_plans` |
| Up to **2** saved programs (`FREE_PROGRAM_LIMIT`) | The AI coach — `coach` |
| The Strength Score | The full Credo Score — `credo_score` |
| Basic charts and history (trends up to 4 weeks) | Cardio, stability and nutrition scores and breakdowns — `pillar_scores` |
| Body metrics | Generated warm-ups — `generated_warmups` |
| Export / import, accounts and sync | Guided cardio protocols (4×4, intervals, tempo) — `guided_cardio` |
| The plain cardio timer and steady Zone 2 | Credo Ten percentiles and history — `credo_ten` |
| | Trends beyond 4 weeks — `long_trends` |
| | Unlimited programs — `unlimited_programs` |
| | Share links — `share_links` |
| | MCP access — `mcp` |

Rules the gates follow:

- **Nothing logged is ever hidden.** Gates cover derived views (a score, a percentile, a generated
  plan), never records. Benchmark results, cardio minutes, protein and every session stay visible
  on Free; exports always include everything.
- **Locked surfaces preview, they don't wall.** `ProGate` shows the real screen softened behind
  one line of value and one action; `UpgradePrompt` is an inline card or row; `ProBadge` marks a
  locked option; `LockedValue` stands in for a number.
- **Over the limit after a trial?** A user who made five programs during the trial keeps all five
  and can keep using them; they cannot add a sixth until they are under two or on Pro.
- **Billing not configured ⇒ everything unlocked, no upgrade UI.**

## Entitlement model

`src/lib/entitlements.ts` is pure and shared by server and client:

```ts
resolvePlan({ billingEnabled, subscription, lifetime, trialStartedAt, billingLaunchedAt, now }) → Entitlement
can(feature, entitlementOrPlan) → boolean
```

`Entitlement.plan` is `free | trial | pro`; `source` says why: `subscription`, `lifetime`,
`trial`, `unconfigured` (billing off) or `none`. Precedence: billing off → lifetime →
subscription (`active`, `trialing`, `past_due`) → trial → free. A `past_due` subscription keeps
Pro (Stripe is retrying) with `paymentProblem: true`. A subscription still counts for 3 days after
its period end (`RENEWAL_GRACE_MS`) so a late renewal webhook never locks a paying user out.

### Trial

- `TRIAL_DAYS = 14` (set it to `0` to turn the trial off). No card.
- Guests: the trial runs from `profile.onboardedAt` on the device.
- Accounts: the server stores `trial_started_at` the first time any route sees the user, from
  the earliest trustworthy signal it has (`trialStartFor` in `src/server/billing/entitlements.ts`):
  the device's `onboardedAt` hint sent with `GET /api/billing/status`, the `onboardedAt` of the
  profile the device synced, and when the account was created — each clamped to the past year
  and never in the future. Afterwards it can only move **earlier** (`ensureAccount` keeps the
  least value), never later. So:
  - a read path (`GET /api/coach`, AI plans, share links, MCP) that happens to be the first server
    contact cannot hand a device that onboarded weeks ago a fresh 14-day trial: it uses the
    synced profile or the sign-up time, and the next status call's hint moves the start back to
    the device's onboarding;
  - a hint can never extend a trial (a later or future `onboardedAt` changes nothing), and
    reinstalling or a new device does not restart it.
- **Billing launch** (`CREDO_BILLING_LAUNCHED_AT`, optional): while billing is off everyone has
  everything, so on the day Stripe is switched on anyone who onboarded more than 14 days earlier
  would drop to Free with no notice. With this set to the launch time, a trial counts from the
  **later** of its recorded start and the launch: existing users get the full 14 days from launch,
  including the end-of-trial notice, and people who onboard afterwards are unaffected.
  - An ISO date (`2027-01-10`, midnight UTC) or datetime (`2027-01-10T09:00-05:00`; UTC without an
    offset). An invalid value is logged by name and ignored. Unset, trials run from the recorded
    start alone.
  - It is applied in `resolvePlan`, on the server and on the client (`billingLaunchedAt` in
    `GET /api/billing/status`, cached with the rest, so it holds offline and for guests). The stored
    `trial_started_at` is never changed.
  - Set it once, together with the live Stripe variables, and leave it: a later date restarts
    everyone's trial, and removing it ends the trials it was holding open.
- Shown honestly: "Pro trial · 9 days left" on the You hub and the plan page. One calm, dismissible
  notice on Today in the last 3 days and on the day it ends (`trialNoticeDue`). It then ends quietly
  into Free. No modals.

### Server API (for routes that serve Pro features)

```ts
import { assertCan, getEntitlement } from "@/server/billing";
const user = await requireUser(request);
await assertCan(user.id, "coach");   // throws HttpError 402 { error: "payment_required", feature, message, upgradeUrl }
```

### Client API

```ts
import { useEntitlement, useCan, ProGate, UpgradePrompt, ProBadge } from "@/components/billing";
const ent = useEntitlement();   // Entitlement + { known, signedIn, mode, offline, … }
const ok = useCan("credo_score");
```

Backed by `GET /api/billing/status`, cached in `localStorage` (`credo-billing-status`) so gating
works offline and never flickers, refreshed on focus, on reconnect, on sign-in/out and after
checkout. Until anything is known everything renders unlocked.

## Storage

Migration `drizzle/0001_billing.sql`:

- `billing_accounts` — one row per user (`user_id` → `user.id`, cascade): `trial_started_at`,
  `stripe_customer_id` (unique), the deciding subscription (`subscription_id`, `subscription_status`,
  `price_id`, `interval`, `current_period_end`, `cancel_at_period_end`), `lifetime`,
  `lifetime_payment_intent_id`, the open Checkout Session (`pending_checkout_*`), `synced_at`.
  Subscription and lifetime fields are written only by `reconcileUser` after re-reading Stripe.
- `billing_events` — processed webhook event ids (idempotency).

## Routes

| Route | |
|---|---|
| `GET /api/billing/status[?onboardedAt=&refresh=1]` | Billing mode, trial length, billing launch time; for accounts the stored state. `refresh=1` re-reads Stripe first (rate limited) — the plan page's "Restore purchases". |
| `POST /api/billing/checkout { interval }` | Signed in. Creates/reuses the Stripe customer and a Checkout Session (subscription mode for `month`/`year`, payment mode for `lifetime`) → `{ url }`. Double taps get the same open session (a per-user lock and the stored session); switching interval expires it and opens a new one, each with its own Stripe idempotency key. 409 `already_subscribed` for a lifetime owner or an active renewing subscription; a cancelling subscription can only buy lifetime (resume it otherwise). State is re-read from Stripe first, so a webhook that has not arrived cannot let a second subscription through. |
| `POST /api/billing/portal` | Customer portal session → `{ url }`. |
| `POST /api/billing/webhook` | Stripe webhook (raw body, signature verified). |

Signed-out users who tap upgrade go to `/signup?next=/app/you/plan?interval=…` and come back to
the plan page with the interval kept. Account deletion (`DELETE /api/account`) cancels any live
subscription first (`cancelBillingForUser`) and refuses to delete if Stripe cannot be reached.

## Webhooks

Every event is verified (`stripe.webhooks.constructEventAsync` over the raw body), skipped if its
id is already in `billing_events`, mapped to a user through ids Credo stored itself (customer id,
lifetime payment intent — never client data or metadata alone), and then the user's state is
**re-read from Stripe** (`subscriptions.list`, the Checkout Session, the payment intent). Order
and duplicates therefore do not matter. A failure answers 500 and Stripe retries.

Subscribe the endpoint to:

```
checkout.session.completed
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
checkout.session.expired
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
customer.subscription.paused
customer.subscription.resumed
invoice.paid
invoice.payment_succeeded
invoice.payment_failed
charge.refunded
refund.created
refund.updated
charge.dispute.closed
```

A fully refunded lifetime payment (or a lost dispute) removes lifetime. Refunds of subscription
invoices are handled by Stripe's own subscription state (cancel in the dashboard if you refund).

## Stripe setup

1. **Products and prices** (Dashboard → Product catalogue): one product "Credo Pro" with three
   prices — $19.99 recurring monthly, $149.99 recurring yearly, $299.99 one-time. Copy the price
   ids into `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_PRO_LIFETIME`.
2. **Webhook endpoint** (Developers → Webhooks): `https://<your domain>/api/billing/webhook`, the
   events above, and the API version this code pins (`2026-11-18.endive`, from `stripe@23.2.0`).
   Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
3. **Customer portal** (Settings → Billing → Customer portal): allow updating payment methods,
   viewing invoices, cancelling (at the end of the billing period) and switching between the
   monthly and yearly prices. Set the default return URL to `https://<your domain>/app/you/plan`.
4. `STRIPE_SECRET_KEY` (a restricted key needs write access to Customers, Checkout Sessions,
   Billing portal sessions and Subscriptions, and read access to Payment Intents, Charges and
   Disputes).
5. Accounts must be on (`DATABASE_URL`, `BETTER_AUTH_SECRET`); run `npm run db:migrate`.
6. If people used Credo before billing was on, set `CREDO_BILLING_LAUNCHED_AT` to the moment you
   switch it on (see "Trial").

With any of the five Stripe variables missing, `features.billing` is false and — unless the fake
is on — billing is off: every feature unlocked, no upgrade UI.

## Testing

**The fake** (`src/server/billing/fake.ts`): set `CREDO_BILLING_FAKE=1` (ignored in production)
with accounts on. Checkout and the portal become plain test pages under `/api/billing/fake/*`,
and every change emits signed webhook events delivered in-process through the same
verify → process path as Stripe's (with a short delay, so the plan page's polling is exercised).
`POST /api/billing/fake/control` drives it from tests: `{ action: "trial", daysAgo }`,
`advance { days }`, `renew`, `fail`, `fix`, `cancel`, `resume`, `refund`, `state`, and
`{ action: "mode", mode: "off" | null }` to preview the unconfigured experience. The fake keeps
its state in memory: restarting the dev server forgets purchases (the next refresh reads them as
gone).

```bash
npx vitest run src/lib/entitlements.test.ts src/server/billing   # unit + Postgres integration
PORT=3209 npm run test:e2e -- e2e/billing.spec.ts                # needs CREDO_BILLING_FAKE=1 in .env.local
```

The e2e spec flips the server to "billing off" for its last test. Every spec states the plan it
assumes (`seed(page, { plan: "trial" | "free" })`, see `e2e/README.md`), so the whole suite
passes with billing off and with the fake on.

**Stripe test mode**: use test keys and test prices, then forward webhooks with the Stripe CLI:

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook   # prints the whsec_… to use
stripe trigger checkout.session.completed
```

Pay with `4242 4242 4242 4242`; `4000 0000 0000 0341` attaches but fails renewals (payment
problem state). Test clocks advance renewals and cancellations. What the unit tests cover without
keys: events built as Stripe sends them and signed with `stripe.webhooks.generateTestHeaderString`,
verified by the SDK, then processed against Postgres with an SDK client whose API calls read from
an in-memory account (`stripe-fixtures.ts`).
