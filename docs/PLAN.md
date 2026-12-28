# Credo — rebuild plan and build record

Credo is a longevity fitness app: four pillars (strength, stability, cardio, nutrition) and one
composite Credo Score. This document was the plan for rebuilding it from scratch as a mobile-first
web app and the brief every build agent worked from. **The build is complete; this is now the
record of what was built and why.** Where the shipped product differs from the original plan,
the text below says what shipped. What a human must still configure and verify before going live
is in `docs/LAUNCH.md`; the strength engine's full design is in `docs/PROGRAMMING.md`.

## 1. Why a rebuild

The review of the existing code found a strong concept and no working product behind it.

| Area | State before the rebuild |
|---|---|
| Web `/app` | Static mock screens inside a fake 393×852 iPhone frame. No persistence, no API calls, weights and reps not editable, timers are hard-coded strings. |
| Backend | A separate Next 14 API the web app never calls. Unpatched for CVE-2025-29927, no rate limiting, non-transactional sync that overwrites 1RMs with lower values. |
| iOS | The most complete piece, but half unwired: two program systems that do not talk to each other, 5 of the 10 Credo Ten benchmarks cannot be logged, HealthKit feeds no score, share cards are never shown, the coach cannot run (no way to enter a key, and the key would sit on the device). |
| Scoring | Three diverging copies. Pillar weights are 35/35/15/15 on iOS and 30/30/20/20 on web and in the PRD. |
| PRD engine | The adaptive training engine in `docs/PRD-adaptive-training-engine.md` was never built. |
| Tests | None, anywhere. |

The old web app, backend and MCP server were kept in `legacy/` as porting reference during the
build and deleted at the end of it. `ios/` (the old native app) is left untouched.

## 2. What we are building

One Next.js app that is the marketing site, the blog and the product. The product is a
local-first, installable PWA: it works offline in a gym, every tap is instant, and an account adds
sync across devices. No feature runs on mock data.

### Principles

1. **One engine.** All logic lives once, in `src/domain`, as pure TypeScript with tests.
2. **Derived, never stored.** 1RMs, PRs, recovery, scores, trends, streaks and insights are pure
   functions of the logged records and an `asOf` time. History can always be recomputed; there
   are no snapshots to drift and no mock history to fake.
3. **Local-first.** IndexedDB is the source of truth for the UI. The server is a sync target.
4. **Honest empty states.** A score with no data shows "—" and tells the user what to log to
   earn it. Never a placeholder number.
5. **Thumb-first.** Designed at 375 px for one-handed use between sets, then scaled up.

### Feature scope (v1, as shipped)

