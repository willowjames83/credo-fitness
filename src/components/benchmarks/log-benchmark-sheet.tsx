"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { NumberField } from "@/components/ui/number-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { create, now as clock } from "@/data/repo";
import {
  ageFrom,
  benchmarkPercentile,
  currentBodyMassKg,
  dayKey,
  formatMass,
  getBenchmark,
  type BenchmarkId,
  type BenchmarkResult,
} from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { ordinal } from "@/components/progress/levers";
import {
  formatBenchmarkValue,
  inputKind,
  resultFromInputs,
  type BenchmarkInputs,
} from "./benchmark-format";
import { Stopwatch } from "./stopwatch";

export interface LogBenchmarkSheetProps {
  /** The benchmark to log; the sheet renders nothing useful while null. */
  benchmarkId: BenchmarkId | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (result: BenchmarkResult) => void;
  /**
   * A measured value to start from, in the form's own unit: seconds for holds (the stability
   * stopwatch hands its time over with `?log=<id>&value=<s>`), reps, watts or VO₂ max.
   */
  initialValue?: number | null;
}

/**
 * Log one benchmark result with the right inputs for the test (load × reps, reps, a timed hold,
 * a row time, watts or VO₂ max), the how-to-test steps, and a live percentile preview.
 */
export function LogBenchmarkSheet({
  benchmarkId,
  open,
  onOpenChange,
  onSaved,
  initialValue,
}: LogBenchmarkSheetProps) {
  return (
    <Sheet
      open={open && benchmarkId != null}
      onOpenChange={onOpenChange}
      title={benchmarkId ? `Log ${getBenchmark(benchmarkId).name.toLowerCase()}` : "Log a result"}
    >
      {benchmarkId ? (
        <LogForm
          key={`${benchmarkId}:${initialValue ?? ""}`}
          id={benchmarkId}
          initialValue={initialValue}
          onDone={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      ) : null}
    </Sheet>
  );
}

function todayInputValue(): string {
  return dayKey(clock());
}

function initialInputs(id: BenchmarkId, value: number | null | undefined): BenchmarkInputs {
  if (value == null || !Number.isFinite(value) || value <= 0) return {};
  switch (inputKind(id)) {
    case "hold":
      return { seconds: Math.round(value) };
    case "reps":
      return { reps: Math.round(value) };
    case "watts":
      return { watts: value };
    case "vo2":
      return { vo2: value };
    default:
      return {};
  }
}

function LogForm({
  id,
  onDone,
  onSaved,
  initialValue,
}: {
  id: BenchmarkId;
  onDone: () => void;
  onSaved?: (r: BenchmarkResult) => void;
  initialValue?: number | null;
}) {
  const def = getBenchmark(id);
  const kind = inputKind(id);
  const { data } = useUserData();
  const units = useUnits();
  const [input, setInput] = useState<BenchmarkInputs>(() => initialInputs(id, initialValue));
  const [vo2Mode, setVo2Mode] = useState<"value" | "cooper">("value");
  const [date, setDate] = useState(todayInputValue);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<BenchmarkInputs>) => {
    setInput((i) => ({ ...i, ...p }));
    setError(null);
  };

  const parsed = useMemo(() => {
    const i =
      kind === "vo2"
        ? vo2Mode === "cooper"
          ? { cooperM: input.cooperM }
          : { vo2: input.vo2 }
        : input;
    return resultFromInputs(id, i, units.mass);
  }, [id, kind, input, vo2Mode, units.mass]);

  const now = useNow();
  const bodyMassKg = currentBodyMassKg(data, now);
  const profile = data.profile;
  const percentile =
    parsed.ok && profile
      ? benchmarkPercentile(id, parsed.value, {
          sex: profile.sex,
          age: ageFrom(profile.birthYear, now),
          bodyMassKg,
        })
      : null;

  async function save() {
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    const today = todayInputValue();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
      setError("Pick a date that isn't in the future.");
      return;
    }
    const [y, m, d] = date.split("-").map(Number);
    const testedAt = date === today ? clock() : new Date(y!, m! - 1, d!, 12).getTime();
    setSaving(true);
    try {
      const result = await create("benchmarkResults", {
        benchmarkId: id,
        value: parsed.value,
        detail: parsed.detail,
        testedAt,
        bodyMassKg: currentBodyMassKg(data, testedAt) || bodyMassKg,
      });
      toast({
        title: `${def.name}: ${formatBenchmarkValue(def, parsed.value, units.mass)}`,
        description:
          percentile != null ? `${ordinal(percentile)} percentile for your age and sex` : undefined,
        type: "success",
      });
      onSaved?.(result);
      onDone();
    } catch {
      setError("Could not save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-2">
      <details
        className="group rounded-card border border-border px-4 py-3"
        open={!data.benchmarkResults.some((r) => r.benchmarkId === id)}
      >
        <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between text-15 font-medium text-text">
          How to test
          <span aria-hidden className="text-13 text-text-3 group-open:hidden">
            Show
          </span>
          <span aria-hidden className="hidden text-13 text-text-3 group-open:inline">
            Hide
          </span>
        </summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-15 text-text-2 marker:font-mono marker:text-13 marker:text-text-3">
          {def.howToTest.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>

      {kind === "lift" ? (
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <NumberField
            label="Weight"
            className="min-w-0"
            value={input.weight ?? null}
            onValueChange={(v) => set({ weight: v })}
            min={0}
            max={2000}
            maxDecimals={1}
            unit={units.mass}
          />
          <span aria-hidden className="pb-3.5 text-17 text-text-3">
            ×
          </span>
          <NumberField
            label="Reps"
            className="min-w-0"
            value={input.reps ?? null}
            onValueChange={(v) => set({ reps: v })}
            integer
            min={0}
            max={50}
          />
        </div>
      ) : null}
      {kind === "carry" ? (
        <NumberField
          label="Load in one hand"
          hint="Carried 40 m unbroken."
          value={input.weight ?? null}
          onValueChange={(v) => set({ weight: v })}
          min={0}
          max={500}
          maxDecimals={1}
          unit={units.mass}
        />
      ) : null}
      {kind === "reps" ? (
        <NumberField
          label="Reps"
          value={input.reps ?? null}
          onValueChange={(v) => set({ reps: v })}
          integer
          min={0}
          max={300}
          unit="reps"
        />
      ) : null}
      {kind === "hold" ? (
        <>
          <Stopwatch onStop={(s) => set({ seconds: s })} />
          <NumberField
            label="Time"
            hint="Filled in when you stop the timer, or type it."
            value={input.seconds ?? null}
            onValueChange={(v) => set({ seconds: v })}
            min={0}
            max={3600}
            maxDecimals={1}
            unit="s"
          />
        </>
      ) : null}
      {kind === "time" ? (
        <TextField
          label="Time for 1000 m"
          inputMode="decimal"
          placeholder="3:55"
          value={input.clock ?? ""}
          onChange={(e) => set({ clock: e.target.value })}
          hint="Minutes and seconds, as shown on the monitor."
        />
      ) : null}
      {kind === "watts" ? (
        <NumberField
          label="Average power"
          value={input.watts ?? null}
          onValueChange={(v) => set({ watts: v })}
          integer
          min={0}
          max={2000}
          unit="W"
        />
      ) : null}
      {kind === "vo2" ? (
        <>
          <SegmentedControl
            label="How you measured it"
            value={vo2Mode}
            onValueChange={(v) => {
              setVo2Mode(v);
              setError(null);
            }}
            options={[
              { value: "value", label: "I know the value" },
              { value: "cooper", label: "Cooper test" },
            ]}
          />
          {vo2Mode === "value" ? (
            <NumberField
              label="VO₂ max"
              value={input.vo2 ?? null}
              onValueChange={(v) => set({ vo2: v })}
              min={0}
              max={100}
              maxDecimals={1}
              unit="ml/kg/min"
            />
          ) : (
            <NumberField
              label="Distance in 12 minutes"
              value={input.cooperM ?? null}
              onValueChange={(v) => set({ cooperM: v })}
              integer
              min={0}
              max={6000}
              unit="m"
              hint="Run as far as you can in 12 minutes. Credo estimates VO₂ max from the distance."
            />
          )}
        </>
      ) : null}

      <TextField
        label="Date"
        type="date"
        value={date}
        max={todayInputValue()}
        onChange={(e) => setDate(e.target.value)}
      />

      <div aria-live="polite" className="min-h-12 rounded-control bg-surface-2 px-4 py-3 text-15">
        {parsed.ok ? (
          <span className="text-text">
            <span className="font-mono">{formatBenchmarkValue(def, parsed.value, units.mass)}</span>
            {kind === "lift" ? <span className="text-text-2"> estimated 1RM</span> : null}
            {kind === "vo2" && vo2Mode === "cooper" ? (
              <span className="text-text-2"> ml/kg/min, estimated</span>
            ) : null}
            {percentile != null ? (
              <span className="text-text-2"> · {ordinal(percentile)} percentile</span>
            ) : null}
            {kind === "lift" && input.weight && input.reps ? (
              <span className="block text-13 text-text-3">
                From {formatMass(parsed.detail?.massKg ?? 0, units.mass)} × {input.reps} (Epley)
              </span>
            ) : null}
          </span>
        ) : (
          <span className="text-text-3">Your result and percentile appear here.</span>
        )}
      </div>

      {error ? (
        <p role="alert" className="-mt-3 text-13 text-danger-ink">
          {error}
        </p>
      ) : null}

      <Button variant="ember" size="lg" block loading={saving} onClick={save}>
        Save result
      </Button>
    </div>
  );
}
