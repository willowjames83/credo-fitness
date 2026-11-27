import { z } from "zod";
import {
  BENCHMARKS,
  addDaysToKey,
  ageFrom,
  benchmarkPercentile,
  cardioScore,
  currentBodyMassKg,
  currentProteinTargetG,
  currentVo2max,
  dayKey,
  isLive,
  maxHeartRate,
  proteinByDay,
  proteinStreakDays,
  stabilityScore,
  startOfIsoWeek,
  addDays,
  vo2maxPercentile,
  weeklyCardioMinutes,
  weeklyZone2Minutes,
  zoneBoundaries,
  zoneSecondsFor,
  type BenchmarkDefinition,
  type BenchmarkResult,
  type UserData,
} from "@/domain";
import { DEFAULT_ZONE2_TARGET_MIN } from "@/domain";
import { weeklyCardioPlan } from "@/domain/cardio/weekly-plan";
import { defineTool, ToolFailure } from "./define";
import { ordinal, cursorInput, dayInput, dayRange, distance, distanceUnitInput, iso, limitInput, mass, page, timezoneInput, todayIn, unitInput } from "../format";
import type { MassUnit } from "@/domain";

// ───────────────────────────── cardio ─────────────────────────────

function maxHrFor(data: UserData, now: number): number {
  const age = data.profile ? ageFrom(data.profile.birthYear, now) : 40;
  return maxHeartRate(age, data.preferences?.maxHrOverride);
}

export const listCardioSessions = defineTool({
  name: "list_cardio_sessions",
  title: "List cardio sessions",
  description:
    "Cardio sessions in a date range, newest first: type, protocol, duration, distance, pace inputs, heart rate, RPE and minutes in Zone 2+. " +
    "Defaults to the last 30 days. Paginate with `cursor`.",
  kind: "read",
  input: {
    from: dayInput.optional().describe("First day (YYYY-MM-DD), inclusive. Default: 30 days before `to`."),
    to: dayInput.optional().describe("Last day (YYYY-MM-DD), inclusive. Default: today."),
    limit: limitInput(100, 20),
    cursor: cursorInput,
    distance_unit: distanceUnitInput,
  },
  output: { sessions: z.array(z.looseObject({ id: z.string() })), total: z.number(), nextCursor: z.string().nullable(), distanceUnit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { distance: du } = await ctx.units({ distance: args.distance_unit });
    const range = dayRange(args.from, args.to, ctx.now, 30);
    const maxHr = maxHrFor(data, ctx.now);
    const all = data.cardioSessions
      .filter((s) => isLive(s) && s.startedAt >= range.from && s.startedAt <= range.to)
      .sort((a, b) => b.startedAt - a.startedAt);
    const p = page(all, args.cursor, args.limit ?? 20);
    const sessions = p.items.map((s) => {
      const z = zoneSecondsFor(s, { maxHr });
      return {
        id: s.id,
        type: s.type,
        protocol: s.protocol,
        startedAt: iso(s.startedAt),
        durationMin: Math.round(s.durationS / 60),
        distance: s.distanceM == null ? null : distance(s.distanceM, du),
        avgHr: s.avgHr ?? null,
        maxHr: s.maxHr ?? null,
        rpe: s.rpe ?? null,
        avgWatts: s.avgWatts ?? null,
        zone2PlusMin: Math.round((z.seconds[1] + z.seconds[2] + z.seconds[3] + z.seconds[4]) / 60),
        zoneSource: z.source,
        notes: s.notes ?? null,
      };
    });
    const text = sessions.length
      ? sessions
          .map(
            (s) =>
              `${s.startedAt!.slice(0, 10)} · ${s.type} (${s.protocol}) ${s.durationMin} min` +
              (s.distance != null ? ` · ${s.distance} ${du}` : "") +
              (s.avgHr ? ` · avg HR ${s.avgHr}` : "") +
              ` · Zone 2+ ${s.zone2PlusMin} min (${s.id})`,
          )
          .join("\n")
      : `No cardio between ${range.fromDay} and ${range.toDay}.`;
    return { structured: { sessions, total: p.total, nextCursor: p.nextCursor, distanceUnit: du }, text };
  },
});