**Onboarding** — about a minute, one question per screen, usable without an account:
- *Welcome*: the four pillar arcs draw in around "One score" with the pillar names (illustrative,
  never a number), the headline, Get started, and "I already have an account" (sign-in pulls the
  account's data and skips onboarding when it has a profile).
- *Name*, then *about you* (age, weight with the lb/kg switch defaulted from the locale, which
  standards to compare against). Forms keep the phone's keyboard up from name to age, Enter moves
  field to field, and the one bottom button stays above the keyboard. Validation is one kind line
  after Continue; nothing optional blocks.
- *What to track* (after the goal): the eight categories as checkboxes, the four pillars ticked;
  ticked extras come on at medium, unticked pillars go off (`trackingPatch`).
- *Experience*, *goal*, *rep range* (4–6, 7–12 or 8–15, the goal's default marked "For your
  goal"; it follows a later goal change only while it is still that default), *equipment*:
  single-choice steps; the tap is the answer and moves on.
  Back returns with the choice made and a Continue. "Choose exact equipment" opens the full list
  (the first gym profile). *Time* (days per week, minutes) has Continue. *Known lifts* (optional,
  only after some training) has one button: Skip, or Continue once something is typed.
- *Your first week*: the answers it was built from on one line (goal · days · minutes · where),
  each opening a sheet that rebuilds the plan underneath; "How you lift" (split, emphasis, rep
  range, supersets; the engine defaults them from the goal) as the row heading the week's
  sessions; Start training. "See the full plan" (days, volume table and balance checks) and "pick
  a program from the library" are quiet actions.
- One progress bar whose length never changes (known lifts count whether asked or not).
  Direction-aware 200 ms slides between steps (none under reduced motion); each step's heading
  takes focus. The step is in the URL and answers in local storage: a reload resumes in place,
  the browser's Back goes one step back, and a link past unanswered steps starts at the first gap.

**Today** — Credo Score ring and a cell per category that counts (each with its week-over-week
delta; more than four split over two full rows) with the weakest pillar flagged and one nudge;
today's session with a single Start action (its photo opens the workout on Train); *Your
workouts*, the strength sessions around it side by side as photos (`WeekStrip`, shared with
Train): this week's done ones open their session, the coming ones, this week and next, open the
workout in full at `/app/train/workout?day=` (every exercise with its loads, and Start). It opens
on the first coming one, leaves out the session that already has the card above it, and holds the
one count of the week ("2 of 3 this week") and the training streak (`weekSessionsPlan`,
`upcomingSessions`); a check-in chip per daily category that is on (two taps to log,
one for Journal); under it, one row for
the last strength session (the records it set, or its size; opens the session) and one for what
goes up next time — the last session's steps in its summary's own words ("3 lifts go up · Bench
Press +5 → 160 lb", or a stalled lift; a sheet with one row per lift in the same wording, a record
marked on its row); this week's Zone 2 minutes and today's protein with one-tap adds, each only
while its category counts (no card when neither does). A brand-new user sees only the greeting,
the unscored ring, one line and the first session. Muscle recovery lives on Train.

**Train · Strength**
- The hub is the next session in full with Start, then *Your workouts* (as on Today). A photo
  opens the movement it shows (photo, demo), and Back returns to the workout.
- One program system: library programs, adaptive plans from the rule engine, AI-generated plans
  and custom plans are all the same `Program` type, and the active one drives Today.
- The lifter chooses how they train, in onboarding and any time in "Build my plan":
  - days per week: 2, 3 or 4;
  - split: full body, upper/lower, push/pull, push/pull/legs, or let Credo choose;
  - emphasis: strength, hypertrophy or balanced;
  - preferred rep range: 4–6, 7–12 or 8–15 (accessories sit one band higher);
  - superset style: none, some, or mostly supersets (the session is built as A1/A2, B1/B2 pairs).
- **HYROX** is a goal like the others (onboarding, Build my plan, the coach): the split's place is
  taken by the kinds of session (strength and metcons, strength only, metcons only) and the run
  between rounds (1 km, 500 m, none). A **metcon** is rounds of two or three race stations with a run
  first, no rest inside a round; a strength day ends with two stations. Kit the gym lacks gets the
  closest exercise. "Full gym + race kit" is a gym preset for this goal, and "Race Strength &
  Metcon, 3 days" a library program (the race's name stays out of program names: it is a
  trademark). Anyone can do a one-off Metcon from Change session (PROGRAMMING.md §3.9).
- Block length: six training weeks, then a deload week (about half the sets, ~90% loads, easy
  effort), then the cycle repeats. A deload can come early if performance or readiness drops.
  The deload is cut when it is not needed: a light week (logged sets at or below 60% of the
  plan) resets the six-week count, and a deload is skipped when the three weeks before it came
  in under 70% of planned volume. The app says why whenever it moves or skips one.
- Effort standard: working sets are trained to 1–2 reps in reserve, every week. Never to failure
  by design. Only warm-ups, the primer, power work, carries, first exposures, the first week back
  from a layoff, run-down days (one more rep in reserve) and deload weeks are easier.
- Readiness: an optional one-tap check-in before a session. "Run down" adds a rep in reserve and
  trims the session — one set off exercises with three or more sets, accessories first, never more
  than ~25% of the session's working sets. Three run-down sessions in a row bring the deload
  forward. "Great" never adds load.
- Layoffs: after 10, 21 and 43 days away the first week back starts lighter (with one set fewer
  and 2–3 in reserve) and the longest gaps restart the six-week block.
- Volume is a first-class number. The plan shows weekly hard sets per muscle against the target
  band; the Train hub shows this week's sets per muscle, planned versus logged; Progress has a
  Volume page that leads with pounds lifted (load × reps over this week by day, the last month by workout, 3 months
  by week or a year by month, `liftedOver`, each with its change from the same span just before,
  cut at the same point; the Progress row shows this week's total), then
  weekly sets per muscle
  and sets per movement pattern; each session summary shows what it added. The full programming design is in
  `docs/PROGRAMMING.md`.
- Session generation (`docs/PROGRAMMING.md`): exercise selection by equipment, difficulty, role
  and favourites; per-set targets from each exercise's progression mode (linear, double, top set
  with back-offs, reps then harder, time/distance) and history (RIR-aware Epley e1RM); warm-up
  ramps scaled to load and bodyweight for the first compound of each body region; supersets per
  the lifter's style; accessory rotation (never main lifts) on the chosen variety; stall
  responses and bodyweight ladders; deloads, layoffs and readiness applied. Every plan — engine,
  library, custom or AI — is checked by one audit (`auditProgram`) against the lifter's goal.
  Sessions read like a coach wrote them: an exercise cap by length, few two-set fragments, no
  near-identical exercises, rotations only into real alternatives (PROGRAMMING.md §3.3a).
- The hub lists today's session with one prescription line per exercise ("4 × 10–12 · 110 lb":
  sets × today's targets · load — the same line in the preview and the Change session sheet).
  Two quiet actions under Start: Preview & edit, and **Change session** — one sheet for the
  session you actually have: a plan day or a one-off focus (Auto from this week's volume and
  recovery, full body, upper, lower, push, pull, metcon), the minutes (plan days trimmed by role
  priority, main lifts kept) and where (gym profiles, dumbbells only, bodyweight). One-offs use
  every engine rule, count toward weekly volume and leave the next planned day in place; the sheet
  offers only the lengths a one-off can fill (`oneOffLengths`, within 10 minutes).
  Empty workout lives in that sheet, and so does **Log a past workout**: the same choices, built
  and dated as of an earlier date and start (`docs/PROGRAMMING.md` §3.7b–c).
- Logger as pages, one exercise each (the rail lists the rest; there is no "Up next" list under
  it): a page slides in from the side it comes from, so a superset flips between partners after
  each set, and a touch swipe turns to the next or previous exercise
  (`workout/use-exercise-pages.ts`). Each page has a History button: the exercise's full history
  (trend, best sets, last sessions, records) in a sheet, the same view as its page, without
  leaving the workout (`workout/exercise-history-sheet.tsx`). A metcon's pages say the round
  ("Metcon · round 2 of 4"); completing a movement goes straight to the next, and the rest timer
  runs only after the round.
  The workout name in the header (and Workout overview in the menu) opens the whole workout at
  a glance: time, weight lifted and sets so far, then every exercise as done (sets, best set,
  pounds), part done ("2/3 logged") or its plan; a row opens its page; Add and Finish sit there
  too (`workout/workout-overview-sheet.tsx`).
- Logger: the exercise header states the prescription in the hub's words (`prescriptionLine`,
  then effort and rest); position is on the exercise rail. Large weight/reps steppers,
  previous-session values inline, tap to complete a set (one tap per set that went to plan; rests
  run on their own and the next Complete restarts them), auto rest timer with haptics and sound —
  a compact countdown in the top bar with a thin line that empties (tap: −15 / +15 / Skip and its
  settings; "Go" at the end), so the bottom holds only the primary action and the set being
  edited and the next set stay in view, add/remove/reorder sets and exercises, swap for
  a same-pattern alternative, skip, notes, per-exercise RIR, plate calculator, timed and carry
  sets (stopping the hold timer logs the time and checks the set off), live autoregulation hints,
  screen wake lock, resume after reload. A set row says only what the row does not: last time's
  set (what to beat), the target once the entered value is off it, an effort that differs from the
  exercise's, and a mark when the set beats last time or is a record (counted like the records
  list). A changed load carries to later sets that had the same load; reps never overwrite a
  later set's own target. The readiness check-in is one compact row; "how did it feel?" follows
  only hard rep-based work. For a lift whose weight Credo is still finding (new, never rated, or
  last rated too easy) a set asks "How many more could you have done?" instead and the sets to come
  are corrected on the spot, undoable (PROGRAMMING.md §3.6a). A question sits right above the next
  set and is kept in view until answered or skipped. Saves never turn a finished or discarded workout back into an active
  one: a second tab adopts the other's edits and closes when the workout is finished there.
