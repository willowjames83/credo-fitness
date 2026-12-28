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
  they are kept far from failure by design. Carries and core work are hard sets. Three
  accounting rules (`muscleCredit`):
  - A hinge's "back" counts 0.5: hinges load the erectors isometrically, while lat and
    upper-back growth comes from pulling (without this, deadlift days made "pull ≥ push"
    impossible to meet inside the back band).
  - **Glutes assist** (0.5) in bilateral squats (the quads lead) and in hinges led by the
    hamstrings or the back (RDL, deadlift, trap bar). Counting a full glute set in every squat,
    lunge and hinge made glute volume ≈ quads + hamstrings — every plan "over" on glutes with no
    direct glute work at all. Lunges, single-leg squats and glute-led hinges (hip thrust, bridge,
    swing, sumo) still count 1.0. (`glutesAssist`)
  - **Rows train the traps** (0.5): the mid traps and rhomboids are prime movers of scapular
    retraction; the catalogue files them under "back". (`rowsTrainTraps`)
- **Pull ≥ push** counts the pull pattern plus scapular isolation — rear-delt flies, Y raises,
  snow angels, straight-arm pulldowns (`countsAsPull`). They are exactly what the rule protects
  (the posterior shoulder against pressing), and without them a dumbbell-only lifter could only
  satisfy it with more rows, pushing the back over its band.
- Weekly targets per muscle group (hard sets), by goal and experience (`VOLUME_BANDS`):

