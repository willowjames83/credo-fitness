import { ViewTransition, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Wrap each page's content in `<Screen>` for the native-feeling page transition (a quick fade
 * and rise on enter, a faster fade on exit). Put it in the page, not a layout: layouts persist
 * across navigations, so they never enter or exit.
 */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <ViewTransition enter="screen-enter" exit="screen-exit" default="none">
      <div className={cn("min-w-0", className)}>{children}</div>
    </ViewTransition>
  );
}
