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

### 3.1 Volume model (`engine/volume.ts`)

- A **hard set** is a working set within about 4 reps of failure. Count 1.0 for each primary
  muscle and 0.5 for each secondary muscle.
- Weekly targets per muscle group (hard sets), by goal and experience:

| Goal | Beginner | Intermediate | Advanced |
|---|---|---|---|
| Build muscle | 8–12 | 12–18 | 14–22 |
| Increase strength | 6–10 | 8–14 | 10–16 |
| Longevity / general fitness | 6–10 | 8–12 | 8–14 |
| Get lean | 6–10 | 8–12 | 10–14 |

  Small muscles that get heavy indirect work (biceps, triceps, forearms, traps, calves) take the
  lower half. Focus muscles go to the top of the band; excluded muscles to zero. A floor of
  4 sets is the minimum effective dose.
- **Balance rules** checked over the week: pull ≥ push sets; hinge within 30% of squat + lunge;
  at least one unilateral lower-body movement; vertical and horizontal work on both push and
  pull; for longevity and general fitness also a loaded carry, anti-rotation or anti-extension
  core work, and one power movement.
- `weeklyVolume(program)` returns sets per muscle and per pattern. `auditProgram(program,
  context)` returns the volume table, pattern coverage, per-day minutes, balance checks and a list
  of plain-language warnings. It is used by the generator's tests, shown on the program page, and
  applied to AI and custom plans.

### 3.2 Time model (`engine/time.ts`)

Per exercise: `warm-up sets × (30 s + 60 s rest) + working sets × (set time + rest) +
transition (90 s)`. Set time is `reps × 3–4 s` (or the hold time; carries by distance). Supersets
share rest. `estimateSessionMinutes` is the single source used everywhere (Today, Train, program
pages, the plan builder).

The generator fits each day to the user's session length **within ±10%**, in this order: pair
antagonist accessories as supersets, trim accessory sets toward the band floor, drop the lowest
priority accessories, shorten accessory rests. It never drops a main lift, the McGill primer or
the carry. When time forces weekly volume below a muscle's band it says so in the plan summary
("30-minute sessions: this is a minimum-dose plan").

### 3.3 Building the plan (`engine/generator.ts`)

Keep the split logic, slot templates, equipment and difficulty filters, favourites-first rule
and avoided exercises. Change how a day is filled:

1. Place the anchors: primer (longevity), one or two main lifts, the carry.
2. Fill remaining slots by **volume deficit**: pick the slot whose muscles are furthest below
   their weekly band, considering what the other days already provide.
3. Assign sets from the deficit (2–5 per exercise), not from a fixed table.
4. Fit to time (§3.2), then re-audit. The result must pass the audit with no errors.

Each `ProgramExercise` records its **role** (`primer`, `power`, `main`, `secondary`, `accessory`,
`core`, `carry`) and **progression mode** (§3.4). A lift trained twice a week alternates emphasis:
a heavier day (lower reps) and a volume day (higher reps) for intermediate and advanced lifters.

Age adjustments: from 50, main barbell lifts floor at 5 reps and accessories at 8; from 60, at 6
and 10, with one extra warm-up ramp and a power movement at light load in every week.

### 3.4 Progression (`engine/progression.ts`)

Chosen per exercise from its role, tracking mode and the lifter's experience:

| Mode | Used for | Rule |
|---|---|---|
| **Linear** | Beginner main lifts | Hit every set at the rep target → add one increment next session. Miss twice in a row → repeat. Miss three times → reset 10% and rebuild. |
| **Double progression** | Most work: secondary lifts, accessories, all dumbbell and machine work, intermediates' main lifts | Keep the load and add reps until every set reaches the top of the range at or under the target RIR, then add the smallest increment and return to the bottom of the range. If the smallest jump is more than ~7.5% (light dumbbells), first widen the range by 2–3 reps. |
| **Top set + back-offs** | Intermediate and advanced main lifts | One top set at the day's target reps and RIR; back-off sets at 90% of it. The top set drives progression: beat the reps or the load. |
| **Reps → load** | Bodyweight reps (pull-ups, push-ups, dips) | Add reps to the top of the range; then add external load where the exercise allows it, or move to the next rung of the exercise's **ladder** (incline push-up → push-up → feet-elevated → …; assisted → pull-up → weighted). |
| **Time / distance** | Holds and carries | Add seconds (or metres) to the cap, then load or a harder variation. |