export const getCardioSummary = defineTool({
  name: "get_cardio_summary",
  title: "Cardio summary",
  description:
    "Cardio at a glance: this week's Zone 2+ minutes against the weekly target, the last N weeks of Zone 2+ and total minutes, " +
    "heart-rate zones, VO₂ max (measured or estimated) with its percentile for age and sex, the Cardio Score components, " +
    "and Credo's suggestion for the rest of the week.",
  kind: "read",
  input: { weeks: z.number().int().min(1).max(26).optional().describe("Weeks of history (default 4).") },
  output: {
    thisWeek: z.looseObject({ zone2Minutes: z.number(), targetMinutes: z.number() }),
    weeks: z.array(z.looseObject({ weekStart: z.string() })),
    vo2max: z.looseObject({}).nullable(),
    heartRateZones: z.array(z.looseObject({})),
    score: z.looseObject({}),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const maxHr = maxHrFor(data, ctx.now);
    const sessions = data.cardioSessions.filter(isLive);
    const target = data.preferences?.zone2TargetMinPerWeek || DEFAULT_ZONE2_TARGET_MIN;
    const plan = weeklyCardioPlan(sessions, { asOf: ctx.now, maxHr, targetMinutes: target });
    const n = args.weeks ?? 4;
    const thisWeek = startOfIsoWeek(ctx.now);
    const weeks = Array.from({ length: n }, (_, i) => {
      const start = addDays(thisWeek, -7 * (n - 1 - i));
      const end = i === n - 1 ? ctx.now : addDays(start, 7) - 1;
      return {
        weekStart: dayKey(start),
        zone2Minutes: weeklyZone2Minutes(sessions, { asOf: end, maxHr, mode: "calendar" }),
        totalMinutes: weeklyCardioMinutes(sessions, { asOf: end, mode: "calendar" }),
      };
    });
    const vo2 = currentVo2max(data, ctx.now);
    const age = data.profile ? ageFrom(data.profile.birthYear, ctx.now) : null;
    const vo2max = vo2
      ? {
          value: Math.round(vo2.value * 10) / 10,
          unit: "ml/kg/min",
          source: vo2.source === "benchmark" ? "measured" : "estimated from resting heart rate",
          at: iso(vo2.at),
          percentile: data.profile && age != null ? Math.round(vo2maxPercentile(vo2.value, data.profile.sex, age)) : null,
        }
      : null;
    const score = cardioScore(data, ctx.now);
    const zones = zoneBoundaries(maxHr);
    const text = [
      `This week: ${plan.zone2Minutes} of ${plan.targetMinutes} Zone 2+ minutes (${plan.status.replace("_", " ")}), ${plan.sessions} sessions. ${plan.headline}`,
      `Weekly Zone 2+: ${weeks.map((w) => `${w.weekStart} ${w.zone2Minutes}`).join(", ")}`,
      vo2max ? `VO₂ max ${vo2max.value} ml/kg/min (${vo2max.source})${vo2max.percentile != null ? `, ${ordinal(vo2max.percentile)} percentile` : ""}.` : "No VO₂ max yet: log a test with log_benchmark (vo2max) or a resting heart rate.",
      `Cardio Score ${score.score ?? "—"} · ${score.label}`,
      `Max HR ${maxHr}.`,
    ];
    return {
      structured: {
        thisWeek: {
          zone2Minutes: plan.zone2Minutes,
          targetMinutes: plan.targetMinutes,
          remainingMinutes: plan.remainingMinutes,
          sessions: plan.sessions,
          hardSessions: plan.hardSessions,
          status: plan.status,
          headline: plan.headline,
          suggestions: plan.suggestions,
        },
        weeks,
        vo2max,
        maxHeartRate: maxHr,
        heartRateZones: zones,
        score: { score: score.score, tier: score.label, components: score.components },
      },
      text: text.join("\n"),
    };
  },
});

// ───────────────────────────── stability ─────────────────────────────

