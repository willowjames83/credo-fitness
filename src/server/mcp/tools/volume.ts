import { z } from "zod";
import {
  ALL_MUSCLE_GROUPS,
  blockStatus,
  layoffState,
  loggedVolume,
  nextSession,
  plannedVsLogged,
  roundTo,
  startOfIsoWeek,
  weeksBetween,
  type MassUnit,
  type Timestamp,
  type UserData,
} from "@/domain";
import { defineTool, ToolFailure } from "./define";
import { dayInput, dayRange, iso, mass, unitInput } from "../format";

/** Most weeks one `get_volume` call returns. */
export const MAX_VOLUME_WEEKS = 26;

const r1 = (n: number) => roundTo(n, 1);

/**
 * Logged volume per ISO week in a date range (hard sets per muscle against the bands, working
 * sets, volume load), and this week's planned versus logged sets from the active program. Pure.
 */
export function volumeReport(data: UserData, opts: { from: Timestamp; to: Timestamp; now: Timestamp; unit: MassUnit }) {
  const asOf = Math.min(opts.to, opts.now);
  const weeks = Math.max(1, Math.min(MAX_VOLUME_WEEKS, weeksBetween(startOfIsoWeek(opts.from), startOfIsoWeek(asOf)) + 1));
  if (weeksBetween(startOfIsoWeek(opts.from), startOfIsoWeek(asOf)) + 1 > MAX_VOLUME_WEEKS) {
    throw new ToolFailure(`At most ${MAX_VOLUME_WEEKS} weeks per call. Narrow the range.`);
  }
  const logged = loggedVolume(data, { asOf, weeks });
  const pvl = plannedVsLogged(data, opts.now);
  return {
    weeks: logged.weeks.map((w) => ({
      week: w.week,
      start: iso(w.start),
      sessions: w.sessions,
      workingSets: w.workingSets,
      hardSets: r1(w.hardSets),
      volumeLoad: Math.round(mass(w.volumeLoadKg, opts.unit)),
      deload: w.deload,
      muscles: w.muscles.map((m) => ({ muscle: m.muscle, sets: r1(m.sets), min: m.min, max: m.max, status: m.status })),
      patterns: w.patterns,
    })),
    thisWeek: pvl.programId
      ? {
          week: pvl.week,
          programId: pvl.programId,
          totals: { planned: r1(pvl.totals.planned), logged: r1(pvl.totals.logged), remaining: r1(pvl.totals.remaining), projected: r1(pvl.totals.projected) },
          muscles: ALL_MUSCLE_GROUPS.map((m) => ({ muscle: m, planned: r1(pvl.planned[m]), logged: r1(pvl.logged[m]), remaining: r1(pvl.remaining[m]), projected: r1(pvl.projected[m]) })),
          sessionsLeft: pvl.remainingDayIds.length,
        }
      : null,
  };
}

/** Block position, deload state and its reason, and any layoff, for the active program. Pure. */
export function blockReport(data: UserData, now: Timestamp) {
  const status = blockStatus(data, now);
  const next = nextSession(data, now);
  const layoff = layoffState(data.workouts, now, next?.program.days.length ?? 3);
  if (!status) return { block: null, layoff: null };
  return {
    block: {
      programId: data.programState?.activeProgramId ?? null,
      blockNumber: status.blockNumber,
      blockWeeks: status.blockWeeks,
      weekInBlock: status.weekInBlock,
      weeksUntilDeload: status.weeksUntilDeload,
      isDeload: status.isDeload,
      reason: status.reason,
      skipped: status.skipped,
      detail: status.detail,
      plannedWeeklyHardSets: r1(status.plannedWeeklySets),
      effortStandard: "Working sets at 1–2 reps in reserve; deload weeks 4+.",
      history: status.history.slice(-12).map((h) => ({ weekStart: iso(h.start), kind: h.kind, hardSets: r1(h.hardSets), fractionOfPlan: roundTo(h.fraction, 2) })),
    },
    layoff: layoff.tier === "none" ? null : { tier: layoff.tier, gapDays: layoff.gapDays, loadCut: layoff.loadCut, firstWeekBack: layoff.firstWeek, restartBlock: layoff.restartBlock },
  };
}