- Finish confirms; its quiet "Change date" (date, start, length — the estimate by default) files
  the session and every set in that window. A session started after the fact shows its date in
  the top bar, times no rests and asks "When was it?" at Finish.
- Summary (one screen, detail on tap): a one-line verdict (targets hit, records, volume against
  the last time this day was done; a session cut short leads with "1 of 9 exercises" and is not
  compared on volume), records with share (the session's own page shows the same list), "Goes up
  next time" from the engine's next prescription (`nextChangeFor`, the same as Today and the
  exercise page; main lifts and load increases first), then rows for exercises (best set,
  targets, beat last time), this week's hard sets against the plan in words ("45 of 60 hard sets",
  "80 hard sets, 20 over plan"; what the session added per
  muscle on tap), scores, and the next session with its block week (`deloadStatus`, the same as
  the hub). Done is the one primary action; share and Back to Train are quiet.
- Exercise library (≥220 exercises), built to be browsed with a thumb:
  - Favourites: a heart on every exercise row, on the detail page, in the logger and in the swap
    sheet — one tap, no confirmation. Browsing leads with Favourites and Recent, then A–Z under
    sticky letter headers; muscle, equipment and movement filters live in Filters.
  - Favourites drive recommendations. Wherever Credo picks an exercise (plan generation, weekly
    rotation, swap suggestions, AI plans), an eligible favourite wins the slot over any
    non-favourite; the only limits are equipment, the slot's movement pattern, muscles and role,
    and not repeating the same exercise within a session. The role matters: a heavy strength lift
    is never placed in the power slot (power work is explosive, submaximal and low-fatigue), and
    a power movement never fills a strength slot. Plans show why ("Because it's a favourite").
  - "Don't recommend": the opposite switch. Avoided exercises are never chosen automatically.
  - Finding things: instant search across names and aliases, filter chips for muscle, equipment
    and movement pattern, an "At my gym" toggle, browse by muscle group, and sorting by
    most used and recently used.
  - Detail page: with history, it leads with the lifter's own numbers — current estimated 1RM
    (or reps, hold, carry) and its 12-week change, best, a chart with a 3 mo / 1 yr / All switch
    (deload sessions as open dots), best sets by rep count, the last sessions with every set
    (each opens it; "All N sessions" opens History for that lift) and records; then next time and
    "Add to today's session", the facts, body map, cues, mistakes, note and similar exercises.
  - Custom exercises, created in one sheet and treated like any other.
