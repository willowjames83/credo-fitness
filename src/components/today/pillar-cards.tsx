import Link from "next/link";
import type { ScoreCategory } from "@/domain";
import { cn } from "@/lib/cn";
import { fmtSigned } from "@/components/progress/format";
import type { Lever } from "@/components/progress/levers";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import { LockedValue } from "@/components/billing/pro-gate";

export interface PillarCardData {
  pillar: ScoreCategory;
  score: number | null;
  tier: string;
  delta: number | null;
  weakest: boolean;
  /** The action that would move it most (the four pillars; the daily check-ins have none). */
  lever?: Lever;
}

/**
 * The scores of the categories that count, as one surface: name, score, one-word level. Up to
 * four sit in a row; more split over two full rows, the longer first (five are three and two).
 * Each cell links to its breakdown.
 * `locked` categories (Free) show "Pro" in place of the score.
 */
export function PillarCards({ pillars, locked }: { pillars: PillarCardData[]; locked?: ScoreCategory[] }) {
  const count = pillars.length;
  const top = count > 4 ? Math.ceil(count / 2) : Math.max(1, count);
  const bottom = count - top;
  // Columns that both rows divide evenly, so each row fills the width.
  const cols = top * (bottom || 1);
  return (
    <ul
      data-testid="pillar-cards"
      // 1 px gaps over the border colour draw the dividers, whatever the number of cells.
      className="grid gap-px overflow-hidden rounded-card border border-border bg-border"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {pillars.map((p, i) => {
        const meta = PILLAR_META[p.pillar];
        const isLocked = locked?.includes(p.pillar);
        const label = isLocked
          ? `${meta.name}: score with Pro`
          : `${meta.name} ${p.score ?? "not scored yet"}${p.score != null ? `, ${p.tier}` : ""}${p.delta ? `, ${fmtSigned(p.delta)} this week` : ""}${p.weakest ? ", weakest pillar" : ""}`;
        return (
          <li key={p.pillar} className="bg-surface" style={{ gridColumn: `span ${cols / (i < top ? top : bottom)}` }}>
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
