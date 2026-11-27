"use client";

import { useState } from "react";
import { Calculator, Plus } from "lucide-react";
import { Badge, Button, Card, NumberField, SegmentedControl, Sheet, toast } from "@/components/ui";
import { PercentileBar, Sparkline } from "@/components/charts";
import { useUserData } from "@/data/hooks";
import { create } from "@/data/repo";
import {
  currentVo2max,
  estimateFromCooper,
  estimateFromRestingHr,
  vo2maxPercentile,
} from "@/domain/cardio/vo2max";
import { tierLabel } from "@/domain/scoring/tiers";
import { currentBodyMassKg, latestBodyMetric } from "@/domain/selectors/current";
import type { Sex } from "@/domain/types";
import { fromDisplayDistance } from "@/domain/units";
import { useUnits } from "@/lib/app-hooks";
import { shortDate } from "./format";
import { useOpenKey } from "./use-open-key";

const LOG_HREF = "/app/progress/credo-ten?log=vo2max";

function who(sex: Sex | undefined, age: number | null): string {
  if (!sex || age === null) return "people your age";
  return `${sex === "male" ? "men" : "women"} aged ${age}`;
}

/** The latest VO₂ max and its percentile, for a one-line summary. */
export function vo2Summary(data: Parameters<typeof currentVo2max>[0], now: number, age: number | null): { value: number | null; pct: number | null } {
  const results = data.benchmarkResults
    .filter((r) => r.benchmarkId === "vo2max" && r.testedAt <= now && r.value > 0)
    .sort((a, b) => a.testedAt - b.testedAt);
  const value = currentVo2max(data, now)?.value ?? results[results.length - 1]?.value ?? null;
  const sex = data.profile?.sex;
  const pct = value !== null && sex && age !== null ? Math.round(vo2maxPercentile(value, sex, age)) : null;
  return { value, pct };
}

