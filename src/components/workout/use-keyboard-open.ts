"use client";

import { useEffect, useState } from "react";

/**
 * True while the on-screen keyboard covers part of the layout viewport (the visual viewport is
 * much shorter than the window). Fixed bottom controls hide meanwhile so they never sit on top
 * of the field being typed into.
 */
export function useKeyboardOpen(threshold = 150): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const check = () => setOpen(window.innerHeight - vv.height > threshold);
    vv.addEventListener("resize", check);
    check();
    return () => vv.removeEventListener("resize", check);
  }, [threshold]);
  return open;
}
