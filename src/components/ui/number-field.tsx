"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { clamp, formatNumber, parseDecimal } from "@/lib/number";
import { FieldFrame, controlBox, controlInput, describedBy } from "./field";

export interface NumberFieldProps
  extends Omit<ComponentProps<"input">, "value" | "defaultValue" | "onChange" | "type" | "size" | "min" | "max"> {
  label: ReactNode;
  value: number | null;
  /** Called with the parsed number (or null when cleared) as the user types. */
  onValueChange: (value: number | null) => void;
  min?: number;
  max?: number;
  /** Decimal places kept when displaying the value. Default 2. */
  maxDecimals?: number;
  /** Unit shown inside the box, e.g. "kg". */
  unit?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  /** Use integer keyboard (no decimal point). */
  integer?: boolean;
  className?: string;
}

/**
 * Numeric text input with the decimal keypad on phones. Accepts "," or "." as the separator and
 * clamps to min/max on blur. Monospaced, tabular digits.
 */
export function NumberField({
  label,
  value,
  onValueChange,
  min,
  max,
  maxDecimals = 2,
  unit,
  hint,
  error,
  hideLabel,
  integer,
  className,
  id: idProp,
  onBlur,
  onFocus,
  ...input
}: NumberFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const [draft, setDraft] = useState(() => formatNumber(value, maxDecimals));
  const [synced, setSynced] = useState(value);
  const [focused, setFocused] = useState(false);

  // Adopt external changes while the user is not typing.
  if (!focused && value !== synced) {
    setSynced(value);
    setDraft(formatNumber(value, maxDecimals));
  }

  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      <div className={controlBox}>
        <input
          id={id}
          type="text"
          inputMode={integer ? "numeric" : "decimal"}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className={cn(controlInput, "font-mono")}
          value={draft}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onChange={(e) => {
            const text = e.target.value;
            if (!/^-?[\d\s]*[.,]?\d*$/.test(text)) return;
            setDraft(text);
            const parsed = parseDecimal(text);
            const next = parsed === null ? null : integer ? Math.trunc(parsed) : parsed;
            setSynced(next);
            onValueChange(next);
          }}
          onBlur={(e) => {
            setFocused(false);
            const parsed = parseDecimal(draft);
            const next = parsed === null ? null : clamp(integer ? Math.trunc(parsed) : parsed, min, max);
            setDraft(formatNumber(next, maxDecimals));
            setSynced(next);
            if (next !== value) onValueChange(next);
            onBlur?.(e);
          }}
          {...input}
        />
        {unit ? <span className="shrink-0 text-15 text-text-2">{unit}</span> : null}
      </div>
    </FieldFrame>
  );
}
