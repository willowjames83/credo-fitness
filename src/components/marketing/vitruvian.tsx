import type { CSSProperties } from "react";

/*
 * The hero drawing: a pencil study after Leonardo's Vitruvian figure, drawn in on first paint.
 * The square is structure (training), the circle the whole life (longevity), the decade ticks
 * the years, the second pose movement, and the ember point at the navel the core that joins the
 * pillars. Static geometry, computed once at import. Motion lives in marketing.css (.mk-draw)
 * and only runs with prefers-reduced-motion: no-preference; otherwise the drawing is just shown.
 */

type Pt = readonly [number, number];

const CX = 200;
const CY = 180;
const R = 160;

function f(n: number) {
  return Number(n.toFixed(1));
}

/** A smooth path through points (Catmull-Rom as cubic Béziers). */
function smooth(pts: readonly Pt[], move = true) {
  let d = move ? `M${f(pts[0]![0])} ${f(pts[0]![1])}` : "";
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    d +=
      ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)}` +
      ` ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d;
}

/** One continuous contour around a tapered limb: down one side, round the tip, back up. */
function limb(pts: readonly Pt[], widths: readonly number[]) {
  const left: Pt[] = [];
  const right: Pt[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    const w = widths[i]!;
    left.push([p[0] + nx * w, p[1] + ny * w]);
    right.push([p[0] - nx * w, p[1] - ny * w]);
  });
  const back = right.reverse();
  const tip = widths[widths.length - 1]!;
  return `${smooth(left)} A${tip} ${tip} 0 0 1 ${f(back[0]![0])} ${f(back[0]![1])}${smooth(back, false)}`;
}

const mirror = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]) => [400 - x, y]);

const ARM = [7.2, 5.6, 3.9, 3.2];
const LEG = [11, 7.6, 4.6, 4];
const ARM_A: Pt[] = [
  [176, 131],
  [124, 131],
  [78, 131],
  [66, 131],
];
const LEG_A: Pt[] = [
  [192, 222],
  [190, 276],
  [192, 322],
  [192, 330],
];
const ARM_B: Pt[] = [
  [177, 128],
  [126, 113],
  [82, 103],
  [70, 100],
];
const LEG_B: Pt[] = [
  [192, 220],
  [218, 268],
  [244, 314],
  [251, 326],
];

const POSE_B = [
  limb(ARM_B, ARM),
  limb(mirror(ARM_B), ARM),
  limb(LEG_B, LEG),
  limb(mirror(LEG_B), LEG),
];
const POSE_A = [
  limb(ARM_A, ARM),
  limb(mirror(ARM_A), ARM),
  limb(LEG_A, LEG),
  limb(mirror(LEG_A), LEG),
];

const DECADE_TICKS = Array.from({ length: 40 }, (_, i) => {
  const a = ((-90 + i * 9) * Math.PI) / 180;
  const major = i % 4 === 0;
  const r2 = major ? R + 12 : R + 6;
  return {
    major,
    d: `M${f(CX + R * Math.cos(a))} ${f(CY + R * Math.sin(a))} L${f(CX + r2 * Math.cos(a))} ${f(CY + r2 * Math.sin(a))}`,
  };
});

const SQUARE_TICKS = Array.from({ length: 7 }, (_, i) => {
  const v = 60 + (i + 1) * 35;
  return `M${v} 340 L${v} 348 M60 ${v} L52 ${v}`;
});

const HATCH = [
  "M214 140 L222 132",
  "M213 150 L223 140",
  "M212 160 L221 151",
  "M212 170 L218 164",
  "M211 199 L215 195",
  "M211 208 L216 203",
  "M208 84 L215 78",
  "M210 92 L218 85",
  "M209 101 L216 95",
  "M201 248 L207 242",
  "M201 262 L207 256",
  "M202 296 L207 291",
];

const TORSO =
  "M176 126 C171 150 184 168 186 188 C184 200 181 210 184 224 Q200 230 216 224 " +
  "C219 210 216 200 214 188 C216 168 229 150 224 126 Q200 118 176 126 Z";

