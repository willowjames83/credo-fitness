"use client";

import { useId, type ReactNode } from "react";
import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/cn";

export interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: ReactNode;
  "aria-label"?: string;
  indeterminate?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Checkbox with an optional label row (≥44 px tall; the label toggles it too). */
export function Checkbox({
  checked,
  onCheckedChange,
  label,
  description,
  indeterminate,
  disabled,
  className,
  "aria-label": ariaLabel,
}: CheckboxProps) {
  const id = useId();
  const box = (
    <BaseCheckbox.Root
      id={id}
      checked={checked}
      indeterminate={indeterminate}
      onCheckedChange={(next) => onCheckedChange(next)}
      disabled={disabled}
      aria-label={label ? undefined : ariaLabel}
      aria-describedby={description ? `${id}-desc` : undefined}
      nativeButton
      render={<button type="button" />}
      className={cn(
        "hit-area flex size-[22px] shrink-0 items-center justify-center rounded-[6px] border-[1.5px] border-border-strong bg-surface text-bg transition-colors duration-150",
        "data-checked:border-text data-checked:bg-text data-indeterminate:border-text data-indeterminate:bg-text data-disabled:opacity-40",
      )}
    >
      <BaseCheckbox.Indicator className="flex data-unchecked:hidden">
        {indeterminate ? <Minus className="size-4" strokeWidth={3} /> : <Check className="size-4" strokeWidth={3} />}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );

  if (!label) return <span className={className}>{box}</span>;

  return (
    <div className={cn("flex min-h-11 items-start gap-3 py-2.5", className)}>
      <span className="pt-px">{box}</span>
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-15 font-medium text-text">
          {label}
        </label>
        {description ? (
          <p id={`${id}-desc`} className="text-13 text-text-2">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );
}
