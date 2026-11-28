"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, Settings2, Timer, Volume2, VolumeX } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import {
  REST_ADJUST_S,
  REST_PRESETS_S,
  formatClock,
  isRestDone,
  msToNextSecond,
  restDurationS,
  restFractionLeft,
  restRemainingS,
  type RestTimer,
} from "@/domain/engine/rest-timer";
import { notificationPermission, requestNotifications, restFinished, useRestSound } from "./feedback";
import { restText } from "./format";
import { useAskReadiness, usePerSetRir } from "./logger-prefs";

const KEY = "credo-rest-timer";

function readStored(workoutId: string): RestTimer | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { workoutId: string; timer: RestTimer };
    return parsed.workoutId === workoutId ? parsed.timer : null;
  } catch {
    return null;
  }
}

/**
 * The rest timer of one workout. Kept as timestamps (and mirrored to localStorage, so it
 * survives a reload), and fires the end-of-rest feedback exactly once — also when the timer
 * ends while the tab is in the background.
 */
export function useRestTimer(workoutId: string, nextLabel: (t: RestTimer) => string | null) {
  const [timer, setTimerState] = useState<RestTimer | null>(() => readStored(workoutId));
  const fired = useRef<number | null>(null);
  const labelRef = useRef(nextLabel);
  useEffect(() => {
    labelRef.current = nextLabel;
  });

  const setTimer = (t: RestTimer | null) => {
    setTimerState(t);
    try {
      if (t) localStorage.setItem(KEY, JSON.stringify({ workoutId, timer: t }));
      else localStorage.removeItem(KEY);
    } catch {
      /* storage unavailable */
    }
  };

  useEffect(() => {
    if (!timer) return;
    // A timer restored after reload that already ended long ago does not ring again.
    if (fired.current === null && Date.now() - timer.endsAt > 5_000) fired.current = timer.endsAt;
    const check = () => {
      if (fired.current === timer.endsAt) return;
      if (isRestDone(timer, Date.now())) {
        fired.current = timer.endsAt;
        restFinished(labelRef.current(timer));
      }
    };
    const id = window.setTimeout(check, Math.max(0, timer.endsAt - Date.now()) + 20);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [timer]);

  return [timer, setTimer] as const;
}

/** Re-renders on each whole second of the countdown. */
function useTick(timer: RestTimer | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer) return;
    let id: number;
    const loop = () => {
      const t = Date.now();
      setNow(t);
      id = window.setTimeout(loop, msToNextSecond(timer, t) + 5);
    };
    loop();
    const onVisible = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [timer]);
  return now;
}

/**
 * The rest countdown in the logger's top bar: a compact tappable timer (44 px tall) beside Finish,
 * with a thin line along the bottom of the bar that empties as the rest runs down. Tapping it
 * opens `RestControls` under the bar (−15 / +15 / Skip and the settings). At the end of the rest
 * it turns to "Go" in the success colour (the phone also vibrates and plays the tone, see
 * `useRestTimer`); tapping it then closes it. The bottom of the screen keeps only the primary
 * action, so the countdown never covers a set.
 */
