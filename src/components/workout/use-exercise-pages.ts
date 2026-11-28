"use client";

import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";

/** A swipe turns the page when it travels this far sideways… */
const SWIPE_MIN_PX = 64;
/** …mostly sideways… */
const SWIPE_RATIO = 1.5;
/** …and quickly (a slow drag is reading or scrolling). */
const SWIPE_MAX_MS = 700;
/** Swipes that start here never turn the page: typing a load must not lose the exercise. */
const NO_SWIPE = "input, textarea, select, [contenteditable], [data-no-swipe]";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * The logger as pages, one exercise each. When the exercise on screen changes, its page slides in
 * from the side it comes from (forward from the right, back from the left), so a superset reads
 * as flipping between its partners after each set; under reduced motion it just appears. A touch
 * swipe left or right moves to the next or previous exercise.
 */
export function useExercisePages(
  pageRef: RefObject<HTMLElement | null>,
  index: number,
  pageId: string | null,
  go: (step: 1 | -1) => void,
) {
  const shown = useRef({ index, pageId });
  useLayoutEffect(() => {
    const from = shown.current;
    shown.current = { index, pageId };
    if (pageId == null || from.pageId == null || from.pageId === pageId) return;
    const el = pageRef.current;
    if (!el || prefersReducedMotion() || typeof el.animate !== "function") return;
    const dir = index >= from.index ? 1 : -1;
    el.animate(
      [
        { opacity: 0, transform: `translateX(${dir * 32}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  }, [pageRef, index, pageId]);

  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const target = e.target as Element | null;
      start.current = e.pointerType === "touch" && !target?.closest(NO_SWIPE) ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO || e.timeStamp - s.t > SWIPE_MAX_MS) return;
      go(dx < 0 ? 1 : -1);
    },
    onPointerCancel() {
      start.current = null;
    },
  };
}
