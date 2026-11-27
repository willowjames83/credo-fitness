"use client";

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";
import { cn } from "@/lib/cn";
import { useKeyboardInset } from "./use-coach-data";

export interface ComposerHandle {
  focus: () => void;
}

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  streaming: boolean;
  disabled?: boolean;
  /** Shown under the field (e.g. "6 messages left today"). */
  note?: string | null;
  placeholder?: string;
  /** Reports the bar's height so the page can leave room for it. */
  onHeight?: (px: number) => void;
}

export const COMPOSER_MAX_CHARS = 4_000;

/**
 * The message bar: fixed above the tab bar (or right above the on-screen keyboard), a field that
 * grows to about six lines, and one round button that sends or stops.
 */
export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  { value, onChange, onSend, onStop, streaming, disabled, note, placeholder = "Ask your coach", onHeight },
  ref,
) {
  const field = useRef<HTMLTextAreaElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const keyboard = useKeyboardInset();
  useImperativeHandle(ref, () => ({ focus: () => field.current?.focus() }), []);

  // Grow with content (fallback for browsers without field-sizing).
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  useEffect(() => {
    const el = bar.current;
    if (!el || !onHeight || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight));
    ro.observe(el);
    onHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [onHeight]);

  const canSend = !disabled && !streaming && value.trim().length > 0 && value.length <= COMPOSER_MAX_CHARS;

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on devices with a keyboard; on touch screens it is a newline.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    e.preventDefault();
    if (canSend) onSend();
  }

  return (
    <div
      ref={bar}
      className={cn(
        "fixed inset-x-0 z-30 border-t border-border bg-bg/92 backdrop-blur-xl backdrop-saturate-150 lg:left-64",
        keyboard > 0 ? "" : "bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] lg:bottom-0",
      )}
      style={keyboard > 0 ? { bottom: keyboard } : undefined}
    >
      <div className="mx-auto w-full max-w-[760px] px-gutter pt-2.5 pb-2.5 lg:px-8 lg:pb-5">
        <div
          className={cn(
            "flex items-end gap-2 rounded-[24px] border border-border bg-surface py-1.5 pr-1.5 pl-4 transition-colors duration-150",
            "focus-within:border-border-strong/70",
            disabled && "opacity-60",
          )}
        >
          <label htmlFor="coach-input" className="sr-only">
            Message the coach
          </label>
          <textarea
            id="coach-input"
            ref={field}
            rows={1}
            value={value}
            disabled={disabled}
            maxLength={COMPOSER_MAX_CHARS}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            enterKeyHint="send"
            autoComplete="off"
            className="max-h-42 min-h-10 flex-1 resize-none bg-transparent py-2 text-16 leading-6 text-text outline-none [field-sizing:content] placeholder:text-text-3 focus-visible:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop"
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-text text-bg transition-transform duration-150 active:scale-95"
            >
              <Square aria-hidden className="size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!canSend}
              aria-label="Send"
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full transition-[transform,background-color,color] duration-150 active:scale-95",
                canSend ? "bg-ember text-on-ember" : "bg-surface-2 text-text-3",
              )}
            >
              <ArrowUp aria-hidden className="size-5" strokeWidth={2.2} />
            </button>
          )}
        </div>
        {note ? <p className="mt-1.5 px-4 text-11 text-text-3" aria-live="polite">{note}</p> : null}
      </div>
    </div>
  );
});
