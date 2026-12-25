/**
 * WCAG AA contrast for the real design-token pairs in both themes, read from globals.css:
 * body text on every surface, ink colours on their tinted backgrounds (badges, notices), text on
 * filled ember and danger buttons, and data colours used as text (chart labels, scores).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no ${selector}`);
  const open = css.indexOf("{", start);
  let depth = 0;
  let end = open;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) {
      end = i;
      break;
    }
  }
  const out: Record<string, string> = {};
  for (const m of css.slice(open + 1, end).matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim();
  return out;
}

type RGB = [number, number, number];
const hex = (h: string): RGB => {
  const v = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)) as RGB;
};
const lum = ([r, g, b]: RGB) => {
  const c = (x: number) => {
    const s = x / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
/** color-mix(in srgb, a pct%, b). */
const mix = (a: RGB, pct: number, b: RGB): RGB => a.map((v, i) => Math.round(v * pct + b[i]! * (1 - pct))) as RGB;

const light = block(":root,\n[data-theme=\"light\"] {");
const dark = block("[data-theme=\"dark\"] {");

describe.each([
  ["light", light],
  ["dark", dark],
] as const)("%s theme", (_name, t) => {
  const c = (k: string) => hex(t[k]!);
  const tint = (k: string) => mix(c(k), parseFloat(t["tint-amount"]!) / 100, c("surface"));

  it("body text passes AA (4.5:1) on bg, surface and surface-2", () => {
    for (const fg of ["text", "text-2", "text-3"]) for (const bg of ["bg", "surface", "surface-2"]) expect(ratio(c(fg), c(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("ink colours pass AA on surfaces and on their own tints (badges, notices)", () => {
    for (const k of ["ember", "stability", "cardio", "nutrition", "sleep", "mind", "steps", "alcohol", "success", "warning", "danger"]) {
      for (const bg of ["bg", "surface"]) expect(ratio(c(`${k}-ink`), c(bg)), `${k}-ink on ${bg}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c(`${k}-ink`), tint(k)), `${k}-ink on ${k}-tint`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("filled buttons: on-ember on ember and on-danger on danger pass AA", () => {
    expect(ratio(c("on-ember"), c("ember"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c("on-danger"), c("danger"))).toBeGreaterThanOrEqual(4.5);
  });

  it("data colours and the strong border pass 3:1 against surfaces (charts, rings, focus)", () => {
    for (const k of ["ember", "stability", "cardio", "nutrition", "sleep", "mind", "steps", "alcohol", "success", "warning", "danger", "border-strong"])
      for (const bg of ["bg", "surface"]) expect(ratio(c(k), c(bg)), `${k} on ${bg}`).toBeGreaterThanOrEqual(3);
  });
});

it("text on a movement photo passes AA where the shade is 80% or more, even over the orange shirt", () => {
  // Photo areas are `data-theme="dark"` in both themes; `bg` is the shade (see PhotoHeader).
  const c = (k: string) => hex(dark[k]!);
  const under = mix(c("bg"), 0.8, hex(light["ember"]!));
  for (const k of ["text", "text-2", "text-3"]) expect(ratio(c(k), under), k).toBeGreaterThanOrEqual(4.5);
});

it("the system dark theme matches the explicit dark theme", () => {
  const sys = block(":root:not([data-theme]) {");
  for (const k of ["bg", "surface", "text", "text-2", "text-3", "ember", "danger", "on-danger"]) expect(sys[k], k).toBe(dark[k]);
});
