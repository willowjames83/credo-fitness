"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { Screen } from "@/components/app/screen";
import { LineChart } from "@/components/charts/line-chart";
import { Sparkline } from "@/components/charts/sparkline";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { NumberField } from "@/components/ui/number-field";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet } from "@/components/ui/sheet";
import { TextField } from "@/components/ui/text-field";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import { create, put, remove, update } from "@/data/repo";
import {
  addDaysToKey,
  dayKey,
  parseDayKey,
  roundTo,
  type BodyMetric,
  type BodyMetricKind,
} from "@/domain";
import { useNow, useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import {
  METRICS,
  SECONDARY_METRICS,
  dailySeries,
  entriesOf,
  formatMetric,
  validateMetric,
  type MetricSpec,
} from "./body-metrics";
import { fmtDate, fmtSigned } from "./format";

/** Add a value for a day: updates that day's entry when there is one, so a day has one value. */
async function saveMetric(
  kind: BodyMetricKind,
  day: string,
  value: number,
  existing: BodyMetric | undefined,
) {
  if (existing) return update("bodyMetrics", existing.id, { value, day });
  return create("bodyMetrics", { kind, day, value, source: "manual" });
}

async function deleteMetric(entry: BodyMetric, label: string) {
  await remove("bodyMetrics", entry.id);
  toast({
    title: `${label} entry deleted`,
    action: {
      label: "Undo",
      onClick: () => {
        void put("bodyMetrics", { ...entry, deletedAt: null });
      },
    },
  });
}

export function BodyScreen() {
  const { data } = useUserData();
  const units = useUnits();
  const now = useNow();
  const [sheet, setSheet] = useState<BodyMetricKind | null>(null);
  const today = dayKey(now);

  const weights = useMemo(() => dailySeries(data.bodyMetrics, "weight"), [data.bodyMetrics]);
  const latest = weights.at(-1);
  const recent = weights.filter((w) => w.day >= addDaysToKey(today, -90));
  const monthAgo = [...weights].reverse().find((w) => w.day <= addDaysToKey(today, -28));
  const spec = METRICS.weight;
  const change =
    latest && monthAgo
      ? spec.toDisplay(latest.value, units) - spec.toDisplay(monthAgo.value, units)
      : null;

  const [quick, setQuick] = useState<number | null>(null);
  const [quickError, setQuickError] = useState<string | null>(null);

  async function addWeight() {
    const err = validateMetric(spec, quick, units);
    if (err) {
      setQuickError(err);
      return;
    }
    const existing = entriesOf(data.bodyMetrics, "weight").find((w) => w.day === today);
    await saveMetric("weight", today, spec.fromDisplay(quick!, units), existing);
    toast({ title: `Weight logged: ${quick} ${units.mass}`, type: "success" });
    setQuick(null);
    setQuickError(null);
  }

  return (
    <Screen>
      <PageHeader
        title="Body"
        back="/app/progress"
      />

      <section
        aria-labelledby="weight-heading"
        className="rounded-card border border-border bg-surface p-5"
      >
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="weight-heading" className="label-caps text-text-2">
              Weight
            </h2>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span
                className={cn(
                  "font-mono text-44 tracking-[-0.03em]",
                  latest ? "text-text" : "text-text-3",
                )}
                data-testid="latest-weight"
              >
                {latest
                  ? formatMetric(spec, latest.value, units)
                  : data.profile
                    ? formatMetric(spec, data.profile.massKg, units)
                    : "—"}
              </span>
              <span className="text-15 text-text-2">{units.mass}</span>
            </p>
            <p className="text-13 text-text-3">
              {latest ? `Logged ${fmtDate(parseDayKey(latest.day), now)}` : "From your profile"}
            </p>
          </div>
          {change != null ? (
            <p className="pb-6 text-right text-13 text-text-2">
              <span className="block font-mono text-17 text-text">
                {fmtSigned(roundTo(change, 1), 1)}
              </span>
              last 4 weeks
            </p>
          ) : null}
        </div>

        {recent.length >= 2 ? (
          <LineChart
            className="mt-4"
            height={150}
            series={{
              label: "Weight",
              points: recent.map((w) => ({
                x: parseDayKey(w.day),
                y: roundTo(spec.toDisplay(w.value, units), 1),
              })),
            }}
            formatX={(x) => fmtDate(x, now)}
            formatY={(y) => String(roundTo(y, 1))}
            label={`Weight over the last 90 days, ${recent.length} entries`}
          />
        ) : (
          <p className="mt-4 rounded-control bg-surface-2 px-4 py-4 text-15 text-text-2">
            Log your weight once a week and the trend appears here.
          </p>
        )}

        <form
          className="mt-5 flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void addWeight();
          }}
        >
          <NumberField
            label="Today's weight"
            hideLabel
            placeholder="Today's weight"
            value={quick}
            onValueChange={(v) => {
              setQuick(v);
              setQuickError(null);
            }}
            min={0}
            max={1000}
            maxDecimals={1}
            unit={units.mass}
            error={quickError ?? undefined}
            className="min-w-0 flex-1"
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            leadingIcon={<Plus />}
            className="shrink-0"
          >
            Log
          </Button>
        </form>
        <button
          type="button"
          onClick={() => setSheet("weight")}
          className="mt-3 min-h-11 text-15 font-medium text-text-2 hover:text-text"
        >
          All entries
        </button>
      </section>

      <section aria-labelledby="more-heading" className="mt-8">
        <SectionHeader title={<span id="more-heading">Health metrics</span>} />
        <ul className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border">
          {SECONDARY_METRICS.map((k) => (
            <MetricCard
              key={k}
              spec={METRICS[k]}
              entries={dailySeries(data.bodyMetrics, k)}
              onOpen={() => setSheet(k)}
              now={now}
            />
          ))}
        </ul>
      </section>

      <MetricSheet kind={sheet} onClose={() => setSheet(null)} />
    </Screen>
  );
}

