"use client";

import type { Pillar, ScoreCategory } from "@/domain";
import { CARD_DIMENSIONS, type CardModel, type CardSize, type PrCardModel, type ScoreCardModel, type WorkoutCardModel } from "./card-model";
import { alpha, type CardPalette } from "./palette";

/**
 * Share cards, drawn straight onto a 2D canvas at 1080 px wide (square 1080×1080, story
 * 1080×1920). Typography is the app's: Instrument Serif for names and numerals, Instrument Sans
 * for labels, Geist Mono for logged numbers. The four-arc ring is the signature on every card.
 */

export const CARD_FONTS = {
  serif: '"Instrument Serif", Georgia, serif',
  sans: '"Instrument Sans Variable", "Instrument Sans", system-ui, sans-serif',
  mono: '"Geist Mono Variable", "Geist Mono", ui-monospace, monospace',
} as const;

/** Font strings to load before drawing (`document.fonts.load`). */
export const CARD_FONT_FACES = [
  `400 100px ${CARD_FONTS.serif}`,
  `italic 400 100px ${CARD_FONTS.serif}`,
  `500 40px ${CARD_FONTS.sans}`,
  `600 40px ${CARD_FONTS.sans}`,
  `500 40px ${CARD_FONTS.mono}`,
];

const RING_ORDER: Pillar[] = ["strength", "cardio", "stability", "nutrition"];
const WEIGHT: Record<Pillar, number> = { strength: 35, cardio: 35, stability: 15, nutrition: 15 };
const M = 88;

type Ctx = CanvasRenderingContext2D;

interface TextOpts {
  size: number;
  family: keyof typeof CARD_FONTS;
  color: string;
  weight?: number;
  italic?: boolean;
  align?: CanvasTextAlign;
  tracking?: number;
  caps?: boolean;
}

function setFont(ctx: Ctx, o: TextOpts) {
  ctx.font = `${o.italic ? "italic " : ""}${o.weight ?? 400} ${o.size}px ${CARD_FONTS[o.family]}`;
  ctx.fillStyle = o.color;
  ctx.textAlign = o.align ?? "left";
  ctx.textBaseline = "alphabetic";
  ctx.letterSpacing = `${o.tracking ?? 0}px`;
}

function draw(ctx: Ctx, text: string, x: number, y: number, o: TextOpts): number {
  setFont(ctx, o);
  const t = o.caps ? text.toUpperCase() : text;
  ctx.fillText(t, x, y);
  return ctx.measureText(t).width;
}

function measure(ctx: Ctx, text: string, o: TextOpts): number {
  setFont(ctx, o);
  return ctx.measureText(o.caps ? text.toUpperCase() : text).width;
}

/** Largest size ≤ `size` (down to `min`) at which `text` fits `width`. */
function fit(ctx: Ctx, text: string, width: number, o: TextOpts, min: number): number {
  let s = o.size;
  while (s > min && measure(ctx, text, { ...o, size: s }) > width) s -= 2;
  return s;
}

/** Greedy word wrap into at most `maxLines` lines (the last one ellipsised). */
function wrap(ctx: Ctx, text: string, width: number, o: TextOpts, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(ctx, next, o) <= width || !line) line = next;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = `${kept[maxLines - 1]} ${lines.slice(maxLines).join(" ")}`;
  while (last.length > 1 && measure(ctx, `${last}…`, o) > width) last = last.slice(0, -1).trimEnd();
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

const rad = (deg: number) => ((deg - 90) * Math.PI) / 180;

/** The brand mark's four arcs; a score card passes the person's own categories and weights. */
const MARK_ARCS: ReadonlyArray<{ pillar: ScoreCategory; weight: number }> = RING_ORDER.map((p) => ({ pillar: p, weight: WEIGHT[p] }));

function arcs(diameter: number, stroke: number, gapPx: number, parts: ReadonlyArray<{ pillar: ScoreCategory; weight: number }> = MARK_ARCS) {
  const r = diameter / 2 - stroke / 2;
  const gap = ((gapPx + stroke) / r) * (180 / Math.PI);
  const total = parts.reduce((a, p) => a + p.weight, 0) || 1;
  const available = 360 - gap * parts.length;
  let cursor = gap / 2;
  return {
    r,
    spans: parts.map((p) => {
      const sweep = (p.weight / total) * available;
      const span = { pillar: p.pillar, start: cursor, end: cursor + sweep };
      cursor += sweep + gap;
      return span;
    }),
  };
}