- Programs: library, custom builder, gym profiles.

**Train · Cardio** — as simple as logging gets: Zone 2 minutes this week against the target,
then three buttons, Zone 2, HIIT (the `intervals` protocol) and Other (`free`); each asks only how
long (15–60 min picks or a number) and today or yesterday, and saves with no activity (titled
"Zone 2", "HIIT", "Other cardio"). "More details" opens the full form prefilled (activity,
distance, heart rate, power, date). One row opens the guided timers (Zone 2, Norwegian 4×4, HIIT,
tempo, free); heart-rate zones (with the week's time in zones) from age or measured max; VO₂ max
entry and estimate with age/sex norms; history. The Cardio score lives on Progress.

**Train · Stability** — warm-up generated from today's session; McGill Big 3; mobility, stretch
and balance routines with a guided player; a yoga or Pilates class logged in two taps, counting as
one session (Pilates is stored as `mobility` with its name, so the data model is unchanged);
balance and grip tests; session history.

**Protein** — nutrition is one number: daily protein. No food diary, no calories, no macros.
One-tap quick adds (10–50 g), a custom amount, saved presets ("Morning shake · 30 g"), a lookup of
how much protein common foods contain, a daily target from bodyweight and goal (or set manually),
today's ring, a 7-day view and streak.

**Progress** — score trends (4/8/12 weeks/all) recomputed from history; Lifts: three lifts
(the plan's main lifts first, heavy est. 1RM lifts before dumbbell or bodyweight ones, one per
movement, a small slip last), each in its own measure (est. 1RM for loaded compound lifts, load
for power work, best set for accessories) with a sparkline of its level and its change "since" a
date, opening the exercise's history, and "All lifts" (`/app/progress/lifts`: the plan's main
lifts, the rest under "Other lifts"). A lift's headline is its level (best of its last three
non-deload sessions), the number its chart ends on (PROGRAMMING.md §3.4); pillar
breakdowns that explain each score; the Strength Score as a wheel that shows what it means
(`charts/strength-wheel.tsx`, 2026-12-27): one wedge per movement, its angle the movement's weight
and its length the percentile, push mirrored by pull and upper body over lower, a dashed line at
the typical result for the lifter's age, and consistency as the ring around the number; under it one
sentence ("Stronger than about 57 in 100 men your age"), the two parts that make the score (lifts
80%, consistency 20%), and on tap the same sentence for a movement; its trend and all results are
one tap down;
the Credo Ten with all ten benchmarks loggable and scored; History with all-time totals,
sessions by week, the records list (e1RM records for loaded compound lifts; rep records and
heaviest-yet loads for power and accessory work)
and a "By lift" filter (`?exercise=`); a 16-week consistency grid that opens History; body
weight and health metrics. (The this-week-vs-last-week table was removed: its raw numbers
misled across deload weeks, and each of its facts has a home elsewhere.)

**Coach** — streaming chat with Claude, grounded in the user's real data (profile, scores, 1RMs,
recent sessions, cardio, protein, insights, this week's volume and block position). Server-side
key, rate limited. Reachable from Today, a score, an exercise and a stalled lift. On a server
without a coach (`useFeatures().ai` false) none of those entries show; a direct link still explains
itself. The coach also designs plans
("Generate with AI"): the model's answer is converted, audited with the same rules as engine
plans, repaired once, and falls back to the engine when it still fails; the preview is the same
as "Build my plan" (days, weekly volume table, balance checks).

**You** — profile, units (lb/kg, mi/km), theme, gym profiles, targets, account and sync status,
export (JSON and CSV), import, delete all data. *What counts* (`/app/you/score`): a switch and
Low / Medium / High per category with each one's share of the total, and each category's goal
(protein and Zone 2 link to Targets, where their suggestions live); the last category on cannot be
switched off.

**Sharing** — share cards (PR, workout summary, Credo Score) rendered to PNG and sent through the
Web Share API; public links `/s/[code]` for a workout summary or a program, with "Use this
program".

**Marketing and blog** — landing page keeping the existing positioning and copy; all 100 blog
posts preserved with their URLs, metadata and JSON-LD; calls to action lead into the web app.

**PWA** — manifest, icons, offline app shell, install prompt, wake lock, rest-timer notification.

**Plans and payments** — Free and Pro, with the existing pricing: Pro at $19.99/month,
$149.99/year or $299.99 lifetime. Stripe Checkout for purchase, the Stripe customer portal for
managing or cancelling, webhooks as the source of truth for entitlements. Free keeps logging, two
programs, the Strength Score, basic charts and protein tracking. Pro adds adaptive and AI
programming, the full Credo Score and all pillar scores, generated warm-ups, guided cardio
protocols, the Credo Ten, advanced analytics, the coach, unlimited programs and MCP access. Gating
is one `can(feature)` check backed by a single entitlement table; locked surfaces show what Pro
adds and never hide the user's own logged data. Without Stripe keys the app runs with every
feature unlocked (development and self-hosting). A 14-day Pro trial, no card, starts at the
device's onboarding (accounts: the earliest trustworthy signal; it can never restart or be
extended — `docs/BILLING.md`).

