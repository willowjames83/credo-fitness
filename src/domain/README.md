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
- Favourites dominate every automatic exercise choice; avoided exercises are never chosen
  automatically (see `selectors/exercises.ts`, `engine/generator.ts`, `engine/rotation.ts`).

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
| `startOfIsoWeek`, `endOfIsoWeek`, `isoWeek → {year, week}`, `isoWeekKey → "2026-W48"`, `weeksBetween(a, b)` | ISO weeks (Monday start, local). |
| `MS_PER_MIN`, `MS_PER_HOUR`, `MS_PER_DAY` | Constants. |

## `records.ts`

`isLive(r)`, `workoutsAsOf(workouts, asOf?)` (live, started ≤ asOf, oldest first),
`setTime(set, workout)`, `completedWorkingSets(exercise)`, `completedWorkingSetsAsOf(exercise, workout, asOf)`,
`isCompletedSession(workout)`.

## `catalog/exercises.ts`

| Export | Description |
|---|---|
| `EXERCISES`, `EXERCISE_BY_ID` | 234 built-in exercises (every id from the iOS library kept). Every entry has aliases. |
| `ALL_MUSCLE_GROUPS`, `ALL_PATTERNS`, `ALL_EQUIPMENT`, `EQUIPMENT_PRESETS` | Enumerations; presets `full_gym`, `dumbbells_home`, `bodyweight_only`. |
| `MUSCLE_GROUPS`, `MUSCLE_GROUP_BY_ID` | `{id, label, region, sides: ("front"\|"back")[]}` for browse-by-muscle and the body map. |
| `getExercise(id, custom?)` | Built-in, then custom (`CustomExercise[]` or definitions). |
| `allExercises(custom?)` | Built-in + live custom. |
| `isAvailable(exercise, equipment)` | Gym has all equipment (bodyweight implied). |
| `difficultyRank(level)` | 0/1/2. |
| `searchExercises({query, muscle, includeSecondary, pattern, equipment, uses, maxDifficulty, custom})` | Name/alias/id search; name-prefix, then whole-word name matches, then alias matches. |
| `alternativesFor(exercise, {equipment, exclude, excludeMuscles, maxDifficulty, favorites, avoid, custom, limit})` | Same pattern + shared primary muscle + available; favourites first; avoided dropped. |
| `similarExercises(exercise, n?, custom?)` | Same pattern and overlapping muscles, any equipment (detail page). |

## `catalog/benchmarks.ts`

`BENCHMARKS` (13), `BENCHMARK_BY_ID`, `getBenchmark(id)`, `CREDO_TEN` (the ten, display order),
`LIFT_BENCHMARK_IDS`, `liftBenchmarksFor(exerciseId)`. Units: lifts = e1RM kg; `farmer_carry` =
kg per hand over 40 m; `row_1000m` = seconds (lower is better); `norwegian_4x4` = average watts
(scored per kg); `vo2max` = ml/kg/min; holds = seconds.

## `catalog/programs.ts`

`PROGRAM_TEMPLATES` (6 library programs), `getProgramTemplate(id)`,
`instantiateProgram(template, now, {id?}) → Program` (source `"library"`, namespaced day ids).
Invariant: `days.length === daysPerWeek`.

*(Also in `catalog/`: `mobility.ts` and `protein-sources.ts`, owned by the stability/protein workstream.)*

## `engine/`

### `e1rm.ts`
| Export | Description |
|---|---|
| `epley(kg, reps)`, `loadForReps(e1rm, reps)`, `setE1rm(set)` | Epley and its inverse. |
| `e1rmSources(workouts, exerciseId, {since, asOf, benchmarks}) → E1rmSource[]` | Every data point (sets and lift benchmarks), with bodyweight at the time. |
| `bestE1rm(workouts, exerciseId, query) → E1rmSource \| null` | Best in a window. |
| `exerciseHistory(workouts, exerciseId, {asOf, custom}) → ExerciseSession[]` | Per session: best set, e1RM, top load, volume, sets, reps, RIR, max hold/distance, target. |
| `loggedExerciseIds(workouts, asOf?)` | Exercises with any completed set. |

### `prs.ts`
`personalRecords(workouts, {asOf, benchmarks}) → PersonalRecord[]` (new all-time best e1RM of an
exercise that already had one; benchmarks are baselines), `prsForWorkout(workouts, workoutId, benchmarks?)`.

### `weights.ts`
| Export | Description |
|---|---|
| `recommendedLoad(exercise, ctx: LoadContext) → {massKg, rationale, source}` | History (RIR progression) → stale/changed-range e1RM × intensity → derived from a parent lift → conservative bodyweight estimate. `ctx = {workouts, benchmarks?, profile, bodyMassKg, asOf, unit?, target?, custom?}`. |
| `goalRepRange(goal, exercise)`, `targetIntensity(goal, repMax)`, `GOAL_SCHEMES` | PRD step 4 rep ranges and intensity bands. |
| `autoregulate(set, target, {exercise?, unit?}) → {action, suggestedKg?, message}` | −10% next set at 2+ under the floor; flag an increase at 2+ over the ceiling. |
| `warmupSets(workingKg, exercise, unit?)` | 50% × 5, 70% × 3 (bar floor, de-duplicated). |
| `loadStepKg(exercise, unit)`, `displayLoad(rec, unit)` | Logger helpers. |
| `EXPERIENCE_FACTOR`, `CONSERVATIVE_START`, `sexFactor`, `ageFactor`, `DERIVED_RATIOS`, `DERIVED_START_CAP` | Tuning constants. |