/** The ring: four arcs by default, or `opts.parts`. `fills` per category 0–1 (null = track only). */
function ring(
  ctx: Ctx,
  cx: number,
  cy: number,
  diameter: number,
  stroke: number,
  palette: CardPalette,
  fills: Partial<Record<ScoreCategory, number | null>>,
  opts: { gapPx?: number; tracks?: boolean; parts?: ReadonlyArray<{ pillar: ScoreCategory; weight: number }> } = {},
) {
  const { r, spans } = arcs(diameter, stroke, opts.gapPx ?? Math.max(4, diameter * 0.022), opts.parts);
  ctx.lineCap = "round";
  ctx.lineWidth = stroke;
  for (const s of spans) {
    if (opts.tracks === false) break;
    ctx.strokeStyle = palette.track[s.pillar];
    ctx.beginPath();
    ctx.arc(cx, cy, r, rad(s.start), rad(s.end));
    ctx.stroke();
  }
  for (const s of spans) {
    const f = fills[s.pillar];
    if (f == null || f <= 0) continue;
    ctx.strokeStyle = palette.fill[s.pillar];
    ctx.beginPath();
    ctx.arc(cx, cy, r, rad(s.start), rad(s.start + (s.end - s.start) * Math.min(1, f)));
    ctx.stroke();
  }
}

/** Mark + "Credo", left-aligned at baseline y. */
function wordmark(ctx: Ctx, x: number, y: number, palette: CardPalette, scale = 1) {
  const mark = 40 * scale;
  ring(ctx, x + mark / 2, y - mark * 0.36, mark, mark * 0.15, palette, { strength: 1, cardio: 1, stability: 1, nutrition: 1 }, {
    gapPx: mark * 0.06,
    tracks: false,
  });
  draw(ctx, "Credo", x + mark + 14 * scale, y, { size: 50 * scale, family: "serif", color: palette.text, tracking: -0.5 });
}

function header(ctx: Ctx, palette: CardPalette, right: string, y: number) {
  wordmark(ctx, M, y, palette);
  draw(ctx, right, 1080 - M, y - 6, { size: 24, family: "sans", weight: 600, color: palette.text2, align: "right", tracking: 2.6, caps: true });
}

function hairline(ctx: Ctx, y: number, palette: CardPalette, x0 = M, x1 = 1080 - M) {
  ctx.fillStyle = palette.border;
  ctx.fillRect(x0, y, x1 - x0, 2);
}

function tagline(ctx: Ctx, palette: CardPalette, y: number) {
  draw(ctx, "Train for the body you need at 80.", 540, y, { size: 46, family: "serif", italic: true, color: palette.text2, align: "center" });
}

// ───────────────────────────── PR ─────────────────────────────

