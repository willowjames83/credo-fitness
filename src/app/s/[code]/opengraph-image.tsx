import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { arcPath, layoutArcs } from "@/components/charts/geometry";
import { displayMassValue } from "@/domain";
import { getFeatures } from "@/server/env";
import { getPublicShare, type PublicShare } from "@/server/share/store";

export const alt = "A workout or program shared from Credo";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/*
 * Open Graph image for a share link. Colours come from the light-theme tokens in globals.css
 * (image rendering cannot use CSS variables), type is the self-hosted Instrument Serif.
 */
const root = process.cwd();
function tokens() {
  const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
  const light = css.slice(css.indexOf('[data-theme="light"] {'), css.indexOf('[data-theme="dark"] {'));
  const token = (name: string) => light.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? "currentColor";
  return {
    bg: token("bg"),
    text: token("text"),
    text2: token("text-2"),
    text3: token("text-3"),
    border: token("border"),
    ember: token("ember"),
    emberInk: token("ember-ink"),
    cardio: token("cardio"),
    stability: token("stability"),
    nutrition: token("nutrition"),
  };
}

function fonts() {
  const dir = join(root, "node_modules/@fontsource/instrument-serif/files");
  return [
    { name: "Serif", data: readFileSync(join(dir, "instrument-serif-latin-400-normal.woff")), style: "normal" as const, weight: 400 as const },
    { name: "Serif", data: readFileSync(join(dir, "instrument-serif-latin-400-italic.woff")), style: "italic" as const, weight: 400 as const },
  ];
}

function rings(C: ReturnType<typeof tokens>, px: number, stroke: number, lit: boolean[]) {
  const colors = [C.ember, C.cardio, C.stability, C.nutrition];
  const r = px / 2 - stroke / 2 - 1;
  const gap = ((px * 0.022 + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs([35, 35, 15, 15], gap);
  return spans.map(([a, b], i) => ({ d: arcPath(px / 2, px / 2, r, a, b), color: colors[i]!, lit: lit[i]! }));
}

async function load(code: string): Promise<PublicShare | null> {
  if (!getFeatures().accounts) return null;
  try {
    return await getPublicShare(code);
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const share = await load(code);
  const C = tokens();
  const s = share?.snapshot ?? null;

  const eyebrow = !s ? "Credo" : s.kind === "workout" ? "Shared workout" : "Shared program";
  const title = !s ? "Train for the body you need at 80." : s.name;
  const stats: Array<{ value: string; label: string; accent?: boolean }> = !s
    ? []
    : s.kind === "workout"
      ? [
          ...(s.durationS ? [{ value: String(Math.round(s.durationS / 60)), label: "minutes" }] : []),
          { value: Math.round(displayMassValue(s.volumeKg, s.units.mass)).toLocaleString("en-US"), label: `${s.units.mass} volume` },
          { value: String(s.sets), label: "sets" },
          ...(s.prCount ? [{ value: String(s.prCount), label: s.prCount === 1 ? "PR" : "PRs", accent: true }] : []),
        ]
      : [
          { value: String(s.days.length), label: "days a week" },
          { value: String(s.days.reduce((a, d) => a + d.exercises.length, 0)), label: "exercises" },
          ...(s.blockWeeks ? [{ value: String(s.blockWeeks), label: "week blocks" }] : []),
        ];
  const RING = 360;
  const stroke = 26;
  const arcs = rings(C, RING, stroke, s?.kind === "workout" ? [true, false, false, false] : [true, true, true, true]);
  const titleSize = title.length > 28 ? 72 : 96;

  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.bg, padding: 72, fontFamily: "Serif" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 700 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width={44} height={44} viewBox={`0 0 ${RING} ${RING}`}>
            {rings(C, RING, 54, [true, true, true, true]).map((a, i) => (
              <path key={i} d={a.d} fill="none" stroke={a.color} strokeWidth={54} strokeLinecap="round" />
            ))}
          </svg>
          <span style={{ fontSize: 52, color: C.text, letterSpacing: -1 }}>Credo</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 28, color: s?.kind === "workout" && s.prCount ? C.emberInk : C.text2, letterSpacing: 3, textTransform: "uppercase" }}>
            {eyebrow}
          </span>
          <span style={{ fontSize: titleSize, lineHeight: 1.02, color: C.text, letterSpacing: -1.5, marginTop: 10, maxHeight: titleSize * 2.1, overflow: "hidden" }}>
            {title}
          </span>
        </div>
        <div style={{ display: "flex", gap: 44 }}>
          {stats.map((x) => (
            <div key={x.label} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 64, lineHeight: 1, color: x.accent ? C.emberInk : C.text, letterSpacing: -1 }}>{x.value}</span>
              <span style={{ fontSize: 24, color: C.text3, marginTop: 6 }}>{x.label}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
        <svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`}>
          {arcs.map((a, i) => (
            <path key={`t${i}`} d={a.d} fill="none" stroke={C.border} strokeWidth={stroke} strokeLinecap="round" />
          ))}
          {arcs
            .filter((a) => a.lit)
            .map((a, i) => (
              <path key={`f${i}`} d={a.d} fill="none" stroke={a.color} strokeWidth={stroke} strokeLinecap="round" />
            ))}
        </svg>
      </div>
    </div>,
    { ...size, fonts: fonts() },
  );
}
