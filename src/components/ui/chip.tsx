"use client";

import type { ReactNode } from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cn } from "@/lib/cn";
import type { Tone } from "./tone";

const selectedTone: Record<Tone, string> = {
  neutral: "data-pressed:border-text data-pressed:bg-text data-pressed:text-bg",
  ember: "data-pressed:border-ember data-pressed:bg-ember-tint data-pressed:text-ember-ink",
  strength: "data-pressed:border-strength data-pressed:bg-strength-tint data-pressed:text-strength-ink",
  stability: "data-pressed:border-stability data-pressed:bg-stability-tint data-pressed:text-stability-ink",
  cardio: "data-pressed:border-cardio data-pressed:bg-cardio-tint data-pressed:text-cardio-ink",
  nutrition: "data-pressed:border-nutrition data-pressed:bg-nutrition-tint data-pressed:text-nutrition-ink",
  sleep: "data-pressed:border-sleep data-pressed:bg-sleep-tint data-pressed:text-sleep-ink",
  mind: "data-pressed:border-mind data-pressed:bg-mind-tint data-pressed:text-mind-ink",
  steps: "data-pressed:border-steps data-pressed:bg-steps-tint data-pressed:text-steps-ink",
  alcohol: "data-pressed:border-alcohol data-pressed:bg-alcohol-tint data-pressed:text-alcohol-ink",
  success: "data-pressed:border-success data-pressed:bg-success-tint data-pressed:text-success-ink",
  warning: "data-pressed:border-warning data-pressed:bg-warning-tint data-pressed:text-warning-ink",
  danger: "data-pressed:border-danger data-pressed:bg-danger-tint data-pressed:text-danger-ink",
};

export function chipStyles(tone: Tone = "neutral", className?: string) {
  return cn(
    "hit-area inline-flex h-9 shrink-0 select-none items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-13 font-semibold text-text-2",
    "transition-[background-color,border-color,color,transform] duration-150 ease-out hover:border-border-strong/60 hover:text-text active:scale-[0.96]",
    "data-disabled:opacity-40 [&_svg]:size-4",
    selectedTone[tone],
    className,
  );
}

export interface ChipProps {
  children: ReactNode;
  /** Controlled pressed state (standalone chip). Inside a ChipGroup, use `value` instead. */
  pressed?: boolean;
  onPressedChange?: (pressed: boolean) => void;
  /** Identifies the chip inside a ChipGroup. */
  value?: string;
  tone?: Tone;
  icon?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** Selectable pill (filters, options). Neutral selection is solid; pillar tones use their tint. */
export function Chip({
  children,
  pressed,
  onPressedChange,
  value,
  tone = "neutral",
  icon,
  disabled,
  className,
}: ChipProps) {
  return (
    <Toggle
      value={value}
      pressed={pressed}
      onPressedChange={onPressedChange ? (next) => onPressedChange(next) : undefined}
      disabled={disabled}
      className={chipStyles(tone, className)}
    >
      {icon}
      {children}
    </Toggle>
  );
}

interface ChipGroupBase {
  /** Accessible name. */
  label: string;
  children: ReactNode;
  /** Wrap onto several lines (default) or scroll horizontally. */
  layout?: "wrap" | "scroll";
  disabled?: boolean;
  className?: string;
}

export type ChipGroupProps = ChipGroupBase &
  (
    | { multiple?: false; value: string | null; onValueChange: (value: string | null) => void }
    | { multiple: true; value: string[]; onValueChange: (value: string[]) => void }
  );

/** Single- or multi-select group of `<Chip value="…">`s with arrow-key navigation. */
export function ChipGroup(props: ChipGroupProps) {
  const { label, children, layout = "wrap", disabled, className } = props;
  const value = props.multiple ? props.value : props.value === null ? [] : [props.value];
  return (
    <ToggleGroup
      aria-label={label}
      multiple={props.multiple ?? false}
      value={value}
      disabled={disabled}
      onValueChange={(next: unknown[]) => {
        const values = next as string[];
        if (props.multiple) props.onValueChange(values);
        else props.onValueChange(values[0] ?? null);
      }}
      className={cn(
        "flex gap-2",
        layout === "wrap"
          ? "flex-wrap"
          : "-mx-gutter overflow-x-auto px-gutter py-1 [scrollbar-width:none]",
        className,
      )}
    >
      {children}
    </ToggleGroup>
  );
}
