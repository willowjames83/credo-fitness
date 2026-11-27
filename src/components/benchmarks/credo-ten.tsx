"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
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
        description="Ten tests of a long, capable life, scored against people your age and sex. Retest every 8 to 12 weeks."
      />
      <p className="-mt-2 mb-6 text-13 text-text-2">
        <span className="font-mono text-text">{tested}</span> of 10 tested
      </p>
      <UpgradePrompt
        feature="credo_ten"
        variant="inline"
        description="Logging is free. Pro shows where each result puts you for your age and sex, and how it is trending."
        className="mb-6"
      />

      <ul className="flex flex-col gap-3">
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

      <section aria-labelledby="supplementary" className="mt-10">
        <SectionHeader
          title={<span id="supplementary">Also tracked</span>}
          description="Longevity markers outside the Ten. VO₂ max feeds your cardio score."
        />
        <ul className="flex flex-col gap-3">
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
  const estimate = benchmarkNormInfo(def.id).estimate;

  if (!latest) {
    return (
      <li
        className="flex min-h-16 items-center gap-3 rounded-card border border-border bg-surface py-2 pr-2 pl-4"
        data-benchmark={def.id}
      >
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 text-left"
          aria-label={`${def.name}: how to test`}
        >
          <span className="flex items-center gap-2 text-15 font-semibold text-text">
            <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
            {def.name}
          </span>
          <span className="block pl-4 text-13 text-text-3">Not tested yet</span>
        </button>
        <Button
          variant="secondary"
          size="sm"
          onClick={onLog}
          leadingIcon={<Plus />}
          aria-label={`Log ${def.name}`}
        >
          Log
        </Button>
      </li>
    );
  }

  return (
    <li className="rounded-card border border-border bg-surface" data-benchmark={def.id}>
      <button
        type="button"
        onClick={onOpen}
        className="block w-full rounded-t-card px-4 pt-4 pb-3 text-left transition-colors hover:bg-surface-2/50 active:bg-surface-2"
        aria-label={`${def.name} history`}
      >
        <span className="flex items-baseline justify-between gap-3">
          <span className="flex items-center gap-2 text-15 font-semibold text-text">
            <span aria-hidden className={cn("size-2 rounded-full", meta.dot)} />
            {def.name}
          </span>
          <span className={cn("font-mono text-17", latest ? "text-text" : "text-text-3")}>
            {latest ? formatBenchmarkValue(def, latest.value, unit) : "—"}
          </span>
        </span>
        <span className="mt-1 flex items-baseline justify-between gap-3 text-13 text-text-2">
          <span>{latest ? `Tested ${fmtDate(latest.testedAt, now)}` : "Not tested yet"}</span>
          {change ? (
            <span
              className={cn(
                "font-mono",
                change.diff === 0
                  ? "text-text-3"
                  : change.improved
                    ? "text-success-ink"
                    : "text-danger-ink",
              )}
            >
              {formatChange(def.id, change.diff, unit)}
            </span>
          ) : null}
        </span>
        {latest ? (
          <PercentileBar
            value={pct}
            tone={meta.tone}
            label={`${def.name} percentile`}
            showScale={false}
            className="mt-3"
          />
        ) : null}
      </button>
      <span className="flex items-center justify-between gap-3 border-t border-border py-1 pr-1 pl-4">
        <span className="text-13 text-text-3">
          {locked
            ? "Percentile with Pro"
            : estimate
              ? "Estimated norms"
              : pct == null
                ? "Add your profile to see a percentile"
                : "Against published norms"}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={onLog}
          leadingIcon={<Plus />}
          aria-label={`Log ${def.name}`}
        >
          Log
        </Button>
      </span>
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
