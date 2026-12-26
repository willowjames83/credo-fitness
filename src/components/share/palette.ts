"use client";

import type { ScoreCategory } from "@/domain";
import type { CardVariant } from "./card-model";

/**
 * Card colours come from the design tokens in `globals.css`: a probe element carrying
 * `data-theme="light"` (Paper) or `"dark"` (Ink, Photo) is measured, so a card always matches the app's
 * palette and no colour is hard-coded here. Tracks are mixed like `--*-track` in the CSS.
 */

export interface CardPalette {
  bg: string;
  surface2: string;
  border: string;
  text: string;
  text2: string;
  text3: string;
  emberInk: string;
  fill: Record<ScoreCategory, string>;
  track: Record<ScoreCategory, string>;
}

const PILLAR_VAR: Record<ScoreCategory, string> = {
  strength: "--ember",
  cardio: "--cardio",
  stability: "--stability",
  nutrition: "--nutrition",
  sleep: "--sleep",
  mind: "--mind",
  steps: "--steps",
  alcohol: "--alcohol",
};

function parseColor(value: string): [number, number, number] | null {
  const v = value.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const h = hex[1]!.length === 3 ? [...hex[1]!].map((c) => c + c).join("") : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

/** sRGB mix, the same as `color-mix(in srgb, a p%, b)`. */
export function mix(a: string, b: string, p: number): string {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return a;
  const c = x.map((v, i) => Math.round(v * p + y[i]! * (1 - p)));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** The colour at an opacity, for shading over a photo. */
export function alpha(color: string, a: number): string {
  const c = parseColor(color);
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})` : color;
}

const cache = new Map<CardVariant, CardPalette>();

export function readPalette(variant: CardVariant): CardPalette {
  const hit = cache.get(variant);
  if (hit) return hit;
  const probe = document.createElement("div");
  probe.setAttribute("data-theme", variant === "paper" ? "light" : "dark");
  probe.style.display = "none";
  document.body.appendChild(probe);
  const style = getComputedStyle(probe);
  const v = (name: string) => style.getPropertyValue(name).trim();
  const surface2 = v("--surface-2");
  const trackAmount = Number.parseFloat(v("--track-amount")) / 100 || 0.16;
  const fill = Object.fromEntries(Object.entries(PILLAR_VAR).map(([p, name]) => [p, v(name)])) as Record<ScoreCategory, string>;
  const palette: CardPalette = {
    bg: v("--bg"),
    surface2,
    border: v("--border"),
    text: v("--text"),
    text2: v("--text-2"),
    text3: v("--text-3"),
    emberInk: v("--ember-ink"),
    fill,
    track: Object.fromEntries(
      Object.entries(fill).map(([p, c]) => [p, mix(c, surface2, trackAmount)]),
    ) as Record<ScoreCategory, string>,
  };
  probe.remove();
  // Only cache a complete read (the stylesheet may not be ready during the first paint).
  if (palette.bg && palette.text) cache.set(variant, palette);
  return palette;
}
