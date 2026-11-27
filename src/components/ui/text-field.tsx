"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { FieldFrame, controlBox, controlInput, describedBy } from "./field";

export interface TextFieldProps extends Omit<ComponentProps<"input">, "size"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Visually hide the label (it stays for screen readers). */
  hideLabel?: boolean;
  /** Content inside the box before the input (an icon). */
  leading?: ReactNode;
  /** Content inside the box after the input (a unit, a button). */
  trailing?: ReactNode;
  /** Class for the outer wrapper. */
  className?: string;
  inputClassName?: string;
}

/** Labelled single-line text input. 16 px text, 48 px tall. */
export function TextField({
  label,
  hint,
  error,
  hideLabel,
  leading,
  trailing,
  className,
  inputClassName,
  id: idProp,
  ...input
}: TextFieldProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      <div className={controlBox}>
        {leading ? <span className="flex text-text-3 [&_svg]:size-[18px]">{leading}</span> : null}
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className={cn(controlInput, inputClassName)}
          {...input}
        />
        {trailing ? <span className="flex shrink-0 text-15 text-text-2">{trailing}</span> : null}
      </div>
    </FieldFrame>
  );
}