Every recommendation returns per-set targets: `{ massKg, reps, rir }` for each working set, with
a one-line reason ("All sets hit 10 at 2 in reserve last time → 70 lb, aim for 8").

**RIR-aware e1RM.** A set of `r` reps with `k` reps in reserve counts as `r + k` reps for
estimation (capped at 12 total; per-set RIR when logged, else the exercise's reported RIR on its
last set). Benchmarks and sets without RIR are unchanged.

### 3.5 Blocks and deloads (`engine/block.ts`)

- A block is `blockWeeks` training weeks plus a deload week.
- **Effort ramps across the block.** Target RIR for compound work goes 3 → 2 → 2 → 1 (scaled to
  the block length); accessories sit one closer to failure; primer, power and carry work never
  goes to failure. Beginners hold 2–3 throughout.
- **Deload week**: about half the sets, loads at ~90%, RIR 4+, no top sets. It should feel easy.
- **After a deload** the next block starts just above where the last one started, not where it
  peaked.
- **Reactive deload.** Bring the deload forward when two or more main lifts regress in the same
  week, or readiness is low for three sessions running. Skip a scheduled deload only if the
  lifter trained fewer than half the planned sessions in the block.

### 3.6 Reacting in the moment

- **Readiness check-in** (optional, one tap before a session: great / normal / run down), stored
  on the workout. "Run down" drops one set from each exercise and adds one rep in reserve;
  "great" changes nothing (never pushes load up on a feeling).
- **Within a session**, after each set: 2+ reps under the target → next set −5–10%; 2+ over at
  the target RIR → raise the next set by one increment (not only "next time"); a top set that
  moves much better or worse than planned re-computes the back-offs.
- **Stalls.** No progress for three sessions at RIR ≤ 1 → the engine acts: for linear, reset
  10%; for double progression, drop the load 5–10% and shift the rep range for the rest of the
  block; if it stalls again, rotate to a close variation next block. The insight explains what
  changed and why.
- **Layoffs.** Days since the last strength session: 10–20 → loads −10%, one fewer set for the
  first week back; 21–42 → −20% and a repeat of week 1's effort targets; 43+ → −30%, restart the
  block. Framed as a welcome back, not a penalty.

### 3.7 Warm-ups

Ramp sets scale with the load relative to bodyweight and the lift: none below ~0.4× bodyweight;
one (60% × 5) to ~0.8×; two (50% × 5, 75% × 3) to ~1.25×; three (40% × 5, 60% × 3, 80% × 2)
above. Only the first exercise for each body region gets them. Lifters 60+ get one extra.

### 3.8 Library programs

Each is rebuilt to pass the audit, with roles and progression modes set, and described honestly.
Programs named after people or commercial products are renamed descriptively (for example
"Attia Strength Protocol" → "Longevity Strength, 4 days") — Credo should not imply an endorsement
it does not have. Add two proven shapes that were missing: a 2-day minimum-dose plan and a 4-day
upper/lower hypertrophy plan.

## 4. Proof

- **Audit tests**: every generated plan across the matrix (2–6 days × 30–90 minutes × five goals
  × three experience levels × three equipment presets × three ages) passes `auditProgram` with
  no errors, and every day's estimated time is within ±10% of the session length (or the plan is
  flagged minimum-dose).
- **Simulation harness** (`engine/simulate.ts`, test-only helpers): simulated lifters with a
  simple strength-response model and configurable adherence run 24 weeks. Assertions: a
  responsive lifter's e1RM rises on the main lifts; no working load ever jumps more than 10%
  between sessions (except bodyweight-ladder changes); deloads occur and loads drop in them; a
  three-week layoff produces a ramp back; a stalled lift triggers the stall response; a
  dumbbell-only and a bodyweight-only lifter both progress; run-down readiness reduces the
  session.
- **Golden plans**: snapshot a handful of representative plans so regressions are visible in
  review.

## 5. Data model

Derived state stays derived. New stored fields are optional and additive:

- `ProgramExercise.role`, `ProgramExercise.progression`, `ProgramExercise.targetRir`
- `WorkoutSet.targetReps`, `WorkoutSet.targetRir`
- `WorkoutExercise.role`, `WorkoutExercise.progression`
- `Workout.readiness` (`"great" | "normal" | "low"`), `Workout.isDeload`
- `ExerciseDefinition.ladder` (ordered easier → harder ids for bodyweight progressions)