**MCP server** — a remote MCP endpoint (`/api/mcp`, Streamable HTTP) so a user can connect Claude
to their own Credo data. Authenticated per user (OAuth where the client supports it, personal
access tokens created in You → Connections otherwise) and scoped to that user only. Tools cover
what the old stdio server offered, on the new data model: read profile, scores, workout history,
1RMs and PRs, cardio, protein and the active program; search exercises; log a workout, a cardio
session, protein and a benchmark; update the program. Writes go through the same
validation and sync path as the app. Pro feature.

### Out of scope for v1 (and why)

| Item | Reason |
|---|---|
| Apple Health / Watch live sync | Not reachable from a browser. Health metrics are entered manually; an Apple Health export import is the follow-up. |
| Strava and Peloton | Need API credentials and app review. The data model already has `source: "import"`. |
| Hosted exercise videos | PRD decision 5: text cues first. Exercises link out to a demo where one exists. |
| Server push notifications | Local notifications cover the rest timer. |

## 3. Architecture

```
src/
  app/                 Next.js App Router
    (marketing)/       landing, blog, legal            server components, static
    (auth)/            login, signup
    app/               the product (client-heavy)      /app, /app/train, /app/fuel, …
    s/[code]/          public share pages
    api/               auth, sync, coach, programs/generate, share, billing, mcp
  domain/              pure TypeScript, no React, no DOM, no I/O — fully unit tested
    types.ts           THE data model contract (already written; change only with a note)
    units.ts           SI ⇄ display conversion, rounding to plates
    catalog/           exercises, mobility drills, protein sources, benchmarks, program library
    scoring/           strength standards, the four pillar scores, composite, tiers
    engine/            e1RM, weights, session generator, progression, rotation, recovery,
                       autoregulation, insights, PRs
    cardio/            zones, VO₂ max estimate and norms, protocols
    nutrition/         protein target
    stability/         warm-up generator, routines
    selectors/         cross-cutting derived views (history, streaks, trends)
  data/                Dexie database, repositories, live-query hooks, seed, export/import, sync client
  server/              Drizzle schema, auth, sync handler, AI prompts (server only)
  components/
    ui/                design-system primitives
    …                  feature components
  content/blog/        the 100 posts
e2e/                   Playwright
```

**Stack.** Next.js 16 (App Router, Turbopack, `cacheComponents`), React 19, TypeScript strict,
Tailwind CSS 4. Dexie for IndexedDB with `useLiveQuery`. Zustand only for ephemeral UI state.
Zod at every boundary. Base UI primitives and Vaul bottom sheets. Motion for animation. Lucide
icons. Self-hosted fonts via Fontsource (no build-time network). Drizzle + Postgres on the server.
Better Auth for email/password sessions. Anthropic SDK for the coach and plan generation.
Vitest for units, Playwright for end-to-end on a phone viewport.

**Data and sync.** Every record carries `id`, `createdAt`, `updatedAt`, `deletedAt`. The client
keeps a dirty flag per record. Sync is push-then-pull over one endpoint: the client sends changed
records; the server validates each against its Zod schema, applies last-write-wins by
`updatedAt` inside a transaction, stamps a monotonically increasing sequence number, and returns
everything after the client's cursor. The server stores records in one `sync_records` table
(`user_id, collection, id, data jsonb, updated_at, deleted_at, seq`). Guest data is adopted by the
account on first sign-in.