function drawPr(ctx: Ctx, m: PrCardModel, size: CardSize, p: CardPalette) {
  const story = size === "story";
  header(ctx, p, m.date, story ? 168 : 124);

  const top = story ? 420 : 236;
  draw(ctx, "New personal record", 540, top, { size: story ? 30 : 25, family: "sans", weight: 600, color: p.emberInk, align: "center", tracking: 3.4, caps: true });
  const nameOpts: TextOpts = { size: story ? 112 : 88, family: "serif", color: p.text, align: "center", tracking: -1.5 };
  const nameSize = fit(ctx, m.exercise, 1080 - 2 * M, nameOpts, story ? 72 : 60);
  draw(ctx, m.exercise, 540, top + (story ? 130 : 100), { ...nameOpts, size: nameSize });

  const d = story ? 760 : 520;
  const cy = story ? 1060 : 652;
  ring(ctx, 540, cy, d, story ? 34 : 26, p, { strength: 1 });

  // Numeral: load, then "lb × reps" under it.
  const numOpts: TextOpts = { size: story ? 300 : 210, family: "serif", color: p.text, align: "center", tracking: story ? -8 : -6 };
  const numSize = fit(ctx, m.load, d * 0.72, numOpts, 110);
  draw(ctx, m.load, 540, cy + numSize * 0.28, { ...numOpts, size: numSize });
  draw(ctx, `${m.unit} × ${m.reps}`, 540, cy + numSize * 0.28 + (story ? 92 : 70), {
    size: story ? 46 : 36,
    family: "mono",
    weight: 500,
    color: p.text2,
    align: "center",
  });

  // e1RM (or rep record) line.
  const y = story ? 1600 : 990;
  const label = m.metric;
  const lw = measure(ctx, label, { size: story ? 26 : 22, family: "sans", weight: 600, color: p.text3, tracking: 2.6, caps: true });
  const valOpts: TextOpts = { size: story ? 54 : 44, family: "mono", weight: 500, color: p.text };
  const vw = measure(ctx, m.e1rm, valOpts);
  const deltaOpts: TextOpts = { size: story ? 54 : 44, family: "mono", weight: 500, color: p.emberInk };
  const dw = m.delta ? measure(ctx, m.delta, deltaOpts) + 36 : 0;
  let x = 540 - (lw + 24 + vw + dw) / 2;
  x += draw(ctx, label, x, y - 6, { size: story ? 26 : 22, family: "sans", weight: 600, color: p.text3, tracking: 2.6, caps: true }) + 24;
  x += draw(ctx, m.e1rm, x, y, valOpts) + 36;
  if (m.delta) draw(ctx, m.delta, x, y, deltaOpts);

  if (story) tagline(ctx, p, 1800);
}

// ───────────────────────────── workout ─────────────────────────────

const prTone = (s: { label: string; value: string }, p: CardPalette) => (s.label.startsWith("PR") && s.value !== "0" ? p.emberInk : p.text);

/** The photo across the top of the card, shaded under the header and faded into the background where the text starts. */
function photoBackdrop(ctx: Ctx, photo: HTMLImageElement, size: CardSize, p: CardPalette) {
  const h = (1080 * photo.naturalHeight) / photo.naturalWidth;
  const end = size === "story" ? 1260 : 760;
  ctx.drawImage(photo, 0, size === "story" ? 60 : 0, 1080, h);
  const shade = (y0: number, y1: number, from: number, to: number) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      g.addColorStop(t, alpha(p.bg, from + (to - from) * t * t * (3 - 2 * t)));
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, 1080, y1 - y0);
  };
  shade(0, size === "story" ? 420 : 260, 0.95, 0);
  shade(end * 0.45, end, 0, 1);
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, end - 1, 1080, CARD_DIMENSIONS[size].height - end + 1);
}

/** With a photo: the same card, its text moved to the lower part. */
function drawWorkoutOnPhoto(ctx: Ctx, m: WorkoutCardModel, size: CardSize, p: CardPalette, photo: HTMLImageElement) {
  const story = size === "story";
  photoBackdrop(ctx, photo, size, p);
  header(ctx, p, m.date, story ? 168 : 124);
  let y = story ? 1120 : 660;
  const nameOpts: TextOpts = { size: story ? 124 : 96, family: "serif", color: p.text, tracking: -2 };
  const fitted = { ...nameOpts, size: fit(ctx, m.name, 1080 - 2 * M, nameOpts, story ? 76 : 64) };
  draw(ctx, wrap(ctx, m.name, 1080 - 2 * M, fitted, 1)[0] ?? "", M, y, fitted);
  y = workoutStats(ctx, m, p, y + (story ? 170 : 146));
  workoutSets(ctx, m, p, y, story, story ? 1700 : 1080 - M + 40);
  if (story) tagline(ctx, p, 1800);
}

