# Strength programming — review and upgrade spec

This is the design for Credo's lifting engine: how plans are built, how loads and reps progress,
how fatigue is managed, and how the engine proves it is doing the right thing. It supersedes the
programming parts of `PLAN.md` §4 where they differ.

## 1. Review of the first version

The first engine is sound but shallow. It builds sensible splits, picks exercises that fit the
gym, honours favourites, rounds to real plates and deloads on a schedule. What it does not do:

| # | Gap | Consequence |
|---|---|---|
| 1 | **No volume accounting.** Exercise count is `minutes ÷ 8`; nothing checks weekly hard sets per muscle or balance between patterns. | Volume per muscle is an accident of template order. A 30-minute plan and a 90-minute plan differ only in how far down a list they get. |
| 2 | **No real time model.** A main lift with warm-ups and 150 s rests costs about 15 minutes, not 8. | Sessions overrun what the user asked for (a "60-minute" day estimates at 56 on one screen and 42 on another, and runs longer). |
| 3 | **One progression rule for everything.** Next load = last top set × 1.025 or 1.05 by RIR. `Program.progression` (linear / double / undulating) is stored and displayed but never used. | A 20 lb dumbbell "progresses" by jumping to 25 lb (+25%). Beginners do not get simple linear gains. Nothing tells the lifter what reps to aim for. |
| 4 | **No block structure.** Every week is the same until a scheduled deload that cuts sets and keeps loads. | No planned build in effort across a block, and the deload does not actually lower intensity. |
| 5 | **Fatigue is only scheduled, never observed.** Deloads happen by week number. Plateaus and regressions produce a notification, not a change. | A lifter who is run down gets the same session; a stalled lift stays stalled. |
| 6 | **Bodyweight and timed work does not progress.** Unloaded exercises show "Bodyweight — 8–8 reps" forever. | Home and bodyweight-only users have no programme, just a list. |
| 7 | **Layoffs are ignored.** After three weeks away the plan resumes where it stopped (only a per-exercise −10% after 28 days). | Injury risk and a miserable first session back. |
| 8 | **e1RM ignores effort.** Epley on weight × reps, even when the set was logged with 3 reps in reserve. | Strength is underestimated from submaximal sets, so percentages are off. |
| 9 | **Warm-ups are fixed** at 50% × 5 and 70% × 3 for the first two compounds. | Too little before a heavy deadlift, pointless before a light press. |
| 10 | **No audit.** Nothing verifies a generated, library, custom or AI plan covers every movement pattern or stays inside sane volume. | Bad plans (ours or the model's) ship silently. |

## 2. What best-in-class means here

1. **Volume is budgeted, not accidental**: weekly hard sets per muscle sit inside an
   evidence-based band for the goal and experience, and patterns are balanced.
2. **Sessions fit the time the user has**, by a real time model.
3. **Every exercise has a progression that suits it**, and the lifter always knows today's
   target: load, reps per set and how hard.
4. **Blocks build and release**: effort rises across a block, then a deload that lowers both
   volume and intensity.
5. **The plan reacts**: to readiness today, to a missed target mid-session, to a stall, to a
   layoff.
6. **It is explainable**: every number has a one-line reason.
7. **It is provable**: a simulation harness and a plan audit run in the test suite.

## 3. The upgraded engine

Status: implemented. Owner rules added after the first draft of this spec are folded in and
marked **(owner)**; deliberate deviations from the first draft are collected in §6.

### 3.1 Volume model (`engine/volume.ts`)

- A **hard set** is a working set within about 4 reps of failure. Count 1.0 for each primary
  muscle and 0.5 for each secondary muscle. Primer (McGill) and power sets are not hard sets —
  they are kept far from failure by design. Carries and core work are hard sets. A hinge's "back"
  counts 0.5: hinges load the erectors isometrically, while lat and upper-back growth comes from
  pulling (without this, deadlift days made "pull ≥ push" impossible to meet inside the back band).
- Weekly targets per muscle group (hard sets), by goal and experience (`VOLUME_BANDS`):

| Goal | Beginner | Intermediate | Advanced |
|---|---|---|---|
| Build muscle | 8–12 | 12–18 | 14–22 |
| Increase strength | 6–10 | 8–14 | 10–16 |
| Longevity / general fitness | 6–10 | 8–12 | 8–14 |
| Get lean | 6–10 | 8–12 | 10–14 |

  Sources: Schoenfeld, Ogborn & Krieger 2017 (dose–response), Baz-Valle et al. 2022, Pelland et
  al. 2024. Small muscles that get heavy indirect work (biceps, triceps, forearms, traps, calves)
  take the lower half. The **emphasis** picks the target inside the band (strength 25%, balanced
  50%, hypertrophy 80% of the way up); focus muscles target the top; excluded muscles zero. A floor
  of 4 sets is the minimum effective dose.
- **Balance rules** over the week: pull ≥ push sets (note within 20%, error beyond); hinge within
  30% of squat + lunge (note to 60%, error beyond); a unilateral lower-body movement (error for
  longevity / general fitness, note otherwise); vertical and horizontal work on both push and
  pull (note); for longevity and general fitness also a loaded carry, anti-rotation or
  anti-extension core work and one power movement (errors). Power sets count as power, not as
  loading of their pattern (100 light swings are not 10 sets of hinging).
- **Errors** (the plan is wrong): unknown or unavailable exercise, empty day, impossible
  prescription, a major muscle (chest, back, shoulders, quads, hamstrings, glutes, core) under
  4 hard sets, a muscle over 1.5 × its band top a week, more than 14 hard sets for one muscle in
  one session, a missing squat/lunge, hinge, push or pull pattern, and the balance errors above.
  **Notes** (worth knowing): below or above the band, small muscles under the floor, 10–14 sets
  for a muscle in one session, days outside ±10% of the session length.
- `weeklyVolume(program, custom?)` → `{ muscles, patterns, planes, perDay, totalSets, hardSets }`.
  `auditProgram(program, context)` → `{ ok, volume[], patterns, planes, dayMinutes[], balance[],
  errors[], notes[], totalSets, hardSets }`. Works on generated, library, custom and AI plans.

### 3.2 Time model (`engine/time.ts`)

Per straight-set exercise: `warm-up sets × (30 s + 60 s rest) + working sets × set time +
(working sets − 1) × rest + transition` (90 s with equipment, 45 s bodyweight). The rest after
the last set is replaced by the transition. Set time is `reps × 3.5 s` (2.5 s explosive; holds
at their duration; carries at ~1 m/s; per-rep overrides for bird dog, curl-up, get-up),
unilateral work counted per side. Supersets: each round is every partner's set with 30 s
between partners **(owner)**, then the pair's rest; one transition plus 30 s per extra station.
Program days predict warm-ups with the same ramp rule `buildWorkout` applies (catalogue load
multiplier as a proxy); built workouts count their actual warm-up sets and per-set targets.

Calibration: a stopwatch-timed intermediate 60-minute session (squat 4×6 at 3 min, bench 4×8 at
150 s, row and RDL 3×10 at 2 min, curls 3×12, plank 3×45 s) estimates at 55 minutes (squat
≈ 16 min with ramps). `estimateSessionMinutes` is the single source; `estimateDurationMin`
delegates to it, so Today, Train, the program pages and the plan builder agree.

The generator fits each day to the session length **within ±10%**, in this order: supersets per
the lifter's style (§7), trim accessory and secondary sets toward the band floor, drop the
lowest-priority accessories (small muscles first), shorten accessory then secondary rests, trim
remaining sets (mains not below 3), shorten long main-lift rests. It never drops a main lift, the
McGill primer or the carry. Time left over goes to volume first (sets for muscles still below
their target, keeping pull ≥ push and hinge ≈ squat), and only on a day under 90% to fuller rests.
When time forces a major muscle below its band, or a day over +10%, the summary says so
("30-minute sessions: this is a minimum-dose plan…"). When a day is short because more sets would
exceed the bands (frequent, long sessions for beginners), the summary says that instead.

### 3.3 Building the plan (`engine/generator.ts`)

1. Split from days and the split preference (§7).
2. Anchors per day: the primer (longevity), the day's main lifts and the secondary compounds a
   day of that type always needs (a full-body day squats or hinges, presses and rows), the carry
   (longevity: every full-body or lower day; general fitness: once a week) and one power movement
   a week for longevity, general fitness and every lifter 60+ (light loaded options first).
3. Fill by **volume deficit**, round-robin over the days: each day takes the slot whose
   exercise best closes the weekly deficit of the muscles it trains (weighted: large movers 1.0,
   shoulders/glutes 0.8, arms 0.6, calves and core 0.5, forearms and traps 0.3), counting what the
   other days already provide, penalising sets past the band top and refusing more than 10 hard
   sets for a muscle in one session. Sets come from the deficit spread over the days left (2–5).
4. Repair balance (pull ≥ push, hinge ≈ knee), the minimum effective dose, and excess volume,
   then fit to time (§3.2) and run a final audit-driven repair. The result passes its own audit
   with no errors — across the whole test matrix (§4).

Main sets: beginner 3, intermediate 4, advanced 5, +1 with a strength emphasis, −1 at 5–6 days
(3–5). Rests by role and emphasis (main 120/150/180–240 s for hypertrophy/balanced/strength).
Each `ProgramExercise` records its `role` and `progression`. A lift on two or more days
alternates a heavier day (lower half of the range) and a volume day (upper half) for
intermediate and advanced lifters. Age adjustments: from 50 main lifts floor at 5 reps and
accessories at 8; from 60 at 6 and 10, one extra warm-up ramp and a weekly light power movement.
Main lifts never rotate (rotation is for accessories and secondary work). Favourites-first and
avoided exercises work as before; slots a favourite fits are filled first.

### 3.4 Progression (`engine/progression.ts`)

| Mode | Used for | Rule |
|---|---|---|
| **Linear** | Beginner main lifts | Every set hit the target → one increment (two when it was clearly easy, 3+ in reserve). Miss → repeat; third miss in a row → reset 10%. |
| **Double progression** | Secondary lifts, accessories, dumbbell and machine work, main lifts with a hypertrophy emphasis or intermediates with a balanced one | Hold the load and add reps; once every set reaches the top **or** the last session shows the top is there at the target reserve (RIR-aware e1RM), add the smallest increment and set reps from the e1RM at the new load (never below the bottom of the range). If the increment is more than 7.5% of the load, first widen the range by 3 reps. Too easy (3+ in reserve) → add load now. |
| **Top set + back-offs** | Main barbell/machine lifts with a strength emphasis, and advanced lifters with a balanced one | One top set at the day's target reps and reserve from the RIR-aware e1RM of the last top set; beat the reps → add load; back-offs at 90%. |
| **Reps → load** | Bodyweight reps | Add a rep a set to the top of the range; then the next ladder rung (no skipping more than one, difficulty at most one level above the lifter, equipment available), or external load where the gym allows it, or extend the reps by 5 with a slower tempo. |
| **Time / distance** | Holds and carries | +5 s or +5 m per session to the cap, then load (carries) or hold quality. |

Effort **(owner)**: working sets are prescribed at 1–2 reps in reserve every training week — see
§3.5. A reported 1–2 is on target; 3+ is too easy and progresses faster; 0 is an overshoot and
holds (repeated 0s feed the stall logic). Session effort is the mean of logged per-set RIRs, so
a last set at 0 after three at 2 counts as normal fatigue.

Per-set targets: `recommendSets(exercise, ctx)` → `{ exerciseId, mode, massKg, sets: [{ kind,
massKg, reps, rir }], repRange, rationale, source, ladder, stall, firstExposure }`. The reason is
one line in the lifter's units ("Last time 80 kg × 12, 12, 12 at 2 RIR — every set at the top →
82.5 kg, aim for 9, 9, 8 with 1–2 in reserve"). `recommendedLoad` keeps its signature and
returns the first working set of `recommendSets`.

Safety: no working-load jump above 10% between sessions, except a ladder change, or when the
smallest available increment is itself above 10% (light dumbbells) — then only after the
widened range is complete, and reps drop to what the e1RM supports. Starting loads from a known
or onboarding 1RM are the Epley load for the target reps + 2 in reserve **(owner)** (never above
80% of the 1RM); derived lifts get one more rep of margin; bodyweight estimates stay deliberately
light.

**RIR-aware e1RM.** A set of `r` reps with `k` in reserve counts as `r + k` reps for estimation,
capped at 12 total (never fewer than `r`); per-set RIR when logged, else the exercise's
post-exercise RIR on its last set. Benchmarks and RIR-less sets are unchanged. **PR rule**: PRs
compare the *performed* e1RM (reps actually done), so a higher reported RIR on the same
performance is never a PR. Strength scores and prescriptions use the RIR-aware estimate.

### 3.5 Blocks and deloads (`engine/block.ts`)

- **(owner) Six training weeks, then a deload week.** Every generated and library plan has
  `blockWeeks: 6`.
- **(owner) Effort is fixed at 1–2 reps in reserve** (replacing the 3 → 2 → 2 → 1 ramp). Compound
  main and secondary lifts target 2 (the last set of the final training week may go to 1);
  accessories and isolation 1; core and carries 2; power 3; primer 4. Easier by design: a first
  exposure to an exercise and the first week back from a layoff 3, deload weeks 4, "run down"
  readiness +1. From 60, heavily spine-loaded main lifts hold at 2. Targets are stored on each
  `WorkoutSet.targetRir`. Since effort does not ramp, a block progresses through load and reps.
- **Deload week**: about half the sets, ~90% loads, RIR 4+, no top sets.
- **After a deload** the next block restarts just above where the last one started, but never
  more than 5% under the peak (§6), with reps set from the e1RM at that load.
- **(owner) The fatigue clock is calendar weeks of real training** since the last deload, light
  week, layoff or program start — a pure function of `(data, asOf)`, never stored:
  - planned weekly volume = the program's hard sets a week (`weeklyVolume`); logged = hard sets
    in a calendar (ISO) week (`selectors/volume.ts`); totals are compared, not muscles;
  - a **light week** (logged ≤ `LIGHT_WEEK_FRACTION` = 60% of planned) is a de facto deload and
    resets the clock: a light week in week 4 means training weeks 5–10 and a deload in week 11;
  - when six training weeks are on the clock, the next week is the deload — unless the three
    weeks before it together logged under `LOW_VOLUME_FRACTION` = 70% of three planned weeks:
    then the deload is cut and the count restarts (exactly 60% is light; exactly 70% still
    deloads);
  - a week with no strength session is layoff territory (layoff rules apply) and resets it;
  - a deload or light week itself is never counted as a training week.
- **Reactive deload.** Brought forward when two or more main lifts regress in the same week (a
  worse performance that also missed its rep targets — a lighter session the engine prescribed on
  purpose does not count), or readiness is "low" three sessions running. It lasts one cycle of the
  program's days and the six-week count restarts after it.
- Explainable: `deloadStatus(data, program, asOf)` returns a `detail` such as "Week of 9 Nov was a
  light week (52% of planned sets), so the six-week count restarted. Next deload in 4 weeks." or
  "Deload skipped: the last three weeks averaged 64% of planned volume…".

### 3.6 Reacting in the moment

- **Readiness** (`Workout.readiness`: great / normal / low). "Low" drops one working set per
  exercise (never below one) and adds a rep in reserve (the load drops one rep's worth, ~3%, or the
  rep target drops by one when plates cannot go lighter); "great" changes nothing. Via
  `buildWorkout({ readiness })` or `applyReadiness(workout, readiness, …)`.
- **Within a session** (`autoregulate`, `autoregulateExercise`): exactly 2 reps under the set's
  target → next set −5%, 3+ under → −10%; 2+ over at or above the target RIR → raise the next set
  by one increment (never more than 10%); a top set whose RIR-aware e1RM is more than 5% off plan
  recomputes the back-offs at 90% of what was earned (capped at +10%).
- **Stalls.** Three non-deload sessions without progress over the best before them, at 0–1 in
  reserve (mean of set RIRs): linear → reset 10%; double / top set → −7.5% and the rep range up
  by 2 for the rest of the block; stalled again on the shifted range → hold, then rotate to a
  close variation at the start of the next block (for that block); reps → load → step down a rung
  for higher reps. The rationale and `progressionInsights` say what changed and why.
- **Layoffs** (days since the last strength session; `layoffState`): 10–20 → loads −10%; 21–42
  → −20%; 43+ → −30% and the block restarts. Every tier does one fewer set and 2–3 in reserve for
  the first week back (the original spec reserved these for the shorter tiers; §6). Framed as
  "Welcome back". Scheduled deloads do not fall in a return week. `nextSession` reports
  `layoff` and `deload` using `asOf`.

### 3.7 Warm-ups

Ramp sets scale with the working load relative to bodyweight (both hands for dumbbells): none
below ~0.4×; one (60% × 5) to ~0.8×; two (50% × 5, 75% × 3) to ~1.25×; three (40% × 5,
60% × 3, 80% × 2) above. Only the first loaded compound for each body region gets them. Lifters
60+ get one extra (a 4-step ramp from 30% × 8 at the top tier).

### 3.8 Library programs

Each is rebuilt to pass the audit with roles and progression modes set, `blockWeeks: 6`, and an
honest description. Template ids are unchanged (so `libraryId` references resolve);
`PROGRAM_ALIASES` maps any retired id.

| Template id | Old name | New name |
|---|---|---|
| `longevity_foundations_3day` | Longevity Foundations | Longevity Foundations, 3 days |
| `attia_strength_4day` | Attia Strength Protocol | Longevity Strength, 4 days |
| `huberman_weekly_5day` | Huberman Weekly Protocol | Muscle & Power, 5 days |
| `starting_strength_3day` | Starting Strength | Novice Barbell Strength, 3 days |
| `simple_sinister_6day` | Simple & Sinister | Kettlebell Swings & Get-Ups, 6 days |
| `strength_4day` | Strength Focus | Barbell Strength, 4 days |
| `minimum_dose_2day` | — (new) | Minimum Dose, 2 days |
| `upper_lower_hypertrophy_4day` | — (new) | Upper/Lower Hypertrophy, 4 days |

Notable rebuilds: the novice program gained chin-ups, rows, face pulls and Romanian deadlifts
(pull ≥ push, hinge ≈ squat) and does two deadlift sets; the kettlebell program counts swings and
get-ups as power practice and adds goblet squats, push-ups, rows, presses and single-leg
deadlifts so every major muscle gets the minimum dose.

## 4. Proof

- **Audit matrix** (`generator.audit.test.ts`): 2–6 days × 30–90 minutes × five goals × three
  experience levels × three equipment presets × three ages (2,025 plans): no audit errors; every
  day within ±10% or the plan is flagged (minimum dose for over-time days, short days when the
  bands cap the volume). **Preferences matrix** (`generator.preferences.test.ts`): 2/3/4 days ×
  every split × three rep ranges × three superset styles × strength/hypertrophy × 45/60 min ×
  full gym/dumbbells (1,080 plans). Library programs pass the audit (`programs.test.ts`).
- **Simulation harness** (`engine/simulate.ts`, test-only): a lifter with a simple
  strength-response model (true capacity set so the first prescription leaves ~4 in reserve; target
  reps done when able, half a rep of fatigue per later set; honest RIR reported as 0–3; +0.8%
  capacity per trained week, −1% per week away; optional ceilings; seeded adherence). 24-week
  assertions (`simulate.test.ts`): main-lift e1RM rises > 8%; no working-load jump over 10% except
  ladder changes and equipment-forced increments; deloads at weeks 7, 14 and 21 with < 65% of the
  sets, lighter loads and RIR ≥ 4; working sets at 1–3 in reserve outside deloads; a three-week
  layoff produces a "Welcome back" ramp (> 10% lighter, then climbing); a capped lift triggers the
  stall response; dumbbell-only and bodyweight-only lifters progress (bodyweight climbs a ladder);
  run-down readiness drops a set and lightens or eases every exercise; three run-down sessions
  bring the deload forward.
- **Deload calendar** (`block.test.ts`): weeks 7/14 with full adherence; a 50% week in week 4
  moves the deload to week 11; ~65% for three weeks cuts it and restarts the count; 70% and 75%
  still deload; exactly 60% is light.
- **Golden plans** (`engine/__golden__/*.txt`): seven representative plans with their audits,
  including the owner's setup (full body, 3 × 60 min, mostly supersets, hypertrophy, 7–12).

## 5. Data model

Derived state stays derived. New stored fields are optional and additive:

- `ProgramExercise.role`, `ProgramExercise.progression`, `ProgramExercise.targetRir` (a fixed
  override of the effort targets; generated and library plans leave it unset)
- `WorkoutSet.targetReps` (seconds for holds, metres for carries), `WorkoutSet.targetRir`
- `WorkoutExercise.role`, `WorkoutExercise.progression`
- `Workout.readiness` (`"great" | "normal" | "low"`), `Workout.isDeload` (what was applied)
- `ExerciseDefinition.ladder` (ordered easier → harder ids for bodyweight progressions)
- `Preferences.supersetStyle`, `Preferences.split`, `Preferences.emphasis`,
  `Preferences.repRange` **(owner)**

## 6. Deviations from the first draft, and why

- **Effort ramp replaced** by the owner's fixed 1–2 RIR rule; **block length** fixed at six
  training weeks for every plan (was 6/5/4 by experience); the **skip rule** replaced by the
  light-week / low-volume rules.
- **10% jump rule**: light dumbbells cannot progress without a jump above 10% (2 kg on 14 kg is
  14%). The rule allows exactly one smallest increment after the widened range is complete.
- **Post-deload restart**: "just above where the last block started" alone produced two weeks at
  3+ in reserve after every deload (sub-threshold, and they registered as light weeks). The
  restart is therefore floored at 95% of the peak.
- **Double progression** also progresses when the RIR-aware e1RM shows the top of the range is
  available at the target reserve, and sets reps after a jump from the e1RM rather than always the
  bottom of the range; within-session fatigue otherwise stalls a lifter who reports honestly.
- **Short days** are allowed when more sets would exceed the volume bands (e.g. a beginner asking
  for 6 × 90 minutes); the plan says so rather than overloading.
- **Layoff first week**: every tier gets one fewer set and 2–3 in reserve (the draft named the set
  reduction for the shortest tier only); returning after six weeks deserves at least as much care.
- **Hinge back credit** 0.5 and **power not counted in patterns** (§3.1).
- **Stall rotation** applies at the start of the next block and lasts that block (stateless:
  derived from history, not stored).
- **`selectors/activity.weeklyVolume`** (tonnage per week) was renamed `weeklyTonnage` so the
  spec's `weeklyVolume(program)` could take the name.

## 7. Lifter preferences

All optional on `Preferences`; the generator reads them, and absent values keep the old
behaviour.

- **Superset style** `supersetStyle: "none" | "some" | "mostly"` (`enableSupersets` true ≈
  "some", false = "none"; `supersetStyle` wins when set). "some": antagonist accessories only.
  "mostly": after the primer the day is organised as A1/A2, B1/B2… pairs by greedy best-score
  matching. Prefer antagonists (horizontal push + pull, vertical push + pull, quads + hamstrings,
  biceps + triceps), then non-competing upper + lower pairs, then core; prefer one-station pairs
  (barbell or machine lift with a dumbbell, bodyweight, band or cable move). Never pair two
  exercises sharing a primary muscle, two heavily spine-loaded lifts, two grip-limited lifts, or
  two main lifts; partners within one set (a partner two sets short gains a set so the session can
  be paired). With a strength emphasis the first main lift stays straight with full rest; other
  mains pair only with a low-fatigue or non-competing movement (or their antagonist press/pull).
  Primer and power stay straight. A leftover small isolation or core move joins a pair as a
  tri-set. Rest: 30 s between partners, then 60 s (accessory pair), 75 s (compound pair), 90 s
  with a main lift (120 s with a strength emphasis). The time model counts the saving, and the
  generator spends it on volume. Favourites-first is untouched (pairing never changes a choice).
- **Split** `split: "auto" | "full_body" | "upper_lower" | "push_pull" | "push_pull_legs"`.
  2 days: full body ×2 (auto), upper/lower, push/pull. 3 days: full body A/B/C (auto),
  push/pull/legs, upper/lower/full. 4 days: upper/lower ×2 (auto), push/pull ×2, full body ×4,
  push/pull/legs + full. 5–6 days remain supported. **Push/pull lower-body convention**:
  knee-dominant work (squat, lunge, quad isolation, calves) goes with pushing; hip-dominant work
  (hinge, hamstrings, glutes) goes with pulling.
- **Emphasis** `emphasis: "strength" | "hypertrophy" | "balanced"` (default from the goal:
  increase_strength → strength, build_muscle → hypertrophy, otherwise balanced). Drives the
  target inside the volume band, main-lift sets (+1 for strength), rests, and main-lift
  progression (strength → top set or linear; hypertrophy → double). The goal still governs the
  longevity extras (primer, carry, power).
- **Rep range** `repRange: "4-6" | "7-12" | "8-15"` (default strength → 4–6, otherwise 7–12) for
  main and secondary compounds; accessories one band higher (8–12, 10–15, 12–20); age floors on
  top; timed, carried, core, primer and power work unaffected; bodyweight reps keep their own
  range nudged toward the preference. Loads follow the range through the e1RM-based targets.

## 8. Volume tracking

`selectors/volume.ts` reports what was actually done — plain serialisable objects for the
Volume view, the coach context and the MCP tools:

- `sessionVolume(workout)` → `{ workoutId, startedAt, workingSets, hardSets, muscles, patterns,
  volumeLoadKg, isDeload }`.
- `loggedVolume(data, { asOf, weeks })` → `{ asOf, weeks: [{ week: "2026-W48", start, end,
  sessions, workingSets, hardSets, volumeLoadKg, deload, muscles: [{ muscle, sets, min, max,
  status }], patterns, sessionsDetail }] }` (oldest first; the last is the week in progress).
- `plannedVsLogged(data, asOf)` → `{ week, programId, planned, logged, remaining, projected,
  totals, remainingDayIds }`.

A logged set is hard at RIR ≤ 4 or unknown (own RIR, else the exercise RIR on its last set);
primer and power are not hard sets. Volume load = Σ load × reps in kg; per-side exercises count
both sides; bodyweight exercises count only added load; holds and carries add none.
