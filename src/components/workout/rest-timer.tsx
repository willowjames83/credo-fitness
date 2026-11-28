"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, BellOff, Volume2, VolumeX } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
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

function CountdownRing({ fraction, size = 40, done }: { fraction: number; size?: number; done: boolean }) {
  const stroke = 4;
  const r = size / 2 - stroke / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="-rotate-90 shrink-0 [@media(max-height:700px)]:size-8">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--ember-track)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={done ? "var(--success)" : "var(--ember)"}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - (done ? 1 : fraction))}
        className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
      />
    </svg>
  );
}

/**
 * The glanceable rest bar that sits above "Complete set": ring, big countdown, what's next,
 * −15 / +15 / Skip. Tapping the time opens presets, sound and notifications.
 */
export function RestBar({
  timer,
  nextText,
  onAdjust,
  onSkip,
  onPreset,
}: {
  timer: RestTimer;
  /** "Next: Goblet squat · set 2". */
  nextText: string | null;
  onAdjust: (deltaS: number) => void;
  onSkip: () => void;
  onPreset: (s: number) => void;
}) {
  const now = useTick(timer);
  const [open, setOpen] = useState(false);
  const left = restRemainingS(timer, now);
  const done = isRestDone(timer, now);
  return (
    <>
      <div
        role="timer"
        aria-label={done ? "Rest over" : `Rest, ${formatClock(left)} left`}
        className={cn(
          "flex items-center gap-2 rounded-card border bg-surface px-3 py-1.5 shadow-float transition-colors duration-200 min-[360px]:gap-3 [@media(max-height:700px)]:py-1",
          done ? "border-success" : "border-border",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-control text-left min-[360px]:gap-3"
          aria-label="Rest timer settings"
        >
          <span className="hidden min-[360px]:contents">
            <CountdownRing fraction={restFractionLeft(timer, now)} done={done} />
          </span>
          <span className="min-[360px]:hidden">
            <CountdownRing fraction={restFractionLeft(timer, now)} done={done} size={36} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className={cn("font-mono text-22 leading-none font-medium tracking-tight whitespace-nowrap min-[360px]:text-30 [@media(max-height:700px)]:text-22", done ? "text-success-ink" : "text-text")}>
              {done ? "Go" : formatClock(left)}
            </span>
            <span className="mt-0.5 truncate text-13 text-text-2 [@media(max-height:700px)]:mt-0.5 [@media(max-height:700px)]:text-11">
              {done ? (nextText ?? "Rest over") : timer.partner ? (nextText ?? "Superset") : (nextText ?? `Rest ${restText(restDurationS(timer))}`)}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-1 min-[360px]:gap-1.5">
          <button
            type="button"
            onClick={() => onAdjust(-REST_ADJUST_S)}
            disabled={done}
            aria-label={`${REST_ADJUST_S} seconds less`}
            className="h-11 min-w-11 rounded-control bg-surface-2 px-1.5 font-mono text-13 font-medium text-text active:bg-border disabled:opacity-35 min-[360px]:px-2"
          >
            −15
          </button>
          <button
            type="button"
            onClick={() => onAdjust(REST_ADJUST_S)}
            aria-label={`${REST_ADJUST_S} seconds more`}
            className="h-11 min-w-11 rounded-control bg-surface-2 px-1.5 font-mono text-13 font-medium text-text active:bg-border min-[360px]:px-2"
          >
            +15
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="h-11 min-w-11 rounded-control px-1.5 text-13 font-semibold text-text-2 active:bg-surface-2 min-[360px]:px-2.5"
          >
            {done ? "Close" : "Skip"}
          </button>
        </div>
      </div>
      <RestSettingsSheet open={open} onOpenChange={setOpen} current={restDurationS(timer)} onPreset={onPreset} />
    </>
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
