# `src/domain` — API reference

Pure TypeScript: no React, no DOM, no I/O, no clock. Every function that depends on time takes
an `asOf` / `now` timestamp. Everything is re-exported from `@/domain` (`src/domain/index.ts`).

**Conventions**

- Storage is SI: kg, m, s, cm. Convert at the edge with `units.ts` (`formatMass`, `fromDisplayMass`, …).
- Loads for `perSide` exercises are per hand / per side.
- Rep targets follow the exercise's `tracking`: `weight_reps` / `bodyweight_reps` → reps,
  `duration` → seconds, `carry` → metres.
- Only checked-off (`completedAt`) **working** sets in non-deleted records count anywhere.
- Lift benchmark results (onboarding 1RMs for `bench_press`, `back_squat`, `hex_bar_deadlift`)
  are e1RM sources exactly like logged sets.
- Scores are integers 0–100 or `null` ("not enough data"). Show `—` for null.
- Percentile functions return unrounded numbers; round for display.
- Favourites dominate every automatic exercise choice — in slots whose role suits them
  (`suitsRole`: a heavy lift is never a power movement, a power movement never a strength slot);
  avoided exercises are never chosen automatically (see `selectors/exercises.ts`, `engine/generator.ts`, `engine/rotation.ts`).

---

## `units.ts`

| Export | Description |
|---|---|
| `kgToLb(kg)`, `lbToKg(lb)`, `mToMi`, `miToM`, `mToKm`, `kmToM` | Exact conversions. |
| `toDisplayMass(kg, unit)` / `fromDisplayMass(value, unit)` | kg ⇄ the user's mass unit. |
| `toDisplayDistance(m, unit)` / `fromDisplayDistance(value, unit)` | m ⇄ mi/km. |
| `cmToFtIn(cm) → {ft, in}`, `ftInToCm(ft, in)` | Height. |
| `roundToIncrement(value, inc, mode?)` | Nearest/down/up multiple. |
| `roundTo(value, decimals)` | Float-safe rounding. |
| `isBarbellLoaded(exercise)` | Barbell or trap bar. |
| `displayIncrement(exercise, unit)` | Plate step in the display unit (5 lb / 2.5 kg barbells, exercise increment otherwise). |
| `roundLoadKg(kg, exercise, unit, mode?)` | Plate-aware rounding done in the display unit, returned in kg. |
| `displayMassValue(kg, unit)` | Display number (≤ 1 decimal). 225 lb survives kg storage as 225. |
| `formatMass(kg, unit, {withUnit?})` | `"225 lb"`. |
| `formatDistance(m, unit)`, `formatDuration(s)`, `formatPace(durationS, distanceM, unit)`, `formatSplit500(durationS, distanceM)`, `paceSecondsPer(...)` | Formatters. |
| `PLATES`, `defaultBarKg(unit)`, `platesFor(totalKg, unit, barKg?) → PlateBreakdown` | Plate calculator (per-side plates, loadable total, remainder). |
| `ageFrom(birthYear, asOf)` | Whole years. |
| `dayKey(ts)`, `parseDayKey(key)`, `startOfDay`, `addDays`, `addDaysToKey` | Local calendar days (DST safe). |
| `startOfMonth`, `addMonths(ts, n)` | Calendar months (local midnight on the 1st). |
| `startOfIsoWeek`, `endOfIsoWeek`, `isoWeek → {year, week}`, `isoWeekKey → "2026-W48"`, `weeksBetween(a, b)` | ISO weeks (Monday start, local). |
| `MS_PER_MIN`, `MS_PER_HOUR`, `MS_PER_DAY` | Constants. |

## `records.ts`

`isLive(r)`, `workoutsAsOf(workouts, asOf?)` (live, started ≤ asOf, oldest first),
`setTime(set, workout)`, `completedWorkingSets(exercise)`, `completedWorkingSetsAsOf(exercise, workout, asOf)`,
`isCompletedSession(workout)`.

## `catalog/exercises.ts`

| Export | Description |
|---|---|
| `EXERCISES`, `EXERCISE_BY_ID` | 242 built-in exercises (every id from the iOS library kept). Every entry has aliases. |
| `ALL_MUSCLE_GROUPS`, `ALL_PATTERNS`, `ALL_EQUIPMENT`, `EQUIPMENT_PRESETS` | Enumerations; presets `full_gym`, `race_gym` (everything: the full gym plus sled and ski erg), `dumbbells_home`, `bodyweight_only`. |
| `MUSCLE_GROUPS`, `MUSCLE_GROUP_BY_ID` | `{id, label, region, sides: ("front"\|"back")[]}` for browse-by-muscle and the body map. |
| `getExercise(id, custom?)` | Built-in, then custom (`CustomExercise[]` or definitions). |
| `allExercises(custom?)` | Built-in + live custom. |
| `isAvailable(exercise, equipment)` | Gym has all equipment (bodyweight implied). |
| `difficultyRank(level)` | 0/1/2. |
| `searchExercises({query, muscle, includeSecondary, pattern, equipment, uses, maxDifficulty, custom})` | Name/alias/id search; name-prefix, then whole-word name matches, then alias matches. |
| `alternativesFor(exercise, {equipment, exclude, excludeMuscles, maxDifficulty, favorites, avoid, custom, limit})` | Same pattern + shared primary muscle + available; favourites first; avoided dropped. |
| `similarExercises(exercise, n?, custom?)` | Same pattern and overlapping muscles, any equipment (detail page). |
| `loadSides(def) → 1 \| 2` | Times a logged load is lifted per set for volume load: 2 for per-hand (`perSide`) or one-side-at-a-time (`unilateral`) work. |

