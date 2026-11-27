import Link from "next/link";
import type { Pillar } from "@/domain";
import { cn } from "@/lib/cn";
import { fmtSigned } from "@/components/progress/format";
import type { Lever } from "@/components/progress/levers";
import { PILLAR_META } from "@/components/progress/pillar-meta";

export interface PillarCardData {
  pillar: Pillar;
  score: number | null;
  tier: string;
  delta: number | null;
  metric: string;
  weakest: boolean;
  lever: Lever;
}

/** Four compact pillar cards, 2 × 2. Each links to its breakdown. */
export function PillarCards({ pillars }: { pillars: PillarCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3">
      {pillars.map((p) => {
        const meta = PILLAR_META[p.pillar];
        return (
          <li key={p.pillar}>
            <Link
              href={`/app/progress/${p.pillar}`}
              className={cn(
                "flex h-full min-h-36 flex-col rounded-card border bg-surface p-4 transition-[border-color,transform,background-color] duration-150 ease-out hover:border-border-strong active:scale-[0.98] active:bg-surface-2",
                p.weakest ? "border-text/40" : "border-border",
              )}
            >
              <span className="flex items-center gap-2">
                <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
                <span className="label-caps text-text-2">{meta.name}</span>
              </span>
              <span className="mt-3 flex items-baseline gap-2">
                <span
                  className={cn(
                    "font-mono text-30 font-medium tracking-[-0.03em]",
                    p.score == null ? "text-text-3" : "text-text",
                  )}
                >
                  {p.score ?? "—"}
                </span>
                {p.delta != null && p.delta !== 0 ? (
                  <span
                    className={cn(
                      "font-mono text-13",
                      p.delta > 0 ? "text-success-ink" : "text-danger-ink",
                    )}
                  >
                    {fmtSigned(p.delta)}
                  </span>
                ) : null}
              </span>
              {p.score == null ? (
                <span className="mt-1 text-13 leading-5 text-text-2">{p.lever.action}</span>
              ) : (
                <>
                  <span className="text-13 font-medium text-text">
                    {p.tier}
                    {p.weakest ? <span className="font-normal text-text-2"> · weakest</span> : null}
                  </span>
                  <span className="mt-auto pt-2 text-13 leading-5 text-text-2">{p.metric}</span>
                </>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