function drawWorkout(ctx: Ctx, m: WorkoutCardModel, size: CardSize, p: CardPalette) {
  const story = size === "story";
  header(ctx, p, m.date, story ? 168 : 124);

  let y = story ? 380 : 248;
  draw(ctx, m.duration ? `Workout · ${m.duration}` : "Workout", M, y, { size: story ? 28 : 24, family: "sans", weight: 600, color: p.text2, tracking: 3, caps: true });
  const nameOpts: TextOpts = { size: story ? 124 : 96, family: "serif", color: p.text, tracking: -2 };
  const lines = wrap(ctx, m.name, 1080 - 2 * M, nameOpts, 2);
  const lh = nameOpts.size * 0.98;
  y += story ? 132 : 104;
  for (const line of lines) {
    draw(ctx, line, M, y, nameOpts);
    y += lh;
  }
  y -= lh;

  // Stats: volume leads; sets and PRs (minutes are in the eyebrow).
  const volume = m.stats.find((s) => s.label === "Volume");
  const rest = m.stats.filter((s) => s.label !== "Volume" && s.label !== "Minutes");
  if (story) {
    let sy = y + 250;
    if (volume) {
      const w = draw(ctx, volume.value, M, sy, { size: 200, family: "serif", color: p.text, tracking: -5 });
      if (volume.unit) draw(ctx, volume.unit, M + w + 16, sy, { size: 44, family: "mono", weight: 500, color: p.text2 });
      draw(ctx, volume.label, M, sy + 64, { size: 26, family: "sans", weight: 600, color: p.text3, tracking: 3, caps: true });
      sy += 270;
    }
    const colW = (1080 - 2 * M) / Math.max(1, rest.length);
    rest.forEach((s, i) => {
      const cx = M + i * colW;
      draw(ctx, s.value, cx, sy, { size: 150, family: "serif", color: prTone(s, p), tracking: -4 });
      draw(ctx, s.label, cx, sy + 60, { size: 26, family: "sans", weight: 600, color: p.text3, tracking: 3, caps: true });
    });
    y = sy + 150;
  } else {
    y = workoutStats(ctx, m, p, y + 150);
  }

  workoutSets(ctx, m, p, y, story, story ? 1660 : 1080 - M + 10);
  if (story) tagline(ctx, p, 1800);
}

/** One row: volume, sets and PRs. Returns where the next block starts. */
function workoutStats(ctx: Ctx, m: WorkoutCardModel, p: CardPalette, statTop: number): number {
  const cols = m.stats.filter((s) => s.label !== "Minutes");
  // The volume column gets the room its number needs.
  const widths = cols.map((s) => (s.label === "Volume" ? 0.46 : 0.54 / Math.max(1, cols.length - 1)) * (1080 - 2 * M));
  let cx = M;
  cols.forEach((s, i) => {
    const valOpts: TextOpts = { size: 120, family: "serif", color: prTone(s, p), tracking: -3 };
    const vs = fit(ctx, s.value, widths[i]! - (s.unit ? 80 : 24), valOpts, 72);
    const w = draw(ctx, s.value, cx, statTop, { ...valOpts, size: vs });
    if (s.unit) draw(ctx, s.unit, cx + w + 10, statTop, { size: 30, family: "mono", weight: 500, color: p.text2 });
    draw(ctx, s.label, cx, statTop + 50, { size: 22, family: "sans", weight: 600, color: p.text3, tracking: 2.6, caps: true });
    cx += widths[i]!;
  });
  return statTop + 100;
}

/** The top sets that fit between `y` and `bottom`, then how many more there were. */
function workoutSets(ctx: Ctx, m: WorkoutCardModel, p: CardPalette, y: number, story: boolean, bottom: number) {
  const rowH = story ? 84 : 62;
  const room = Math.floor((bottom - (y + 30)) / rowH);
  const rows = m.topSets.slice(0, Math.max(0, room));
  hairline(ctx, y, p);
  y += story ? 70 : 54;
  for (const r of rows) {
    const nameO: TextOpts = { size: story ? 40 : 32, family: "sans", weight: 500, color: p.text };
    const setO: TextOpts = { size: story ? 38 : 30, family: "mono", weight: 500, color: p.text2, align: "right" };
    const setW = measure(ctx, r.set, setO);
    const dot = r.pr ? (story ? 30 : 26) : 0;
    let label = r.name;
    while (label.length > 1 && measure(ctx, label, nameO) > 1080 - 2 * M - setW - dot - 40) label = `${label.slice(0, -2).trimEnd()}…`;
    if (r.pr) {
      ctx.fillStyle = p.fill.strength;
      ctx.beginPath();
      ctx.arc(M + 8, y - nameO.size * 0.34, story ? 9 : 8, 0, Math.PI * 2);
      ctx.fill();
    }
    draw(ctx, label, M + dot, y, nameO);
    draw(ctx, r.set, 1080 - M, y, setO);
    y += rowH;
  }
  const more = m.moreExercises + (m.topSets.length - rows.length);
  if (more > 0) {
    draw(ctx, `+ ${more} more`, M, y, { size: story ? 32 : 26, family: "sans", weight: 500, color: p.text3 });
  }
}