export function RestChip({
  timer,
  nextText,
  expanded,
  onToggle,
  onClose,
}: {
  timer: RestTimer;
  /** "Next: Goblet squat · set 2". */
  nextText: string | null;
  expanded: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const now = useTick(timer);
  const left = restRemainingS(timer, now);
  const done = isRestDone(timer, now);
  const fraction = done ? 0 : restFractionLeft(timer, now);
  const label = done ? `Rest over${nextText ? `. ${nextText}` : ""}` : `Rest, ${formatClock(left)} left${nextText ? `. ${nextText}` : ""}`;
  return (
    <>
      <span role="timer" aria-label={label} className="flex shrink-0">
        <button
          type="button"
          onClick={done ? onClose : onToggle}
          aria-expanded={done ? undefined : expanded}
          aria-controls={done ? undefined : "rest-controls"}
          aria-label={done ? "Rest over, close the timer" : `Rest timer, ${formatClock(left)} left. Adjust`}
          data-testid="rest-chip"
          className={cn(
            "flex h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-mono text-15 font-semibold tracking-tight transition-colors duration-200 motion-reduce:transition-none min-[360px]:px-3 min-[360px]:text-17",
            done ? "bg-success-tint text-success-ink" : expanded ? "bg-text text-bg" : "bg-ember-tint text-ember-ink",
          )}
        >
          <Timer aria-hidden className="size-4 shrink-0 max-[359px]:hidden" strokeWidth={2.25} />
          {done ? "Go" : formatClock(left)}
        </button>
      </span>
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-ember-track">
        <span
          className={cn("block h-full origin-left transition-transform duration-1000 ease-linear motion-reduce:transition-none", done ? "bg-success" : "bg-ember")}
          style={{ transform: `scaleX(${done ? 1 : fraction})` }}
        />
      </span>
    </>
  );
}

/** The rest controls under the top bar: what's next, −15 / +15 / Skip, and the timer's settings. */
export function RestControls({
  timer,
  nextText,
  onAdjust,
  onSkip,
  onPreset,
}: {
  timer: RestTimer;
  nextText: string | null;
  onAdjust: (deltaS: number) => void;
  onSkip: () => void;
  onPreset: (s: number) => void;
}) {
  const now = useTick(timer);
  const [settings, setSettings] = useState(false);
  const done = isRestDone(timer, now);
  return (
    <div id="rest-controls" className="flex items-center gap-1.5 pb-2.5" data-testid="rest-controls">
      <p className="min-w-0 flex-1 truncate text-13 text-text-2">
        {nextText ?? (timer.partner ? "Superset" : `Rest ${restText(restDurationS(timer))}`)}
      </p>
      <button
        type="button"
        onClick={() => onAdjust(-REST_ADJUST_S)}
        disabled={done}
        aria-label={`${REST_ADJUST_S} seconds less`}
        className="h-11 min-w-11 rounded-control bg-surface-2 px-2 font-mono text-13 font-medium text-text active:bg-border disabled:opacity-35"
      >
        −15
      </button>
      <button
        type="button"
        onClick={() => onAdjust(REST_ADJUST_S)}
        aria-label={`${REST_ADJUST_S} seconds more`}
        className="h-11 min-w-11 rounded-control bg-surface-2 px-2 font-mono text-13 font-medium text-text active:bg-border"
      >
        +15
      </button>
      <button type="button" onClick={onSkip} className="h-11 min-w-11 rounded-control px-2.5 text-13 font-semibold text-text-2 active:bg-surface-2">
        Skip
      </button>
      <IconButton label="Rest timer settings" icon={<Settings2 />} onClick={() => setSettings(true)} className="-mr-2" />
      <RestSettingsSheet open={settings} onOpenChange={setSettings} current={restDurationS(timer)} onPreset={onPreset} />
    </div>
  );
}

export function RestSettingsSheet({
  open,
  onOpenChange,
  current,
  onPreset,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  current?: number;
  onPreset?: (s: number) => void;
}) {
  const [sound, setSound] = useRestSound();
  const [perSetRir, setPerSetRir] = usePerSetRir();
  const [askReadiness, setAskReadiness] = useAskReadiness();
  const [asked, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  const perm = asked ?? (open ? notificationPermission() : "default");
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Rest timer and logging">
      <div className="flex flex-col gap-5">
        {onPreset ? (
          <div>
            <p className="mb-2 label-caps text-text-2">Restart with</p>
            <div className="grid grid-cols-4 gap-2">
              {REST_PRESETS_S.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    onPreset(s);
                    onOpenChange(false);
                  }}
                  className={cn(
                    "h-13 rounded-control border font-mono text-17 font-medium",
                    current === s ? "border-text bg-text text-bg" : "border-border bg-surface text-text active:bg-surface-2",
                  )}
                >
                  {formatClock(s)}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <Switch
          checked={sound}
          onCheckedChange={setSound}
          label={
            <span className="flex items-center gap-2">
              {sound ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />}
              Sound when rest ends
            </span>
          }
          description="A short tone. Your phone also vibrates."
        />
        <Switch
          checked={perSetRir}
          onCheckedChange={setPerSetRir}
          label="Reps in reserve per set"
          description="A quick 0 / 1 / 2 / 3+ tap on each set, for a more precise effort record."
        />
        <Switch
          checked={askReadiness}
          onCheckedChange={setAskReadiness}
          label="Ask how I feel before a session"
          description="Run down trims a few sets (accessories first) and adds a rep in reserve."
        />
        {perm === "unsupported" ? null : perm === "granted" ? (
          <p className="flex items-center gap-2 text-15 text-text-2">
            <Bell aria-hidden className="size-4" /> Notifications are on for when Credo is in the background.
          </p>
        ) : perm === "denied" ? (
          <p className="flex items-center gap-2 text-15 text-text-2">
            <BellOff aria-hidden className="size-4" /> Notifications are blocked in your browser settings.
          </p>
        ) : (
          <Button variant="secondary" leadingIcon={<Bell />} onClick={async () => setPerm(await requestNotifications())}>
            Notify me when rest ends
          </Button>
        )}
      </div>
    </Sheet>
  );
}
