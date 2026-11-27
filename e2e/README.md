# End-to-end tests

Playwright at a phone viewport (390×844). `npm run test:e2e` starts the dev server on `PORT`
(default 3100) or reuses a running one.

- Start from a known state: `await page.goto("/app/dev/seed")` replaces local data with the demo
  user (eight weeks of history) and lands on Today. For a brand-new visitor, use a fresh context.
- One spec file per area (`today.spec.ts`, `train.spec.ts`, …). Prefer role and label selectors.
