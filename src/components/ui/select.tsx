"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { FieldFrame, controlBox, describedBy } from "./field";

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
  disabled?: boolean;
}

export interface SelectProps<V extends string = string>
  extends Omit<ComponentProps<"select">, "value" | "onChange" | "defaultValue"> {
  label: ReactNode;
  options: SelectOption<V>[];
  value: V | null;
  onValueChange: (value: V) => void;
  /** Shown (and unselectable) while `value` is null. */
  placeholder?: string;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  className?: string;
}

/**
 * A styled native `<select>`: the OS picker on phones (wheel on iOS, sheet on Android), a
 * keyboard-friendly list on desktop.
 */
export function Select<V extends string>({
  label,
  options,
  value,
  onValueChange,
  placeholder,
  hint,
  error,
  hideLabel,
  className,
  id: idProp,
  ...props
}: SelectProps<V>) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      <div className={cn(controlBox, "relative px-0")}>
        <select
          id={id}
          value={value ?? ""}
          onChange={(e) => onValueChange(e.target.value as V)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className={cn(
            "h-12 w-full appearance-none bg-transparent pr-10 pl-3.5 text-16 outline-none focus-visible:outline-none",
            value === null ? "text-text-3" : "text-text",
          )}
          {...props}
        >
          {value === null || placeholder ? (
            <option value="" disabled>
              {placeholder ?? "Choose…"}
            </option>
          ) : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3.5 size-[18px] text-text-2"
        />
      </div>
    </FieldFrame>
  );
}
