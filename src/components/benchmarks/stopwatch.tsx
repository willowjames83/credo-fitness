"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

function fmt(ms: number): string {
  const total = Math.floor(ms / 100);
  const tenths = total % 10;
  const s = Math.floor(total / 10);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${tenths}`;
}

/**
 * A large stopwatch for timed holds. Reports the elapsed seconds whenever it stops. Uses
 * `performance.now()` so it stays accurate when frames are dropped.
 */
export function Stopwatch({ onStop }: { onStop: (seconds: number) => void }) {
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef<number | null>(null);
  const base = useRef(0);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      if (started.current != null) setElapsed(base.current + performance.now() - started.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  function start() {
    started.current = performance.now();
    setRunning(true);
  }
  function stop() {
    const total =
      base.current + (started.current != null ? performance.now() - started.current : 0);
    base.current = total;
    started.current = null;
    setElapsed(total);
    setRunning(false);
    onStop(Math.round(total / 100) / 10);
  }
  function reset() {
    base.current = 0;
    started.current = null;
    setElapsed(0);
    setRunning(false);
  }

  return (
    <div className="flex flex-col items-center gap-4 rounded-card bg-surface-2 px-4 py-5">
      <span
        role="timer"
        aria-live="off"
        aria-label="Stopwatch"
        className="font-mono text-44 tracking-[-0.03em] text-text tabular-nums"
      >
        {fmt(elapsed)}
      </span>
      <div className="flex w-full gap-2">
        <Button
          variant="secondary"
          size="lg"
          className="flex-1"
          onClick={reset}
          disabled={elapsed === 0 && !running}
          leadingIcon={<RotateCcw />}
        >
          Reset
        </Button>
        {running ? (
          <Button
            variant="primary"
            size="lg"
            className="flex-[2]"
            onClick={stop}
            leadingIcon={<Pause />}
          >
            Stop
          </Button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            className="flex-[2]"
            onClick={start}
            leadingIcon={<Play />}
          >
            {elapsed > 0 ? "Resume" : "Start timer"}
          </Button>
        )}
      </div>
    </div>
  );
}