Catalogue semantics (enforced by `exercises.test.ts` "catalogue invariants"): `perSide` means the
load is per hand or per implement side — only dumbbells, kettlebells or cable handles, never a
barbell, trap bar, machine or unloaded work; the `unilateral` tag means the work is done one side
at a time (reps and time per side). Every entry has a pattern, a lead muscle and cues; isolation is
never compound; increments fit the implement.

## `catalog/benchmarks.ts`

`BENCHMARKS` (13), `BENCHMARK_BY_ID`, `getBenchmark(id)`, `CREDO_TEN` (the ten, display order),
`LIFT_BENCHMARK_IDS`, `liftBenchmarksFor(exerciseId)`. Units: lifts = e1RM kg; `farmer_carry` =
kg per hand over 40 m; `row_1000m` = seconds (lower is better); `norwegian_4x4` = average watts
(scored per kg); `vo2max` = ml/kg/min; holds = seconds.

## `catalog/programs.ts`

`PROGRAM_TEMPLATES` (9 library programs, each passing `auditProgram`, `blockWeeks: 6`, roles and
progression modes on every exercise), `PROGRAM_ALIASES` (retired id → current id; ids are
stable so far), `getProgramTemplate(id)` (follows aliases),
`instantiateProgram(template, now, {id?}) → Program` (source `"library"`, namespaced day ids).
Invariant: `days.length === daysPerWeek`. Names are descriptive (no people or products) — see
`docs/PROGRAMMING.md` §3.8 for the renames.

Exercises: `LADDERS` (bodyweight progressions, easier → harder) and `ExerciseDefinition.ladder`
on every member of a ladder.

*(Also in `catalog/`: `mobility.ts` and `protein-sources.ts`, owned by the stability/protein workstream.)*

## `engine/`

The strength engine is specified in `docs/PROGRAMMING.md`. Effort target: 1–2 reps in reserve;
deload after six training weeks; everything below is pure and takes `asOf`/`now`.

### `roles.ts`
`ROLES`, `roleRank(role)`, `inferRole(exercises, index, custom?)` (role for plans that do not
say), `progressionModeFor(def, role, experience, emphasis?)`, `emphasisForGoal(goal)`,
`planeOf(def)` (push/pull × horizontal/vertical), `isBracingCore`, `isPower`, `suitsRole(def, role)`,
`isUnilateralLower`, `isAxiallyLoaded`, `isGripLimited`, `stationOf`, `bodyHalf`, `loadsHeavy(def)`
(barbell, trap bar or machine), `favoriteSuitsSlot(fav, original, role)` (`suitsRole`, and a main
lift that loads heavily is replaced only by a favourite that does too). `loadingStyle(def)`
(barbell, machine, cable, free weight, band, bodyweight), `angleOf(def)` (incline, decline, flat),
`nearDuplicate(a, b)` (the same job in one session: movement, plane, loading — barbell and
dumbbells as one, bodyweight squats and lunges as free weight — angle, laterality, lead muscle;
isolation by muscle) and `redundantGroups(defs, same?)` (groups of two or more; three is an audit
error).

### `volume.ts` — volume model and plan audit
| Export | Description |
|---|---|
| `VOLUME_BANDS`, `SMALL_MUSCLES` (biceps, triceps, calves), `INDIRECT_MUSCLES` (traps, forearms: floor-to-top band, target at the floor), `CORE_TOP_FACTOR` (1.25), `MAJOR_MUSCLES`, `EMPHASIS_TARGET`, `MIN_EFFECTIVE_SETS` (4), `SESSION_SET_SOFT_CAP` (10), `SESSION_SET_HARD_CAP` (14), `EXCESSIVE_FACTOR` (1.5) | Tuning constants with sources in the file. |
| `volumeTargets({goal, experience, emphasis?, focusMuscles?, excludeMuscles?}) → Record<muscle, {min, max, target, focus, excluded}>` | Weekly bands. |
| `weeklyVolume(program, custom?) → {muscles, patterns, planes, perDay, totalSets, hardSets, pullForBalance?}` | Hard sets (primary 1.0, secondary 0.5; primer, power, runs and ergs excluded, metcon sets count half: `hardSetCredit` in `roles.ts`; `pullForBalance` adds scapular isolation to the pull pattern for the pull ≥ push rule). |
| `auditProgram(program, {goal, experience, emphasis?, focusMuscles?, excludeMuscles?, equipment?, sessionMinutes?, age?, custom?}) → ProgramAudit` | `{ok, volume: [{muscle, sets, min, max, target, status, maxPerSession}], patterns, planes, dayMinutes: [{dayId, label, minutes}], balance: [{key, label, status, detail}], errors: [{level, code, message}], notes, totalSets, hardSets}`. Use on generated, library, custom and AI plans. |
| `muscleCredit(def, muscle)`, `glutesAssist(def)`, `rowsTrainTraps(def)` | The accounting rules: hinge back 0.5, glutes 0.5 in bilateral squats and hamstring/back-led hinges, rows give the traps 0.5. |
| `creditSets`, `exerciseCredit`, `zeroMuscles` | Helpers. |