/** Latest VO₂ max with its percentile, trend, a link to log a test and two field estimators. */
export function Vo2Card({ now, age, maxHr, bare = false }: { now: number; age: number | null; maxHr: number; /** Without the card surface (inside a sheet). */ bare?: boolean }) {
  const { data } = useUserData();
  const [estimating, setEstimating] = useState(false);
  const sex = data.profile?.sex;
  const results = data.benchmarkResults
    .filter((r) => r.benchmarkId === "vo2max" && r.testedAt <= now && r.value > 0)
    .sort((a, b) => a.testedAt - b.testedAt);
  const reading = currentVo2max(data, now);
  const latest = results[results.length - 1] ?? null;
  const value = reading?.value ?? latest?.value ?? null;
  const pct =
    value !== null && sex && age !== null ? Math.round(vo2maxPercentile(value, sex, age)) : null;
  const prev = results.length >= 2 ? results[results.length - 2]! : null;
  const isEstimate =
    reading?.source === "resting_hr" || (!!latest?.notes && latest.notes.startsWith("Estimated"));

  return (
    <Card padding={bare ? "none" : "lg"} className={bare ? "flex flex-col gap-5 border-0 bg-transparent" : "flex flex-col gap-5"} data-testid="vo2-card">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="label-caps text-text-2">VO₂ max</h2>
          {value !== null ? (
            <p className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-44 font-medium tracking-[-0.03em]">
                {value.toFixed(1)}
              </span>
              <span className="text-13 text-text-2">ml/kg/min</span>
            </p>
          ) : (
            <p className="mt-2 font-display text-30 leading-tight">Not measured yet</p>
          )}
          {value !== null ? (
            <p className="mt-1 text-13 text-text-2">
              {reading?.source === "resting_hr"
                ? "Estimated from your resting heart rate"
                : latest
                  ? `${isEstimate ? "Estimated" : "Tested"} ${shortDate(latest.testedAt, now)}`
                  : null}
              {prev && latest && !isEstimate ? (
                <span className="font-mono">
                  {" "}
                  · {latest.value - prev.value >= 0 ? "+" : "−"}
                  {Math.abs(latest.value - prev.value).toFixed(1)} since last
                </span>
              ) : null}
            </p>
          ) : (
            <p className="mt-1 max-w-[36ch] text-15 text-text-2">
              One of the strongest predictors of a long life. Log a lab or watch result, or estimate
              it here.
            </p>
          )}
        </div>
        {pct !== null ? (
          <Badge tone="cardio" className="mt-1 shrink-0">
            {tierLabel(pct, "cardio")}
          </Badge>
        ) : null}
      </div>

      {pct !== null ? (
        <div className="flex flex-col gap-2">
          <PercentileBar
            value={pct}
            tone="cardio"
            label={`VO₂ max percentile for ${who(sex, age)}`}
          />
          <p className="text-13 text-text-2">
            Higher than <span className="font-mono text-text">{pct}%</span> of {who(sex, age)}.
          </p>
        </div>
      ) : null}

      {results.length >= 2 ? (
        <Sparkline
          data={results.map((r) => r.value)}
          tone="cardio"
          height={36}
          area
          showLast
          label={`VO₂ max over ${results.length} results, from ${results[0]!.value.toFixed(1)} to ${latest!.value.toFixed(1)}`}
        />
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" href={LOG_HREF} leadingIcon={<Plus />}>
          Log a test
        </Button>
        <Button
          variant="secondary"
          onClick={() => setEstimating(true)}
          leadingIcon={<Calculator />}
        >
          Estimate
        </Button>
      </div>

      <EstimateSheet
        open={estimating}
        onOpenChange={setEstimating}
        now={now}
        age={age}
        maxHr={maxHr}
      />
    </Card>
  );
}

interface EstimateSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  now: number;
  age: number | null;
  maxHr: number;
}

function EstimateSheet(props: EstimateSheetProps) {
  return <EstimateForm key={useOpenKey(props.open)} {...props} />;
}

function EstimateForm({ open, onOpenChange, now, age, maxHr }: EstimateSheetProps) {
  const { data } = useUserData();
  const units = useUnits();
  const [method, setMethod] = useState<"cooper" | "rhr">("cooper");
  const [distance, setDistance] = useState<number | null>(null);
  const [rhr, setRhr] = useState<number | null>(
    () => latestBodyMetric(data, "resting_hr", now)?.value ?? null,
  );
  const [saving, setSaving] = useState(false);

  const distanceM = distance ? fromDisplayDistance(distance, units.distance) : 0;
  const value =
    method === "cooper"
      ? distanceM
        ? estimateFromCooper(distanceM)
        : null
      : rhr
        ? estimateFromRestingHr(maxHr, rhr)
        : null;
  const sex = data.profile?.sex;
  const pct = value && sex && age !== null ? Math.round(vo2maxPercentile(value, sex, age)) : null;

  const save = async () => {
    if (!value) return;
    setSaving(true);
    try {
      await create("benchmarkResults", {
        benchmarkId: "vo2max",
        value: Math.round(value * 10) / 10,
        detail: method === "cooper" ? { distanceM: Math.round(distanceM) } : null,
        testedAt: Date.now(),
        bodyMassKg: currentBodyMassKg(data, now),
        notes:
          method === "cooper"
            ? `Estimated from a Cooper 12-minute run (${Math.round(distanceM)} m)`
            : `Estimated from resting heart rate (${rhr} bpm, max ${maxHr} bpm)`,
      });
      toast({ title: "VO₂ max estimate saved", type: "success" });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Estimate VO₂ max"
      description="Field estimates are rougher than a lab or watch test, but good for tracking change."
      footer={
        <Button
          variant="ember"
          size="lg"
          disabled={!value}
          loading={saving}
          onClick={save}
          className="md:h-11 md:text-15"
        >
          Save estimate
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <SegmentedControl
          label="Estimation method"
          value={method}
          onValueChange={setMethod}
          options={[
            { value: "cooper", label: "12-minute run" },
            { value: "rhr", label: "Resting heart rate" },
          ]}
        />
        {method === "cooper" ? (
          <>
            <p className="text-15 text-text-2">
              Warm up, then run as far as you can in 12 minutes on a flat course or track. Enter the
              distance covered.
            </p>
            <NumberField
              label="Distance in 12 minutes"
              value={distance}
              onValueChange={setDistance}
              maxDecimals={2}
              min={0}
              max={10}
              unit={units.distance}
            />
          </>
        ) : (
          <>
            <p className="text-15 text-text-2">
              Measure your pulse for a full minute after waking, before getting up. Uses your max
              heart rate of <span className="font-mono">{maxHr}</span> bpm.
            </p>
            <NumberField
              label="Resting heart rate"
              value={rhr}
              onValueChange={setRhr}
              integer
              min={30}
              max={120}
              unit="bpm"
            />
          </>
        )}
        <div className="flex flex-col gap-3 rounded-card bg-surface-2 p-4" aria-live="polite">
          <span className="flex items-baseline justify-between">
            <span className="label-caps text-text-2">Estimate</span>
            {pct !== null ? (
              <span className="text-13 text-text-2">{tierLabel(pct, "cardio")}</span>
            ) : null}
          </span>
          <span className="flex items-baseline gap-2">
            <span
              className="font-mono text-44 font-medium tracking-[-0.03em]"
              data-testid="vo2-estimate"
            >
              {value ? value.toFixed(1) : "—"}
            </span>
            <span className="text-13 text-text-2">ml/kg/min</span>
          </span>
          {pct !== null ? (
            <PercentileBar value={pct} tone="cardio" label="Estimated VO₂ max percentile" />
          ) : null}
          <span className="text-13 text-text-2">
            {method === "cooper"
              ? "Cooper (1968): (metres − 504.9) ÷ 44.73."
              : "Uth et al. (2004): 15.3 × max HR ÷ resting HR."}
          </span>
        </div>
      </div>
    </Sheet>
  );
}