// ───────────────────────────── score ─────────────────────────────

function drawScore(ctx: Ctx, m: ScoreCardModel, size: CardSize, p: CardPalette) {
  const story = size === "story";
  header(ctx, p, m.date, story ? 168 : 124);

  const top = story ? 360 : 228;
  draw(ctx, "Credo Score", 540, top, { size: story ? 30 : 25, family: "sans", weight: 600, color: p.text2, align: "center", tracking: 3.4, caps: true });

  const d = story ? 780 : 540;
  const cy = story ? 860 : 548;
  const fills = Object.fromEntries(m.pillars.map((x) => [x.pillar, x.score === null ? null : x.score / 100]));
  ring(ctx, 540, cy, d, story ? 46 : 32, p, fills, { parts: m.pillars });
  // The legend has room for four: the categories with the biggest share, in display order.
  const legend = m.pillars.length <= 4 ? m.pillars : [...m.pillars].sort((a, b) => b.weight - a.weight).slice(0, 4).sort((a, b) => m.pillars.indexOf(a) - m.pillars.indexOf(b));
  const numSize = story ? 330 : 230;
  draw(ctx, m.score === null ? "—" : String(m.score), 540, cy + numSize * 0.2, {
    size: numSize,
    family: "serif",
    color: m.score === null ? p.text3 : p.text,
    align: "center",
    tracking: story ? -10 : -7,
  });
  draw(ctx, m.tier, 540, cy + numSize * 0.2 + (story ? 92 : 68), {
    size: story ? 30 : 24,
    family: "sans",
    weight: 600,
    color: p.text2,
    align: "center",
    tracking: 3.6,
    caps: true,
  });
  if (m.delta) {
    draw(ctx, m.delta, 540, cy + numSize * 0.2 + (story ? 150 : 110), { size: story ? 34 : 26, family: "mono", weight: 500, color: p.emberInk, align: "center" });
  }

  // Pillars.
  if (story) {
    const colW = (1080 - 2 * M) / 4;
    legend.forEach((x, i) => {
      const px = M + i * colW;
      const py = 1500;
      ctx.fillStyle = p.fill[x.pillar];
      ctx.beginPath();
      ctx.roundRect(px, py - 128, 48, 10, 5);
      ctx.fill();
      draw(ctx, x.score === null ? "—" : String(x.score), px, py, { size: 108, family: "serif", color: x.score === null ? p.text3 : p.text, tracking: -3 });
      draw(ctx, x.label, px, py + 52, { size: 24, family: "sans", weight: 600, color: p.text3, tracking: 2.8, caps: true });
    });
    tagline(ctx, p, 1800);
  } else {
    const colW = (1080 - 2 * M) / 4;
    legend.forEach((x, i) => {
      const px = M + i * colW;
      const py = 966;
      ctx.fillStyle = p.fill[x.pillar];
      ctx.beginPath();
      ctx.roundRect(px, py - 96, 40, 8, 4);
      ctx.fill();
      draw(ctx, x.score === null ? "—" : String(x.score), px, py - 18, { size: 76, family: "serif", color: x.score === null ? p.text3 : p.text, tracking: -2 });
      draw(ctx, x.label, px, py + 24, { size: 20, family: "sans", weight: 600, color: p.text3, tracking: 2.4, caps: true });
    });
  }
}

/** Paint one card onto a canvas already sized to `CARD_DIMENSIONS[size]`. */
export function drawCard(ctx: Ctx, model: CardModel, size: CardSize, palette: CardPalette, photo?: HTMLImageElement | null): void {
  const { width, height } = CARD_DIMENSIONS[size];
  ctx.save();
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  if (model.kind === "pr") drawPr(ctx, model, size, palette);
  else if (model.kind === "workout" && photo) drawWorkoutOnPhoto(ctx, model, size, palette, photo);
  else if (model.kind === "workout") drawWorkout(ctx, model, size, palette);
  else drawScore(ctx, model, size, palette);
  ctx.restore();
}
