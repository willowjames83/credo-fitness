"use client";

import { motion, useReducedMotion } from "motion/react";
import { Trophy } from "lucide-react";
import { ShareButton } from "@/components/share";
import { getExercise, type MassUnit, type PersonalRecord } from "@/domain";
import { recordText, setText } from "./format";

/**
 * The records a session set, as one list: the lift, the set, the record ("245 lb est. 1RM +5 lb"
 * or "12 reps rep record +2 reps") and share. The session summary and the session detail page
 * show the same list; `celebrate` animates it in on the summary.
 */
export function SessionRecords({
  records,
  unit,
  custom,
  celebrate = false,
}: {
  records: readonly PersonalRecord[];
  unit: MassUnit;
  custom?: Parameters<typeof getExercise>[1];
  celebrate?: boolean;
}) {
  const reduced = useReducedMotion();
  if (records.length === 0) return null;
  const rise = (i: number) =>
    celebrate && !reduced
      ? { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { delay: 0.12 + i * 0.05, duration: 0.3, ease: [0.22, 1, 0.36, 1] as const } }
      : {};
  return (
    <section aria-labelledby="session-records" data-testid="session-records">
      <h2 id="session-records" className="mb-2 label-caps text-ember-ink">
        {records.length === 1 ? "New record" : `${records.length} new records`}
      </h2>
      <ul className="overflow-hidden rounded-card border border-ember/40 bg-ember-tint [&>*+*]:border-t [&>*+*]:border-ember/20">
        {records.map((pr, i) => {
          const def = getExercise(pr.exerciseId, custom);
          const name = def?.name ?? pr.exerciseId;
          const rec = recordText(pr, unit);
          return (
            <motion.li key={pr.exerciseId} {...rise(i + 1)} className="flex items-center gap-3 py-2.5 pr-1.5 pl-4">
              <Trophy aria-hidden className="size-[18px] shrink-0 text-ember-ink" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-15 font-semibold text-text">{name}</p>
                <p className="flex flex-wrap items-baseline gap-x-2 text-13 text-text-2" data-testid="record-line">
                  <span className="font-mono">{setText(pr.set, def?.tracking, unit, { withUnit: true, perSide: def?.perSide })}</span>
                  <span aria-hidden className="text-text-3">·</span>
                  <span>
                    {rec.label}
                    {rec.value ? <span className="font-mono text-text"> {rec.value}</span> : null}
                    {rec.gain ? <span className="font-mono text-ember-ink"> {rec.gain}</span> : null}
                  </span>
                </p>
              </div>
              <ShareButton target={{ kind: "pr", record: pr }} label={`Share ${name} record`} />
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}
