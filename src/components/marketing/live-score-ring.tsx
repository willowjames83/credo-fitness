"use client";

import { ScoreRing, type ScoreRingProps } from "@/components/charts/score-ring";
import { useMounted } from "./use-mounted";

/**
 * ScoreRing that mounts after hydration, so it animates in on arrival.
 *
 * Rendering an animated ScoreRing on the server mismatches on hydration for visitors with reduced
 * motion (the server cannot know the preference). Holding the space until mount avoids that and
 * gives the ring a clean entrance; with reduced motion it simply appears filled.
 */
export function LiveScoreRing(props: ScoreRingProps) {
  const mounted = useMounted();
  const size = Math.min(280, Math.max(96, props.size ?? 240));
  if (!mounted) {
    return (
      <div
        role="img"
        aria-label={props.label ?? "Credo Score"}
        className={props.className}
        style={{ width: size, height: size }}
      />
    );
  }
  return <ScoreRing {...props} />;
}
