"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { clamp, formatNumber, parseDecimal, roundToStep } from "@/lib/number";

export interface StepperProps {
  /** Accessible name, e.g. "Weight". Shown above the control unless `hideLabel`. */
  label: string;
  value: number | null;
  onValueChange: (value: number) => void;
  /** Increment per tap. Default 1. */
  step?: number;
  min?: number;
  max?: number;
  /** Unit after the value, e.g. "kg" or "reps". */
  unit?: ReactNode;
  /** Custom display of the value (defaults to the number without trailing zeros). */
  format?: (value: number) => string;
  /** Shown when `value` is null. Default "—". */
  placeholder?: string;
  hideLabel?: boolean;
  /** `md` = 52 px targets (default), `lg` = 60 px. */
  size?: "md" | "lg";
  /** Keyboard used when typing the value. */
  integer?: boolean;
  disabled?: boolean;
  className?: string;
}

const HOLD_DELAY = 380;
const REPEAT_START = 110;
const REPEAT_MIN = 40;

/**
 * The logging control for weight and reps: large − / value / + with ≥52 px targets.
 * Tap the value to type it, hold − or + to repeat (accelerating). Light haptic on each step.
 */
export function Stepper({
  label,
  value,
  onValueChange,
  step = 1,
  min = 0,
  max = Infinity,
  unit,
  format,
  placeholder = "—",
  hideLabel,
  size = "md",
  integer,
  disabled,
  className,
}: StepperProps) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeated = useRef(false);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => () => stopRepeat(), []);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  const display = value === null ? placeholder : format ? format(value) : formatNumber(value);

  function apply(direction: 1 | -1) {
    const current = valueRef.current ?? (direction > 0 ? min - step : min + step);
    const next = clamp(roundToStep(current + direction * step, step), min, max);
    if (next === valueRef.current) return false;
    valueRef.current = next;
    onValueChange(next);
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(4);
    return true;
  }

  function stopRepeat() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function startRepeat(direction: 1 | -1, e: PointerEvent<HTMLButtonElement>) {
    if (e.button !== 0 || disabled) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    repeated.current = true;
    apply(direction);
    let interval = REPEAT_START;
    const tick = () => {
      if (!apply(direction)) return stopRepeat();
      interval = Math.max(REPEAT_MIN, interval * 0.86);
      timer.current = setTimeout(tick, interval);
    };
    timer.current = setTimeout(tick, HOLD_DELAY);
  }

  function commit() {
    const parsed = parseDecimal(draft);
    if (parsed !== null) {
      const next = clamp(integer ? Math.round(parsed) : parsed, min, max);
      if (next !== value) onValueChange(next);
    }
    setEditing(false);
  }

  const btn = cn(
    "flex shrink-0 select-none items-center justify-center rounded-control bg-surface-2 text-text transition-[background-color,transform] duration-100",
    "active:scale-[0.94] active:bg-border disabled:opacity-35 disabled:active:scale-100 [&_svg]:size-6",
    size === "lg" ? "size-15" : "size-13",
  );

  const atMin = value !== null && value <= min;
  const atMax = value !== null && value >= max;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <span id={`${id}-label`} className={cn("label-caps text-text-2", hideLabel && "sr-only")}>
        {label}
      </span>
      <div role="group" aria-labelledby={`${id}-label`} className="flex items-center gap-2">
        <button
          type="button"
          className={btn}
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={disabled || atMin}
          onPointerDown={(e) => startRepeat(-1, e)}
          onPointerUp={stopRepeat}
          onPointerCancel={stopRepeat}
          onLostPointerCapture={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            // Pointer presses already stepped in pointerdown; keyboard activation lands here.
            if (e.detail === 0 || !repeated.current) apply(-1);
            repeated.current = false;
          }}
        >
          <Minus strokeWidth={2.25} />
        </button>

        <div
          className={cn(
            "relative flex min-w-0 flex-1 items-center justify-center rounded-control border border-border bg-surface",
            size === "lg" ? "h-15" : "h-13",
          )}
        >
          {editing ? (
            <input
              ref={inputRef}
              aria-label={label}
              type="text"
              inputMode={integer ? "numeric" : "decimal"}
              enterKeyHint="done"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit();
                if (e.key === "Escape") setEditing(false);
              }}
              className="h-full w-full rounded-control bg-transparent text-center font-mono text-22 font-medium text-text outline-none focus-visible:outline-none"
            />
          ) : (
            <button
              type="button"
              disabled={disabled}
              aria-label={`${label}: ${display}${typeof unit === "string" ? ` ${unit}` : ""}. Tap to type a value.`}
              onClick={() => {
                setDraft(value === null ? "" : formatNumber(value, 3));
                setEditing(true);
              }}
              className="flex h-full w-full items-center justify-center rounded-control px-2 focus-visible:outline-offset-0"
            >
              <span className="flex items-baseline gap-1.5">
              <span
                className={cn(
                  "font-mono font-medium tracking-tight",
                  size === "lg" ? "text-30" : "text-22",
                  value === null ? "text-text-3" : "text-text",
                )}
              >
                {display}
              </span>
              {unit ? <span className="text-13 text-text-2">{unit}</span> : null}
              </span>
            </button>
          )}
          <span aria-live="polite" className="sr-only">
            {editing ? "" : display}
          </span>
        </div>

        <button
          type="button"
          className={btn}
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={disabled || atMax}
          onPointerDown={(e) => startRepeat(1, e)}
          onPointerUp={stopRepeat}
          onPointerCancel={stopRepeat}
          onLostPointerCapture={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          onClick={(e) => {
            if (e.detail === 0 || !repeated.current) apply(1);
            repeated.current = false;
          }}
        >
          <Plus strokeWidth={2.25} />
        </button>
      </div>
    </div>
  );
}