### `metcon.ts` — metcons and the race week (PROGRAMMING.md §3.9)
A metcon is an ordinary superset with `supersetGroup: METCON_GROUP`, role `"metcon"` and equal sets (the rounds).
| Export | Description |
|---|---|
| `RACE_STATIONS`, `stationMove(station, canDo, taken?)`, `pickMoves(count, canDo, used, turn?)` | The eight stations with their stand-ins, and the movements of one round. `canDo(def)` is the gym and the lifter; `used` (a `StationUse`) spreads a week over the stations. |
| `buildMetcon({minutes, limit?, runM, experience, canDo, used, turn?})`, `buildFinisher(...)`, `metconBlock(spec)` | A metcon that fills the minutes; the two stations that end a strength day; the exercises of either. |
| `raceWeek(daysPerWeek, sessions?)` | Strength and metcon days of the week with their labels. |
| `isMetcon(e)`, `stationsTrained(program)`, `stationUse(ids)` | Reading a plan or log. |
| `metconSwaps(id, canDo)`, `metconTarget(def, replaced)`, `metconNote(def, replacedId)` | What can take a movement's place, and its target and note there. |
| `editDayExercise(exercises, index, patch)` | One edit to a plan day that keeps a metcon's rounds and rest shared. |
| `RACE_SESSIONS`, `METCON_RUNS`, `DEFAULT_RACE_SESSIONS`, `DEFAULT_METCON_RUN`, `MIN_ROUNDS`, `maxRounds` | Choices and limits. |

### `time.ts` — the time model
`estimateSessionMinutes(dayOrWorkoutOrExercises, {custom?, age?})` (the single source for every
screen), `estimateSessionSeconds(...) → {totalS, blocks: [{exerciseIds, seconds}]}`,
`fitsSession(minutes, sessionMinutes)`, `predictedWarmups`, `rampCount(load ÷ bodyweight)`,
`setSeconds`, `sidesPerSet`, `timedItems`, and the constants (`SECONDS_PER_REP` 3.5,
`TRANSITION_S` 90, `SUPERSET_PARTNER_REST_S` 30, …).

### `block.ts` — blocks, effort, deloads, layoffs
| Export | Description |
|---|---|
| `deloadStatus(data, program, asOf) → DeloadStatus` | `{isDeload, reason: "scheduled"\|"regression"\|"readiness"\|null, skipped: null\|"light_week"\|"low_volume"\|"layoff", weekInBlock: 1…6 \| "deload", blockNumber, weeksUntilDeload, trainingWeeks, blockWeeks, plannedWeeklySets, detail, history: [{start, kind, hardSets, fraction}], position}` — derived from logged calendar weeks. |
| `blockStatus(data, asOf)` | `deloadStatus` for the active program (or null). |
| `blockPosition(programState, program, data?, asOf?)` / `blockPosition(week, blockWeeks)` | `{weekInBlock, blockNumber, weeksUntilDeload, isDeload, detail}`. |
| `targetRirForSet(i, sets, ctx)`, `targetRirs`, `RIR_TARGET`, `rirPhrase(rir)` | Effort targets (1–2 in reserve and the exceptions). |
| `layoffState(workouts, asOf, daysPerCycle?) → {tier, gapDays, returnedAt, sessionsSince, loadCut, firstWeek, restartBlock, repeatWeekOne, lastBefore}` | 10/21/43-day tiers. |
| `deloadSets`, `DELOAD_SET_FACTOR`, `DELOAD_LOAD_FACTOR`, `LIGHT_WEEK_FRACTION` (0.6), `LOW_VOLUME_FRACTION` (0.7), `REGRESSION_DROP`, `LOW_READINESS_RUN`, `positionFromWeek`, `isScheduledDeloadWeek` | Constants and helpers. |