export const getStabilitySummary = defineTool({
  name: "get_stability_summary",
  title: "Stability summary",
  description:
    "The Stability Score and what drives it (warm-up adherence 30%, core work 30%, single-leg and balance work 20%, mobility practice 20%), " +
    "plus the mobility, warm-up and balance sessions of the last 14 days.",
  kind: "read",
  input: {},
  output: { score: z.number().nullable(), tier: z.string(), components: z.array(z.looseObject({})), recentSessions: z.array(z.looseObject({})) },
  async run(_args, ctx) {
    const data = await ctx.data();
    const s = stabilityScore(data, ctx.now);
    const since = ctx.now - 14 * 86_400_000;
    const recent = data.mobilitySessions
      .filter((m) => isLive(m) && m.startedAt >= since && m.startedAt <= ctx.now)
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 30)
      .map((m) => ({
        id: m.id,
        kind: m.kind,
        routine: m.routineName ?? null,
        startedAt: iso(m.startedAt),
        durationMin: Math.round(m.durationS / 60),
        drills: m.drillIds.length,
      }));
    const text = [
      `Stability Score ${s.score ?? "—"} · ${s.label}`,
      ...s.components.map((c) => `- ${c.label} (${Math.round(c.weight * 100)}%): ${c.score}${c.detail ? ` — ${c.detail}` : ""}`),
      recent.length ? `Last 14 days: ${recent.map((r) => `${r.startedAt!.slice(0, 10)} ${r.kind}${r.routine ? ` (${r.routine})` : ""}`).join(", ")}` : "No mobility or warm-up sessions in the last 14 days.",
    ];
    return {
      structured: { score: s.score, tier: s.label, components: s.components, recentSessions: recent },
      text: text.join("\n"),
    };
  },
});

// ───────────────────────────── protein ─────────────────────────────

export const getProtein = defineTool({
  name: "get_protein",
  title: "Protein",
  description:
    "Daily protein (Credo's only nutrition number — there are no calories or macros). For one day: grams, target, adherence and the entries. " +
    "For a range (`from`/`to`, up to 90 days): grams per day, days at ≥ 90% of target, average. Always includes the current streak of days at target. " +
    "Defaults to today.",
  kind: "read",
  input: {
    day: dayInput.optional().describe("One day (YYYY-MM-DD). Default: today in `timezone`. Ignored when from/to are given."),
    from: dayInput.optional().describe("Range start (YYYY-MM-DD), inclusive."),
    to: dayInput.optional().describe("Range end (YYYY-MM-DD), inclusive. Default: today in `timezone`."),
    timezone: timezoneInput,
  },
  output: {
    targetGrams: z.number().nullable(),
    days: z.array(z.looseObject({ day: z.string(), grams: z.number() })),
    entries: z.array(z.looseObject({ id: z.string() })),
    streakDays: z.number(),
  },
  async run(args, ctx) {
    const data = await ctx.data();
    const target = currentProteinTargetG(data, ctx.now) || null;
    const byDay = proteinByDay(data.proteinEntries.filter(isLive));
    let fromDay: string;
    let toDay: string;
    if (args.from || args.to) {
      toDay = args.to ?? todayIn(ctx.now, args.timezone);
      fromDay = args.from ?? addDaysToKey(toDay, -6);
      if (fromDay > toDay) throw new ToolFailure("`from` is after `to`.");
    } else {
      fromDay = toDay = args.day ?? todayIn(ctx.now, args.timezone);
    }
    const days: { day: string; grams: number; percentOfTarget: number | null; hit: boolean }[] = [];
    for (let d = fromDay, i = 0; d <= toDay; d = addDaysToKey(d, 1), i++) {
      if (i >= 90) throw new ToolFailure("Ranges are limited to 90 days.");
      const g = Math.round(byDay.get(d) ?? 0);
      days.push({ day: d, grams: g, percentOfTarget: target ? Math.round((g / target) * 100) : null, hit: !!target && g >= target * 0.9 });
    }
    const entries =
      fromDay === toDay
        ? data.proteinEntries
            .filter((e) => isLive(e) && e.day === fromDay)
            .sort((a, b) => a.loggedAt - b.loggedAt)
            .map((e) => ({ id: e.id, grams: e.grams, label: e.label ?? null, loggedAt: iso(e.loggedAt) }))
        : [];
    const logged = days.filter((d) => d.grams > 0);
    const streak = proteinStreakDays(data, ctx.now);
    const text =
      days.length === 1
        ? [
            `${days[0]!.day}: ${days[0]!.grams} g protein${target ? ` of ${target} g (${days[0]!.percentOfTarget}%)` : ""}.`,
            entries.length ? `Entries: ${entries.map((e) => `${e.grams} g${e.label ? ` ${e.label}` : ""}`).join(", ")}` : "Nothing logged.",
            `Streak: ${streak} day${streak === 1 ? "" : "s"} at ≥ 90% of target.`,
          ].join("\n")
        : [
            `${fromDay} → ${toDay}: ${days.filter((d) => d.hit).length} of ${days.length} days at target${target ? ` (${target} g)` : ""}, ` +
              `average ${logged.length ? Math.round(logged.reduce((a, d) => a + d.grams, 0) / logged.length) : "—"} g on ${logged.length} logged days.`,
            days.map((d) => `${d.day} ${d.grams} g`).join(", "),
            `Streak: ${streak} day${streak === 1 ? "" : "s"}.`,
          ].join("\n");
    return {
      structured: {
        targetGrams: target,
        days,
        entries,
        streakDays: streak,
        averageGrams: logged.length ? Math.round(logged.reduce((a, d) => a + d.grams, 0) / logged.length) : null,
      },
      text,
    };
  },
});