**Runs with zero configuration.** With no environment variables the app works fully in local
mode. `DATABASE_URL` + `BETTER_AUTH_SECRET` enable accounts and sync. `ANTHROPIC_API_KEY` enables
the coach and AI plans; without it those surfaces explain that they are unavailable and the
rule-based plan generator still works. `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and the three
price ids enable billing; without them every feature is unlocked.

**Units.** Stored in SI. Displayed in the user's units and rounded to real plates
(nearest 5 lb / 2.5 kg for barbells, per-exercise increments otherwise).

## 4. Domain decisions

These settle the places where the old copies disagreed or were unfinished.

- **Composite weights**: by default strength 35%, cardio 35%, stability 15%, nutrition 15% (the
  most recent decision, commit `b7522e0`). Categories with no data are excluded and the rest
  re-normalised.
- **A personal score** (2026-11-28): each person chooses what counts. Every category is off, or
  low, medium or high importance (weights 15/25/35, normalised over what is on;
  `Preferences.scoring`, `scoring/personal.ts`). The defaults are the four pillars at high, high,
  low, low (exactly 35/35/15/15) with the extras off, so a score only changes when its owner
  changes what counts. An off category leaves the score, the ring and Today; its page and its
  data stay. With nutrition off the Protein tab goes too (`destinationsFor` in `app/nav.ts`), and
  What counts links to the log.
- **Daily check-in categories** (`scoring/daily.ts`), each one number a day stored as a body
  metric and scored over the last 7 days (ending today once today is logged, else yesterday):
  *Sleep* (hours, each night against 7–9, and an optional rating of how it felt, poor 25, fair 60,
  good 85, great 100: duration 45% + quality 25% + logging 30%; with no night rated, duration 70% +
  logging 30%), *Mind* (days with a
  meditation, in minutes, or a one-tap journal mark, against 5 days a week), *Steps* (average of
  logged days against 8,000, 70% + logging 30%) and *Alcohol* (the logged days' rate as a week's
  drinks against a limit of 7: 100 for none, 70 at the limit, 0 at twice it; a dry day is logged
  as 0; 70% + logging 30%). The targets are preferences. Journaling is a mark, not text: nothing
  written is stored.
- **A goal per category** (`scoring/goals.ts`, 2026-11-28): what success looks like, set by the
  person. Strength: sessions a week (default the plan's days; `strengthDaysTarget`). Cardio: Zone 2
  minutes a week. Stability: mobility sessions a week (`stabilitySessionsTarget`, default 3; the
  score's mobility component uses it). Nutrition: protein a day. Sleep: hours a night
  (`sleepTargetH`, default 7; a night scores 100 from the goal up to 9 h). Mind: days a week
  (7 reads "Every day"). Steps: a day. Alcohol: a weekly limit. `categoryGoal` gives each one's
  wording and standing this week or today; every category page shows it with a bar.
- **Strength Score = 80% level + 20% consistency** (owner's decision, 2026-11-28). Level is the
  eight movements as before (and is still what `percentile` reports). Consistency is finished
  strength sessions in the last four weeks against the sessions-a-week goal, 100 when met,
  pro-rated for someone who started within those four weeks; with no session logged the score is
  the level alone (`strengthConsistency`).
- **Tier labels**: as in the previous web app's `SCORE_TIERS` (now `src/domain/scoring/tiers.ts`).
- **Strength Score** (the level; see consistency below): 8 subscores at 15/15/15/15/10/10/10/10. Standards tables ported verbatim
  from `ios/Credo/Credo/Scoring/StrengthStandards.swift` (ratios of 1RM to bodyweight by sex and
  age bracket). Fixes: Upper Pull counts bodyweight pull-ups; Core uses plank or hanging knee
  raise; Grip uses dead hang; Carry uses farmer carry; Endurance uses push-ups and pull-ups.
  Best result in the last 90 days.
- **Cardio Score**: Zone 2 minutes vs target 40%, frequency 20%, 4-week consistency 20%, VO₂ max
  percentile 20% (re-normalised over the first three when VO₂ max is unknown). `scoreFromTarget`
  as in `CardioScoreCalculator.swift`.
- **Stability Score**: warm-up adherence 30%, core work 30%, unilateral work 20%, mobility and
  balance practice 20%. Recovery state is shown on Today but no longer part of this score.
- **Nutrition Score**: protein only, over the last 7 days. Protein adherence 60% (the per-day
  protein curve from `NutritionScoreCalculator.swift`, against the user's real target, averaged
  over logged days) and logging consistency 40% (days logged out of 7, same step table). There is
  no calorie or macro tracking anywhere in the product.
- **Protein target**: 1 g/lb (2.2 g/kg) of bodyweight for muscle and strength goals, 0.8 g/lb
  (1.8 g/kg) otherwise, rounded to 5 g; a manual override in settings wins.
- **Progression**: Epley e1RM. After an exercise: RIR 0 → hold, RIR 1–2 → +2.5%, RIR 3+ → +5%,
  rounded to the exercise increment. Miss the rep floor by 2+ → −10% next set. Insights and
  deload/plateau rules as in `OverloadEngine.swift`.
- **Favourites**: stored per exercise (`exerciseSettings`). In the generator and in rotation, a
  favourite that fits the slot is always chosen before a non-favourite; among favourites, prefer
  the one used least recently so they share the work. Swap suggestions list favourites first.
  Avoided exercises are excluded from every automatic choice but stay loggable by hand.
- **Starting loads**: from onboarding 1RMs when given (70% × derived ratios), else bodyweight ×
  exercise multiplier × experience (0.65 / 1.0 / 1.25) × sex factor, deliberately conservative.
- **Recovery**: six regions with base recovery 24–72 h scaled by volume (first from
  `MuscleRecovery.swift`); fatigue follows the stimulus — primary vs secondary credit, sets and
  effort, power and carries as light work for the muscles that only brace (PROGRAMMING.md §3.6).
- **Benchmarks**: all ten Credo Ten tests plus VO₂ max, single-leg balance and wall sit get
  age/sex norm tables. Tables without an authoritative source are marked as estimates in code.

## 5. Design system

**Idea.** Calm, editorial, precise — the opposite of neon gym apps. Warm neutrals, one brand
colour, and one signature: the **Credo Score set as a large serif numeral inside a ring of arcs**
(one arc per category that counts, four by default, sized by weight, filled by score). That motif repeats on Today, on share
cards and on the app icon. Everything around it stays quiet. The landing hero instead carries Leonardo's Vitruvian Man itself (public-domain scan, lifted into
three ink masks in `public/marketing/`, built by `scripts/vitruvian/`), revealed from the navel and
then moving between its two poses, under the headline "Evidence-backed training for longevity"
(`src/components/marketing/vitruvian.tsx`, 2026-11-28).

**Simplicity.** As simple as possible while keeping every function. These rules outrank the
others when they conflict:

1. *One job per screen.* The first viewport answers the screen's one question and holds its one
   primary action. A hub screen is at most about two phone screens tall with a full account.
2. *One home per fact.* Each number, list or chart lives on exactly one screen; other screens link
   to it with a one-line summary at most. No section appears on two screens.
3. *Detail on demand.* Explanations, breakdowns, definitions and secondary actions sit one tap
   away (a row that opens a detail page, a sheet, an info button, an overflow menu). Nothing is
   removed; it moves down a level.
4. *Few words.* No subtitle under a screen title. A row has a name and at most one short line. No
   paragraph explains what the interface already shows. The engine's reason for a prescription is
   one short line, with the full reasoning on tap.
5. *Few containers.* Lists are rows inside one surface, not a card per item. No card inside a
   card. A section label only where there are two or more sections to tell apart.
6. *One primary action per screen.* Everything else is a quiet text button or lives in a menu.

How the rules are built: detail on demand is always the `Disclosure` primitive (a row, a card
or a quiet text trigger; never `<details>` or a hand-built toggle) or a Sheet. Lists are plain
rows (`ListRow` in a `ListGroup`) without icon tiles, a name plus one short line, the value at the
right. Exercise rows are the exception: they lead with a picture of the movement (below). Quiet actions are `Button variant="ghost" size="sm"` (text-2). No hover-only information:
anything in a tooltip is also one tap away (a button, a key under a chart, or the screen that
owns it).

**Photography** (2026-12-25). One photo set of people doing the actual movements: a dark warm studio,
one soft side light, a plain ember shirt and black kit, adults of mixed ages. Photos do a job, they
are not decoration: a photo appears only for the exercise it shows, with that equipment, in correct
form (`src/lib/movement-photos.ts`). An exercise without one shows a muscle tile, never a
lookalike. Where they are: the next session on Train (full width, title over it) and Today (fading
in beside the text, so Start stays where it was), led by the session's first main lift; exercise
rows; the logger header, small, with the full photo in the info sheet; the exercise page; four on
the landing page; behind a program's name (its page, the active plan, a shared program: the first
day's lead lift); "Session done" and the workout share card's Photo style (the main lift that was
done). Four screens have one fixed photo of their kind of training: the welcome step, sign-in and
sign-up, Cardio and Stability. None on scores, Progress, Protein, Coach or settings: those are for
reading and doing. Text on a photo sits on its shaded part and uses the dark theme's tokens in both
themes. The people are AI-generated, so never present one as a member or a result. How the set was
made and how to add to it: `scripts/photos/README.md`.

**3D demos** (2026-12-25). 172 exercises have a 3D figure that does the movement, on the exercise page
and in the logger's info sheet, opened by "Watch demo" in the photo's place. It turns with a sideways
drag, shows the working muscles in ember, and can act out each common mistake against correct form.
The photo rule applies: a demo is listed only when it is that movement, with that equipment, and
agrees with our cues; the rest have none. The clips and the player are TalktoFit's (MIT, vendored in
`src/vendor/talktofit-player`, licences in `public/demos`). Nothing loads until it is opened: about
2 MB the first time, a few hundred KB after that, and the service worker keeps what was seen for
offline use. How to add one: `scripts/demos/README.md`. The few YouTube links stay as "Watch a video".

**Colour.** Neutral dominant. Ember is the only brand colour and is spent sparingly: the score,
strength data, and the single primary action of a screen. Pillar colours are data colours and
appear only on data (arcs, charts, small markers), never as chrome.

| Token | Light "Paper" | Dark "Ink" |
|---|---|---|
| `bg` | `#FAF8F4` | `#0D0C0B` |
| `surface` | `#FFFFFF` | `#171614` |
| `surface-2` | `#F3F0EA` | `#211F1C` |
| `border` | `#E7E2D9` | `#2D2A26` |
| `text` | `#17161A` | `#F4F1EA` |
| `text-2` | `#5F5C57` | `#A8A39A` |
| `text-3` | `#8F8B84` | `#77726A` |
| `ember` (strength, brand) | `#E8501A` | `#FF6B35` |
| `stability` | `#1A7A6D` | `#45BBA9` |
| `cardio` | `#2563EB` | `#6E9DFF` |
| `nutrition` | `#7C3AED` | `#AA8CFF` |
| `sleep` | `#5A6394` | `#A3ACD9` |
| `mind` | `#C4397A` | `#F18FBB` |
| `steps` | `#5F8A1C` | `#A9CC5A` |
| `alcohol` | `#0B7FA8` | `#56C4EA` |
| `success` / `warning` / `danger` | `#2D8A4E` / `#B86E12` / `#C43B3B` | `#4CB978` / `#E0A04A` / `#F0706A` |

