"use client";

import { useState } from "react";
import { ArrowRight, Check, Link2 } from "lucide-react";
import { PercentileBar } from "@/components/charts/percentile-bar";
import { formatBenchmarkValue, inputKind } from "@/components/benchmarks/benchmark-format";
import { ordinal } from "@/components/progress/levers";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import { TextField } from "@/components/ui/text-field";
import { getBenchmark } from "@/domain/catalog/benchmarks";
import { benchmarkNormInfo } from "@/domain/scoring/benchmark-norms";
import { encodeSharedResults, rankResults, type FitnessTestResult, type SharedResult } from "@/domain/scoring/fitness-test";
import type { MassUnit } from "@/domain/types";

export const PANEL = "rounded-sheet border border-border bg-surface p-5 sm:p-8";
const HEADING = "font-display display-tight text-30 text-text text-balance";

/** "100 kg 1RM", "22 reps", "3:55". */
function resultText(id: FitnessTestResult["id"], value: number, unit: MassUnit): string {
  const def = getBenchmark(id);
  const text = formatBenchmarkValue(def, value, unit);
  return inputKind(id) === "lift" ? `${text} 1RM` : text;
}

/** Results as rows, strongest first. A shared result has no value and no next band. */
function ResultRows({ results, unit }: { results: readonly (SharedResult | FitnessTestResult)[]; unit?: MassUnit }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {rankResults(results).map((r) => {
        const def = getBenchmark(r.id);
        const full = "next" in r && unit ? r : null;
        const next = full
          ? full.next
            ? `Next: ${ordinal(full.next.percentile)} at ${resultText(r.id, full.next.value, unit!)}`
            : "In the top band"
          : null;
        const notes = [next, benchmarkNormInfo(r.id).estimate ? "Estimated norm" : null].filter(Boolean).join(" · ");
        return (
          <li key={r.id} data-result={r.id} className="py-4">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-15 font-medium text-text">{def.name}</span>
              {full ? <span className="font-mono text-13 text-text-2">{resultText(r.id, full.value, unit!)}</span> : null}
            </div>
            <PercentileBar className="mt-1" value={r.percentile} tone={def.pillar} label={def.name} showScale={false} />
            {notes ? <p className="mt-2.5 text-13 text-text-2">{notes}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

function EstimateNote({ results }: { results: readonly SharedResult[] }) {
  if (!results.some((r) => benchmarkNormInfo(r.id).estimate)) return null;
  return (
    <p className="mt-4 text-13 text-text-2">
      Estimated norm: our own table, without one authoritative population source behind it. Read the percentile as a
      guide.
    </p>
  );
}

function headline(results: readonly FitnessTestResult[]): string {
  const ranked = rankResults(results);
  const top = ranked[0]!;
  const low = ranked[ranked.length - 1]!;
  if (ranked.length === 1) return `${getBenchmark(top.id).name}: ${ordinal(top.percentile)} percentile.`;
  if (top.percentile === low.percentile) return "Level across every test.";
  return `Strongest: ${getBenchmark(top.id).name}. Weakest: ${getBenchmark(low.id).name}.`;
}

/** The visitor's own results: percentiles, the next band, one ember action and a quiet share. */
export function Results({
  results,
  unit,
  group,
  note,
  onBuild,
}: {
  results: readonly FitnessTestResult[];
  unit: MassUnit;
  /** Who they are compared with: "women aged 40–49". */
  group: string;
  /** Something still missing for a test already entered. */
  note: string | null;
  onBuild: () => Promise<void>;
}) {
  const [building, setBuilding] = useState(false);

  return (
    <>
      <h2 id="results-title" className={HEADING}>
        {headline(results)}
      </h2>
      <p className="mt-2 mb-5 text-15 text-text-2">Compared with {group}.</p>
      <ResultRows results={results} unit={unit} />
      {note ? <p className="mt-4 text-13 text-text-2">{note}</p> : null}
      <EstimateNote results={results} />
      <Disclosure variant="quiet" title="Where the norms come from">
        <ul className="flex flex-col gap-2 text-13 text-text-2">
          {rankResults(results).map((r) => (
            <li key={r.id}>
              <span className="font-semibold text-text">{getBenchmark(r.id).name}.</span> {benchmarkNormInfo(r.id).source}
            </li>
          ))}
        </ul>
      </Disclosure>
      <Button
        variant="ember"
        size="lg"
        block
        className="mt-4"
        loading={building}
        trailingIcon={<ArrowRight />}
        onClick={async () => {
          setBuilding(true);
          await onBuild();
          setBuilding(false);
        }}
      >
        Build my plan from this
      </Button>
      <CopyLink results={results} />
    </>
  );
}

/** Copies a link holding only the percentiles, in the fragment, so no server ever sees them. */
function CopyLink({ results }: { results: readonly SharedResult[] }) {
  const fragment = encodeSharedResults(rankResults(results));
  // What was copied, so the confirmation goes away once the results change.
  const [copied, setCopied] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);

  async function copy() {
    const url = `${window.location.origin}/fitness-test#${fragment}`;
    try {
      await navigator.clipboard.writeText(url);
      setBlocked(null);
      setCopied(fragment);
    } catch {
      // The browser blocked the clipboard: show the link to copy by hand.
      setBlocked(url);
    }
  }

  const done = copied === fragment;
  return (
    <div className="mt-2 text-center">
      <Button variant="ghost" size="md" leadingIcon={done ? <Check /> : <Link2 />} onClick={copy}>
        <span aria-live="polite">{done ? "Link copied" : "Copy a link to share"}</span>
      </Button>
      <p className="text-13 text-text-3">The link holds your percentiles and nothing else.</p>
      {blocked ? (
        <TextField className="mt-3 text-left" label="Link to share" readOnly value={blocked} onFocus={(e) => e.target.select()} />
      ) : null}
    </div>
  );
}

/** What someone sees when they open a shared link. */
export function SharedResults({ results, onTake }: { results: readonly SharedResult[]; onTake: () => void }) {
  const top = rankResults(results)[0]!;
  return (
    <section aria-labelledby="shared-title" className={`${PANEL} max-w-[36rem]`}>
      <h2 id="shared-title" className={HEADING}>
        Someone scored at the {ordinal(top.percentile)} percentile for {getBenchmark(top.id).name}.
      </h2>
      <p className="mt-2 text-15 text-text-2">Compared with people their age and sex.</p>
      {/* Before the rows, so it is on the first screen however many results the link holds. */}
      <Button variant="ember" size="lg" block className="mt-5 mb-6" trailingIcon={<ArrowRight />} onClick={onTake}>
        Take the test
      </Button>
      <ResultRows results={results} />
      <EstimateNote results={results} />
    </section>
  );
}