| Goal | Beginner | Intermediate | Advanced |
|---|---|---|---|
| Build muscle | 8–12 | 12–18 | 14–22 |
| Increase strength | 6–10 | 8–14 | 10–16 |
| Longevity / general fitness | 6–10 | 8–12 | 8–14 |
| Get lean | 6–10 | 8–12 | 10–14 |
| HYROX | 4–9 | 5–12 | 6–14 |

  Sources: Schoenfeld, Ogborn & Krieger 2017 (dose–response), Baz-Valle et al. 2022, Pelland et
  al. 2024. Per muscle:
  - **Biceps, triceps, calves** take the lower half of the band (they get indirect work, or in
    the calves' case need little); a small muscle in **focus** gets the whole band.
  - **Traps and forearms** (`INDIRECT_MUSCLES`) run from the 4-set floor to the band top and the
    generator aims at the floor: grip and upper back work hard in every pull, hinge and carry,
    recover quickly, and coaches rarely program them directly (RP's landmarks put their MEV at
    ~0). The old lower-half band (12–15 for an intermediate building muscle) could only be met by
    programming shrugs and wrist curls nobody needs; the new band never forces sets.
  - **Core** (the whole trunk: abs, obliques, erectors) is braced in nearly every standing lift,
    so its half-credits pile up; its band top sits 25% higher (`CORE_TOP_FACTOR`).
  The **emphasis** picks the target inside the band (strength 25%, balanced 50%, hypertrophy 80%
  of the way up); focus muscles target the top; excluded muscles zero. A floor of 4 sets is the
  minimum effective dose: an audit error for major muscles, a note for small ones — but past
  the compact session length the generator treats a small muscle under the floor as an error too,
  whenever the equipment can train it directly.
  - **Metcon sets count half** (`METCON_SET_CREDIT`, `hardSetCredit`): light, against the clock and
    stopped short of failure. Runs and ergs are distances and count for no muscle (`isCardio`).
    For HYROX the **quads and glutes** band tops sit 75% higher (`RACE_LEG_TOP_FACTOR`): nearly
    every station lands there. The target the lifts aim at does not move.
- **Balance rules** over the week: pull ≥ push sets (note within 20%, error beyond); hinge within
  30% of squat + lunge (note to 60%, error beyond); a unilateral lower-body movement (error for
  longevity / general fitness, note otherwise); vertical and horizontal work on both push and
  pull (note); for longevity and general fitness also a loaded carry, anti-rotation or
  anti-extension core work and one power movement (errors). Power sets count as power, not as
  loading of their pattern (100 light swings are not 10 sets of hinging).
- **Errors** (the plan is wrong): unknown or unavailable exercise, empty day, impossible
  prescription, a major muscle (chest, back, shoulders, quads, hamstrings, glutes, core) under
  4 hard sets, a muscle over 1.5 × its band top a week, more than 14 hard sets for one muscle in
  one session, a missing squat/lunge, hinge, push or pull pattern, the balance errors above, and three near-identical exercises
  in one session (`redundant`, §3.3a).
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
In a metcon the movements follow each other: 15 s to get to the next one, no rest
(`METCON_TRANSITION_S`). Runs count at 6:00 a km, ergs at 2:15 per 500 m, burpee broad jumps and
bear crawls at 0.5 m/s.
Program days predict warm-ups with the same ramp rule `buildWorkout` applies (catalogue load
multiplier as a proxy); built workouts count their actual warm-up sets and per-set targets.

Calibration: a stopwatch-timed intermediate 60-minute session (squat 4×6 at 3 min, bench 4×8 at
150 s, row and RDL 3×10 at 2 min, curls 3×12, plank 3×45 s) estimates at 55 minutes (squat
≈ 16 min with ramps). `estimateSessionMinutes` is the single source; `estimateDurationMin`
delegates to it, so Today, Train, the program pages and the plan builder agree.

**Every day fits the session length within ±10%** — 30, 45, 60, 75 and 90 minutes, every split,
goal, level, equipment, age and superset style. No day ever runs long; the only exception is a
*short* day, when more sets would push the week past the volume bands (the summary says so). The
anchors are **elastic** rather than fixed:

- **Rotation across the week** (longevity work still covered weekly). Up to 50 minutes the full
  McGill Big 3 runs on alternate days and one primer movement (rotating bird dog → curl-up → side
  plank) on the others; in compact sessions (≤ 35 minutes) the full primer runs once a week
  (twice at 4+ days). One round of the Big 3 up to 45 minutes, two from 60. Up to 50 minutes the
  carry goes on alternate days and the weekly power movement on a day without a carry. A carry can
  close the day paired with a core or small finisher ("some" and "mostly").
- **Fewer, shorter anchors in compact sessions**: one main lift and one secondary compound a day
  (the day's third anchor heads the fill pool), main lifts at most 3 sets, two hard sets (the
  minimum effective dose) for everything else, one single-leg slot a week (per-side work costs
  double the time), bilateral options preferred elsewhere, and shorter base rests (main 90–150 s,
  secondary 75 s, accessory 45 s, core 30 s; also used up to 50 minutes).
- **The hard time fit** (`fitTime`), for any day over +10%, applies the first step that helps and
  does not create an audit error: "some" supersets escalate to "mostly" (never when the lifter
  chose "none" — shorter rests and fewer exercises instead); trim accessory/core/secondary sets
  toward 2 while the muscle stays in band; drop the lowest-priority accessory (favourites last);
  shorten accessory, then secondary rests; allow compound tri-sets; trim any sets to the minimum
  dose; shorten main rests (to 90 s compact/hypertrophy, else 120 s); abbreviate the primer when
  another day keeps it in full; move the carry or the power movement to a day with room, or drop
  it when another day has one; drop a secondary compound; demote a second main lift; main lifts
  to 2 sets.

Time left over goes to volume (§3.3), and only on a day still under 90% to fuller rests. When the
time holds a major muscle below its band the summary says it is a minimum-dose plan and names the
muscles ("30-minute sessions: this is a minimum-dose plan — two hard sets of the essentials, …
with Quads and Glutes below their ideal weekly volume because that is what fits the time"), and
when the longevity work rotates it says where the full primer runs.

### 3.3 Building the plan (`engine/generator.ts`)

1. Split from days and the split preference (§7).
2. Anchors per day: the primer (longevity), the day's main lifts and the secondary compounds a
   day of that type always needs (a full-body day squats or hinges, presses and rows), the carry
   (longevity: every full-body or lower day; general fitness: once a week) and one power movement
   a week for longevity, general fitness and every lifter 60+ (light loaded options first). In
   sessions up to 50 minutes these rotate across the week, and compact days keep one main and one
   secondary lift (§3.2).
3. Fill by **volume deficit**, round-robin over the days: each day takes the slot whose
   exercise best closes the weekly deficit of the muscles it trains (weighted: large movers 1.0,
   shoulders/glutes 0.8, arms 0.6, calves and core 0.5, forearms and traps 0.3), counting what the
   other days already provide, penalising sets past the band top and refusing more than 10 hard
   sets for a muscle in one session. Sets come from the deficit spread over the days left (2–5).
4. Repair the requirements (longevity basics, single-leg work, pull ≥ push — rear-delt pulling and
   trimmed pressing before more rows — hinge ≈ knee, major-muscle floors, and for a hypertrophy
   emphasis past the compact length (intermediate and advanced) a side-delt raise when the
   equipment allows: pressing credits "shoulders" but trains the front delt), then fit every day
   to time (§3.2). The search never removes a requirement it repaired.
5. **Rebalance the week against the bands** (`optimize`, a greedy local search). The cost of a
   plan is, per muscle, the distance from its target inside the band (cheap; cheaper above the
   target than below) plus a steep slope outside the band (steeper past +15% or under the 4-set
   floor), session-cap overflow, the balance rules with a flat cost on top (and a large one past
   the audit's error lines), a small cost per exercise (fewer, fuller exercises beat two-set
   fragments), and time (nothing inside ±10%, a gentle pull toward the requested length when a
   day is short, prohibitive past +10%). Moves: ± one set; a press with a pull or a squat set with
   a hinge set together; shift a set between two exercises (same pattern, or same day); add an
   exercise from the day's pool; trade a set for a new exercise of the same pattern (a row set for
   face pulls); swap one exercise for another; drop one. Moves are estimated from credit vectors
   (so secondary contributions count: direct work for a muscle already in band from indirect work
   is trimmed, and its time goes to muscles below target), then verified exactly with the time
   model; removals may not introduce a new kind of audit error. Disjoint improving moves are
   accepted together. Main lifts keep their prescribed set count as a ceiling; favourites and day
   anchors are never dropped; grip and traps never get direct work above their floor-level target.
6. Equalise superset partners' set counts where one more set (or one fewer) keeps every muscle in
   band and the balance rules intact, run a final audit-driven repair (coverage, floors, small
   muscles under the floor when the equipment can train them), fit to time again, and repeat until
   nothing moves. The result passes its own audit with no errors — across the whole test matrix
   (§4).

Main sets: beginner 3, intermediate 4, advanced 5, +1 with a strength emphasis, −1 at 5–6 days
(3–5; at most 3 in compact sessions); the rebalancing may trim them to 3 (2 in compact sessions
or at 4+ days a week), never raise them. Rests by role and emphasis (main 120/150/180–240 s for hypertrophy/balanced/strength).
Each `ProgramExercise` records its `role` and `progression`. A lift on two or more days
alternates a heavier day (lower half of the range) and a volume day (upper half) for
intermediate and advanced lifters. Age adjustments: from 50 main lifts floor at 5 reps and
accessories at 8; from 60 at 6 and 10, one extra warm-up ramp and a weekly light power movement.
Main lifts never rotate (rotation is for accessories and secondary work). Favourites-first and
avoided exercises work as before; slots a favourite fits are filled first. A **main** slot the
gym can load heavily (barbell, trap bar, machine) takes only a favourite that loads as heavily
(`favoriteSuitsSlot`, `loadsHeavy`): a favourite goblet squat wins a secondary or accessory squat
slot, never the back squat's place as the day's main lift (it capped the lift at one dumbbell —
the review found a "30 lb goblet squat" main lift). Rotation applies the same rule. A favourite fits a
slot only when the slot's **role** suits it (`suitsRole` in `roles.ts`): power slots take only
explosive, submaximal, low-fatigue movements (swings, throws, jumps, cleans), never a heavy
strength lift like a trap-bar deadlift; a power movement never fills a main, secondary or
accessory slot. The same rule holds in generation, weekly rotation and the swap for an
unavailable exercise; a plan without roles infers a power role for power-tagged exercises.

### 3.3a Sessions a coach would write (fourth revision)

A sweep of 935 generated plans found the volume right and the sessions wrong: 480 days with ten or
more exercises, 178 with six or more two-set fragments, push-up + decline + diamond push-up on one
day, renegade row beside a dumbbell row. The generator now prices the shape of each session.

- **Near-duplicates** (`nearDuplicate`, `redundantGroups` in `roles.ts`): the same movement
  (scapular isolation counts as pulling), plane, loading style (a barbell and dumbbells count as one
  free weight; so do a bodyweight and a dumbbell split squat), bench angle, laterality (with load)
  and lead muscle; any two bodyweight variations of a movement; isolation by its muscle alone.
  Real variations: bench press and incline dumbbell press, back squat and leg press, RDL and hip
  thrust, RDL and single-leg RDL, lateral raise and rear-delt fly. The pick prefers a real
  variation, accepts a pair, never makes a third copy; the search costs a pair 2 and three 30; the
  audit makes three an error. A focus muscle may keep a second variation. Where the equipment
  leaves no variety (door-frame and table rows), a pair with more sets is the answer, never a third.
- **Exercise cap** (`exerciseCapFor`): 5 strength exercises (everything but the primer and power)
  at 30 minutes, 6 at 45, 7 at 60, 8 at 75, 9 at 90, one more each for a superset day, a hypertrophy
  emphasis and a 2-day week, never more than 6/7/8/9 at 30/45/60/75+. Hard: the fill stops at the
  cap and a final pass folds or drops the least useful exercise (a day anchor only when nothing
  else can go, never a main lift or a favourite, never at the cost of an audit error).
- **Two-set fragments** (`isFragment`, `twoSetAllowance`): past the compact length a two-set
  exercise is a fragment unless its lead muscle is trained in four or more sessions a week; a third
  of a day's strength work may be fragments (half at four or more days). The search prices every
  fragment; the audit matrices hold the big movers (`BIG_MOVERS`) to the allowance + 1 outside
  minimum-dose plans. A `merge` move folds an exercise into another with the same lead muscle.
- **Main lifts** keep their prescribed sets unless something matters more (a cost per set below
  it, at three days or fewer, and at four or more for a lift trained once a week). A full-body or
  upper day that presses far more than it pulls costs a little. A compact session runs nothing but
  a main lift at four sets.
- **Choosing**: variety across the week only among a slot's preferred options and never from a
  loaded lift to an unloaded one; outside the preference list, compounds then loaded before
  unloaded; a slot whose preferred options share a plane falls back only within it (no door-frame
  row in the pull-up slot; with dumbbells the vertical-pull anchor becomes another loaded row); a
  superset day crowded with barbell and machine stations picks portable partners (not bands); an
  upper day's power is a throw or a push press; single-leg work stays once added, for every goal;
  the hypertrophy side-delt rule wants a lateral raise, not a front raise.
- **Ranges**: a bodyweight leg or calf movement in a gym with dumbbells takes the lifter's own
  range (at the top: hold a dumbbell); a dumbbell or kettlebell squat or hinge starts a strength
  range at 6 (no goblet squat for 4–6).
- **Rotation** (`rotationFits`): a rotated-in exercise does the same job (the bullets above plus
  core function, anti-rotation and bridge vs deadlift; a front raise is not a side-delt raise), is
  never a progression (no ladder move, never a ladder's third rung or later: Nordic curls, pistols,
  archer push-ups and weighted pull-ups are earned), never a band for a loaded tool, keeps half the
  load capacity and load steps no coarser than max(20%, 1.5 × the original's) of a working load,
  and is capped at the lifter's level.

Sweep, before → after: days with 10+ exercises (primer and power included) 480 → 171 (strength
exercises over the cap 425 → 0); days with 6+ two-set fragments 178 → 7 (all at four days a week);
near-duplicate groups of three 87 → 0, pairs 1,122 → 432; muscle rows in band (45 min+, 3–4 days)
94.3% → 92.1%; no audit errors, no day over +10%. Rotations over 243 plans: 179 distinct → 89.

### 3.4 Progression (`engine/progression.ts`)

| Mode | Used for | Rule |
|---|---|---|
| **Linear** | Beginner main lifts | Every set hit the target → one increment (two when it was clearly easy, 3+ in reserve). Miss → repeat; third miss in a row → reset 10%. |
| **Double progression** | Secondary lifts, accessories, dumbbell and machine work, main lifts with a hypertrophy emphasis or intermediates with a balanced one | Hold the load and add reps. Add the smallest increment once (a) every set reaches the top, **or** (b) every per-set target of the last session was met with the first set at the top (the targets already allow half a rep of fatigue per set, so "12, 11, 11, 10" done as asked completes the range), **or** (c) the first set shows the top at the target reserve — its reps plus the reserve over target, at the same load — with the later sets holding up. Reps at the new load come from the last session's own sets (reps + reserve, uncapped Epley; never more than were done), never below the bottom of the range. If the increment is more than 7.5% of the load, first widen the range by 3 reps and wait for every set to complete it ((b) and (c) do not apply); the session keeps showing the plan's range and the short reason says why the reps go past it ("5 lb jump next, so 17 reps first"). Too easy (3+ in reserve) → add load now. A lift on two plan days with different rep ranges (a 7–12 day and a 10–15 day) progresses each day from its own last session in the last three weeks. |
| **Power (role)** | Swings, throws, jumps, cleans in the power slot | Fixed, crisp reps at the bottom of the range, never widened. One load step after two clean sessions in a row (every rep done at 3+ in reserve); hold when reps slowed; one step back when the reps fell 3+ short. Deload: fewer sets at ~90%. |
| **Top set + back-offs** | Main barbell/machine lifts with a strength emphasis, and advanced lifters with a balanced one | One top set at the day's target reps and reserve from the RIR-aware e1RM of the last top set; beat the reps → add load; back-offs at 90%. |
| **Reps → load** | Bodyweight reps | Add a rep a set to the top of the range; then the next ladder rung (no skipping more than one, difficulty at most one level above the lifter, equipment available), or external load where the gym allows it, or a slower tempo (3-second lowering, a pause) at the same range — never extended reps (`BODYWEIGHT_EXTEND` 0). An advanced rung (Nordic curls, pistols, archer push-ups) only for advanced lifters; a weighted rung starts with the smallest plate; rungs below the planned one trained in another slot (a stalled chin-up's eccentric pull-ups) never set this slot's rung. |
| **Time / distance** | Holds and carries | +5 s or +5 m per session to the cap, then load (carries) or hold quality. A carry under three quarters of its distance steps back one load, and holds that load for two full sessions before trying the heavier one again. |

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
widened range is complete, and reps drop to what the e1RM supports — or when the lifter said the
last set had 4 or more left (§3.6a, up to +25%). Starting loads from a known
or onboarding 1RM are the Epley load for the target reps + 2 in reserve **(owner)** (never above
80% of the 1RM); derived lifts get one more rep of margin; bodyweight estimates stay deliberately
light.

**RIR-aware e1RM.** A set of `r` reps with `k` in reserve counts as `r + k` reps for estimation,
capped at 12 total (never fewer than `r`); per-set RIR when logged, else the exercise's
post-exercise RIR on its last set. Benchmarks and RIR-less sets are unchanged. **PR rule**: PRs
compare the *performed* e1RM (reps actually done), so a higher reported RIR on the same
performance is never a PR. Strength scores and prescriptions use the RIR-aware estimate.
Everything the lifter reads as progress (Progress → Lifts, an exercise's history, Today's last
session) uses the performed e1RM too, so a lift's best and its latest record always agree.

**One measure per lift** (`engine/measure.ts`, **owner ruling**): est. 1RM only for loaded
compound lifts; power work (swings, jumps, throws) by the load moved for the prescribed reps, a
record being a heavier load at those reps; isolation and accessory work by its best set
("20 lb × 12"), progress being more load or more reps at the same load; bodyweight reps, holds and
carries as before. The measure comes from the exercise, never the session's role, so records,
the summary, Lifts, the exercise page, Today, history, share cards, the coach and MCP agree.
Accessory rep records need a previous set at the same load: the first set at a new, lighter load
is a baseline.

**The level and the change** (`selectors/lifts.ts`): a lift's level at a session is the best of
its last three non-deload sessions within six weeks, so one bad day or a deload week never pulls
it down and, after a layoff, it is only what was done since. The headline is the latest level and
the chart draws the level, so the chart ends on the headline. The change compares it with the
level at the start of the window (12 weeks, or the first session) and says since when ("+15 lb
since 5 Oct"). Right for 2 weeks (needs two), 8 weeks (from the first session) and 2 years (from
the level 12 weeks ago). Next-time steps read one way everywhere: "+5 → 135 lb", "+1 rep a set",
"+4 reps". Progression notes skip lifts not trained for four weeks.

### 3.5 Blocks and deloads (`engine/block.ts`)

- **(owner) Six training weeks, then a deload week.** Every generated and library plan has
  `blockWeeks: 6`.
- **(owner) Effort is fixed at 1–2 reps in reserve** (replacing the 3 → 2 → 2 → 1 ramp). Compound
  main and secondary lifts target 2 (the last set of the final training week may go to 1);
  accessories and isolation 1; core and carries 2; power 3; primer 4. Easier by design: a first
  exposure to an exercise and the first week back from a layoff 3, deload weeks 4, "run down"
  readiness +1. From 60, heavily spine-loaded main lifts hold at 2. Targets are stored on each
  `WorkoutSet.targetRir`. Since effort does not ramp, a block progresses through load and reps.
- **Deload week**: about half the sets, ~90% loads, RIR 4+, no top sets. The 90% is of the last
  normal session (this plan day's, for a lift on two days): a deload never adds load (a progression
  earned last time, or a first plate on a pull-up, waits for the next block), and a lift trained twice
  in the deload week is not lightened again from its first deload session.
- **After a deload** the next block restarts just above where the last one started, but never
  more than 5% under the peak (§6), with reps set from the e1RM at that load — or, when that is
  the peak's own load, the reps the peak earned (adjusted to the target reserve): inverting the
  12-rep-capped e1RM handed back fewer reps than were done before the deload.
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

- **Readiness** (`Workout.readiness`: great / normal / low). "Low" adds a rep in reserve to every
  working set (the load drops one rep's worth, ~3%, or the rep target drops by one when plates
  cannot go lighter) and trims the session, not every exercise (`lowReadinessTrim`): one working
  set comes off exercises with 3 or more sets, accessories first (then core, carries, secondary,
  main lifts; later exercises first), never more than ~25% of the session's working sets
  (`LOW_READINESS_MAX_SET_CUT`). Primers, power work and 2-set exercises keep their sets, so a
  session built from 2-set supersets loses little (the owner's full-body day: 28 → 25 sets, not
  16). Not applied in a deload week. "great" changes nothing. Via `buildWorkout({ readiness })` or
  `applyReadiness(workout, readiness, …)`.
- **Within a session** (`autoregulate`, `autoregulateExercise`): exactly 2 reps under the set's
  target → next set −5%, 3+ under → −10%; 2+ over at or above the target RIR → raise the next set
  by one increment (never more than 10%); a top set whose RIR-aware e1RM is more than 5% off plan
  recomputes the back-offs at 90% of what was earned (capped at +10%).
- **Stalls.** Three non-deload sessions without progress over the best before them, at 0–1 in
  reserve (each session's mean of set RIRs at 1 or under, so an easy session at the lighter load
  after a stall response is never "still stuck"): linear → reset 10%; double / top set → −7.5% and the rep range up
  by 2 for the rest of the block; stalled again on the shifted range → hold, then rotate to a
  close variation at the start of the next block (for that block); reps → load → step down a rung
  for higher reps. The rationale and `progressionInsights` say what changed and why.
- **Layoffs** (days since the last strength session; `layoffState`): 10–20 → loads −10%; 21–42
  → −20%; 43+ → −30% and the block restarts. Every tier does one fewer set and 2–3 in reserve for
  the first week back (the original spec reserved these for the shorter tiers; §6). Framed as
  "Welcome back". Scheduled deloads do not fall in a return week. `nextSession` reports
  `layoff` and `deload` using `asOf`.

- **Recovery** (`engine/recovery.ts`; the Train hub's card and Auto). Each session leaves a region
  a stimulus in hard-set equivalents: per set 1.0 for a region a primary muscle is in, 0.5 for a
  secondary-only region; easy sets (5+ in reserve) half; power 0.5 for its movers and 0.2 for its
  bracers; carries 0.3 for grip and traps, 0.15 for the core and shoulders that only hold position;
  a hinge a quarter set for the back (erectors held isometrically); the McGill primer 0.2. Four hard
  sets of primary work = fully fatigued (100); decay is linear over the region's base hours (24–72,
  stretched past 9 sets); sessions add up. The first version gave every region an exercise touched
  the session's full fatigue: a lower day with swings and carries read back 79%, shoulders 72% and
  arms 72% that evening; it now reads back 37% (recovering), shoulders 15% and arms 14% (fresh), and
  Auto picks upper because the legs are still recovering.

### 3.6a Finding the weight (`engine/calibration.ts`)

The first load of an unknown lift is a careful guess from bodyweight. Lifters differ far more than
their bodyweights do: against the app's own standards it is 80–90% of the right load for an average
lifter, 52–70% for a strong one, and too heavy for a weak one. "Too easy" cannot say how far off it
is, so at 10% a session a strong lifter used to need six weeks or more to reach a useful weight.

- **When** (`isFindingWeight`, derived): a loaded, rep-based lift that is not a primer, power work or
  a carry, with no effort answer yet or whose last session was at 3+ in reserve. Never in a deload,
  the first week back from a layoff, or a session logged after the fact.
- **The question** replaces "how did it feel?" for that lift: how many more could you have done?
  0 · 1–3 · 4–6 · 7–9 · 10+, stored as the set's RIR (0, 2, 5, 8, 10). Asked once per load
  (`asksForReserve`), so it stops when the weight stops moving; after a top set only once. A set of
  0 reps, or per-set effort of 0–2, answers it without asking (`reserveKnown`).
- **The correction** (`answerReserve`): within a rep of the set's target effort is right. Otherwise
  the working sets to come get the Epley load for their own target from all the reps the set had
  (`correctedLoadKg`, without the 12-rep cap), rounded down to real plates, at most +25% a set.
  Back-offs follow a corrected top set at 90%. Applied at once, with Undo.
- **Next session** (`recommendSets`): the last answer at the working load still at 4+ → the same
  correction instead of one step. A session that worked its way up counts from the load it ended
  on (`ExerciseSession.settledRirs`); one that came down because the first load left nothing
  counts from the lighter load (`ExerciseSession.eased`).

### 3.7 Warm-ups

Ramp sets scale with the working load relative to bodyweight (both hands for dumbbells): none
below ~0.4×; one (60% × 5) to ~0.8×; two (50% × 5, 75% × 3) to ~1.25×; three (40% × 5,
60% × 3, 80% × 2) above. Only the first loaded compound for each body region gets them. Lifters
60+ get one extra (a 4-step ramp from 30% × 8 at the top tier).

### 3.7b Changing today's session (`engine/today.ts`)

Real days rarely match the plan: thirty minutes, a hotel with dumbbells, legs still wrecked. One
sheet on the Train hub ("Change session") takes three choices with defaults — the session (the
plan's next day preselected, another plan day, or Auto / Full body / Upper / Lower / Push / Pull),
the minutes (the full session, or 30–90) and where (gym profiles, dumbbells only, bodyweight) —
and one primary action.

- **Fit to time** (`fitWorkoutToTime`): a built workout is trimmed to the minutes (within 5%) by
  role priority — accessory sets to two, the primer to one round, core and carry sets to two, a metcon
  to three rounds, secondary sets to two, the power movement, accessories, a metcon to two rounds,
  main lifts to three sets, core and carries, the primer, a strength day's station finisher,
  secondary lifts, main lifts to two sets, favourite accessories last. A metcon loses whole rounds,
  never one movement, and one with a run in it is the session and stays. Main lifts are never
  removed; a superset partner left alone becomes straight.
- **One-off by focus** (`focusDay`, `oneOffSession`): the plan generator builds the day from the
  lifter's own superset style, emphasis, rep range, favourites and avoided exercises, for the
  minutes and the place's equipment; of several candidate days the one trained least recently wins.
  The source week is sized from the minutes: under an hour a 3-day full-body or 4-day upper/lower
  week, an hour and more a 2-day week; push and pull from push/pull/legs. The focus's other muscles
  are excluded (no calf raise in a push session); power only when it matches the focus (none for
  pull); up to 35 minutes at most one primer movement (the rest belongs to the warm-up). `buildWorkout` then gives it per-set targets from history (1–2 in
  reserve), deload and layoff rules, and the time fit.
- **Metcon** (`metconDay`): a one-off built by `metcon.ts` (§3.9) for the minutes, the place and the
  run chosen in the sheet (1 km, 500 m or none; the lifter's preference to start), for any goal. The
  stations done least in the last two weeks come first.
- **Auto** (`autoFocus`): a half of the body that is still fatigued is left alone; otherwise the
  half clearly further below this week's bands wins (≥ 1.5× and ≥ 4 weighted sets), else full body.
  The sheet shows the one-line reason.
- **The programme**: a planned day (next or another) keeps its programme id and the plan carries
  on after it, as before. A one-off has no programme id: finishing it never moves the plan (the
  next planned day stays next, and the sheet says so), and its sets count toward the week's
  logged volume like any strength session.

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
| `race_strength_3day` | — (new, December 2026) | Race Strength & Metcon, 3 days |

Notable rebuilds: the novice program gained chin-ups, rows, face pulls and Romanian deadlifts
(pull ≥ push, hinge ≈ squat) and does two deadlift sets; the kettlebell program counts swings and
get-ups as power practice and adds goblet squats, push-ups, rows, presses and single-leg
deadlifts so every major muscle gets the minimum dose.

### 3.7c Next time, and sessions logged after the fact

- **One "next time"** (`engine/next-time.ts`). What goes up next time is not a guess from the last
  session: it is the engine's next prescription — the next build (`buildWorkout`, as Start builds
  it) of the first upcoming plan day that has the lift, as of now, or for a lift outside the plan
  what adding it by hand gives — compared with the lift's last session (`nextChangeFor`). The
  session summary, Today's "Next time" row and sheet, the increase notes, the exercise page and the
  MCP history tool all use it, so they name the same lifts and numbers as the next session. A
  simulated eight weeks checks it after every session (`next-time.test.ts`).
- **After the fact** (`engine/past.ts`). A session can be logged for an earlier time ("Log a past
  workout" in Change session: built as of that start) or re-dated at Finish ("Change date").
  `moveSessionTo` moves the start, the end and every set into the window, so records, streaks,
  weekly volume, block weeks and history — all derived from those times — follow. Not in the
  future; 5–300 minutes; up to a year back. No rests are timed for a session typed in afterwards.

### 3.9 HYROX: race weeks and metcons (`engine/metcon.ts`)

The race is eight 1 km runs, each followed by a station: ski erg 1,000 m, sled push 50 m, sled pull
50 m, burpee broad jumps 80 m, row 1,000 m, farmers carry 200 m, sandbag lunges 100 m, wall balls
100 reps. The `hyrox` goal builds the strength side of training for it. In the one small study so far
(11 recreational athletes, 2025, PMC11994925) finish times followed VO2max, endurance volume and body
fat, not lifting volume, so the lifting here is a dose that builds strength without costing the
runs. The longer runs stay where they were (Cardio); a run inside a metcon does not count toward the
weekly cardio minutes.

- **A metcon** is one superset done for time: two or three movements, usually opened by a run, for a
  number of rounds. It is stored as an ordinary superset — consecutive exercises, one
  `supersetGroup`, the `metcon` role, equal sets (the rounds) — so the logger, time model, editor and
  sharing need nothing new. There is no rest inside a round (15 s to reach the next movement in the
  time model) and 60–90 s after it.
- **The movements** (`pickMoves`): one that the legs limit, one that the grip limits and one that the
  lungs limit; in rounds of two, legs plus one of the others by turns. Two leg movements back to back
  after a run only stall. The least used stations come first, so a week goes round as many as it can.
- **What the gym lacks**: every station lists stand-ins in order (no sled: goblet squats for the
  push, dumbbell rows for the pull). A station the gym has beats a stand-in used as often. The plan's
  notes and each exercise's note say what stands in for what. A lifter who avoids running gets an erg.
- **Size** (`buildMetcon`): three movements when three rounds of them fit the minutes, else two; then
  the rounds that come closest, 3–6 (5 for a beginner, two more without a run). A metcon day gives the
  metcon 32–52 minutes and the rest to one main lift, hinge first, and a little upper body; up to 30
  minutes the metcon is the session.
- **The week** (`raceWeek`, preference `raceSessions`): `mixed` (default) alternates strength and
  metcon days, strength first; `strength` or `metcon` makes every day one kind. Strength days are
  full-body days without arm and shape work that **end with two stations** for 2–4 rounds and no run
  (`buildFinisher`). `metconRunM` is the run between rounds: 1,000 m (default), 500 m or none.
- **Lifts go heavy and low**: the goal's default emphasis is strength (4–6 reps), because the metcons
  already hold the high-rep work. Main lifts stop at four sets.
- **Not asked of a metcon**: reps in reserve, "how did it feel?", finding the weight. A run-down day
  leaves it alone; a deload takes rounds off, not metres. Its movements never rotate.
- **The audit** checks a race plan for what cannot be done (equipment, prescriptions, empty days,
  repeats). What makes a lifting plan wrong — a muscle under the floor, a missing pattern — is a note
  here, and a `stations` row counts how many of the eight the week trains.

## 4. Proof

- **Audit matrix** (`generator.audit*.test.ts`, `testing/plan-checks.ts`): 2–6 days × 30–90
  minutes × five goals × three experience levels × three equipment presets × three ages (3,375
  plans), with the split and the superset style rotating through the cells so every combination
  appears. Hard assertions: no audit errors; **no day over +10%** at any day count; a day under
  −10% only as a flagged short day; for 45 minutes and up at 3–4 days, no muscle more than 15%
  above its band top, none under the 4-set floor, and at least 90% of muscle rows in band.
  **Preferences matrix** (`generator.preferences.test.ts`): 2/3/4 days × every split × every
  superset style × strength/hypertrophy × 30–90 min × full gym/dumbbells with the rep range
  rotating (900 plans), same assertions. Library programs pass the audit (`programs.test.ts`).
  HYROX has its own matrix (`metcon.test.ts`: four gyms × 2–4 days × 30–90 min × the three session
  types, levels and runs rotating), because its days are built and judged differently.
- Result on the test matrices (2–4 days; volume rows at 45 min+, 3–4 days), before → after this
  revision: days over +10%: 129 (98 plans, 128 of them 30-minute days) → 0; plans with audit
  errors under rotating splits/styles: 20 → 0; muscle rows in band 49.8% (68.0% when the old plans
  are scored with the new accounting) → 93.9%; rows more than 15% over the band top 1,251 (568) →
  0; rows under the 4-set floor 1,227 (351) → 0.
- **Simulation harness** (`engine/simulate.ts`, test-only and the dev demo seed): a lifter with a simple
  strength-response model (true capacity set so the first prescription leaves ~4 in reserve; target
  reps done when able, half a rep of fatigue per later set; honest RIR reported as 0–3; +0.8%
  capacity per trained week (3× that in a lift's first four trained weeks: a lifter on a new plan
  relearns the movement fast, which is what makes the demo's main lifts move most weeks), a set
  counted as hard on its true margin (easy deload sets do not drive gains), power work set well
  under its limit, carries adapting; −1% per week away; optional ceilings; seeded adherence). 24-week
  assertions (`simulate.test.ts`): main-lift e1RM rises > 8%; no working-load jump over 10% except
  ladder changes and equipment-forced increments; deloads at weeks 7, 14 and 21 with < 65% of the
  sets, lighter loads and RIR ≥ 4; working sets at 1–3 in reserve outside deloads; a three-week
  layoff produces a "Welcome back" ramp (> 10% lighter, then climbing); a capped lift triggers the
  stall response; dumbbell-only and bodyweight-only lifters progress (bodyweight climbs a ladder);
  run-down readiness trims at most ~25% of the session's sets (3+-set exercises, accessories
  first) and lightens or eases every exercise; three run-down sessions
  bring the deload forward.
- **Finding the weight** (`simulate.test.ts`, `SimLifter.strength`): the harness above sets the
  lifter's strength from the first prescription, so it cannot see a wrong first guess. These lifters
  have true 1RMs from the app's own standards instead, both sexes: at the 50th percentile the last
  set of session one is at 92% or more of the right load; at the 75th and 90th, session two; at the
  25th the too-heavy guess comes down after one set. After that, never more than 6% over.
- **Deload calendar** (`block.test.ts`): weeks 7/14 with full adherence; a 50% week in week 4
  moves the deload to week 11; ~65% for three weeks cuts it and restarts the count; 70% and 75%
  still deload; exactly 60% is light.
- **Session shape** (`checkShape` in both audit matrices): every day within its exercise cap, never
  three near-identical exercises, and (up to three days a week, past the compact length, outside a
  minimum-dose plan) no more than one big-mover fragment over the allowance. Catalogue invariants
  (`exercises.test.ts`): per-hand load only with dumbbells, kettlebells or cables; single-leg and
  single-arm work tagged unilateral; every entry with a pattern, a lead muscle and cues.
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
- `Preferences.raceSessions`, `Preferences.metconRunM` (HYROX and metcons, §3.9); new values of
  existing types: goal `hyrox`, role `metcon`, pattern `cardio`, equipment `ski_erg` and `sled`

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
- **Progression review** (third revision): a once-a-week double-progression lift took longer than
  a block to complete its range because load waited for every set to reach the top while the
  engine's own targets fell half a rep per set, and the effort check inverted a 12-rep-capped
  e1RM (12 reps at 2 in reserve read as "10 possible"). In the demo the intermediate's bench sat at
  110 lb for seven sessions. Rules (b) and (c) in §3.4 and the post-deload "earned reps" fix it;
  the demo bench now goes up within the first block. Power work no longer runs double progression
  with range widening (swings had crept to 13 reps).
- **Short sessions** (second revision): the first version kept the primer, power, carry and three
  anchor lifts fixed in every day, so a 2 × 30 plan for a 62-year-old estimated at 45 and 40
  minutes and was merely flagged. Anchors are now elastic and rotate across the week (§3.2), and
  "runs long but flagged" no longer exists. The same plan now runs 31 and 33 minutes.
- **Accounting and bands** (second revision): glutes assist in bilateral squats and
  hamstring/back-led hinges; rows credit the traps; traps and forearms run from the floor to the
  band top; the core band top is 25% higher; scapular isolation counts as pulling (§3.1).
- **Volume by search, not by fill order** (second revision): the deficit fill alone overshot back,
  glutes, hamstrings and shoulders (half-credits from later picks were not foreseen) and satisfied
  pull ≥ push by adding rows. The rebalancing search (§3.3) fixes both.

## 7. Lifter preferences

All optional on `Preferences`; the generator reads them, and absent values keep the old
behaviour.

- **Superset style** `supersetStyle: "none" | "some" | "mostly"` (`enableSupersets` true ≈
  "some", false = "none"; `supersetStyle` wins when set). "some": antagonist accessories only.
  "mostly": after the primer the day is organised as A1/A2, B1/B2… pairs by greedy best-score
  matching. Prefer antagonists (horizontal push + pull, vertical push + pull, quads + hamstrings,
  biceps + triceps; flies count as pressing and rear-delt flies as pulling), then non-competing
  upper + lower pairs, then core. Never pair two exercises sharing a primary muscle, two heavily
  spine-loaded lifts, two grip-limited lifts, or two main lifts. **Never let a partner degrade a
  heavy lift** (`degradesLift`): no core or carry work next to a free-weight squat or hinge (a
  Pallof press with the leg press is fine, with the deadlift it is not), no grip work (curls,
  rows, forearm work) next to a hinge held in the hands. **One station** (`stationsCompatible`):
  a barbell, machine or cable station pairs with portable work (dumbbells, kettlebells, bands,
  medicine ball, bodyweight, pull-up bar) and two cable moves share a stack; never two barbells,
  two machines, or a bar with a machine or cable. With a strength emphasis the first main lift
  stays straight with full rest; other mains pair only with a low-fatigue or non-competing
  movement (or their antagonist press/pull). Primer and power stay straight. A leftover small
  isolation or core move joins a pair of small moves as a tri-set; a compound with two
  isolations only when time requires it. The generator equalises partners' set counts where one
  more (or one fewer) set keeps every muscle in band (partners two sets apart pair as they are).
  Blocks run in role order and **the day never ends on a main lift, a heavy squat or hinge, or
  power work** when lighter work exists. Rest: 30 s between partners, then 60 s (accessory pair),
  75 s (compound pair), 90 s with a main lift (120 s with a strength emphasis). The time model
  counts the saving, and the generator spends it on volume. Favourites-first is untouched
  (pairing never changes a choice). "some" also pairs a carry with a core or small finisher.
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

- **HYROX** `raceSessions: "mixed" | "strength" | "metcon"` takes the split's place and
  `metconRunM: 1000 | 500 | 0` is the run between rounds (§3.9). Changing the goal moves an emphasis
  and rep range still at the old goal's default to the new one's (`prefsForGoal`).

## 8. Volume tracking

`selectors/volume.ts` reports what was actually done — plain serialisable objects for the
Volume view, the coach context and the MCP tools:

- `sessionVolume(workout)` → `{ workoutId, startedAt, workingSets, hardSets, muscles, patterns,
  volumeLoadKg, isDeload }`.
- `loggedVolume(data, { asOf, weeks })` → `{ asOf, weeks: [{ week: "2026-W48", start, end,
  sessions, workingSets, hardSets, volumeLoadKg, deload, muscles: [{ muscle, sets, min, max,
  status }], patterns, sessionsDetail }] }` (oldest first; the last is the week in progress).
- `plannedVsLogged(data, asOf)` → `{ week, programId, planned, logged, remaining, projected,
  totals, remainingDayIds }`. **Logged** is every completed strength session this ISO week,
  whichever program (or none) it came from — switching program mid-week does not reset the week.
  **Remaining** is the active plan's next days, one per session the lifter is still likely to
  train: the plan's days per week minus the strength sessions already done this week, never more
  than the calendar days left (and not a second one today once a session is logged).

All selectors take `asOf` as inclusive to the end of its minute (`throughMinute`): screens pass a
time rounded down to the minute and a session started earlier in that minute still counts.

A logged set is hard at RIR ≤ 4 or unknown (own RIR, else the exercise RIR on its last set);
primer and power are not hard sets, a metcon set counts half and a run or erg nothing. Volume load = Σ load × reps in kg; per-side exercises count
both sides; bodyweight exercises count only added load; holds and carries add none.

**AI plans** (`coach/plan.ts` `planIssues`): one rule set. A plan from the model must match what
was asked (days, session length, a 3–8 week block) and pass `auditProgram` for the request's
goal — the same audit the generator runs on its own plans — so a carry, bracing core and a power
movement are required for longevity and general fitness, not for hypertrophy or strength. The
superset style ("mostly" = built from pairs) is the one preference rule on top
(`src/server/coach/plan-rules.ts`). The fake provider returns engine-built plans unchanged.

**Coach context** (`coach/context.ts`): `buildCoachContext(data, asOf, { training: true })` adds
a bounded `training` section (`buildCoachTraining`): this ISO week's hard sets per muscle —
planned for the full week, logged so far, projected with the sessions still to come — against the
band with a status for each, totals, the block position and deload status with its reason and
plain-language detail, the programming preferences (and a one-line summary) and the effort
standard (1–2 reps in reserve). One row per muscle group, clipped text, about 2 KB. It is opt-in
because the server validates the context with a strict schema: the client passes the option and
the server schema adds the field.

## 9. Wording helpers

- `formatTarget(range | n, unit)` / `formatRange(min, max)` / `targetUnitFor(def)`
  (`engine/format.ts`): the single formatter for rep, time and distance targets — "8–12 reps",
  "1 rep", "20 s", "30–40 m", never "8–8". Every rationale in `progression.ts` and `weights.ts`, the
  coach context and the plan renderer use it. `formatAmount(min, max, tracking)` is the same for a set
  without its unit word ("8–12", "45 s", "20–30 m", "1 km").
- `describePlanPreferences(prefs, { goal, withMinutes })` (`engine/describe.ts`): "Full body, 3
  days, hypertrophy, 7–12 reps, mostly supersets", resolving unset preferences the way the
  generator does. `describeProgression(mode)`: one plain line per progression mode.
- **Bodyweight** (`selectors/current.ts`): the newest explicit weight entry on or before the day
  wins (latest day, then latest edit); the profile's `massKg` is only the fallback (onboarding, or
  someone who never logs a weight). Editing an unrelated profile field no longer lets an old
  profile weight win.
