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