Both themes are first-class; the default follows the system and the user can override it. Text on
ember uses near-black `#1B0D06` so filled ember buttons pass 4.5:1. Every text/background pair
must pass WCAG AA.

**Type.** Instrument Serif for the score, screen titles and marketing headlines. Instrument Sans
for interface text. Geist Mono, tabular, for every logged number and timer. Scale (px):
11 · 13 · 15 · 17 · 22 · 30 · 44 · 72 · 112. Sizes jump decisively; display type is tracked tight
with line-height 1.0–1.1; labels are 11 px uppercase with +0.08em tracking. Inputs are never below
16 px (prevents iOS zoom).

**Space and shape.** 4 px base; rhythm 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64. Screen gutter 20 px on
phones. Radii: 10 controls, 18 cards, 28 sheets, full for pills. Cards are flat with hairline
borders; elevation is reserved for sheets and floating controls.

**Interaction.** Touch targets ≥ 44 px, logging controls ≥ 52 px. Bottom tab bar on phones
(Today · Train · Protein · Progress · You; no Protein while nutrition is off) with safe-area insets; a left rail from 1024 px with
content in a centred column and two-column layouts where they help. Bottom sheets for every
create/edit flow. `100dvh`, no hover-only affordances, visible focus rings, full keyboard support.

