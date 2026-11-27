# Credo

Longevity fitness web app. Read `docs/PLAN.md` before changing anything: it defines scope,
architecture, domain decisions and the design system. `docs/PRD-adaptive-training-engine.md` is the
original product spec for the training engine.

## Commands

- `npm run dev` — dev server
- `npm run check` — typecheck + lint + unit tests (run before every commit)
- `npm run build` — production build
- `npm run test:e2e` — Playwright (uses the preinstalled Chromium; never run `playwright install`)

## Rules

- `src/domain` is pure TypeScript: no React, no DOM, no I/O, no `Date.now()` without an injected
  `asOf`/`now`. Every function there has unit tests next to it (`*.test.ts`).
- `src/domain/types.ts` is the data model contract. Do not change existing fields; if you must add
  one, make it optional and say so in your report.
- Store SI units (kg, m, s, cm). Convert only at the edge, through `src/domain/units.ts`.
- Derived state (1RMs, PRs, scores, recovery, trends, streaks) is computed, never stored.
- No mock or placeholder data in the product. Empty states say what to do next.
- Styling uses the design tokens (CSS variables / Tailwind theme) only. No hard-coded hex values in
  components. Both themes must work.
- Mobile first: design at 375 px, touch targets ≥ 44 px, inputs ≥ 16 px, safe-area insets.
- Accessibility: real buttons and links, labels on inputs, visible focus, reduced-motion support.
- API references: `src/domain/README.md` (engine), `src/data/README.md` (local database),
  `src/components/README.md` (design system). Shared screen hooks live in `src/lib/app-hooks.ts`
  (`useScores`, `useUnits`, `useNow`, `useToday`, `useExerciseSetting`) — use them instead of
  re-deriving.
- `legacy/` and `ios/` are read-only reference. Do not import from them.
- This Next.js version differs from older ones — see `AGENTS.md` and the docs in
  `node_modules/next/dist/docs/`.

@AGENTS.md
