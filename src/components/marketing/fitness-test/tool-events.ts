import { countOnce } from "@/lib/growth";

/**
 * The public fitness test's two usage counts (docs/GROWTH.md). The one place its events pass
 * through. Only the name is sent: the page promises that nothing people type leaves their device.
 *
 * - `tool_started`: the first answer was entered.
 * - `tool_completed`: the first percentile was shown.
 */
export function onToolEvent(name: "tool_started" | "tool_completed"): void {
  countOnce(name);
}