function t(delay: number, duration: number): CSSProperties {
  return { "--d": `${delay}ms`, "--t": `${duration}ms` } as CSSProperties;
}

const A = 2600; // first pose starts
const B = 4300; // second pose starts

export function Vitruvian({ className }: { className?: string }) {
  return (
    <svg viewBox="24 4 352 352" aria-hidden className={className} overflow="visible">
      <defs>
        <filter id="mk-pencil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.8"
            numOctaves={2}
            seed={7}
            result="n"
          />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={1.8} />
        </filter>
      </defs>
      <g filter="url(#mk-pencil)" className="mk-vitruvian">
        {/* Square, gone over twice like a pencil line. */}
        <path
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.3}
          style={t(0, 1400)}
          d="M60 340 L60 60 L340 60 L340 340 Z"
        />
        <path
          className="mk-draw mk-faint"
          pathLength={1}
          strokeWidth={0.7}
          style={t(250, 1400)}
          d="M61.5 338.5 L59 61.5 L338.5 59 L341 339 Z"
        />
        {/* Circle: the whole life. */}
        <circle
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.3}
          style={t(800, 1600)}
          cx={CX}
          cy={CY}
          r={R}
          transform={`rotate(90 ${CX} ${CY})`}
        />
        <circle
          className="mk-draw mk-faint"
          pathLength={1}
          strokeWidth={0.7}
          style={t(1050, 1600)}
          cx={CX + 0.8}
          cy={CY - 0.6}
          r={R + 1.2}
          transform={`rotate(95 ${CX} ${CY})`}
        />
        {DECADE_TICKS.map(({ major, d }, i) => (
          <path
            key={d}
            className="mk-draw mk-faint"
            pathLength={1}
            strokeWidth={major ? 1 : 0.6}
            style={t(2000 + i * 30, 300)}
            d={d}
          />
        ))}
        {SQUARE_TICKS.map((d, i) => (
          <path
            key={d}
            className="mk-draw mk-faint"
            pathLength={1}
            strokeWidth={0.7}
            style={t(2200 + i * 40, 250)}
            d={d}
          />
        ))}

        {/* Head, neck, torso. */}
        <circle
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.2}
          style={t(A - 700, 800)}
          cx={200}
          cy={92}
          r={18}
          transform="rotate(-80 200 92)"
        />
        <path
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.2}
          style={t(A - 300, 700)}
          d="M194 109 L193 121 M206 109 L207 121"
        />
        <path className="mk-draw" pathLength={1} strokeWidth={1.2} style={t(A, 1000)} d={TORSO} />

        {/* Standing in the square: stability. */}
        {POSE_A.map((d, i) => (
          <path
            key={d}
            className="mk-draw"
            pathLength={1}
            strokeWidth={1.15}
            style={t(A + 600 + i * 140, 900)}
            d={d}
          />
        ))}
        <path
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.15}
          style={t(A + 1500, 500)}
          d="M188 330 Q184 337 177 339 L197 339.5 Q197.5 334 196 330"
        />
        <path
          className="mk-draw"
          pathLength={1}
          strokeWidth={1.15}
          style={t(A + 1600, 500)}
          d="M212 330 Q216 337 223 339 L203 339.5 Q202.5 334 204 330"
        />

        {/* Reaching to the circle: movement. */}
        {POSE_B.map((d, i) => (
          <path
            key={d}
            className="mk-draw mk-faint"
            pathLength={1}
            strokeWidth={0.9}
            style={t(B + i * 140, 900)}
            d={d}
          />
        ))}

        {HATCH.map((d, i) => (
          <path
            key={d}
            className="mk-draw mk-hatch"
            pathLength={1}
            strokeWidth={0.7}
            style={t(5400 + i * 45, 220)}
            d={d}
          />
        ))}
      </g>
      {/* The core, at the circle's centre. */}
      <circle className="mk-core" style={t(6000, 900)} cx={CX} cy={CY} r={3.2} />
    </svg>
  );
}
