"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Play } from "lucide-react";
import { Button, Chip, ChipGroup, Disclosure, Sheet, Stepper, leaveSheet, type Leave } from "@/components/ui";
import {
  CARDIO_PROTOCOLS,
  CARDIO_PROTOCOL_LIST,
  buildIntervalPlan,
  type IntervalPlanOptions,
} from "@/domain/cardio/protocols";
import type { CardioProtocol, CardioType } from "@/domain/types";
import { formatDuration } from "@/domain/units";
import { cn } from "@/lib/cn";
import { maybeAskNotificationPermission, unlockAudio } from "./cues";
import { LIVE_CARDIO_PATH, startLiveCardio } from "./live-state";
import { ACTIVITIES, ZONE_BG } from "./meta";
import { formatClock } from "./player-hooks";
import { useCardioContext } from "./use-cardio-context";
import { useOpenKey } from "./use-open-key";
import { isGuidedProtocol } from "@/lib/entitlements";
import { ProBadge, UpgradePrompt, planHref } from "@/components/billing/pro-gate";
import { useCan } from "@/components/billing/use-entitlement";

const MIN = 60;

/** Choose the activity and protocol (and its structure), then open the live timer. */
interface StartSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProtocol: CardioProtocol;
  defaultType: CardioType;
}

export function StartSessionSheet(props: StartSheetProps) {
  return <StartSheetForm key={useOpenKey(props.open)} {...props} />;
}

