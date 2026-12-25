# End-to-end tests

Playwright at a phone viewport (390×844), default worker count, one dev server:

```bash
PORT=3211 npm run test:e2e          # starts `next dev -p 3211`, or reuses one already running there
```

Billing modes (as CI runs them):

```bash
CREDO_BILLING_FAKE=0 PORT=3211 npx playwright test $(ls e2e/*.spec.ts | grep -v billing.spec.ts)
CREDO_BILLING_FAKE=1 PORT=3212 npx playwright test e2e/billing.spec.ts   # or the whole suite
```

The variable must reach the dev server (start it with the same environment, or let Playwright
start it); `.env.local` values are overridden by the shell. `a11y.spec.ts` runs axe-core over the
main routes in both themes.

`e2e/global-setup.ts` requests every route once before the workers start, so `next dev`'s
first-hit compiles never eat a test's timeout. Nothing in a spec sleeps; wait on the UI.

## Writing a spec

Import from `./fixtures`, not `@playwright/test`:

```ts
import { expect, seed, signUp, onboard, readLocal, test } from "./fixtures";

test("…", async ({ page }) => {
  await seed(page, { plan: "trial", next: "/app/protein" });   // demo user, 8 weeks of history
});
```

- **Every test starts from its own state**: its own browser context plus `seed()` (the demo
  user) or a blank device (`page.goto("/app")` → `onboard(page)` through the real screens). No
  spec depends on another; files run in parallel.
- **Every spec states its plan.** `seed(page, { plan })`: `trial` = Pro trial in its first days
  (every feature open), `free` = the trial ended weeks ago. With billing off
  (no Stripe keys, no `CREDO_BILLING_FAKE`) the plan changes nothing; with the fake on, it decides
  what is gated. Free-only assertions live in `billing.spec.ts` (skipped when billing is off).
- **Dates**: the demo history ends now, so which session is next, and its loads, follow the
  weekday. A spec that names one sets the day: `test.use({ today: "2026-11-30T10:00:00" })` starts
  the browser's clock there (it keeps ticking; the server's does not change, so not for accounts).
- **Accounts**: `signUp(page, "prefix")` creates a unique account through the form. Each test is
  its own client (a unique `X-Forwarded-For` from the fixture), so the 10-sign-ups-per-10-minutes
  limit applies per test and the suite can run back to back.
- **OAuth**: `oauthConsentUrl(page)` registers a public client and returns a PKCE consent URL;
  route `OAUTH_REDIRECT` in the spec to read the code or error the screen sends back.
- **Use the UI** to set things up (units, profiles, presets…). `readLocal()` is for read-only
  checks of IndexedDB.
- Prefer role and label selectors. One spec file per area; cross-area journeys go in
  `journeys.spec.ts`.

## Manual checks

- **Offline reload** (needs the service worker, production only): `npm run build`, then
  `PORT=3211 npm start`; open `/app` once, switch DevTools → Network to Offline, reload. Today
  renders from the cached shell and local data; logging still works.
