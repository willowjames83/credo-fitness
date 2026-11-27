"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, CircleDot } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { auditProgram, type AuditContext, type CustomExercise, type MuscleGroup, type Program, type ProgramAudit, contributors } from "@/domain";
import { muscleLabel } from "@/components/exercises/labels";
import { cn } from "@/lib/cn";
import { setsNumber } from "@/lib/programming";
import { HardSetNote, VolumeBars, VolumeLegend } from "./volume-bars";

/**
 * A plan's week: planned hard sets per muscle against the lifter's bands, the balance checks
 * (pull vs push, hinge vs squat, unilateral, planes…) as a short checklist, and anything the
 * audit flagged. Tap a muscle to see which exercises give it its sets. Works for any program.
 */
export function PlanVolume({
  program,
  ctx,
  audit: given,
  custom,
  variant = "full",
  title = "Weekly volume",
  showNote = true,
}: {
  program: Pick<Program, "days">;
  ctx: AuditContext;
  /** A precomputed audit (e.g. from `generateProgramWithReport`). */
  audit?: ProgramAudit;
  custom: readonly CustomExercise[];
  variant?: "compact" | "full";
  title?: string;
  showNote?: boolean;
}) {
  const audit = useMemo(() => given ?? auditProgram(program, ctx), [given, program, ctx]);
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const list = useMemo(() => (muscle ? contributors(program, muscle, custom) : []), [muscle, program, custom]);
  const row = audit.volume.find((r) => r.muscle === muscle);

  return (
    <section aria-label={title} className="flex flex-col gap-4" data-testid="plan-volume">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="label-caps text-text-2">{title}</h2>
        <span className="text-13 text-text-2">
          <span className="font-mono text-text">{setsNumber(audit.hardSets)}</span> hard sets a week
        </span>
      </div>
      <div className="rounded-card border border-border bg-surface p-4">
        <VolumeBars
          label="Planned hard sets per muscle"
          variant={variant}
          rows={audit.volume.map((r) => ({ muscle: r.muscle, sets: r.sets, min: r.min, max: r.max, excluded: r.status === "excluded" }))}
          onSelect={setMuscle}
        />
        <div className="mt-3 border-t border-border pt-3">
          <VolumeLegend />
        </div>
      </div>
      <BalanceChecklist audit={audit} />
      {audit.errors.length + audit.notes.length > 0 ? <AuditNotes audit={audit} /> : null}
      {showNote ? <HardSetNote /> : null}
      <Sheet
        open={muscle !== null}
        onOpenChange={(o) => !o && setMuscle(null)}
        title={muscle ? `${muscleLabel(muscle)} · ${setsNumber(row?.sets ?? 0)} sets` : "Muscle"}
        description={row ? `Your band is ${setsNumber(row.min)}–${setsNumber(row.max)} hard sets a week.` : undefined}
      >
        {list.length === 0 ? (
          <p className="text-15 text-text-2">Nothing in this plan trains it directly.</p>
        ) : (
          <ul className="overflow-hidden rounded-card border border-border [&>*+*]:border-t [&>*+*]:border-border">
            {list.map((c, i) => (
              <li key={`${c.exerciseId}-${i}`} className="flex items-baseline gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-15 font-medium text-text">{c.name}</p>
                  <p className="text-13 text-text-2">
                    {c.dayLabel} · {c.sets} sets × {c.credit === 1 ? "1" : "½"}
                    {c.credit === 1 ? " (main muscle)" : " (helper)"}
                  </p>
                </div>
                <span className="font-mono text-15 text-text">{setsNumber(c.hardSets)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-13 text-text-3">Main muscles count 1 per set, helper muscles ½.</p>
      </Sheet>
    </section>
  );
}

export function BalanceChecklist({ audit }: { audit: Pick<ProgramAudit, "balance"> }) {
  if (audit.balance.length === 0) return null;
  return (
    <div>
      <h3 className="mb-2 label-caps text-text-2">Balance</h3>
      <ul aria-label="Balance checks" className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
        {audit.balance.map((b) => (
          <li key={b.key} data-status={b.status} className="flex items-start gap-3 px-4 py-2.5">
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full",
                b.status === "pass" ? "bg-surface-2 text-text-2" : b.status === "note" ? "bg-warning-tint text-warning-ink" : "bg-danger-tint text-danger-ink",
              )}
            >
              {b.status === "pass" ? <Check aria-hidden className="size-3" strokeWidth={3} /> : b.status === "note" ? <CircleDot aria-hidden className="size-3" /> : <AlertTriangle aria-hidden className="size-3" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-15 text-text">
                {b.label}
                <span className="sr-only">: {b.status === "pass" ? "passes" : b.status === "note" ? "worth knowing" : "needs fixing"}</span>
              </p>
              {b.status !== "pass" || b.detail ? <p className="text-13 text-text-2">{b.detail}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AuditNotes({ audit }: { audit: Pick<ProgramAudit, "errors" | "notes"> }) {
  const items = [...audit.errors, ...audit.notes].slice(0, 6);
  const more = audit.errors.length + audit.notes.length - items.length;
  return (
    <div>
      <h3 className="mb-2 label-caps text-text-2">Worth knowing</h3>
      <ul className="flex flex-col gap-1.5">
        {items.map((n, i) => (
          <li key={`${n.code}-${i}`} className="flex gap-2 text-13">
            <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", n.level === "error" ? "bg-danger" : "bg-warning")} />
            <span className={n.level === "error" ? "text-text" : "text-text-2"}>
              {n.level === "error" ? <span className="sr-only">Needs fixing: </span> : null}
              {n.message}
            </span>
          </li>
        ))}
        {more > 0 ? <li className="text-13 text-text-3">+ {more} more</li> : null}
      </ul>
    </div>
  );
}
