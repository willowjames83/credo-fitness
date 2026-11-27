"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Heart, Info } from "lucide-react";
import { cn } from "@/lib/cn";
import { FAVORITE_RATIONALE, auditProgram, describePlanPreferences, type AuditContext, type PlanPreferenceFields, type TrainingGoal, type CustomExercise, type ExperienceLevel, type GenerationReport, type Id, type TrainingEmphasis } from "@/domain";
import { PlanVolume } from "@/components/volume/plan-volume";
import { supersetStructure } from "@/lib/programming";
import { ProgramDays } from "./program-days";

/**
 * A generated plan before it is saved: its days (minutes against the requested length, sets ×
 * reps, effort, roles, superset letters) first, the generator's notes in plain language, and the
 * weekly volume table with the balance checks one tap down. Shared by onboarding, "Build my plan" and the coach's plan.
 */
export function PlanPreview({
  report,
  sessionMinutes,
  ctx,
  custom,
  favorites,
  lifter,
  prefs,
  goal,
  collapseVolume = false,
}: {
  report: GenerationReport;
  /** Put the volume table and balance checks behind one tap (Build my plan). */
  collapseVolume?: boolean;
  /** The answers the plan was built from, summarised in one line. */
  prefs?: PlanPreferenceFields;
  goal?: TrainingGoal;
  sessionMinutes: number;
  ctx: AuditContext;
  custom: CustomExercise[];
  favorites: ReadonlySet<Id>;
  lifter: { experience: ExperienceLevel; emphasis: TrainingEmphasis };
}) {
  const p = report.program;
  const favPicks = p.days.flatMap((d) => d.exercises).filter((e) => e.rationale?.startsWith(FAVORITE_RATIONALE)).length;
  const structure = supersetStructure(p.days[0]?.exercises ?? []);
  const notes = planNotes(report, sessionMinutes);
  return (
    <div className="flex flex-col gap-8" data-testid="plan-preview">
      <div className="flex flex-col gap-2">
        {prefs ? (
          <p className="text-15 font-medium text-text" data-testid="plan-summary">
            {describePlanPreferences(prefs, { goal, withMinutes: true })}
          </p>
        ) : null}
        <p className="text-15 text-text-2">
          <span className="font-mono text-text">{p.days.length}</span> days · <span className="font-mono text-text">{report.audit.hardSets}</span> hard sets a week
          {p.blockWeeks > 0 ? <> · {p.blockWeeks} weeks, then a deload</> : null}
          {structure ? <> · built from pairs</> : null}
        </p>
        {favPicks > 0 ? (
          <p className="flex items-center gap-1.5 text-13 text-ember-ink">
            <Heart aria-hidden className="size-3.5 fill-ember text-ember" strokeWidth={0} />
            {favPicks} {favPicks === 1 ? "pick comes" : "picks come"} from your favourites
          </p>
        ) : null}
        {notes.map((n) => (
          <p key={n} className="flex gap-2 rounded-control bg-surface-2 px-3 py-2.5 text-13 text-text-2">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-text-3" />
            <span>{n}</span>
          </p>
        ))}
      </div>
      <ProgramDays program={p} custom={custom} favorites={favorites} sessionMinutes={sessionMinutes} lifter={lifter} age={ctx.age} />
      {collapseVolume ? (
        <VolumeDisclosure hardSets={report.audit.hardSets}>
          <PlanVolume program={p} ctx={ctx} audit={report.audit} custom={custom} />
        </VolumeDisclosure>
      ) : (
        <PlanVolume program={p} ctx={ctx} audit={report.audit} custom={custom} />
      )}
    </div>
  );
}

/** The weekly volume table and balance checks, one tap down. */
export function VolumeDisclosure({ hardSets, children }: { hardSets: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-card border border-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-13 w-full items-center gap-3 px-4 text-left active:bg-surface-2">
        <span className="flex-1 text-15 font-medium text-text">Weekly volume and balance</span>
        <span className="font-mono text-13 text-text-2">{Math.round(hardSets)} hard sets</span>
        <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-text-3 transition-transform duration-150", open && "rotate-180")} />
      </button>
      {open ? <div className="border-t border-border p-4">{children}</div> : null}
    </div>
  );
}

/** The generator's flags as one honest sentence each. */
export function planNotes(report: Pick<GenerationReport, "minimumDose" | "shortDays" | "notes" | "belowBand" | "fullPrimerDays">, sessionMinutes: number): string[] {
  const out: string[] = [...report.notes];
  if (report.fullPrimerDays && report.fullPrimerDays.length > 0) {
    out.push(`Short sessions share the extras across the week: the full McGill primer runs on ${report.fullPrimerDays.join(" and ")}; carries and power work rotate the same way.`);
  }
  if (out.length > 0) return out;
  if (report.minimumDose) {
    const short = report.belowBand?.length ? ` ${report.belowBand.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(", ")} sit below their band.` : "";
    out.push(`${sessionMinutes}-minute sessions: this is a minimum-dose plan.${short} Longer sessions would add volume.`);
  }
  if (report.shortDays) out.push("Some days come in under your session length: more sets would push muscles past their weekly band.");
  return out;
}

/**
 * A preview report for a plan the generator did not build (an AI plan, a library or custom
 * plan): the same audit the generator runs, without the generator's own flags.
 */
export function reportForProgram(program: GenerationReport["program"], ctx: AuditContext): GenerationReport {
  const audit = auditProgram(program, ctx);
  return { program, audit, dayMinutes: audit.dayMinutes.map((d) => d.minutes), minimumDose: false, shortDays: false, notes: [] };
}
