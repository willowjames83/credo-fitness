"use client";

import { useId, type ReactNode } from "react";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { cn } from "@/lib/cn";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Visible label. Omit only when `aria-label` is given (e.g. inside a ListRow). */
  label?: ReactNode;
  description?: ReactNode;
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
}

/** On/off toggle. With a label it renders a full-width row whose whole area toggles. */
export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  className,
  "aria-label": ariaLabel,
}: SwitchProps) {
  const id = useId();
  const control = (
    <BaseSwitch.Root
      id={id}
      checked={checked}
      onCheckedChange={(next) => onCheckedChange(next)}
      disabled={disabled}
      aria-label={label ? undefined : ariaLabel}
      aria-describedby={description ? `${id}-desc` : undefined}
      nativeButton
      render={<button type="button" />}
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border border-border-strong/40 bg-surface-2 p-0.5 transition-colors duration-200 ease-out",
        "data-checked:border-text data-checked:bg-text data-disabled:opacity-40",
        "hit-area",
      )}
    >
      <BaseSwitch.Thumb className="size-[22px] rounded-full bg-surface shadow-thumb dark:bg-text-2 transition-transform duration-200 ease-spring data-checked:translate-x-5 data-checked:bg-bg" />
    </BaseSwitch.Root>
  );

  if (!label) return <span className={className}>{control}</span>;

  return (
    <div className={cn("flex min-h-14 items-center gap-4 py-3", className)}>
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
      {control}
    </div>
  );
}
