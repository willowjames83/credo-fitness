import { describe, expect, it } from "vitest";
import { polar, wedgePath, wedgePoints } from "./geometry";

/** Every coordinate pair a path visits (the end point of each command). */
function points(d: string): Array<[number, number]> {
  return [...d.matchAll(/([MLA]) ([-\d. ]+)/g)].map((m) => {
    const n = m[2]!.trim().split(/\s+/).map(Number);
    return [n.at(-2)!, n.at(-1)!];
  });
}
const radius = ([x, y]: [number, number]) => Math.hypot(x - 100, y - 100);
/** Signed distance from the ray at `deg`, clockwise side positive. */
const offRay = ([x, y]: [number, number], deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return (y - 100) * Math.cos(a) - (x - 100) * Math.sin(a);
};

describe("wedgePath", () => {
  it("stays between its radii and half a gap inside both rays", () => {
    const ps = points(wedgePath(100, 100, 30, 90, 20, 74, { gap: 4, corner: 5 }));
    expect(ps).toHaveLength(9);
    for (const p of ps) {
      expect(radius(p)).toBeGreaterThanOrEqual(30 - 0.02);
      expect(radius(p)).toBeLessThanOrEqual(90 + 0.02);
      expect(offRay(p, 20)).toBeGreaterThanOrEqual(2 - 0.02);
      expect(offRay(p, 74)).toBeLessThanOrEqual(-2 + 0.02);
    }
    expect(Math.max(...ps.map(radius))).toBeCloseTo(90, 1);
    expect(Math.min(...ps.map(radius))).toBeCloseTo(30, 1);
  });

  it("keeps the gap the same width at the hub and the rim", () => {
    const ps = points(wedgePath(100, 100, 30, 90, 0, 60, { gap: 6, corner: 0 }));
    // With square corners the four corners sit exactly on the two sides.
    const onStart = ps.filter((p) => Math.abs(offRay(p, 0) - 3) < 0.02).map(radius);
    expect(Math.min(...onStart)).toBeCloseTo(30, 1);
    expect(Math.max(...onStart)).toBeCloseTo(90, 1);
  });

  it("shrinks the corners of a sliver instead of overlapping them", () => {
    const d = wedgePath(100, 100, 30, 32, 0, 60, { gap: 4, corner: 6 });
    expect(d).not.toContain("NaN");
    for (const p of points(d)) {
      expect(radius(p)).toBeGreaterThanOrEqual(30 - 0.02);
      expect(radius(p)).toBeLessThanOrEqual(32 + 0.02);
    }
  });

  it("draws nothing for a zero", () => {
    expect(wedgePath(100, 100, 30, 30, 0, 60)).toBe("");
  });
});

describe("wedgePoints", () => {
  it("runs out along the rim and back along the hub", () => {
    const ps = wedgePoints(100, 100, 30, 90, 0, 60, 2);
    expect(ps).toHaveLength(6);
    expect(ps[0]).toEqual(polar(100, 100, 90, 0));
    expect(ps[5]).toEqual(polar(100, 100, 30, 0));
  });
});