function StartSheetForm({ open, onOpenChange, initialProtocol, defaultType }: StartSheetProps) {
  const router = useRouter();
  const sheet = useRef<Leave | null>(null);
  const { zones } = useCardioContext();
  const initial = CARDIO_PROTOCOLS[initialProtocol].structure;
  const [type, setType] = useState<CardioType>(defaultType);
  const [protocol, setProtocol] = useState<CardioProtocol>(initialProtocol);
  const [durationMin, setDurationMin] = useState<number | null>(
    initial.durationS ? initial.durationS / MIN : null,
  );
  const [workS, setWorkS] = useState<number | null>(initial.workS);
  const [recoverS, setRecoverS] = useState<number | null>(initial.recoverS);
  const [rounds, setRounds] = useState<number | null>(initial.rounds);
  const [warmup, setWarmup] = useState(true);
  const guidedAllowed = useCan("guided_cardio");

  const selectProtocol = (p: CardioProtocol) => {
    const s = CARDIO_PROTOCOLS[p].structure;
    setProtocol(p);
    setDurationMin(s.durationS ? s.durationS / MIN : null);
    setWorkS(s.workS);
    setRecoverS(s.recoverS);
    setRounds(s.rounds);
    setWarmup(true);
  };

  const def = CARDIO_PROTOCOLS[protocol];
  const options: IntervalPlanOptions = useMemo(() => {
    const o: IntervalPlanOptions = {};
    if (def.configurable.includes("durationS") && durationMin) o.durationS = durationMin * MIN;
    if (protocol === "intervals") {
      if (workS) o.workS = workS;
      if (recoverS !== null) o.recoverS = recoverS;
      if (rounds) o.rounds = rounds;
    }
    if (def.structure.warmupS > 0 && !warmup) {
      o.warmupS = 0;
      o.cooldownS = 0;
    }
    return o;
  }, [def, durationMin, protocol, workS, recoverS, rounds, warmup]);

  const plan = useMemo(() => {
    try {
      return buildIntervalPlan(protocol, options);
    } catch {
      return null;
    }
  }, [protocol, options]);

  const target = def.zoneRange;
  const hr = target ? `${zones[target[0] - 1]!.minBpm}–${zones[target[1] - 1]!.maxBpm} bpm` : null;

  // Free keeps the plain timer and steady Zone 2; the guided protocols are Pro.
  const locked = isGuidedProtocol(protocol) && !guidedAllowed;

  const start = () => {
    if (!plan || locked) return;
    unlockAudio();
    if (protocol !== "free") maybeAskNotificationPermission();
    startLiveCardio(type, protocol, options);
    // Unmount before the route changes (see `useSheetLeave`).
    leaveSheet(sheet, () => router.push(LIVE_CARDIO_PATH));
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      leaveRef={sheet}
      title="Start a session"
      footer={
        locked ? (
          <Button variant="ember" size="lg" href={planHref({ feature: "guided_cardio" })} className="md:h-11 md:text-15">
            Unlock {def.name} with Pro
          </Button>
        ) : (
        <Button
          variant="ember"
          size="lg"
          leadingIcon={<Play />}
          onClick={start}
          disabled={!plan}
          className="md:h-11 md:text-15"
        >
          Start {def.name}
          {plan && protocol !== "free" && protocol !== "zone2"
            ? ` · ${Math.round(plan.totalDurationS / 60)} min`
            : ""}
        </Button>
        )
      }
    >
      <div className="flex flex-col gap-6">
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

        <div>
          <div
            role="radiogroup"
            aria-label="Protocol"
            className="overflow-hidden rounded-card border border-border bg-surface [&>*+*]:border-t [&>*+*]:border-border"
          >
            {CARDIO_PROTOCOL_LIST.map((p) => {
              const selected = p.id === protocol;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => selectProtocol(p.id)}
                  className={cn(
                    "flex min-h-13 w-full items-center gap-3 px-4 text-left transition-colors duration-100",
                    selected ? "bg-cardio-tint" : "active:bg-surface-2",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn("size-2.5 shrink-0 rounded-full", p.targetZone ? ZONE_BG[p.targetZone - 1] : "bg-text-3")}
                  />
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-15 font-medium text-text">
                    {p.name}
                    {isGuidedProtocol(p.id) ? <ProBadge feature="guided_cardio" /> : null}
                  </span>
                  {selected ? <Check aria-hidden className="size-[18px] shrink-0 text-cardio-ink" /> : null}
                </button>
              );
            })}
          </div>
          {/* The chosen protocol, described once. */}
          <p className="mt-3 text-15 text-text-2">{def.summary}</p>
          {hr ? (
            <p className="mt-1 text-13 text-text-2">
              Target: zone {target![0] === target![1] ? target![0] : `${target![0]}–${target![1]}`},{" "}
              <span className="font-mono">{hr}</span>
            </p>
          ) : null}
          <Disclosure variant="quiet" title="Why, and how it should feel" contentClassName="flex flex-col gap-1.5 text-15 text-text-2">
            <p>{def.purpose}</p>
            <p>{def.feel[0]}</p>
          </Disclosure>
        </div>

        {locked ? (
          <UpgradePrompt
            feature="guided_cardio"
            variant="inline"
            description={`${def.name} with a cue for every block is part of Pro. Free keeps the plain timer and steady Zone 2, and logging any session.`}
          />
        ) : null}

        {def.configurable.includes("durationS") ? (
          <Stepper
            label={
              protocol === "free"
                ? "Planned length"
                : protocol === "tempo"
                  ? "Tempo block"
                  : "Length"
            }
            value={durationMin}
            onValueChange={setDurationMin}
            step={5}
            min={5}
            max={240}
            integer
            unit="min"
          />
        ) : null}

        {protocol === "intervals" ? (
          <div className="flex flex-col gap-4">
            <Stepper
              label="Work"
              value={workS}
              onValueChange={setWorkS}
              step={15}
              min={10}
              max={1800}
              integer
              format={(v) => formatDuration(v)}
            />
            <Stepper
              label="Rest"
              value={recoverS}
              onValueChange={setRecoverS}
              step={15}
              min={0}
              max={1800}
              integer
              format={(v) => formatDuration(v)}
            />
            <Stepper
              label="Rounds"
              value={rounds}
              onValueChange={setRounds}
              step={1}
              min={1}
              max={50}
              integer
            />
          </div>
        ) : null}

        {def.structure.warmupS > 0 ? (
          <ChipGroup
            label="Warm-up and cool-down"
            value={warmup ? "yes" : "no"}
            onValueChange={(v) => v && setWarmup(v === "yes")}
          >
            <Chip value="yes" tone="cardio">
              With warm-up and cool-down
            </Chip>
            <Chip value="no" tone="cardio">
              Main set only
            </Chip>
          </ChipGroup>
        ) : null}

        {plan && plan.segments.length > 1 ? (
          <PlanPreview segments={plan.segments} total={plan.totalDurationS} />
        ) : null}
      </div>
    </Sheet>
  );
}

/** The plan as a proportional strip of zone-coloured segments. */
export function PlanPreview({
  segments,
  total,
}: {
  segments: ReturnType<typeof buildIntervalPlan>["segments"];
  total: number;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <span className="label-caps text-text-2">Plan</span>
        <span className="font-mono text-13 text-text-2">{formatClock(total)}</span>
      </div>
      <div
        role="img"
        aria-label={`Plan: ${segments.map((s) => `${s.label} ${Math.round(s.durationS / 60)} minutes`).join(", ")}`}
        className="flex h-8 items-end gap-[2px]"
      >
        {segments.map((s, i) => (
          <span
            key={i}
            className={cn("rounded-[3px]", s.targetZone ? ZONE_BG[s.targetZone - 1] : "bg-text-3")}
            style={{
              flexGrow: s.durationS,
              flexBasis: 0,
              minWidth: 2,
              height: `${30 + (s.targetZone ?? 2) * 14}%`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
