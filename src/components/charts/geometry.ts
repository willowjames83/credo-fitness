/** Point on a circle; angle in degrees, 0 = 12 o'clock, clockwise. */
export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

/** SVG path for a clockwise arc from `startDeg` to `endDeg` (0 = top). */
export function arcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const sweep = Math.min(359.999, Math.max(0, endDeg - startDeg));
  const [x1, y1] = polar(cx, cy, r, startDeg);
  const [x2, y2] = polar(cx, cy, r, startDeg + sweep);
  const large = sweep > 180 ? 1 : 0;
  return `M ${x1.toFixed(3)} ${y1.toFixed(3)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}

/**
 * Split a full circle into arcs proportional to `weights`, separated by `gapDeg`, starting half a
 * gap clockwise of 12 o'clock. Returns [startDeg, endDeg] per weight.
 */
export function layoutArcs(weights: number[], gapDeg: number): Array<[number, number]> {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0) || 1;
  const available = 360 - gapDeg * weights.length;
  const out: Array<[number, number]> = [];
  let cursor = gapDeg / 2;
  for (const w of weights) {
    const sweep = (Math.max(0, w) / total) * available;
    out.push([cursor, cursor + sweep]);
    cursor += sweep + gapDeg;
  }
  return out;
}

/**
 * A wedge of a wheel between radii `r0` and `r1`, with rounded corners and straight sides that sit
 * `gap / 2` inside its two rays, so neighbouring wedges are parallel to each other (the gap is as
 * wide at the hub as at the rim). Angles in degrees, 0 = 12 o'clock, clockwise; wedges up to 180°.
 * Empty when there is nothing to draw.
 */
export function wedgePath(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  startDeg: number,
  endDeg: number,
  { gap = 0, corner = 0 }: { gap?: number; corner?: number } = {},
): string {
  const h = gap / 2;
  if (!(r1 > r0) || !(endDeg > startDeg) || r0 <= h) return "";
  const c = Math.min(corner, (r1 - r0) / 2);
  const deg = (rad: number) => (rad * 180) / Math.PI;
  // Where a corner's centre sits: `h + c` off its ray, at distance `d` from the wheel's centre.
  const turn = (d: number) => deg(Math.asin(Math.min(1, (h + c) / d)));
  const along = (d: number) => Math.sqrt(Math.max(0, d * d - (h + c) ** 2));
  const p = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`;
  /** Point on a straight side: `dist` along the ray, `h` to the inside of it. */
  const side = (ray: number, dist: number, inward: 1 | -1) =>
    p(polar(cx, cy, Math.hypot(dist, h), ray + inward * deg(Math.atan2(h, dist))));

  const outer = turn(r1 - c);
  const inner = turn(r0 + c);
  const [oa, ob] = [startDeg + outer, endDeg - outer];
  const [ia, ib] = [startDeg + inner, endDeg - inner];
  const arc = (r: number, sweep: 0 | 1, to: string) => `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 ${sweep} ${to}`;
  return [
    `M ${p(polar(cx, cy, r1, oa))}`,
    arc(r1, 1, p(polar(cx, cy, r1, Math.max(oa, ob)))),
    arc(c, 1, side(endDeg, along(r1 - c), -1)),
    `L ${side(endDeg, along(r0 + c), -1)}`,
    arc(c, 1, p(polar(cx, cy, r0, Math.max(ia, ib)))),
    arc(r0, 0, p(polar(cx, cy, r0, ia))),
    arc(c, 1, side(startDeg, along(r0 + c), 1)),
    `L ${side(startDeg, along(r1 - c), 1)}`,
    arc(c, 1, p(polar(cx, cy, r1, oa))),
    "Z",
  ].join(" ");
}

/** The outline of a wedge as points (for hit areas, where curves are not worth it). */
export function wedgePoints(cx: number, cy: number, r0: number, r1: number, startDeg: number, endDeg: number, steps = 8): Array<[number, number]> {
  const at = (r: number, i: number) => polar(cx, cy, r, startDeg + ((endDeg - startDeg) * i) / steps);
  const idx = Array.from({ length: steps + 1 }, (_, i) => i);
  return [...idx.map((i) => at(r1, i)), ...idx.reverse().map((i) => at(r0, i))];
}

export function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** "Nice" rounded axis bounds and ticks for a value range. */
export function niceScale(min: number, max: number, count = 3): { min: number; max: number; ticks: number[] } {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, ticks: [0, 1] };
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const span = max - min;
  const rough = span / count;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { min: lo, max: hi, ticks };
}
