"use client";

import { Disclosure } from "@/components/ui/disclosure";
import { NumberField } from "@/components/ui/number-field";
import { TextField } from "@/components/ui/text-field";
import { inputKind, type BenchmarkInputs } from "@/components/benchmarks/benchmark-format";
import { getBenchmark } from "@/domain/catalog/benchmarks";
import type { BenchmarkId, MassUnit } from "@/domain/types";

/** The shared field frame laid out as one row: the label at the left, the box at the right. */
const INLINE =
  "flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1 [&>div]:w-36 [&>label]:text-17 [&>label]:text-text [&>p]:w-full";

/** One test: its name, the right input for it, and how to do it one tap away. */
export function TestField({
  id,
  value,
  unit,
  error,
  onChange,
  onLeave,
}: {
  id: BenchmarkId;
  value: BenchmarkInputs;
  unit: MassUnit;
  error: string | null;
  onChange: (v: BenchmarkInputs) => void;
  /** Focus has left this test (not just moved between its two boxes). */
  onLeave: () => void;
}) {
  const def = getBenchmark(id);
  const kind = inputKind(id);
  const set = (p: BenchmarkInputs) => onChange({ ...value, ...p });

  return (
    <div
      data-test={id}
      className="px-4 pt-4 pb-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onLeave();
      }}
    >
      {kind === "reps" ? (
        <NumberField className={INLINE} label={def.name} value={value.reps ?? null} onValueChange={(v) => set({ reps: v })} integer min={0} max={300} unit="reps" error={error} />
      ) : null}
      {kind === "hold" ? (
        <NumberField className={INLINE} label={def.name} value={value.seconds ?? null} onValueChange={(v) => set({ seconds: v })} integer min={0} max={3600} unit="sec" error={error} />
      ) : null}
      {kind === "watts" ? (
        <NumberField className={INLINE} label={def.name} value={value.watts ?? null} onValueChange={(v) => set({ watts: v })} integer min={0} max={2000} unit="W" error={error} />
      ) : null}
      {kind === "carry" ? (
        <NumberField className={INLINE} label={def.name} value={value.weight ?? null} onValueChange={(v) => set({ weight: v })} min={0} max={500} maxDecimals={1} unit={unit} hint="Load in one hand." error={error} />
      ) : null}
      {kind === "time" ? (
        <TextField className={INLINE} inputClassName="font-mono" label={def.name} inputMode="text" autoComplete="off" enterKeyHint="done" placeholder="3:55" trailing="min" value={value.clock ?? ""} onChange={(e) => set({ clock: e.target.value })} error={error} />
      ) : null}
      {kind === "lift" ? (
        <fieldset>
          <legend className="text-17 font-semibold text-text">{def.name}</legend>
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <NumberField className="min-w-0" hideLabel label={`${def.name} weight`} placeholder="Weight" value={value.weight ?? null} onValueChange={(v) => set({ weight: v })} min={0} max={2000} maxDecimals={1} unit={unit} enterKeyHint="next" />
            <span aria-hidden className="text-17 text-text-3">
              ×
            </span>
            <NumberField className="min-w-0" hideLabel label={`${def.name} reps`} placeholder="Reps" value={value.reps ?? null} onValueChange={(v) => set({ reps: v })} integer min={0} max={50} unit="reps" />
          </div>
          {error ? (
            <p role="alert" className="mt-1.5 text-13 text-danger-ink">
              {error}
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <Disclosure
        variant="quiet"
        title={
          <>
            How to test<span className="sr-only"> {def.name}</span>
          </>
        }
        contentClassName="pb-4"
      >
        <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-15 text-text-2 marker:font-mono marker:text-13 marker:text-text-3">
          {def.howToTest.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Disclosure>
    </div>
  );
}
