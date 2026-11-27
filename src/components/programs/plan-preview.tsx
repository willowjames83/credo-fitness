"use client";

import { Heart, Info } from "lucide-react";
import { FAVORITE_RATIONALE, type AuditContext, type CustomExercise, type ExperienceLevel, type GenerationReport, type Id, type TrainingEmphasis } from "@/domain";
import { PlanVolume } from "@/components/volume/plan-volume";
import { supersetStructure } from "@/lib/programming";
import { ProgramDays } from "./program-days";

/**
 * A generated plan before it is saved: its days (minutes against the requested length, sets ×
 * reps, effort, roles, superset letters), the weekly volume table with the balance checks, and
 * the generator's notes in plain language. Shared by onboarding and "Build my plan".
 */
export function PlanPreview({
  report,
  sessionMinutes,
  ctx,
  custom,
  favorites,
  lifter,
}: {
  report: GenerationReport;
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
        <p className="text-15 text-text-2">
          <span className="font-mono text-text">{p.days.length}</span> days · <span className="font-mono text-text">{report.audit.hardSets}</span> hard sets a week · 6 weeks, then a deload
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
      <PlanVolume program={p} ctx={ctx} audit={report.audit} custom={custom} />
    </div>
  );
}

/** The generator's flags as one honest sentence each. */
export function planNotes(report: Pick<GenerationReport, "minimumDose" | "shortDays" | "notes">, sessionMinutes: number): string[] {
  if (report.notes.length > 0) return report.notes;
  const out: string[] = [];
  if (report.minimumDose) out.push(`${sessionMinutes}-minute sessions: this is a minimum-dose plan. Every major muscle gets enough to keep and slowly build strength; longer sessions would add volume.`);
  if (report.shortDays) out.push("Some days come in under your session length: more sets would push muscles past their weekly band.");
  return out;
}
