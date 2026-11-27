import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/**
 * Loading placeholder block. Size it with classes (`h-5 w-24`, `size-12 rounded-full`, …).
 * Purely decorative; announce loading elsewhere (e.g. `aria-busy` on the region).
 */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn("animate-shimmer rounded-control bg-surface-2", className)}
      {...props}
    />
  );
}