### `recovery.ts`
`regionRecovery(workouts, asOf, {custom?}) → RegionRecovery[]` (six regions), `regionOf(muscle)`,
`recoveryStatus(fatigue)`, `fatiguedRegions(list)`, `BASE_RECOVERY_HOURS`, `REGIONS`.

### `rotation.ts`
`rotateExercises(day, {week, variety, equipment?, excludeMuscles?, maxDifficulty?, custom?, exercisePrefs?}) → ExerciseSlot[]`
(`{originalExerciseId, exerciseId, pinned, rotated, favorite}`), `rotationCycle(week, variety)`,
`rotationPeriodWeeks(variety)` (low: never, medium: 3 weeks, high: 2 weeks), `isPinned(id)`, `PINNED_EXERCISE_IDS`.

### `generator.ts`
`generateProgram(profile, preferences, gym | equipment[], {now?, id?, exercisePrefs?}) → Program`
(source `"adaptive"`; `now` defaults to `preferences.updatedAt`). `splitFor(daysPerWeek)`,
`exerciseCountFor(minutes)`, `FAVORITE_RATIONALE` (set on `ProgramExercise.rationale`).

### `session.ts`
| Export | Description |
|---|---|
| `nextSession(data, asOf) → {program, day, dayIndex, week, isDeload} \| null` | The active program's next day. |
| `buildWorkout(data, {programDay, program?, week?, isDeload?, gym?, now, newId}) → Workout` | Ready-to-log active workout: rotation + favourites, unavailable exercises swapped, loads + rationale, warm-ups for the first two loaded compounds, −40% sets in deload weeks. |
| `advanceProgramState(state, program, now?)` | Next day; new week after a full cycle. |
| `swapExercise(workout, workoutExerciseId, newExerciseId, {data, now, newId})` | Replace one exercise (fresh sets and load). |
| `estimateDurationMin(exercises, custom?)` | Minutes for `ProgramExercise[]` or `WorkoutExercise[]`. |
| `isDeloadWeek(week, blockWeeks)`, `DELOAD_VOLUME` | Deload rule. |

### `insights.ts`
`progressionInsights(data, asOf, {unit?}) → ProgressionInsight[]` sorted pr → increase → deload →
plateau → milestone; `insightsFor(data, exerciseId, asOf)`; `detectDeload(sessions)`, `detectPlateau(sessions, asOf, compound)`.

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
| `strength.ts` | `strengthBreakdown(data, asOf, {unit?}) → {score, subscores, percentile, demographic}`, `strengthScore(data, asOf)`, `STRENGTH_SUBSCORES`, `demographicContext`, `pullupAddedLoadE1rm`. |
| `cardio.ts` | `cardioScore(data, asOf)`. |
| `stability.ts` | `stabilityScore(data, asOf)`. |
| `nutrition.ts` | `nutritionScore(data, asOf)`, `proteinDayScore(g, target)`, `loggingScore(days)`. |
| `credo.ts` | `computeScores(data, asOf) → CredoScores`, `compositeScore(pillars)`, `weakestPillar(scores)`. |

Each pillar returns a `PillarScore` with `components` (`key`, `label`, `score`, `weight`, `detail`)
for the "why" breakdown.

## `selectors/`

| Module | Exports |
|---|---|
| `current.ts` | `currentBodyMassKg(data, asOf)`, `latestBodyMetric(data, kind, asOf)`. |
| `exercises.ts` | `favoriteIds(data)`, `avoidedIds(data)`, `isFavorite`, `isAvoided`, `exerciseNote`, `exerciseUsage(workouts, asOf?) → Map<id, {sessions, lastUsedAt}>`, `sortByMostUsed`, `sortByRecentlyUsed`, `lastUsedMap`, `exercisePreferences(data, asOf?)` (pass to the generator/rotation). |
| `activity.ts` | `trainingStreakWeeks(data, asOf)`, `sessionsThisWeek(data, asOf)`, `weeklyVolume(data, asOf, weeks?)`, `totalStats(data, asOf)`, `favouriteExercise(workouts, asOf?)`, `calendarActivity(data, {from, to})`, `proteinStreakDays(data, asOf)` (days at ≥ 90% of target), `workoutVolumeKg(workout)`. |
| `history.ts` | `scoreHistory(data, {weeks, asOf}) → ScorePoint[]` (recomputed at each week end; 52 weeks over hundreds of workouts in well under a second), `weekOverWeekDelta(data, asOf)`. |
