import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { arcPath, layoutArcs } from "@/components/charts/geometry";

export const alt = "Credo — Train for the body you want today, and need at 80.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/*
 * Rendered once at build. Colours are read from the light-theme tokens in globals.css (image
 * rendering cannot use CSS variables); fonts are the self-hosted Instrument Serif files.
 */
const root = process.cwd();
const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
const light = css.slice(
  css.indexOf('[data-theme="light"] {'),
  css.indexOf('[data-theme="dark"] {'),
);
const token = (name: string) =>
  light.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))?.[1] ?? "currentColor";
const C = {
  bg: token("bg"),
  text: token("text"),
  text2: token("text-2"),
  border: token("border"),
  ember: token("ember"),
  cardio: token("cardio"),
  stability: token("stability"),
  nutrition: token("nutrition"),
};
const fontDir = join(root, "node_modules/@fontsource/instrument-serif/files");
const serif = readFileSync(join(fontDir, "instrument-serif-latin-400-normal.woff"));
const serifItalic = readFileSync(join(fontDir, "instrument-serif-latin-400-italic.woff"));

/** Example pillar scores, the same illustrative values as the landing hero. */
const PILLARS = [
  { weight: 35, score: 68, fill: C.ember },
  { weight: 35, score: 76, fill: C.cardio },
  { weight: 15, score: 41, fill: C.stability },
  { weight: 15, score: 85, fill: C.nutrition },
];

function ring(px: number, stroke: number, gapPx: number, filled: boolean) {
  const r = px / 2 - stroke / 2 - 1;
  const gap = ((gapPx + stroke) / r) * (180 / Math.PI);
  const spans = layoutArcs(
    PILLARS.map((p) => p.weight),
    gap,
  );
  return PILLARS.map((p, i) => {
    const [a, b] = spans[i]!;
    const end = filled ? a + (b - a) * (p.score / 100) : b;
    return { d: arcPath(px / 2, px / 2, r, a, end), color: p.fill, track: !filled };
  });
}

export default function OpengraphImage() {
  const RING = 420;
  const stroke = 22;
  const tracks = ring(RING, stroke, 9, false);
  const fills = ring(RING, stroke, 9, true);
  const mark = ring(44, 6.6, 2.6, false);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: C.bg,
        padding: 72,
        fontFamily: "Serif",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 640,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <svg width={44} height={44} viewBox="0 0 44 44">
            {mark.map((a, i) => (
              <path
                key={i}
                d={a.d}
                fill="none"
                stroke={a.color}
                strokeWidth={6.6}
                strokeLinecap="round"
              />
            ))}
          </svg>
          <span style={{ fontSize: 52, color: C.text, letterSpacing: -1 }}>Credo</span>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            fontSize: 76,
            lineHeight: 1.02,
            color: C.text,
            letterSpacing: -1.5,
          }}
        >
          Train for the body you want today, and need&nbsp;
          <span style={{ fontStyle: "italic" }}>at 80.</span>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: C.text2 }}>
          Strength · Cardio · Stability · Protein. One score.
        </div>
      </div>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
        <div
          style={{
            display: "flex",
            position: "relative",
            width: RING,
            height: RING,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg
            width={RING}
            height={RING}
            viewBox={`0 0 ${RING} ${RING}`}
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            {tracks.map((a, i) => (
              <path
                key={`t${i}`}
                d={a.d}
                fill="none"
                stroke={C.border}
                strokeWidth={stroke}
                strokeLinecap="round"
              />
            ))}
            {fills.map((a, i) => (
              <path
                key={`f${i}`}
                d={a.d}
                fill="none"
                stroke={a.color}
                strokeWidth={stroke}
                strokeLinecap="round"
              />
            ))}
          </svg>
          <span style={{ fontSize: 170, color: C.text, letterSpacing: -4, marginTop: -10 }}>
            69
          </span>
        </div>
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Serif", data: serif, style: "normal", weight: 400 },
        { name: "Serif", data: serifItalic, style: "italic", weight: 400 },
      ],
    },
  );
}
