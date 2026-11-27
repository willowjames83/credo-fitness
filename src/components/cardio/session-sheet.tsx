"use client";

import { useFreshNow } from "./player-hooks";
import { useMemo, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import {
  Button,
  Chip,
  ChipGroup,
  NumberField,
  Select,
  Sheet,
  TextArea,
  TextField,
  toast,
} from "@/components/ui";
import { ZoneBar } from "@/components/charts";
import { create, put, remove, update } from "@/data/repo";
import { CARDIO_PROTOCOL_LIST } from "@/domain/cardio/protocols";
import { zoneSecondsFor, type ZoneSeconds } from "@/domain/cardio/zones";
import type { CardioProtocol, CardioSession, CardioType } from "@/domain/types";
import { fromDisplayDistance, roundTo, toDisplayDistance } from "@/domain/units";
import { useUnits } from "@/lib/app-hooks";
import { cn } from "@/lib/cn";
import { ACTIVITIES, ZONE_NAMES } from "./meta";
import { useCardioContext } from "./use-cardio-context";
import { useOpenKey } from "./use-open-key";

export type SessionSheetMode = "manual" | "edit" | "timer";

export interface SessionDraft {
  type: CardioType;
  protocol: CardioProtocol;
  startedAt: number;
  durationS: number;
  zoneSeconds?: ZoneSeconds | null;
  distanceM?: number | null;
  avgHr?: number | null;
  maxHr?: number | null;
  avgWatts?: number | null;
  rpe?: number | null;
  notes?: string;
}

const RPE_WORDS: Record<number, string> = {
  1: "Very easy",
  2: "Easy",
  3: "Easy",
  4: "Comfortable",
  5: "Steady",
  6: "Comfortably hard",
  7: "Hard",
  8: "Very hard",
  9: "Near max",
  10: "All out",
};

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const toTimeInput = (t: number) => {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromInputs = (date: string, time: string): number | null => {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  if (!y || !m || !d) return null;
  const t = new Date(y, m - 1, d, hh ?? 0, mm ?? 0).getTime();
  return Number.isFinite(t) ? t : null;
};

/**
 * One sheet for every way a cardio session is written: logged by hand (`manual`), saved from the
 * live timer (`timer`, duration and zones prefilled) or edited (`edit`, with delete).
 */
interface SessionSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: SessionSheetMode;
  /** Prefill for manual and timer modes. */
  initial?: SessionDraft;
  /** The session being edited. */
  session?: CardioSession;
  onSaved?: (session: CardioSession) => void;
  /** Timer mode: throw the session away. */
  onDiscard?: () => void;
}

export function CardioSessionSheet(props: SessionSheetProps) {
  // A fresh form on every open, initialised from the props.
  return <SessionSheetForm key={useOpenKey(props.open)} {...props} />;
}

function SessionSheetForm({
  open,
  onOpenChange,
  mode,
  initial,
  session,
  onSaved,
  onDiscard,
}: SessionSheetProps) {
  const units = useUnits();
  const now = useFreshNow();
  const { maxHr: userMaxHr } = useCardioContext();
  const source = session ?? initial;
  const start = source?.startedAt ?? now;
  const dur = source?.durationS ?? 0;
  const totalMin = Math.round(dur / 60);
  const zs = source?.zoneSeconds;
  const hasZones = !!zs && zs.some((x) => x > 0);

  const [type, setType] = useState<CardioType>(source?.type ?? "run");
  const [protocol, setProtocol] = useState<CardioProtocol>(source?.protocol ?? "zone2");
  const [date, setDate] = useState(() => toDateInput(start));
  const [time, setTime] = useState(() => toTimeInput(start));
  const [hours, setHours] = useState<number | null>(Math.floor(totalMin / 60));
  const [minutes, setMinutes] = useState<number | null>(dur ? totalMin % 60 : null);
  const [distance, setDistance] = useState<number | null>(() =>
    source?.distanceM ? roundTo(toDisplayDistance(source.distanceM, units.distance), 2) : null,
  );
  const [avgHr, setAvgHr] = useState<number | null>(source?.avgHr ?? null);
  const [maxHr, setMaxHr] = useState<number | null>(source?.maxHr ?? null);
  const [watts, setWatts] = useState<number | null>(source?.avgWatts ?? null);
  const [rpe, setRpe] = useState<number | null>(source?.rpe ?? null);
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [zoneMin, setZoneMin] = useState<Array<number | null>>(() =>
    hasZones ? zs.map((x) => (x ? roundTo(x / 60, 1) : null)) : [null, null, null, null, null],
  );
  const [showZones, setShowZones] = useState(mode !== "timer" && hasZones);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const enteredS = (hours ?? 0) * 3600 + (minutes ?? 0) * 60;
  // Keep the exact seconds from the timer unless the user changed the duration.
  const durationS =
    source &&
    source.durationS > 0 &&
    Math.round(source.durationS / 60) === Math.round(enteredS / 60)
      ? source.durationS
      : enteredS;
  const timerZones = mode === "timer" ? (initial?.zoneSeconds ?? null) : null;
  const typedZones: ZoneSeconds | null = zoneMin.some((z) => z && z > 0)
    ? (zoneMin.map((z) => Math.round((z ?? 0) * 60)) as ZoneSeconds)
    : null;
  const zoneSeconds = timerZones ?? typedZones;

  const estimate = useMemo(() => {
    if (zoneSeconds || durationS <= 0) return null;
    const probe = { type, protocol, durationS, avgHr, rpe, zoneSeconds: null } as CardioSession;
    return zoneSecondsFor(probe, { maxHr: userMaxHr });
  }, [zoneSeconds, durationS, type, protocol, avgHr, rpe, userMaxHr]);

  const startedAt = mode === "timer" ? (initial?.startedAt ?? now) : fromInputs(date, time);
  const errors = {
    duration: durationS <= 0 ? "Enter how long it lasted" : undefined,
    when:
      startedAt === null
        ? "Enter a date"
        : startedAt > now + 5 * 60_000
          ? "That is in the future"
          : undefined,
    maxHr: avgHr && maxHr && maxHr < avgHr ? "Max is below average" : undefined,
  };
  const valid = !errors.duration && !errors.when && !errors.maxHr;

  const save = async () => {
    setTried(true);
    if (!valid || startedAt === null) return;
    setSaving(true);
    const record = {
      type,
      protocol,
      startedAt,
      durationS: Math.round(durationS),
      distanceM: distance && distance > 0 ? fromDisplayDistance(distance, units.distance) : null,
      avgHr: avgHr && avgHr > 0 ? Math.round(avgHr) : null,
      maxHr: maxHr && maxHr > 0 ? Math.round(maxHr) : null,
      avgWatts: watts && watts > 0 ? Math.round(watts) : null,
      rpe,
      zoneSeconds,
      notes: notes.trim() || undefined,
    };
    try {
      let saved: CardioSession | undefined;
      if (mode === "edit" && session) saved = await update("cardioSessions", session.id, record);
      else
        saved = await create("cardioSessions", {
          ...record,
          calories: null,
          source: mode === "timer" ? "timer" : "manual",
        });
      if (saved) onSaved?.(saved);
      onOpenChange(false);
      toast({ title: mode === "edit" ? "Session updated" : "Session saved", type: "success" });
    } catch {
      toast({ title: "Could not save the session", type: "error" });
    } finally {
      setSaving(false);
    }
  };

  const title = mode === "edit" ? "Edit session" : mode === "timer" ? "Save session" : "Log cardio";

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      dismissible={!saving}
      description={
        mode === "timer" ? "Check the details and add anything your watch recorded." : undefined
      }
      footer={
        <>
          {mode === "edit" && session ? (
            <Button
              variant="ghost"
              size="lg"
              leadingIcon={<Trash2 />}
              className="text-danger-ink md:mr-auto md:h-11 md:text-15"
              onClick={() => {
                onOpenChange(false);
                void deleteCardioSession(session);
              }}
            >
              Delete
            </Button>
          ) : null}
          {mode === "timer" && onDiscard ? (
            <Button
              variant="ghost"
              size="lg"
              className="text-danger-ink md:mr-auto md:h-11 md:text-15"
              onClick={onDiscard}
            >
              Discard session
            </Button>
          ) : null}
          <Button
            variant="ember"
            size="lg"
            loading={saving}
            onClick={save}
            className="md:h-11 md:text-15"
          >
            {mode === "edit" ? "Save changes" : "Save session"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <ChipGroup
          label="Activity"
          value={type}
          onValueChange={(v) => v && setType(v as CardioType)}
          layout="scroll"
        >
          {ACTIVITIES.map((a) => {
            const Icon = a.icon;
            return (
              <Chip
                key={a.value}
                value={a.value}
                tone="cardio"
                icon={<Icon aria-hidden className="size-4" />}
              >
                {a.label}
              </Chip>
            );
          })}
        </ChipGroup>

        <Select
          label="Type of session"
          value={protocol}
          onValueChange={(v) => v && setProtocol(v)}
          options={CARDIO_PROTOCOL_LIST.map((p) => ({ value: p.id, label: p.name }))}
        />

        {mode !== "timer" ? (
          <div className="grid grid-cols-[1.3fr_1fr] gap-3">
            <TextField
              label="Date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={tried ? errors.when : undefined}
              max={toDateInput(now)}
            />
            <TextField
              label="Start time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
        ) : null}

        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Duration</legend>
          <div className="grid grid-cols-2 gap-3">
            <NumberField
              label="Hours"
              value={hours}
              onValueChange={setHours}
              integer
              min={0}
              max={24}
              unit="h"
            />
            <NumberField
              label="Minutes"
              value={minutes}
              onValueChange={setMinutes}
              integer
              min={0}
              max={59}
              unit="min"
              error={tried ? errors.duration : undefined}
            />
          </div>
        </fieldset>

        <NumberField
          label="Distance (optional)"
          value={distance}
          onValueChange={setDistance}
          maxDecimals={2}
          min={0}
          max={1000}
          unit={units.distance}
        />

        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Average heart rate"
            value={avgHr}
            onValueChange={setAvgHr}
            integer
            min={30}
            max={240}
            unit="bpm"
          />
          <NumberField
            label="Max heart rate"
            value={maxHr}
            onValueChange={setMaxHr}
            integer
            min={30}
            max={240}
            unit="bpm"
            error={errors.maxHr}
          />
        </div>
        <NumberField
          label="Average power (optional)"
          value={watts}
          onValueChange={setWatts}
          integer
          min={0}
          max={2000}
          unit="W"
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <span className="text-15 font-medium" id="rpe-label">
              Effort
            </span>
            <span className="text-13 text-text-2">
              {rpe ? `${rpe} · ${RPE_WORDS[rpe]}` : "How hard it felt, 1–10"}
            </span>
          </div>
          <ChipGroup
            label="Effort, 1 to 10"
            value={rpe ? String(rpe) : null}
            onValueChange={(v) => setRpe(v ? Number(v) : null)}
          >
            {Array.from({ length: 10 }, (_, i) => (
              <Chip
                key={i}
                value={String(i + 1)}
                tone="cardio"
                className="min-w-11 justify-center font-mono"
              >
                {i + 1}
              </Chip>
            ))}
          </ChipGroup>
        </div>

        {timerZones ? (
          <div className="flex flex-col gap-3 rounded-control bg-surface-2 p-4">
            <span className="text-15 font-medium">Time in zones</span>
            <ZoneBar
              seconds={timerZones}
              highlightZone={protocol === "zone2" ? 2 : 4}
              label="Time in zones from the guided plan"
            />
            <span className="text-13 text-text-2">From the guided plan you followed.</span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {estimate && durationS > 0 ? (
              <div
                className="flex flex-col gap-3 rounded-control bg-surface-2 p-4"
                data-testid="zone-estimate"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-15 font-medium">Zones</span>
                  <span className="label-caps text-text-2">Estimate</span>
                </span>
                <ZoneBar seconds={estimate.seconds} label="Estimated time in zones" />
                <span className="text-13 text-text-2">
                  {estimateReason(estimate.source, avgHr, userMaxHr)}
                </span>
              </div>
            ) : null}
            <button
              type="button"
              aria-expanded={showZones}
              onClick={() => setShowZones((v) => !v)}
              className="flex min-h-11 items-center justify-between rounded-control text-left text-15 font-medium"
            >
              Time in zones from your watch
              <ChevronDown
                aria-hidden
                className={cn("size-5 text-text-2 transition-transform", showZones && "rotate-180")}
              />
            </button>
            {showZones ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {zoneMin.map((z, i) => (
                  <NumberField
                    key={i}
                    label={`Zone ${i + 1}`}
                    hint={ZONE_NAMES[i]}
                    value={z}
                    onValueChange={(v) =>
                      setZoneMin((prev) => prev.map((p, j) => (j === i ? v : p)))
                    }
                    maxDecimals={1}
                    min={0}
                    max={1440}
                    unit="min"
                  />
                ))}
              </div>
            ) : null}
          </div>
        )}

        <TextArea
          label="Notes (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Route, conditions, how it felt"
        />
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

function estimateReason(source: string, avgHr: number | null, maxHr: number): string {
  switch (source) {
    case "heart_rate":
      return `Estimated from your average heart rate (${avgHr} bpm, ${Math.round(((avgHr ?? 0) / maxHr) * 100)}% of max).`;
    case "protocol":
      return "Estimated from the session's structure. Add your average heart rate for a closer estimate.";
    case "rpe":
      return "Estimated from your effort. Add your average heart rate for a closer estimate.";
    default:
      return "Estimated from the activity. Add your average heart rate or effort for a closer estimate.";
  }
}

/** Soft-deletes a session with an Undo toast. */
export async function deleteCardioSession(session: CardioSession): Promise<void> {
  await remove("cardioSessions", session.id);
  toast({
    title: "Session deleted",
    action: {
      label: "Undo",
      onClick: () => {
        void put("cardioSessions", { ...session, deletedAt: null });
      },
    },
  });
}