// ───────────────────────────── benchmarks ─────────────────────────────

/** A stored benchmark value in the user's units, with its unit label. */
export function benchmarkDisplay(def: BenchmarkDefinition, value: number, unit: MassUnit): { value: number; unit: string } {
  switch (def.unit) {
    case "kg":
      return { value: mass(value, unit), unit: def.id === "farmer_carry" ? `${unit} per hand` : unit };
    case "ml_kg_min":
      return { value: Math.round(value * 10) / 10, unit: "ml/kg/min" };
    default:
      return { value: Math.round(value * 10) / 10, unit: def.unit };
  }
}

export function benchmarkPercentileFor(data: UserData, r: Pick<BenchmarkResult, "benchmarkId" | "value" | "testedAt" | "bodyMassKg">, now: number): number | null {
  if (!data.profile) return null;
  const p = benchmarkPercentile(r.benchmarkId, r.value, {
    sex: data.profile.sex,
    age: ageFrom(data.profile.birthYear, now),
    bodyMassKg: r.bodyMassKg || currentBodyMassKg(data, now),
  });
  return p == null ? null : Math.round(p);
}

export const listBenchmarks = defineTool({
  name: "list_benchmarks",
  title: "Benchmarks (the Credo Ten)",
  description:
    "Every benchmark — the Credo Ten (hex-bar deadlift, back squat, bench press, pull-ups, push-ups, dead hang, farmer carry, plank, " +
    "1000 m row, Norwegian 4×4) plus VO₂ max, single-leg balance and wall sit — with the latest and best result, its percentile for " +
    "the user's age and sex, and how to test it. Untested benchmarks are listed too.",
  kind: "read",
  input: { unit: unitInput },
  output: { benchmarks: z.array(z.looseObject({ id: z.string() })), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const results = data.benchmarkResults.filter((r) => isLive(r) && r.testedAt <= ctx.now);
    const benchmarks = BENCHMARKS.map((def) => {
      const mine = results.filter((r) => r.benchmarkId === def.id).sort((a, b) => b.testedAt - a.testedAt);
      const latest = mine[0];
      const best = mine.reduce<BenchmarkResult | undefined>(
        (acc, r) => (!acc || (def.lowerIsBetter ? r.value < acc.value : r.value > acc.value) ? r : acc),
        undefined,
      );
      const shape = (r: BenchmarkResult | undefined) =>
        r
          ? {
              id: r.id,
              ...benchmarkDisplay(def, r.value, unit),
              testedAt: iso(r.testedAt),
              percentile: benchmarkPercentileFor(data, r, ctx.now),
              detail: r.detail
                ? { weight: r.detail.massKg != null ? mass(r.detail.massKg, unit) : null, reps: r.detail.reps ?? null, distanceM: r.detail.distanceM ?? null }
                : null,
            }
          : null;
      return {
        id: def.id,
        name: def.name,
        pillar: def.pillar,
        inCredoTen: def.inCredoTen,
        lowerIsBetter: def.lowerIsBetter,
        storedUnit: def.unit,
        latest: shape(latest),
        best: shape(best),
        tests: mine.length,
        howToTest: def.howToTest,
      };
    });
    const tested = benchmarks.filter((b) => b.latest);
    const text = [
      tested.length ? "Latest results:" : "No benchmarks tested yet.",
      ...tested.map((b) => `- ${b.name}: ${b.latest!.value} ${b.latest!.unit} on ${b.latest!.testedAt!.slice(0, 10)}${b.latest!.percentile != null ? ` (${ordinal(b.latest!.percentile)} percentile)` : ""}`),
      `Not tested: ${benchmarks.filter((b) => !b.latest).map((b) => b.name).join(", ") || "none"}.`,
    ];
    return { structured: { benchmarks, unit }, text: text.join("\n") };
  },
});

export const PILLAR_TOOLS = [listCardioSessions, getCardioSummary, getStabilitySummary, getProtein, listBenchmarks];
