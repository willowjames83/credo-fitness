"use client";

import { CARD_DIMENSIONS, type CardModel, type CardSize, type CardVariant } from "./card-model";
import { CARD_FONT_FACES, drawCard } from "./draw";
import { readPalette } from "./palette";

/**
 * Render a share card to a canvas / PNG in the browser. Fonts are the self-hosted faces the app
 * already registers (Fontsource): they are loaded explicitly first so the PNG never falls back
 * to a system font.
 */

let fontsReady: Promise<boolean> | null = null;

/** Resolves true when every card face is loaded (false if the browser could not load one). */
export function loadCardFonts(): Promise<boolean> {
  fontsReady ??= Promise.all(CARD_FONT_FACES.map((f) => document.fonts.load(f)))
    .then(() => CARD_FONT_FACES.every((f) => document.fonts.check(f)))
    .catch(() => false);
  return fontsReady;
}

export async function renderCard(
  model: CardModel,
  opts: { variant: CardVariant; size: CardSize; canvas?: HTMLCanvasElement },
): Promise<HTMLCanvasElement> {
  await loadCardFonts();
  const { width, height } = CARD_DIMENSIONS[opts.size];
  const canvas = opts.canvas ?? document.createElement("canvas");
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  drawCard(ctx, model, opts.size, readPalette(opts.variant));
  return canvas;
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode the image."))), "image/png"),
  );
}

export function cardFileName(model: CardModel, size: CardSize): string {
  const base =
    model.kind === "pr" ? `credo-pr-${model.exercise}` : model.kind === "workout" ? `credo-${model.name}` : "credo-score";
  const slug = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${slug}${size === "story" ? "-story" : ""}.png`;
}
