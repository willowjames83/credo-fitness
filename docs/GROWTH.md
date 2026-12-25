# Usage counts

How we see whether people find Credo, start training and stay, without following anyone. The
privacy page ("How we count usage") promises what this document describes; change them together.

**What is stored.** One table, `growth_counters`: a UTC day, an event, a source, a landing page and a
count. Each event adds one to a total. There is no cookie, user id, device id, IP address or training
content, no row per visit, and no way to connect two events to the same person.

**What stays in the browser.** `localStorage["credo-growth"]` holds the first visit's source and
landing page and the names of the events already sent.

## Events

### From the browser

`countOnce(event)` in `src/lib/growth.ts` sends each event **at most once per browser, ever**. So
these are numbers of browsers, not visits: one person with a phone and a laptop is two, and clearing
site data starts again.

| Event | Counted when |
|---|---|
| `landing_viewed` | A public page (home, blog, fitness test, privacy, terms) was opened |
| `tool_started` | The first answer was entered in the public fitness test |
| `tool_completed` | The fitness test showed its first percentile |
| `app_opened` | Any page under `/app` was opened |
| `onboarding_started` | The first setup question was shown (past the welcome screen) |
| `onboarding_completed` | The finished setup was saved |
| `first_workout_completed` | The first workout on the device was finished |
| `account_prompt_shown` | The offer of an account appeared after a workout |
| `account_prompt_accepted` | It was tapped (the form may still be abandoned) |
| `plan_viewed` | The plan page was opened while billing is on |
| `checkout_started` | Stripe Checkout was ready and the browser was sent to it |
| `share_card_shared` | A share card was shared |

Not counted: browsers that send Do Not Track or Global Privacy Control, browsers without
`localStorage`, crawlers (by user agent), and anything while offline (the next occurrence counts).
Real numbers are therefore somewhat higher. Totals can also be inflated on purpose by a script; the
endpoint allows 120 events per address per 10 minutes.

### From the server

`recordServerEvent(event)` in `src/server/growth/counters.ts`. It never throws; call it after the
main path's transaction has committed. The server does not know where someone came from, so `source`
and `landing` are both `server`.

| Event | Counted when |
|---|---|
| `account_created` | An account was created |
| `subscription_started_month`, `subscription_started_year` | A subscription became paid: a first one, or a new one after an earlier one ended |
| `lifetime_purchased` | A lifetime purchase was paid |
| `subscription_canceled` | A subscription stopped renewing: set to end with its period, ended at once, or its account was deleted. Not counted again when the period runs out |
| `refund` | A lifetime purchase was refunded or its dispute lost. Refunds of subscription payments are not counted; see Stripe |

Billing events come from the change in a user's stored state inside `reconcileUser`
(`billing-transitions.ts`), not from webhook types, so replayed and repeated webhooks count nothing.
A crash between saving the state and counting loses that one count. Stripe has the exact figures.

## Source and landing

Both describe the browser's **first** visit and go with all of its events, so `checkout_started` from
`reddit` means browsers that first arrived from Reddit.

- **source**: `utm_source` if the first link had one, else the referring site: `direct` (neither),
  `google`, `bing`, `reddit`, `youtube`, `x`, `instagram`, `tiktok`, `substack`, `hackernews`,
  `producthunt`, `claude`, `chatgpt`, `podcast`, `newsletter`, `partner`, `email`, `referral` (a site
  not in this list) or `other` (an unknown `utm_source`).
- **landing**: `home`, `blog` (the index), a post's slug, `fitness-test`, `share`, `app` or `other`.

Tag every link you place: `https://<domain>/?utm_source=newsletter`. Apps often send no referrer, so
untagged links from them count as `direct`. A new name needs an entry in `GROWTH_SOURCES` (and this
list); until then it counts as `other`.

## The summary

```bash
curl -H "Authorization: Bearer $CREDO_GROWTH_TOKEN" "https://<domain>/api/growth/summary?days=28"
```

`days` (1–366, default 28) sets how many days of `counters` come back; the other totals ignore it.
Days and weeks are UTC and weeks start on Monday. Without `CREDO_GROWTH_TOKEN` (≥ 32 characters) the
route answers 404; with a wrong token, 401.

| Field | Meaning |
|---|---|
| `counters` | `{ day, event, source, landing, count }`, one per total |
| `accounts.total`, `accounts.newPerWeek` | Accounts that exist now, and those created in each of the last 16 weeks. Deleted accounts disappear from both |
| `accounts.trainedLast7Days`, `trainedLast28Days` | Accounts with a finished, synced workout in that time. People without an account are not in any account figure |
| `retention[]` | Per sign-up week: `size`, and `retained[n]` for n = 1, 2, 4, 8 — accounts that finished a workout in the nth week after their own sign-up (week 1 is days 7–13). `null` means fewer than 5 people; a missing `n` is not over yet |
| `billing.trialsActive` | Accounts on the free trial now. Trials without an account are not visible to the server |
| `billing.paying` | Subscriptions that grant Pro now, by interval, including those set to end and those with a late payment |
| `billing.estimatedMrrCents` | Those at list price, a yearly plan as a twelfth. No discounts, taxes or fees |
| `billing.lifetimeOwners` | Lifetime purchases, which are not in the estimate |
| `billing.canceledLast28Days` | The sum of `subscription_canceled` over 28 days |

**Reading the funnel.** For one source or landing, add up each event over the same period and compare
neighbours: `landing_viewed` → `app_opened` → `onboarding_started` → `onboarding_completed` →
`first_workout_completed`, then `plan_viewed` → `checkout_started`. These are ratios of totals, not
one group followed through: someone may land in one week and train in the next, so use four weeks or
more and ignore ratios of small numbers. `app_opened` can exceed `landing_viewed` where people open
the app directly. For whether people stay, use `retention`.

## Weekly snapshots

`.github/workflows/growth-metrics.yml` runs on Mondays at 10:00 UTC (and by hand) and saves the
summary as `metrics/YYYY-MM-DD.json` on the branch `growth-data`, which holds nothing else. It needs
the repository secret `CREDO_GROWTH_TOKEN` and the variable `CREDO_SITE_URL` (the https origin,
without a redirect). It does nothing in a public repository, but a branch saved earlier becomes
public with the repository: delete `growth-data` first.

## Adding an event

Add the name to `GROWTH_EVENTS` (browser) or `ServerEvent` (server), one line at the call site, a row
above, and the step to the privacy page if it is a new kind. Names only: never put anything a person
typed or logged in an event.
