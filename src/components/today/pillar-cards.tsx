import Link from "next/link";
import type { Pillar } from "@/domain";
import { cn } from "@/lib/cn";
import { fmtSigned } from "@/components/progress/format";
import type { Lever } from "@/components/progress/levers";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { LockedValue } from "@/components/billing/pro-gate";

export interface PillarCardData {
  pillar: Pillar;
  score: number | null;
  tier: string;
  delta: number | null;
  weakest: boolean;
  lever: Lever;
}

/**
 * The four pillar scores as one surface: name, score, one-word level. Each cell links to its
 * breakdown. `locked` pillars (Free) show "Pro" in place of the score.
 */
export function PillarCards({ pillars, locked }: { pillars: PillarCardData[]; locked?: Pillar[] }) {
  return (
    <ul className="grid grid-cols-4 divide-x divide-border overflow-hidden rounded-card border border-border bg-surface">
      {pillars.map((p) => {
        const meta = PILLAR_META[p.pillar];
        const isLocked = locked?.includes(p.pillar);
        const label = isLocked
          ? `${meta.name}: score with Pro`
          : `${meta.name} ${p.score ?? "not scored yet"}${p.score != null ? `, ${p.tier}` : ""}${p.delta ? `, ${fmtSigned(p.delta)} this week` : ""}${p.weakest ? ", weakest pillar" : ""}`;
        return (
          <li key={p.pillar}>
            <Link
              href={`/app/progress/${p.pillar}`}
              aria-label={label}
              className="flex h-full min-h-20 flex-col items-center justify-center gap-0.5 px-1 py-2.5 text-center transition-colors duration-150 hover:bg-surface-2/60 active:bg-surface-2"
            >
              <span className="flex items-center gap-1.5 text-13 text-text-2">
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", meta.dot)} />
                {meta.name}
              </span>
              {isLocked ? (
                <LockedValue className="h-8 text-17" />
              ) : (
                <span className="flex items-baseline gap-1">
                  <span
                    className={cn(
                      "font-mono text-22 font-medium tracking-[-0.03em]",
                      p.score == null ? "text-text-3" : "text-text",
                    )}
                  >
                    {p.score ?? "—"}
                  </span>
                  {p.delta != null && p.delta !== 0 ? (
                    <span
                      aria-hidden
                      className={cn("font-mono text-11", p.delta > 0 ? "text-success-ink" : "text-danger-ink")}
                    >
                      {fmtSigned(p.delta)}
                    </span>
                  ) : null}
                </span>
              )}
              <span aria-hidden className={cn("truncate text-13", p.weakest ? "font-medium text-text" : "text-text-2")}>
                {isLocked ? " " : p.score == null ? "Not yet" : p.tier}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
