"use client";

import { useId, type ComponentProps, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { FieldFrame, controlBox, describedBy } from "./field";

export interface TextAreaProps extends ComponentProps<"textarea"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  hideLabel?: boolean;
  className?: string;
}

/** Labelled multi-line input that grows with its content (min 3 rows). */
export function TextArea({
  label,
  hint,
  error,
  hideLabel,
  className,
  id: idProp,
  rows = 3,
  ...props
}: TextAreaProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  return (
    <FieldFrame id={id} label={label} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      <div className={cn(controlBox, "items-stretch px-0")}>
        <textarea
          id={id}
          rows={rows}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, hint, error)}
          className="max-h-72 min-h-24 w-full resize-none bg-transparent px-3.5 py-3 text-16 text-text outline-none [field-sizing:content] placeholder:text-text-3 focus-visible:outline-none"
          {...props}
        />
      </div>
    </FieldFrame>
  );
}