export const getVolume = defineTool({
  name: "get_volume",
  title: "Training volume",
  description:
    "Weekly strength volume: hard sets per muscle group (1 per set for each driving muscle, 0.5 for each helper; sets within ~4 reps of failure; " +
    "primer and power work excluded) against the user's weekly band, sets per movement pattern, working sets and volume load (load × reps), " +
    "per ISO week in a date range (default: the last 4 weeks), plus this week's planned versus logged sets from the active program.",
  kind: "read",
  input: {
    from: dayInput.optional().describe("First day (YYYY-MM-DD). Default: 4 weeks before `to`."),
    to: dayInput.optional().describe("Last day (YYYY-MM-DD). Default: today."),
    unit: unitInput,
  },
  output: { weeks: z.array(z.looseObject({ week: z.string() })), thisWeek: z.looseObject({}).nullable(), unit: z.string() },
  async run(args, ctx) {
    const data = await ctx.data();
    const { mass: unit } = await ctx.units({ mass: args.unit });
    const range = dayRange(args.from, args.to, ctx.now, 27);
    const report = volumeReport(data, { from: range.from, to: range.to, now: ctx.now, unit });
    const text = [
      ...report.weeks.map((w) => {
        const off = w.muscles.filter((m) => m.status === "below" || m.status === "above").map((m) => `${m.muscle} ${m.sets} (${m.status} ${m.min}–${m.max})`);
        return `${w.week}${w.deload ? " (deload)" : ""}: ${w.sessions} sessions, ${w.hardSets} hard / ${w.workingSets} working sets, ${w.volumeLoad} ${unit}${off.length ? `; ${off.join(", ")}` : "; every muscle in band"}`;
      }),
      report.thisWeek
        ? `This week: ${report.thisWeek.totals.logged} of ${report.thisWeek.totals.planned} planned hard sets logged, ${report.thisWeek.totals.remaining} still to come in ${report.thisWeek.sessionsLeft} sessions.`
        : "No active program, so nothing planned this week.",
    ];
    return { structured: { ...report, unit }, text: text.join("\n") };
  },
});

export const getBlockStatus = defineTool({
  name: "get_block_status",
  title: "Block and deload status",
  description:
    "Where the user is in the active program's block: six training weeks at 1–2 reps in reserve, then a deload week. Returns the week in the " +
    "block, weeks until the deload, whether this week is a deload and why (scheduled, regression, low readiness), whether a deload was skipped " +
    "or moved (light week, low volume, layoff) with Credo's own explanation, recent weeks, and any layoff in progress. Null without an active program.",
  kind: "read",
  input: {},
  output: { block: z.looseObject({}).nullable(), layoff: z.looseObject({}).nullable() },
  async run(_args, ctx) {
    const data = await ctx.data();
    const report = blockReport(data, ctx.now);
    if (!report.block) return { structured: report, text: "No active program, so there is no block. list_programs and set_active_program start one." };
    const b = report.block;
    const pos = b.isDeload ? `Deload week (${b.reason ?? "scheduled"})` : `Week ${b.weekInBlock} of ${b.blockWeeks}, block ${b.blockNumber}; deload in ${b.weeksUntilDeload} week${b.weeksUntilDeload === 1 ? "" : "s"}`;
    const text = [pos, b.detail, report.layoff ? `Coming back from a ${report.layoff.gapDays}-day break: loads ${Math.round(report.layoff.loadCut * 100)}% lighter this week.` : null]
      .filter(Boolean)
      .join("\n");
    return { structured: report, text };
  },
});

export const VOLUME_TOOLS = [getVolume, getBlockStatus];
