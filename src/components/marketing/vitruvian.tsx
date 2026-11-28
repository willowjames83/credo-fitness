import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";

/*
 * The hero drawing: Leonardo da Vinci's Vitruvian Man (c. 1490, Gallerie dell'Accademia,
 * Venice), from Luc Viatour's public-domain photograph (Wikimedia Commons,
 * "Da Vinci Vitruve Luc Viatour.jpg"; photo www.lucnix.be).
 *
 * The ink was lifted off the paper into three alpha masks (scripts/vitruvian): the shared lines,
 * pose A (arms level, feet together: the square) and pose B (arms raised, legs spread: the
 * circle). Each mask paints the theme's ink colour, so the drawing follows light and dark mode.
 *
 * Motion (marketing.css, .mk-vm*): the sheet is revealed outward from the navel, then the
 * figure moves between its two poses, resting on Leonardo's drawing with both. With reduced
 * motion it is simply shown as he drew it. The ember point marks the navel: Credo's core.
 */

// The navel, as a share of the sheet (crop 1200 x 1688 px; navel at 592, 695).
const NAVEL = { x: "49.3%", y: "41.2%" };

export function Vitruvian({ className }: { className?: string }) {
  const style = { "--mk-vm-x": NAVEL.x, "--mk-vm-y": NAVEL.y } as CSSProperties;
  return (
    <div aria-hidden className={cn("mk-vm", className)} style={style}>
      <div className="mk-vm-layer mk-vm-base" />
      <div className="mk-vm-layer mk-vm-a" />
      <div className="mk-vm-layer mk-vm-b" />
      <span className="mk-vm-core" />
    </div>
  );
}