**Motion.** 150–250 ms ease-out for entrances, springs for sheets and the ring, staggered reveals
of 40–60 ms on first load, number tick-ups on score changes. Honour `prefers-reduced-motion`.

**Data graphics.** Hand-built SVG: score ring, sparkline, line/area chart, bar chart, percentile
bar, zone bar, calendar heat-strip, recovery body list. Direct labels over legends, minimal
gridlines, one highlighted series with the rest in neutral.

## 6. Quality bar

- `npm run check` (typecheck, lint, unit tests) and `npm run build` pass on every merge.
- Domain logic has unit tests for every scoring function, engine rule and unit conversion.
- Playwright covers, at 390×844: onboarding → start workout → log sets → finish → score updates;
  log cardio; log protein; log a benchmark; reload mid-workout and resume; export data.
- No horizontal scroll at 320 px. Lighthouse accessibility ≥ 95 on the main screens.
- No mock data, no dead buttons, no "coming soon".

## 7. Build sequence

Planned by Fable, built by Opus agents working in isolated worktrees, merged and reviewed between
waves.

| Wave | Workstream | Delivers |
|---|---|---|
| 0 | Bootstrap (done) | Legacy parked, fresh Next 16 project, dependencies, test tooling, the data model contract in `src/domain/types.ts`, this plan. |
| 1 | A · Foundation | Design tokens, fonts, themes, UI primitives, data graphics, app shell and navigation, route stubs, Dexie database, repositories, live-query hooks. |
| 1 | B · Domain engine | Catalogues (exercises, drills, protein sources, benchmarks, programs), scoring, training engine, cardio, nutrition and stability logic, selectors, with tests. |
| 2 | C · Today, onboarding, Progress | Onboarding flow, Today, trends, score breakdowns, Credo Ten, history, PRs, body metrics. |
| 2 | D · Strength | Programs, session generation wiring, the workout logger, summary, exercise library. |
| 2 | E · Cardio and Stability | Cardio logging, timers and protocols, VO₂ max; warm-ups, routines, guided player. |
| 2 | F · Protein and You | Protein tracking, target, presets and lookup; profile, settings, gym profiles, export/import. |
| 2 | G · Server | Postgres schema, auth, sync endpoint and client, coach, AI plan generation, share links and share cards. |
| 2 | H · Marketing and PWA | Landing page, blog, SEO, manifest, icons, service worker, install prompt. |
| 3 | I · Payments | Stripe Checkout, portal and webhooks, entitlements, `can(feature)` gating across the app, pricing and upgrade screens. |
| 3 | J · MCP server | `/api/mcp` endpoint, per-user auth and tokens, read and write tools on the synced data, the Connections screen. |
| 4 | K · Integration and QA | Cross-feature wiring, end-to-end tests, accessibility, performance, design polish from screenshots, README, CI, removal of `legacy/`. |
| 5 | Final QA (done) | Engine fixes (favourites by role, planned vs logged across program switches, one AI-plan rule set, readiness cap, inclusive volume selectors), the trial-start fix, logger layout at every viewport, axe and contrast checks, `legacy/` removed, `docs/LAUNCH.md`. |
