import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";
import { toneInk, toneSoft, type Tone } from "./tone";

export interface BadgeProps extends ComponentProps<"span"> {
  tone?: Tone;
  /** `soft` (tinted fill, default) or `outline` (hairline border, no fill). */
  variant?: "soft" | "outline";
}

/** Small uppercase status label, e.g. "PR", "Deload", "Weakest". */
export function Badge({ tone = "neutral", variant = "soft", className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex h-5.5 shrink-0 items-center gap-1 rounded-full px-2 text-11 leading-none font-semibold tracking-[0.08em] uppercase [&_svg]:size-3",
        variant === "soft" ? toneSoft[tone] : cn("border border-current/35", toneInk[tone]),
        className,
      )}
      {...props}
    />
  );
}