### `progression.ts` — per-set targets
`recommendSets(exercise, ctx) → {exerciseId, mode, massKg, sets: [{kind: "top"|"backoff"|"straight", massKg, reps, rir}], repRange, rationale, brief, source, ladder, stall, firstExposure}`.
`brief` is the decision in one line (≤ `BRIEF_MAX` = 60 characters, e.g. "Hold 80 kg, add reps to 12"),
shown by default; `rationale` is the full reasoning, shown on tap. Sessions store it as
`WorkoutExercise.rationaleShort`; `briefRationale(e)` reads it (or shortens an older record's
rationale), `withNote(brief, note)` appends "eased today" and the like.
`ctx` extends the load context with `role`, `progression`, `emphasis`, `sets`, `position`,
`deload`, `layoff`, `lowReadiness`, `targetRir`, `equipment`, `usedIds`, `avoid`, `programDayId` and
`dayRanges` (a lift on two plan days with different rep ranges progresses each day from its own
last session; `dayRangesFor(programs, exerciseId)` in `session.ts` builds the map). A deload is
~90% of the last normal session and never adds load. `widened` marks a range widened before a big
load step (the session keeps the plan's range; the reason says why reps go past it). Also
`detectStall`, `estimateStart`, `linearTarget`, `stepKg`, `MAX_JUMP` (10%), `LARGE_JUMP` (7.5%),
`WIDEN_REPS`, `BACKOFF_FACTOR`, `STALL_DROP`, `RESTART_FLOOR`, `SAME_RANGE_DAYS`, `START_RIR`, and the start factors
(`EXPERIENCE_FACTOR`, `CONSERVATIVE_START`, `sexFactor`, `ageFactor`, `DERIVED_RATIOS`).

### `supersets.ts`
`supersetStyleOf(prefs)`, `applySupersetStyle(exercises, style, {emphasis?, allowCompoundTriSets?, growPartners?})` (none / some /
mostly pairing rules), `compatiblePartners(a, b)` (shared primaries, spine load, grip, pre-fatigue), `goodPair(a, b)` (plus one station),
`degradesLift(lift, partner)`, `needsBrace`, `needsGrip`, `taxesGrip`, `taxesBrace`, `stationsCompatible(a, b)`, `pairScore(a, b)`, `groupSupersets`.

### `format.ts`, `describe.ts` — wording
`formatTarget(range | n, unit?)`, `formatRange(min, max)`, `targetUnitFor(def)` — the one
formatter for rep / second / metre targets (never "8–8"); `formatAmount(min, max, tracking)` the same
without the unit word for reps ("8–12", "45 s", "20–30 m", "1 km"). `describePlanPreferences(prefs, {goal?, withMinutes?})`
→ "Full body, 3 days, hypertrophy, 7–12 reps, mostly supersets"; `liftingStyleParts(prefs, {goal?})` → the
same without the schedule, as `[split, emphasis, reps, supersets]`; `describeProgression(mode)` → one plain line.

### `plan-preferences.ts` — the plan forms' model
`PlanDays` (2–4), `PlanPrefs`, `PLAN_DAYS`, `SESSION_MINUTES`, `SPLITS_FOR_DAYS` (valid splits per
day count, recommended first), `validSplit(split, days)`, `planPrefsOf(prefs, goal)` (defaults
from the goal), `defaultRepRangeFor(current, emphasis)`, `prefsPatch(p)` (keeps `enableSupersets`
consistent), `prefsForGoal(p, from, to)` (a goal change moves the emphasis and rep range that were
still at the old goal's default). `raceSessions` and `metconRunM` apply to the HYROX goal and to metcons. The choice wording lives in `src/lib/programming.ts`.

### `plan-analysis.ts`
`bandStatus(sets, min, max, excluded?)`, `contributors(program, muscle, custom?)` (which exercises
give a muscle its hard sets), `auditContextFor(data, now, equipment?)`, `planChanges(before, after)`,
`ladderMove(day, index, exerciseId)`.

### `e1rm.ts`
| Export | Description |
|---|---|
| `epley(kg, reps)`, `loadForReps(e1rm, reps)` | Epley and its inverse. |
| `setE1rm(set, fallbackRir?)` | RIR-aware: reps + RIR, capped at 12 total. `effectiveReps(reps, rir)`, `RIR_E1RM_REP_CAP`. |
| `performedE1rm(set)` | Reps actually done (used for PRs). `setRirs(sets, exerciseRir)`. |
| `e1rmSources(workouts, exerciseId, {since, asOf, benchmarks}) → E1rmSource[]` | Every data point (sets and lift benchmarks), with bodyweight at the time. |
| `bestE1rm(workouts, exerciseId, query) → E1rmSource \| null` | Best in a window. |
| `exerciseHistory(workouts, exerciseId, {asOf, custom}) → ExerciseSession[]` | Per session: best set, e1RM (RIR-aware), `performedE1rmKg`, top load, volume, sets, reps, `setRirs`, RIR, max hold/distance, target. |
| `loggedExerciseIds(workouts, asOf?)` | Exercises with any completed set. |

### `measure.ts` — one measure per lift
`liftMeasure(def) → "e1rm" | "load" | "best_set" | "reps" | "duration" | "distance"`, decided by the
definition alone (never the session's role), read by records, Lifts, the exercise page, Today,
history, share cards, the coach and MCP: est. 1RM only for loaded compound lifts; power work
(`isPower`) by the load moved for the prescribed reps; isolation work by its best set; bodyweight
reps, holds and carries as before. `measuredBySet(measure)` is true for `load` and `best_set`.

### `prs.ts`
`personalRecords(workouts, {asOf, benchmarks}) → PersonalRecord[]`, `prsForWorkout(workouts,
workoutId, benchmarks?, custom?)`, in the lift's measure. `e1rm` lifts: a new all-time best
*performed* e1RM of an exercise that already had one (benchmarks are baselines; a higher reported
RIR alone is never a PR). Set-measured lifts (`isAccessoryForRecords`) get set records, stored as
`kind: "reps"`: more reps than ever at that load or heavier, at a load used before (`previousReps`;
`best_set` only), or a heavier load than ever for the prescribed reps (`previousReps` null; power
and accessory). `recordKind(pr) → "e1rm" | "reps" | "load"` names them for wording;
`setRecord(measure, set, prior, targetReps)` is the one rule, shared with the live logger.

### `weights.ts`
| Export | Description |
|---|---|
| `recommendedLoad(exercise, ctx) → {massKg, rationale, brief, source}` | The first working set of `recommendSets` (double progression when the context has no role or mode). |
| `repRangeFor(exercise, {repRange, role, age?})`, `REP_RANGES`, `defaultRepRange(emphasis)`, `ageRepFloor(age, kind)` | Preferred rep ranges and age floors. |
| `goalRepRange(goal, exercise)`, `targetIntensity(goal, repMax)`, `GOAL_SCHEMES` | Goal defaults (hand-added exercises). |
| `autoregulate(set, target, {exercise?, unit?, rir?, targetReps?, targetRir?}) → {action: "reduce"\|"increase"\|"increase_next_session"\|"hold", suggestedKg?, message}` | Live hint after a set. |
| `autoregulateExercise(workoutExercise, setId, {def?, unit?}) → {exercise, hint}` | Applies the hint to the remaining sets; recomputes back-offs from an actual top set. |
| `warmupSets(workingKg, exercise, unit?, {bodyMassKg?, age?})`, `WARMUP_RAMPS` | Ramps by load relative to bodyweight (legacy 50/70% without `bodyMassKg`). |
| `loadStepKg(exercise, unit)`, `displayLoad(rec, unit)`, `DERIVED_START_CAP` | Logger helpers. |

### `recovery.ts`
`regionRecovery(workouts, asOf, {custom?}) → RegionRecovery[]` (six regions; fatigue follows the
stimulus: primary 1.0 / secondary 0.5 per set, easy sets half, power 0.5/0.2, carries 0.3/0.15,
hinges a quarter set for the back, 4 hard sets = fully fatigued, sessions add up),
`exerciseStimulus(def, exercise, sets)`, `initialFatigue(stimulus)`, `recoveryHours(region, stimulus)`,
`FULL_FATIGUE_SETS` (4), `regionOf(muscle)`, `recoveryStatus(fatigue)`, `fatiguedRegions(list)`,
`BASE_RECOVERY_HOURS`, `REGIONS`.

### `rotation.ts`
`rotateExercises(day, {week, variety, equipment?, excludeMuscles?, maxDifficulty?, custom?, exercisePrefs?}) → ExerciseSlot[]`
(`{originalExerciseId, exerciseId, pinned, rotated, favorite}`), `rotationCycle(week, variety)`,
`rotationPeriodWeeks(variety)` (low: never, medium: 3 weeks, high: 2 weeks), `isPinned(id)`, `PINNED_EXERCISE_IDS`,
`rotationFits(original, alt)` (a real alternative: same job, never a ladder move or a hard rung,
similar load capacity and steps). `buildWorkout` never rotates a main lift and caps rotated-in
exercises at the lifter's level.

### `generator.ts`
`generateProgram(profile, preferences, gym | equipment[], {now?, id?, exercisePrefs?}) → Program`
and `generateProgramWithReport(...) → {program, audit, dayMinutes, minimumDose, shortDays, notes, belowBand?, fullPrimerDays?}`
(every day within ±10% of the session length unless a flagged short day; `belowBand` names the major muscles a minimum-dose plan leaves short; `fullPrimerDays` where the McGill primer runs in full when it rotates).
`profile` takes `experience`, `goal` and optionally `birthYear` (age adjustments); `preferences`
optionally `supersetStyle`, `split`, `emphasis`, `repRange`. `splitFor(daysPerWeek, split?)`,
`DEFAULT_BLOCK_WEEKS` (6), `COMPACT_SESSION_MINUTES` (35), `BRIEF_SESSION_MINUTES` (50), `FAVORITE_RATIONALE`,
`exerciseCapFor(minutes, style?, daysPerWeek?, emphasis?)` (strength exercises a session holds:
5–9, see PROGRAMMING.md §3.3), `twoSetAllowance(work)` (a third), `isFragment(sets, sessionsForMuscle)`,
`BIG_MOVERS`.

### `session.ts`
| Export | Description |
|---|---|
| `nextSession(data, asOf) → {program, day, dayIndex, week, isDeload, deload: DeloadStatus, layoff: LayoffState} \| null` | The active program's next day; deload and layoff from the log and `asOf`. |
| `buildWorkout(data, {programDay, program?, week?, isDeload?, readiness?, gym?, now, newId}) → Workout` | Ready-to-log workout: rotation + favourites, unavailable exercises swapped, per-set targets (`WorkoutSet.massKg/reps/targetReps/targetRir`), `WorkoutExercise.role/progression`, ladder moves and stall responses, scaled warm-ups, deload/layoff/readiness applied, `Workout.isDeload` and `readiness` stamped. |
| `applyReadiness(workout, readiness, {data, now?})` | Readiness check-in on a built workout. |
| `lowReadinessTrim(exercises, custom?)`, `LOW_READINESS_MAX_SET_CUT` (0.25), `LOW_READINESS_MIN_SETS` (3) | The low-readiness set cut for a whole session: one set off 3+-set exercises, accessories first, at most ~25% of the working sets. |
| `advanceProgramState(state, program, now?)` | Next day; new week after a full cycle. |
| `swapsFor(exercise, def, opts) → ExerciseDefinition[]` | What to offer in an exercise's place: for a metcon movement its station's options first, then `alternativesFor`. |
| `swapExercise(workout, workoutExerciseId, newExerciseId, {data, now, newId})` | Replace one exercise (fresh sets and targets). |
| `estimateDurationMin(exercises, custom?)` | Delegates to `estimateSessionMinutes`. |
| `isDeloadWeek(week, blockWeeks)`, `DELOAD_VOLUME` (0.5) | Positional helper (the engine's deload decision is `deloadStatus`). |

### `today.ts` — changing today's session (PROGRAMMING.md §3.7b)
| Export | Description |
|---|---|
| `fitWorkoutToTime(workout, minutes, {custom?, age?, favorites?}) → {workout, minutes, setsCut, exercisesCut}` | Trim a built workout to the minutes by role priority; main lifts stay (2+ sets), favourites last, supersets valid. |
| `autoFocus(data, asOf) → {focus, reason}` | Full body / upper / lower from this week's logged volume and recovery. |
| `focusDay(data, focus, {minutes, equipment, asOf, runM?}) → ProgramDay` | A one-off day (a metcon comes from `buildMetcon`, `runM` between rounds) built by the generator from the lifter's preferences, favourites and avoided exercises; source week sized from the minutes; off-focus muscles excluded; power only on focus; at most one primer move up to 35 minutes. |
| `oneOffSession(data, {focus, minutes, gym?, now, newId}) → {workout, focus, reason, minutes}` | Ready-to-log one-off (no `programId`: never moves the plan; counts toward weekly volume). |
| `oneOffLengths(data, {focus, gym?, now, newId}) → [{minutes, session}]`, `FILL_TOLERANCE_MIN` (10) | The one-off at every length the engine can fill (within 10 minutes of it; the shortest always): Change session offers only these. |
| `SessionFocus`, `ConcreteFocus`, `SESSION_FOCI`, `FOCUS_LABEL`, `TODAY_MINUTES`, `SessionLength` | Choices. |

### `insights.ts`
`progressionInsights(data, asOf, {unit?}) → ProgressionInsight[]` sorted pr → increase → deload →
plateau → milestone. Messages report what the engine does on its own: "increase" is the engine's
own next-session target, "deload" a stall reset already applied. Lifts not trained for
`INSIGHT_STALE_DAYS` (28) get no notes. `insightsFor(data, exerciseId, asOf)`;
`detectDeload(sessions)`, `detectPlateau(sessions, asOf, compound)`.

### `logging.ts`
Live-logger helpers; `SUPERSET_TRANSITION_S` is 30 s (owner: 30–45 s between partners).
`updateSet(w, exId, setId, patch, {cascade})` carries a new load only to later unchecked working
sets that had the same load (back-offs after a top set keep theirs); reps, seconds and metres
carry only to later sets without a target of their own that had the same value.

### `next-time.ts` — the one "next time"
- `upcomingPrescriptions(data, asOf) → Map<exerciseId, WorkoutExercise>`: every day of the active
  program built once with `buildWorkout` (exactly as Start builds the next day), in the order they
  come next; each exercise maps to its first upcoming appearance. Empty without an active program.
- `nextPrescriptionFor(data, exerciseId, asOf, {upcoming?, target?, bodyMassKg?, fromPlan?})`: that
  build for a plan lift (a ladder rung through its family), else what adding it by hand gives
  (`makeWorkoutExercise`); null for a plan lift no upcoming day includes (`fromPlan`).
- `nextStep(today, next, tracking) → {metric: "load"|"reps"|"time"|"distance", from, to, total?}`:
  only increases; straight sets compare per set, ramps compare totals.
- `describeStep(step, unit, perSide?)`: the one wording every screen uses for a step: "+5 → 135 lb"
  (a load step and the new load), "+1 rep a set" (straight sets), "+4 reps" (a ramp's total), "+5 s", "+5 m".
- `nextChangeFor(data, exerciseId, asOf, {upcoming?}) → {next, step, from} | null`: the lift's last
  session against its next prescription. The session summary (`sessionOutcome`), Today's "Next
  time" row and sheet, the increase notes (`progressionInsights`), the exercise page and the MCP
  history tool all come from this, so they agree with what the next session prescribes.
- `inActivePlan`, `isActivePlanSession`.

### `past.ts` — a session logged after the fact
- `moveSessionTo(workout, {startedAt, durationMin}, updatedAt)`: start, end and every set's
  completion time into the window (the sets' own span maps onto it; sets typed in at once are
  spread through it). Records, streaks, weekly volume, block weeks and history follow, all being
  derived from those times.
- `windowProblem(window, now) → "future"|"too_short"|"too_long"|"too_old"|null` (5–300 min, up
  to a year back); `isLoggedAfter(workout)`: it starts more than 10 minutes before its record was
  created (how the logger knows a "Log a past workout" session; no stored flag).

### `outcome.ts` — what a finished session did
- `sessionOutcome(data, workoutId, {asOf?, upcoming?}) → SessionOutcome | null`: duration, working
  and hard sets, volume, `targets {hit,total}` (working sets with a target that reached it, in the
  exercise's own terms), `skippedExercises`, per exercise (`ExerciseOutcome`: best set, performed
  e1RM, targets, `vsLast` better/same/worse against `previousPerformance`, `next` — what its next
  prescription raises, null when a later session has done the exercise since, `record`),
  `records` (`prsForWorkout`), `previous` (last time the same program day, or a session of the
  same name, was done, with its own `skippedExercises`) and `week {hardSets, plannedHardSets, sessions}`.
- `nextPrescription(data, workout, asOf, upcoming?)`: `nextPrescriptionFor` for each exercise.
- `nextTimeSteps(exercises)`: the rising ones, main lifts and load increases first.
- `setHitTarget`, `setScore`, `compareScore`, `bestSet`, `previousSameSession`.
- Live marks: `recordBaseline(data, exerciseId, {before, excludeWorkoutId?})` and
  `liveSetFlags(exercise, {tracking, measure, baseline, previous}) → Map<setId, "record"|"better">`
  — counted like `personalRecords` (no records the first time; set records for power and accessory work).
- `asksForEffort(exercise, tracking)`: the "how did it feel?" prompt only after the last working
  set of hard (≤ 3 in reserve, or unprescribed) rep-based work that is not a primer, power drill
  or carry, and whose sets carry no RIR of their own.

### `calibration.ts` — finding a lift's weight (PROGRAMMING.md §3.6a)
- `isFindingWeight(exercise, {workouts, workout, def, layoff?, custom?})`: no effort answer yet, or
  the last session was too easy (derived; never in a deload, a first week back or a past session).
- `asksForReserve(exercise, setId)`: this completed set needs "how many more could you have done?"
  (once per load). `reserveKnown(set)`: the answer it already gives, else null.
- `answerReserve(exercise, setId, rir, {def, unit?}) → {exercise, result, massKg}`: records the RIR on
  the set and corrects the sets to come; `result` is up/down/settled/held/last, in words by
  `reserveMessage(outcome, {unit, perHand?})`. `RESERVE_ANSWERS`: the five answers and their RIR.
- In `progression.ts`: `correctedLoadKg(set, rir, target)`, `stillFinding(sessions)`,
  `FAR_TOO_LIGHT_RIR` (4), `MAX_CORRECTION` (0.25).

### Test-only: `engine/simulate.ts`, `testing/render-plan.ts`
`runSimulation({profile, preferences, equipment, start, weeks, lifter?, program?})` and
`renderPlan(program, audit, {experience, age})` — not exported from `@/domain`. The simulated lifter
(also the demo seed's history) gains `EARLY_GAIN` (3×) the base rate in a lift's first `EARLY_WEEKS` (4)
trained weeks, counts a set as hard on its true margin (deload sets do not drive adaptation), keeps
power work well under its limit and lets carries adapt. `lifter.strength` gives true 1RMs instead of
ones derived from the first prescription; those lifts answer the reserve question honestly.

## `cardio/`

- `zones.ts`: `maxHeartRate(age, override?)`, `tanakaMaxHr(age)`, `zoneBoundaries(maxHr)`,
  `zoneForHr(hr, maxHr)`, `zoneForRpe(rpe)`, `zoneSecondsFor(session, {maxHr}) → {seconds, source}`
  (recorded → avg HR → protocol → RPE → type), `weeklyZoneMinutes`, `weeklyZone2Minutes(sessions,
  {asOf, maxHr, mode?: "calendar"|"rolling", strict?})` (zone 2+ unless `strict`),
  `weeklyCardioMinutes`, `weeklySessionCounts(sessions, asOf, weeks)`, `sessionsInWindow`.
- `vo2max.ts`: `latestVo2max(results, asOf)`, `currentVo2max(data, asOf) → {value, source, at} | null`
  (measured ≤ 1 year, else resting-HR estimate ≤ 30 days), `estimateFromRestingHr(maxHr, rhr)`,
  `estimateFromCooper(distanceM)`, `vo2maxPercentile(value, sex, age)`.
- `protocols.ts` (cardio workstream): protocol definitions and interval plans.

## `nutrition/targets.ts` (protein only)

`proteinTargetG(profile, preferences, massKg)` (2.2 g/kg muscle/strength, 1.8 g/kg otherwise,
rounded to 5 g; manual override wins), `currentProteinTargetG(data, asOf)`, `proteinTargetSource(prefs)`,
`proteinGramsPerKg(goal)`, `proteinByDay(entries) → Map<DayKey, g>`, `dayProtein(entries, day)`.

## `scoring/`

| Module | Exports |
|---|---|
| `standards.ts` | `STRENGTH_STANDARDS` (verbatim iOS tables), `findStandard(lift, sex, age)`, `standardPercentile(ratio, row)`, `liftPercentile(lift, 1rm, bw, sex, age)`, `AGE_BRACKETS`, `ageBracketIndex`, `STANDARD_LIFTS`, `isStandardLift`. |
| `norms.ts` | `NORMS` (with `estimate` flag and `source`), `findNorm`, `normPercentile(value, row, lowerIsBetter?)`, `benchmarkPercentile(id, value, {sex, age, bodyMassKg})` for all 13 benchmarks, `valueAtPercentile`. |
| `tiers.ts` | `SCORE_TIERS`, `tierLabel(score \| null, domain)`, `UNSCORED_LABEL`, `PILLAR_WEIGHTS` (35/35/15/15), `PILLARS`, `scoreFromTarget(current, target)`, `weightedScore`, `clampScore`. |
| `strength.ts` | `strengthBreakdown(data, asOf, {unit?}) → {score, subscores, percentile, demographic}`, `strengthScore(data, asOf)`, `STRENGTH_SUBSCORES`, `demographicContext`, `pullupAddedLoadE1rm`. The score is 80% level (the eight subscores; `percentile`) and 20% `strengthConsistency(data, asOf) → {score, sessions, days, target} \| null` (sessions in the last four weeks against `strengthSessionsTarget`, pro-rated for new lifters; `STRENGTH_CONSISTENCY_WEIGHT`); `StrengthBreakdown.consistency` carries it. |
| `cardio.ts` | `cardioScore(data, asOf)`. |
| `stability.ts` | `stabilityScore(data, asOf)`. |
| `nutrition.ts` | `nutritionScore(data, asOf)`, `proteinDayScore(g, target)`, `loggingScore(days)`. |
| `credo.ts` | `computeScores(data, asOf) → PersonalScores` (`CredoScores` plus `categories` (every category's score), `enabled` (the ones that count, in order) and `shares` (each one's share, 0–1)); `credo` is the weighted mean of the enabled categories that have a score. `compositeScore(pillars)` (the four pillars at default weights), `personalComposite(categories, weights)`, `weakestPillar(scores)` (never a switched-off pillar). |
| `personal.ts` | What counts, per person: `SCORE_CATEGORIES`, `EXTRA_CATEGORIES`, `CORE_PILLARS`, `IMPORTANCE_WEIGHT` (off 0, low 15, medium 25, high 35), `DEFAULT_IMPORTANCE`, `scoringOf(prefs)`, `enabledCategories(importance)`, `categoryShares(importance)`, `sharePercents(shares)` (whole numbers summing to 100), `importanceWhenOn(category)`, `setImportance(prefs, category, importance)` (a preferences patch), `isScoreCategory`, `isExtraCategory`. |
| `goals.ts` | A goal per category: `categoryGoal(data, asOf, category) → {category, target, label, period: "week" \| "day", value, progress, fraction, met, limit}` (`label` "3 sessions a week", `progress` "2 of 3 this week"; `limit` true for alcohol, where success is staying under), `categoryGoals(data, asOf)`, `strengthSessionsTarget(data)` (own number, else the active plan's days), `zone2Target(prefs)`. Also `stabilitySessionsTarget(prefs)` in `stability.ts` and `sleepGoalH(prefs)` in `daily.ts`. |
| `daily.ts` | The daily check-ins, from `bodyMetrics`: `sleepScore`, `mindScore`, `stepsScore`, `alcoholScore` `(data, asOf) → CategoryScore`; `dailyValues(metrics, kind, through?) → Map<DayKey, number>` (latest edit per day); `sleepNightScore(hours)`, `SLEEP_QUALITY` (the four ratings, stored as `sleep_quality` 1–4), `sleepQualityLabel(value)`, `drinksScore(weekly, limit)`; targets `stepsTarget(prefs)`, `alcoholWeeklyLimit(prefs)`, `mindDaysTarget(prefs)` and their defaults, `SLEEP_RANGE_H`. |

Each pillar returns a `PillarScore` with `components` (`key`, `label`, `score`, `weight`, `detail`)
for the "why" breakdown.

## `selectors/`

| Module | Exports |
|---|---|
| `current.ts` | `currentBodyMassKg(data, asOf)` (newest explicit weight entry; the profile weight is only the fallback), `latestBodyMetric(data, kind, asOf)`. |
| `exercises.ts` | `favoriteIds(data)`, `avoidedIds(data)`, `isFavorite`, `isAvoided`, `exerciseNote`, `exerciseUsage(workouts, asOf?) → Map<id, {sessions, lastUsedAt}>`, `sortByMostUsed`, `sortByRecentlyUsed`, `lastUsedMap`, `exercisePreferences(data, asOf?)` (pass to the generator/rotation). |
| `week.ts` | `weekSessionsPlan(data, asOf) → {done: [{workoutId, name, startedAt, durationS, exercises, workingSets}], upcoming: [{status: "next" \| "later", thisWeek, programId, dayId, dayIndex, label, focus, exercises, sets}], planned, weekComplete}`: this ISO week's finished strength sessions, then the coming plan days, each at most once: those still to do this week (never more than the days left) and next week's (`thisWeek: false`). |
| `volume.ts` | Logged volume (PROGRAMMING.md §8): `sessionVolume(workout, custom?) → {workoutId, startedAt, workingSets, hardSets, muscles, patterns, volumeLoadKg, isDeload}`, `loggedVolume(data, {asOf, weeks}) → {asOf, weeks: [{week, start, end, sessions, workingSets, hardSets, volumeLoadKg, deload, muscles: [{muscle, sets, min, max, status}], patterns, sessionsDetail}]}`, `plannedVsLogged(data, asOf) → {week, programId, planned, logged, remaining, projected, totals, remainingDayIds}` (logged = every strength session this week, any program; remaining = the next plan days for days-per-week minus sessions done, capped by calendar days left), `loggedContributors(data, weekStart, muscle, asOf?) → [{exerciseId, sets, credit, hardSets}]` (what fed one muscle that week; shares add up to its weekly total), power-role work counts in the `power` pattern whatever the lift's own pattern, `throughMinute(asOf)` (selectors are inclusive to the end of asOf's minute), `weekVolume`, `strengthSessionsBetween`, `HARD_SET_MAX_RIR` (4), `exerciseLogged(exercise, custom?) → {done, total, workingSets, volumeKg, top, finished, skipped}` (one exercise of a workout so far, for the workout overview; its volume counts as `sessionVolume` does), `liftedOver(data, {asOf, range: "week" \| "month" \| "3m" \| "year"}) → {range, from, to, totalKg, workouts, sessions: [{workoutId, at, kg, deload}], bucket, buckets: [{start, end, kg}], previous: {from, to, totalKg, workouts}, changePct}` (load × reps over this ISO week by day, the last 30 days by session, 13 ISO weeks by week, or 12 calendar months by month; `previous` is the same span just before, cut at the same point, and `changePct` the change from it, null when it is 0). Plain serialisable objects. |
| `activity.ts` | `trainingStreakWeeks(data, asOf)`, `sessionsThisWeek(data, asOf)`, `weeklyTonnage(data, asOf, weeks?)` (renamed from `weeklyVolume`), `totalStats(data, asOf)`, `favouriteExercise(workouts, asOf?)`, `calendarActivity(data, {from, to})`, `proteinStreakDays(data, asOf)` (days at ≥ 90% of target), `workoutVolumeKg(workout)`. |
| `history.ts` | `scoreHistory(data, {weeks, asOf, scoresAt?}) → ScorePoint[]` (recomputed at each week end; 52 weeks over hundreds of workouts in well under a second), `scoreMemo(data) → {at(t)}` (a memoised `computeScores` for one data object: pass `.at` as `scoresAt` so finished weeks are scored once per data change), `weekOverWeekDelta(data, asOf)`. |
| `lifts.ts` | Lift progress in each lift's one measure (`liftMeasure`), all from performed sets: `liftTrend(workouts, exerciseId, {asOf, custom, windowWeeks}) → {metric, sessions: [{workoutId, at, value, best, sets, deload, level, levelSet}], best, current, currentSet, change: {value, ratio, weeks, since, from, to} \| null, lastAt}`. A session's `level` is the best of the last `LEVEL_SESSIONS` (3) non-deload sessions within `LEVEL_WEEKS` (6): one bad day or a deload never pulls it down, after a layoff it is only what was done since. `current` is the latest level (the number charts end on); `change` compares it with the level at the window's start (the last session on or before it, else the first) and says `since` when; it needs two weeks. Values: performed e1RM (`e1rm`, and `best_set` for ranking sets, shown as the set), load for the prescribed reps (`load`), reps, seconds, metres. `liftMetric(def)` (= `liftMeasure`), `repBests(sessions) → [{reps, massKg, at, workoutId}]` (heaviest load for at least each rep count, dominated counts dropped), `planMainLifts(data)`, `liftsByImportance(data, asOf, {windowWeeks}) → KeyLift[]` (plan main lifts, then favourites, then the rest; by sessions in the window), `keyLifts(data, asOf, {limit = 3})` (the Progress hub's lifts: heavy est. 1RM lifts first, one per movement in squat, hinge, press, pull order, a slip under 5% last), `LIFT_WINDOW_WEEKS` (12). |
| `momentum.ts` | `lastStrengthSession(data, asOf) → {workoutId, name, at, sets, isDeload, records}` (records biggest gain first), `nextUp(insights) → {increases, stalls}`. Today's two rows between sessions. |

## `coach/` (import from `@/domain/coach`)

`buildCoachContext(data, asOf, {training?})` → the bounded snapshot the coach reads; with
`{training: true}` it adds `training` (`buildCoachTraining(data, asOf)`): this week's hard sets per
muscle (planned / logged / projected against the band), totals, block position and deload status
with its reason, programming preferences and a summary line, and `EFFORT_STANDARD`. Opt-in until
the server schema accepts the field. `renderCoachContext(ctx)` renders it in the user's units.
