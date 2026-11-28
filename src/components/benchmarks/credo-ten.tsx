"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Info, Plus, Trash2 } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { PercentileBar } from "@/components/charts/percentile-bar";
import { Sparkline } from "@/components/charts/sparkline";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { put, remove } from "@/data/repo";
import {
  BENCHMARKS,
  BENCHMARK_BY_ID,
  CREDO_TEN,
  ageFrom,
  benchmarkPercentile,
  type BenchmarkDefinition,
  type BenchmarkId,
  type BenchmarkResult,
  type MassUnit,
  type Profile,
} from "@/domain";
import { benchmarkNormInfo } from "@/domain/scoring/benchmark-norms";
import { useNow, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/components/progress/format";
import { ordinal } from "@/components/progress/levers";
import { PILLAR_META } from "@/components/progress/pillar-meta";
import {
  changeSincePrevious,
  formatBenchmarkValue,
  formatChange,
  resultsFor,
} from "./benchmark-format";
import { LogBenchmarkSheet } from "./log-benchmark-sheet";
import { UpgradePrompt } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";

const SUPPLEMENTARY = BENCHMARKS.filter((b) => !b.inCredoTen);

function isBenchmarkId(x: string | null): x is BenchmarkId {
  return x != null && BENCHMARK_BY_ID.has(x as BenchmarkId);
}

function percentileOf(r: BenchmarkResult, profile: Profile | null): number | null {
  if (!profile) return null;
  return benchmarkPercentile(r.benchmarkId, r.value, {
    sex: profile.sex,
    age: ageFrom(profile.birthYear, r.testedAt),
    bodyMassKg: r.bodyMassKg,
  });
}

export function CredoTen() {
  const { data } = useUserData();
  const units = useUnits();
  const now = useNow();
  const params = useSearchParams();
  const requested = params.get("log");
  // The stability stopwatch hands over its time: ?log=dead_hang&value=95.
  const requestedValue = Number(params.get("value")) || null;
  const [logId, setLogId] = useState<BenchmarkId | null>(
    isBenchmarkId(requested) ? requested : null,
  );
  const [detailId, setDetailId] = useState<BenchmarkId | null>(null);
  const [handedValue, setHandedValue] = useState<number | null>(requestedValue);
  const [about, setAbout] = useState(false);

  // Follow ?log= when it changes while the screen is open (links from Today or a pillar).
  const [seen, setSeen] = useState(requested);
  if (requested !== seen) {
    setSeen(requested);
    if (isBenchmarkId(requested)) {
      setLogId(requested);
      setHandedValue(requestedValue);
    }
  }

  function closeLog(open: boolean) {
    if (open) return;
    setLogId(null);
    if (new URLSearchParams(window.location.search).has("log"))
      window.history.replaceState(null, "", "/app/progress/credo-ten");
    setHandedValue(null);
  }

  const tested = CREDO_TEN.filter((b) => resultsFor(data.benchmarkResults, b.id).length > 0).length;

  return (
    <Screen>
      <PageHeader
        title="The Credo Ten"
        back="/app/progress"
        actions={<IconButton label="About the Credo Ten" icon={<Info />} onClick={() => setAbout(true)} />}
      />
      <Sheet open={about} onOpenChange={setAbout} title="The Credo Ten">
        <p className="text-15 text-text-2">
          Ten tests of a long, capable life, scored against people your age and sex. Retest every 8
          to 12 weeks.
        </p>
        <p className="mt-3 text-15 text-text-2">
          Also tracked: longevity markers outside the Ten. VO₂ max feeds your cardio score.
        </p>
      </Sheet>
      <UpgradePrompt
        feature="credo_ten"
        variant="inline"
        description="Logging is free. Pro shows where each result puts you for your age and sex, and how it is trending."
        className="mb-6"
      />

      <SectionHeader
        title="The Ten"
        action={
          <span className="pr-2 text-13 text-text-2">
            <span className="font-mono text-text">{tested}</span> of 10 tested
          </span>
        }
      />
      <ul className={LIST}>
        {CREDO_TEN.map((b) => (
          <BenchmarkCard
            key={b.id}
            def={b}
            results={data.benchmarkResults}
            profile={data.profile}
            unit={units.mass}
            now={now}
            onLog={() => setLogId(b.id)}
            onOpen={() => setDetailId(b.id)}
          />
        ))}
      </ul>

      <section aria-labelledby="supplementary" className="mt-8">
        <SectionHeader title={<span id="supplementary">Also tracked</span>} />
        <ul className={LIST}>
          {SUPPLEMENTARY.map((b) => (
            <BenchmarkCard
              key={b.id}
              def={b}
              results={data.benchmarkResults}
              profile={data.profile}
              unit={units.mass}
              now={now}
              onLog={() => setLogId(b.id)}
              onOpen={() => setDetailId(b.id)}
            />
          ))}
        </ul>
      </section>

      <LogBenchmarkSheet
        benchmarkId={logId}
        initialValue={handedValue}
        open={logId != null}
        onOpenChange={closeLog}
      />
      <HistorySheet
        id={detailId}
        onOpenChange={(o) => !o && setDetailId(null)}
        onLog={(id) => {
          setDetailId(null);
          setLogId(id);
        }}
      />
    </Screen>
  );
}

const LIST =
  "overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border";

/** One benchmark as one row: name and when, the latest value and percentile, and a quiet Log. */
function BenchmarkCard({
  def,
  results,
  profile,
  unit,
  now,
  onLog,
  onOpen,
}: {
  def: BenchmarkDefinition;
  results: BenchmarkResult[];
  profile: Profile | null;
  unit: MassUnit;
  now: number;
  onLog: () => void;
  onOpen: () => void;
}) {
  const list = useMemo(() => resultsFor(results, def.id), [results, def.id]);
  const latest = list[0];
  // Free: the result is always shown; the percentile is Pro.
  const locked = !useCan("credo_ten");
  const pct = latest && !locked ? percentileOf(latest, profile) : null;
  const change = changeSincePrevious(list, def);
  const meta = PILLAR_META[def.pillar];

  return (
    <li className="flex min-h-14 items-center gap-1 pr-1" data-benchmark={def.id}>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left transition-colors hover:bg-surface-2/50 active:bg-surface-2"
        aria-label={
          latest
            ? `${def.name}: ${formatBenchmarkValue(def, latest.value, unit)}${pct != null ? `, ${ordinal(pct)} percentile` : ""}. History`
            : `${def.name}: how to test`
        }
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-15 font-medium text-text">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", meta.dot)} />
            <span className="truncate">{def.name}</span>
          </span>
          <span className="block truncate pl-4 text-13 text-text-2">
            {latest ? `Tested ${fmtDate(latest.testedAt, now)}` : <span className="text-text-3">Not tested yet</span>}
            {latest && change ? (
              <span
                className={cn(
                  "font-mono",
                  change.diff === 0 ? "text-text-3" : change.improved ? "text-success-ink" : "text-danger-ink",
                )}
              >
                {" "}
                {formatChange(def.id, change.diff, unit)}
              </span>
            ) : null}
          </span>
        </span>
        {latest ? (
          <span className="flex shrink-0 flex-col items-end">
            <span className="font-mono text-15 text-text">{formatBenchmarkValue(def, latest.value, unit)}</span>
            <span className="text-13 text-text-2">
              {locked ? "Percentile with Pro" : pct != null ? ordinal(pct) : ""}
            </span>
          </span>
        ) : null}
      </button>
      <IconButton label={`Log ${def.name}`} icon={<Plus />} onClick={onLog} />
    </li>
  );
}

