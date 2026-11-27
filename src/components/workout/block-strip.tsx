"use client";

import type { DeloadStatus } from "@/domain";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { BLOCKS_EXPLAINER, DELOAD_EXPLAINER, blockLine } from "@/lib/programming";

const dayFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

const KIND: Record<DeloadStatus["history"][number]["kind"], string> = {
  training: "Training week",
  light: "Light week (count restarted)",
  deload: "Deload week",
  empty: "No training",
  cut: "Deload skipped",
};

/**
 * The training block as one compact strip: where you are, and the last weeks as squares, with a
 * visible key for the letters (no hover-only labels). Progress → Volume and the block sheet.
 */
export function BlockStrip({ block, className }: { block: DeloadStatus; className?: string }) {
  const line = blockLine(block);
  const hist = block.history.slice(-11);
  const kinds = new Set(hist.map((h) => h.kind));
  const key = [
    kinds.has("deload") || block.isDeload ? "D deload" : null,
    kinds.has("light") ? "L light week" : null,
    kinds.has("empty") || kinds.has("cut") ? "– no training" : null,
  ].filter(Boolean);
  return (
    <section aria-label="Current block" className={cn("rounded-card border border-border bg-surface px-4 py-3", className)}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-15">
        <span className="font-medium text-text">
          Block {block.blockNumber}
          {line ? ` · ${line.title}` : ""}
        </span>
        {line ? <span className="text-13 text-text-2">{line.line}</span> : null}
      </p>
      <ol aria-label="Recent weeks" className="mt-2 flex gap-1">
        {hist.map((h) => (
          <li
            key={h.start}
            aria-label={`Week of ${dayFmt.format(h.start)}: ${KIND[h.kind]}`}
            className={cn(
              "flex h-5 min-w-0 flex-1 items-center justify-center rounded-[4px] font-mono text-11",
              h.kind === "training" && "bg-strength/55 text-text",
              h.kind === "deload" && "border border-strength bg-transparent text-strength-ink",
              h.kind === "light" && "bg-strength-track text-text-2",
              (h.kind === "empty" || h.kind === "cut") && "border border-dashed border-border text-text-3",
            )}
          >
            {h.kind === "deload" ? "D" : h.kind === "light" ? "L" : h.kind === "empty" ? "–" : ""}
          </li>
        ))}
        <li aria-label={`This week. ${block.detail}`} className="flex h-5 min-w-0 flex-1 items-center justify-center rounded-[4px] border-2 border-text font-mono text-11 text-text">
          {block.isDeload ? "D" : ""}
        </li>
      </ol>
      {key.length > 0 ? (
        <p aria-hidden className="mt-1.5 text-11 text-text-3">
          {key.join(" · ")} · outlined: this week
        </p>
      ) : null}
    </section>
  );
}

/** Where you are in the block and how blocks and deloads work: the Train hub's week label opens it. */
export function BlockSheet({ block, open, onOpenChange }: { block: DeloadStatus; open: boolean; onOpenChange: (open: boolean) => void }) {
  const line = blockLine(block);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={line?.title ?? `Block ${block.blockNumber}`}>
      <div className="flex flex-col gap-4 pb-2">
        <BlockStrip block={block} />
        {line?.notable ? <p className="text-15 text-text-2">{block.detail}</p> : null}
        <div>
          <h3 className="label-caps text-text-2">How blocks and deloads work</h3>
          <p className="mt-1.5 text-15 text-text-2">{BLOCKS_EXPLAINER}</p>
          {block.isDeload ? <p className="mt-2 text-15 text-text-2">{DELOAD_EXPLAINER}</p> : null}
        </div>
      </div>
    </Sheet>
  );
}
