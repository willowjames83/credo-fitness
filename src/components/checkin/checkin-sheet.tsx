"use client";

import { useState } from "react";
import { Button, Chip, ChipGroup, Sheet, TextField, toast } from "@/components/ui";
import { useOpenKey } from "@/components/cardio/use-open-key";
import { useNow } from "@/lib/app-hooks";
import { SLEEP_QUALITY, addDaysToKey, dayKey, type BodyMetric, type DayKey } from "@/domain";
import { CHECKINS, checkinValue, sleepQualityOf, type CheckinKind } from "./kinds";
import { clearCheckin, setCheckin, setSleepQuality } from "./store";

/**
 * Log one daily number (sleep, meditation, steps, drinks): a quick pick or a typed value, for
 * today or yesterday, then Save. Sleep also takes an optional rating of the night. Opening it on a day already logged edits that entry.
 */
export function CheckinSheet(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: Exclude<CheckinKind, "journal">;
  metrics: readonly BodyMetric[];
  /** The day to open on (default today). Any other day than today or yesterday is edited as is. */
  day?: DayKey;
}) {
  return <CheckinForm key={useOpenKey(props.open)} {...props} />;
}

function CheckinForm({
  open,
  onOpenChange,
  kind,
  metrics,
  day: initialDay,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: Exclude<CheckinKind, "journal">;
  metrics: readonly BodyMetric[];
  day?: DayKey;
}) {
  const spec = CHECKINS[kind];
  const now = useNow();
  const today = dayKey(now);
  const yesterday = addDaysToKey(today, -1);
  const [day, setDay] = useState<DayKey>(initialDay ?? today);
  const [draft, setDraft] = useState<{ day: DayKey; value: number | null } | null>(null);
  const existing = checkinValue(metrics, kind, day);
  // What is typed for this day, else the day's saved value.
  const value = draft && draft.day === day ? draft.value : existing;
  const setValue = (v: number | null) => setDraft({ day, value: v });
  // The night's rating, the same way: what is picked for this day, else what was saved.
  const [rating, setRating] = useState<{ day: DayKey; value: number | null } | null>(null);
  const quality = rating && rating.day === day ? rating.value : sleepQualityOf(metrics, day);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);

  const valid = value != null && value >= spec.min && value <= spec.max;
  const error = tried && !valid ? (value != null && value > spec.max ? `Up to ${spec.format(spec.max)}` : "Add a number") : undefined;
  const pickable = day === today || day === yesterday;

  const save = async () => {
    setTried(true);
    if (!valid || value == null) return;
    setSaving(true);
    try {
      await setCheckin(metrics, kind, day, value);
      if (kind === "sleep") await setSleepQuality(metrics, day, quality);
      onOpenChange(false);
      toast({ title: `${spec.title} · ${spec.format(value)} logged`, type: "success" });
    } catch {
      toast({ title: "Could not save", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={spec.title}
      footer={
        <div className="flex flex-col gap-1">
          <Button variant="ember" size="lg" block loading={saving} onClick={save}>
            Save
          </Button>
          {existing != null ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                void clearCheckin(metrics, kind, day);
              }}
            >
              Remove this entry
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-15 font-medium text-text">{spec.question}</legend>
          <ChipGroup
            label="Quick picks"
            value={value != null && spec.presets.includes(value) ? String(value) : null}
            onValueChange={(v) => v != null && setValue(Number(v))}
          >
            {spec.presets.map((p) => (
              <Chip key={p} value={String(p)}>
                <span className="font-mono">{p.toLocaleString("en-US")}</span>
                {kind === "sleep" || kind === "meditation" ? ` ${spec.unit}` : null}
              </Chip>
            ))}
          </ChipGroup>
          <TextField
            label={spec.title}
            hideLabel
            type="number"
            inputMode={spec.decimals ? "decimal" : "numeric"}
            min={spec.min}
            max={spec.max}
            step={spec.decimals ? 0.1 : 1}
            placeholder="Or type a number"
            value={value ?? ""}
            onChange={(e) => {
              const n = Number(e.target.value);
              setValue(e.target.value === "" || !Number.isFinite(n) ? null : spec.decimals ? Math.round(n * 10) / 10 : Math.round(n));
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") void save();
            }}
            trailing={<span className="text-15 text-text-2">{spec.unit}</span>}
            error={error}
            inputClassName="font-mono text-17"
          />
        </fieldset>
        {kind === "sleep" ? (
          <fieldset className="flex flex-col">
            <legend className="mb-3 text-15 font-medium text-text">How well did you sleep?</legend>
            <ChipGroup label="Sleep quality" value={quality != null ? String(quality) : null} onValueChange={(v) => setRating({ day, value: v == null ? null : Number(v) })}>
              {SLEEP_QUALITY.map((q) => (
                <Chip key={q.value} value={String(q.value)}>
                  {q.label}
                </Chip>
              ))}
            </ChipGroup>
          </fieldset>
        ) : null}
        {pickable ? (
          <fieldset className="flex flex-col">
            <legend className="mb-3 text-15 font-medium text-text">{kind === "sleep" ? "Which morning?" : "When?"}</legend>
            <ChipGroup label="When" value={day} onValueChange={(v) => v && setDay(v)}>
              <Chip value={today}>Today</Chip>
              <Chip value={yesterday}>Yesterday</Chip>
            </ChipGroup>
          </fieldset>
        ) : null}
      </div>
    </Sheet>
  );
}
