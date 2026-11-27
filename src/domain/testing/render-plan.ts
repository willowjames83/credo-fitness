/**
 * Plain-text rendering of a plan and its audit, for golden snapshots and reviews. Test-only.
 */
import { getExercise } from "../catalog/exercises";
import { targetRirForSet } from "../engine/block";
import { formatRange } from "../engine/format";
import type { GenerationReport } from "../engine/generator";
import type { ExperienceLevel, Program } from "../types";
import type { ProgramAudit } from "../engine/volume";

function rirText(pe: Program["days"][number]["exercises"][number], experience: ExperienceLevel, age: number): string {
  if (pe.targetRir != null) return String(pe.targetRir);
  const def = getExercise(pe.exerciseId);
  const rs = Array.from({ length: pe.sets }, (_, i) => targetRirForSet(i, pe.sets, { role: pe.role ?? "accessory", def, experience, age }));
  const lo = Math.min(...rs);
  const hi = Math.max(...rs);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

export function renderPlan(program: Program, audit: ProgramAudit, opts: { experience: ExperienceLevel; age: number; report?: GenerationReport }): string {
  const out: string[] = [];
  out.push(`${program.name}`);
  out.push(program.summary);
  out.push(`progression: ${program.progression} · deload after ${program.blockWeeks} training weeks`);
  if (opts.report) out.push(`minimum dose: ${opts.report.minimumDose} · short days: ${opts.report.shortDays}`);
  program.days.forEach((d, i) => {
    out.push("");
    out.push(`${d.label} — about ${audit.dayMinutes[i]?.minutes ?? "?"} min`);
    for (const e of d.exercises) {
      const def = getExercise(e.exerciseId);
      const unit = def?.tracking === "duration" ? " s" : def?.tracking === "carry" ? " m" : "";
      const reps = formatRange(e.repMin, e.repMax);
      const ss = e.supersetGroup ? `${e.supersetGroup} ` : "  ";
      out.push(`  ${ss}${(def?.name ?? e.exerciseId).padEnd(30)} ${String(e.sets).padStart(2)} × ${(reps + unit).padEnd(7)} RIR ${rirText(e, opts.experience, opts.age).padEnd(4)} rest ${String(e.restS).padStart(3)} s  ${(e.role ?? "").padEnd(9)} ${e.progression ?? ""}`);
    }
  });
  out.push("");
  out.push("Weekly hard sets (band) status");
  for (const r of audit.volume) out.push(`  ${r.muscle.padEnd(11)} ${String(r.sets).padStart(5)}  (${r.min}–${r.max})  ${r.status}${r.maxPerSession > 0 ? `  max/session ${r.maxPerSession}` : ""}`);
  out.push(`Patterns: ${Object.entries(audit.patterns).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  out.push(`Planes: ${Object.entries(audit.planes).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  out.push(`Balance: ${audit.balance.map((b) => `${b.label}: ${b.status}`).join("; ")}`);
  out.push(`Errors: ${audit.errors.length === 0 ? "none" : audit.errors.map((e) => e.message).join(" | ")}`);
  out.push(`Notes: ${audit.notes.length === 0 ? "none" : ""}`);
  for (const n of audit.notes) out.push(`  - ${n.message}`);
  return out.join("\n") + "\n";
}
