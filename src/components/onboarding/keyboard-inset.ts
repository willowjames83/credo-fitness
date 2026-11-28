"use client";

import { useEffect, useState } from "react";

/**
 * How much of the layout viewport's bottom the on-screen keyboard covers, in px: the layout
 * viewport's height minus the visible part's bottom edge. iOS Safari (also installed to the home
 * screen) does not shrink the layout viewport for the keyboard, so a bottom bar would sit behind
 * it; lifting the bar by this much keeps it above the keyboard. Below 80 px is treated as no
 * keyboard (toolbars and rounding).
 */
export function keyboardInset(layoutHeight: number, visual: { height: number; offsetTop: number } | null): number {
  if (!visual) return 0;
  const covered = Math.round(layoutHeight - (visual.height + visual.offsetTop));
  return covered >= 80 ? covered : 0;
}

/** `keyboardInset` kept up to date from `window.visualViewport`. 0 where it is not supported. */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(keyboardInset(window.innerHeight, vv));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}