function HistorySheet({
  id,
  onOpenChange,
  onLog,
}: {
  id: BenchmarkId | null;
  onOpenChange: (open: boolean) => void;
  onLog: (id: BenchmarkId) => void;
}) {
  const { data } = useUserData();
  const units = useUnits();
  const now = useNow();
  const def = id ? BENCHMARK_BY_ID.get(id) : undefined;
  const list = id ? resultsFor(data.benchmarkResults, id) : [];
  const info = id ? benchmarkNormInfo(id) : null;
  // Free: every logged result is listed; the trend and percentiles are Pro.
  const locked = !useCan("credo_ten");
  const series = locked ? [] : [...list].reverse().map((r) => r.value);

  async function del(r: BenchmarkResult) {
    await remove("benchmarkResults", r.id);
    toast({
      title: "Result deleted",
      action: {
        label: "Undo",
        onClick: () => {
          void put("benchmarkResults", { ...r, deletedAt: null });
        },
      },
    });
  }

  return (
    <Sheet
      open={id != null}
      onOpenChange={onOpenChange}
      title={def?.name ?? ""}
      description={
        def
          ? `${PILLAR_META[def.pillar].name} · ${def.lowerIsBetter ? "lower is better" : "higher is better"}`
          : undefined
      }
      footer={
        def ? (
          <Button variant="ember" size="lg" block onClick={() => onLog(def.id)}>
            Log a new result
          </Button>
        ) : undefined
      }
    >
      {def ? (
        <div className="flex flex-col gap-6 pb-2">
          {list[0] && !locked ? (
            <PercentileBar
              value={percentileOf(list[0], data.profile)}
              tone={PILLAR_META[def.pillar].tone}
              label={`${def.name} percentile`}
              showScale={false}
            />
          ) : null}
          {series.length >= 2 ? (
            <Sparkline
              data={def.lowerIsBetter ? series.map((v) => -v) : series}
              tone={PILLAR_META[def.pillar].tone}
              height={56}
              showLast={false}
              label={`${def.name} results over time`}
            />
          ) : null}
          {list.length === 0 ? (
            <p className="text-15 text-text-2">No results yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-card border border-border">
              {list.map((r) => {
                const pct = locked ? null : percentileOf(r, data.profile);
                return (
                  <li key={r.id} className="flex min-h-14 items-center gap-3 pl-4">
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-15 text-text">
                        {formatBenchmarkValue(def, r.value, units.mass)}
                      </span>
                      <span className="block text-13 text-text-2">
                        {fmtDate(r.testedAt, now)}
                        {pct != null ? ` · ${ordinal(pct)} percentile` : ""}
                        {r.notes ? ` · ${r.notes}` : ""}
                      </span>
                    </span>
                    <IconButton
                      label={`Delete result from ${fmtDate(r.testedAt, now)}`}
                      icon={<Trash2 />}
                      onClick={() => del(r)}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <div>
            <h3 className="mb-2 text-15 font-medium text-text">How to test</h3>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-15 text-text-2 marker:font-mono marker:text-13 marker:text-text-3">
              {def.howToTest.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
          {info ? (
            <p className="text-13 text-text-3">
              {info.estimate ? "Estimated norms. " : ""}
              {info.source}
            </p>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
