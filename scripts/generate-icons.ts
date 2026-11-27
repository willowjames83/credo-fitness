/**
 * Generates every app icon from one source: the four-arc Credo mark.
 *
 *   npx tsx scripts/generate-icons.ts
 *
 * - Geometry comes from src/components/charts/geometry.ts with the same proportions as
 *   CredoMark (src/components/app/credo-mark.tsx): weights 35/35/15/15, stroke 15% of the size,
 *   gap 6% of the size plus the round caps.
 * - Colours are read from the tokens in src/app/globals.css (light "Paper" and dark "Ink").
 * - SVG is rendered to PNG with the preinstalled Playwright Chromium (never `playwright install`).
 *
 * Outputs (committed):
 *   public/icons/icon-192.png, icon-512.png       manifest "any" icons (ink tile)
 *   public/icons/icon-maskable-512.png           manifest "maskable" icon (mark inside the safe zone)
 *   src/app/apple-icon.png                       180×180 apple-touch-icon
 *   src/app/icon.svg                             vector favicon, follows the system theme
 *   src/app/favicon.ico                          16/32/48 fallback favicon
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { arcPath, layoutArcs } from "../src/components/charts/geometry";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

type Palette = { bg: string; ember: string; cardio: string; stability: string; nutrition: string };

/** Read the raw token values of one theme block from globals.css. */
function readPalette(selector: string): Palette {
  const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No ${selector} block in globals.css`);
  const block = css.slice(start, css.indexOf("}", start));
  const get = (name: string) => {
    const m = block.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) throw new Error(`--${name} missing in ${selector}`);
    return m[1]!.toUpperCase();
  };
  return {
    bg: get("bg"),
    ember: get("ember"),
    cardio: get("cardio"),
    stability: get("stability"),
    nutrition: get("nutrition"),
  };
}

const PAPER = readPalette('[data-theme="light"]');
const INK = readPalette('[data-theme="dark"]');

/** The mark's arcs as SVG paths, drawn in a `size` box offset by (x, y). */
function markPaths(size: number, x: number, y: number, p: Palette): string {
  const arcs = [
    { weight: 35, color: p.ember },
    { weight: 35, color: p.cardio },
    { weight: 15, color: p.stability },
    { weight: 15, color: p.nutrition },
  ];
  const stroke = size * 0.15;
  const r = size / 2 - stroke / 2;
  const gap = ((size * 0.06 + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    arcs.map((a) => a.weight),
    gap,
  );
  return arcs
    .map(
      (a, i) =>
        `<path d="${arcPath(x + size / 2, y + size / 2, r, spans[i]![0], spans[i]![1])}" fill="none" stroke="${a.color}" stroke-width="${stroke.toFixed(3)}" stroke-linecap="round"/>`,
    )
    .join("");
}

/** A square tile: background, optional corner radius, mark at `markRatio` of the side. */
function tile(size: number, markRatio: number, p: Palette, radius = 0): string {
  const m = size * markRatio;
  const o = (size - m) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="${p.bg}"/>${markPaths(m, o, o, p)}</svg>`;
}

/** Favicon SVG: transparent, mark in Paper colours, Ink colours when the system is dark. */
function adaptiveSvg(): string {
  const size = 32;
  const m = 28;
  const o = (size - m) / 2;
  const cls = (p: Palette, name: string) =>
    markPaths(m, o, o, p).replace(/<path /g, `<path class="${name}" `);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style>${cls(PAPER, "l")}${cls(INK, "d")}</svg>\n`;
}

/** Pack PNGs into an .ico (PNG-compressed entries, supported by every current browser). */
function ico(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const e = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt8(0, e + 2);
    header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(png.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.png)]);
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });

  async function render(svg: string, size: number): Promise<Buffer> {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:transparent">${svg}</body></html>`,
    );
    return page.screenshot({
      omitBackground: true,
      clip: { x: 0, y: 0, width: size, height: size },
    });
  }

  const out = (rel: string, data: Buffer | string) => {
    const file = join(root, rel);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
    console.log("wrote", rel);
  };

  // Manifest "any" icons: full ink tile, mark at 64%.
  out("public/icons/icon-192.png", await render(tile(192, 0.64, INK), 192));
  out("public/icons/icon-512.png", await render(tile(512, 0.64, INK), 512));
  // Maskable: the platform crops to as little as the central 80% circle; keep the mark well inside.
  out("public/icons/icon-maskable-512.png", await render(tile(512, 0.5, INK), 512));
  // iOS rounds the corners itself; no transparency allowed.
  out("src/app/apple-icon.png", await render(tile(180, 0.6, INK), 180));
  out("src/app/icon.svg", adaptiveSvg());
  const sizes = [16, 32, 48];
  const pngs = [];
  for (const s of sizes) pngs.push({ size: s, png: await render(tile(s, 0.78, INK, s * 0.22), s) });
  out("src/app/favicon.ico", ico(pngs));

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