function MetricCard({
  spec,
  entries,
  onOpen,
  now,
}: {
  spec: MetricSpec;
  entries: BodyMetric[];
  onOpen: () => void;
  now: number;
}) {
  const units = useUnits();
  const latest = entries.at(-1);
  const series = entries.slice(-12).map((e) => spec.toDisplay(e.value, units));
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-15 font-medium text-text">{spec.label}</span>
          {latest ? (
            <span className="block text-13 text-text-2">{fmtDate(parseDayKey(latest.day), now)}</span>
          ) : null}
        </span>
        {series.length >= 2 ? (
          <span className="w-16 shrink-0">
            <Sparkline
              data={series}
              height={24}
              showLast={false}
              label={`${spec.label}, last ${series.length} entries`}
            />
          </span>
        ) : null}
        <span className="flex shrink-0 items-baseline gap-1">
          {latest ? (
            <>
              <span className="font-mono text-17 text-text">{formatMetric(spec, latest.value, units)}</span>
              <span className="text-13 text-text-2">{spec.unit(units)}</span>
            </>
          ) : (
            <span className="text-15 text-text-3">Add</span>
          )}
        </span>
        <ChevronRight aria-hidden className="size-[18px] shrink-0 text-text-3" />
      </button>
    </li>
  );
}

function MetricSheet({ kind, onClose }: { kind: BodyMetricKind | null; onClose: () => void }) {
  const spec = kind ? METRICS[kind] : null;
  return (
    <Sheet
      open={kind != null}
      onOpenChange={(o) => !o && onClose()}
      title={spec?.label ?? ""}
      description={spec?.hint}
    >
      {kind ? <MetricEditor key={kind} kind={kind} /> : null}
    </Sheet>
  );
}

function MetricEditor({ kind }: { kind: BodyMetricKind }) {
  const { data } = useUserData();
  const units = useUnits();
  const now = useNow();
  const spec = METRICS[kind];
  const entries = entriesOf(data.bodyMetrics, kind);
  const today = dayKey(now);
  const [editing, setEditing] = useState<BodyMetric | null>(null);
  const [value, setValue] = useState<number | null>(null);
  const [day, setDay] = useState(today);
  const [error, setError] = useState<string | null>(null);

  function startEdit(e: BodyMetric) {
    setEditing(e);
    setValue(roundTo(spec.toDisplay(e.value, units), spec.decimals));
    setDay(e.day);
    setError(null);
  }

  async function save() {
    const err =
      validateMetric(spec, value, units) ??
      (day > today || !/^\d{4}-\d{2}-\d{2}$/.test(day)
        ? "Pick a date that isn't in the future."
        : null);
    if (err) {
      setError(err);
      return;
    }
    const existing = editing ?? entries.find((e) => e.day === day);
    await saveMetric(kind, day, spec.fromDisplay(value!, units), existing);
    toast({ title: editing ? `${spec.label} updated` : `${spec.label} logged`, type: "success" });
    setEditing(null);
    setValue(null);
    setDay(today);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-6 pb-2">
      <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label={editing ? "Value" : `New ${spec.label.toLowerCase()}`}
            value={value}
            onValueChange={(v) => {
              setValue(v);
              setError(null);
            }}
            min={0}
            maxDecimals={spec.decimals}
            integer={spec.decimals === 0}
            unit={spec.unit(units)}
          />
          <TextField
            label="Date"
            type="date"
            value={day}
            max={today}
            onChange={(e) => setDay(e.target.value)}
          />
        </div>
        {error ? (
          <p role="alert" className="text-13 text-danger-ink">
            {error}
          </p>
        ) : null}
        <div className="flex gap-2">
          {editing ? (
            <Button
              variant="secondary"
              size="lg"
              className="flex-1"
              onClick={() => {
                setEditing(null);
                setValue(null);
                setDay(today);
              }}
            >
              Cancel
            </Button>
          ) : null}
          <Button variant="primary" size="lg" className="flex-1" onClick={save}>
            {editing ? "Save changes" : "Add"}
          </Button>
        </div>
      </div>

      {entries.length > 0 ? (
        <ul className="divide-y divide-border rounded-card border border-border">
          {entries.slice(0, 60).map((e) => (
            <li
              key={e.id}
              className={cn(
                "flex min-h-13 items-center gap-1 pl-4",
                editing?.id === e.id && "bg-surface-2",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="font-mono text-15 text-text">
                  {formatMetric(spec, e.value, units)}{" "}
                  <span className="text-13 text-text-2">{spec.unit(units)}</span>
                </span>
                <span className="block text-13 text-text-2">
                  {fmtDate(parseDayKey(e.day), now)}
                </span>
              </span>
              <IconButton
                label={`Edit ${spec.label.toLowerCase()} on ${fmtDate(parseDayKey(e.day), now)}`}
                icon={<Pencil />}
                onClick={() => startEdit(e)}
              />
              <IconButton
                label={`Delete ${spec.label.toLowerCase()} on ${fmtDate(parseDayKey(e.day), now)}`}
                icon={<Trash2 />}
                onClick={() => deleteMetric(e, spec.label)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-15 text-text-2">No entries yet.</p>
      )}
    </div>
  );
}
