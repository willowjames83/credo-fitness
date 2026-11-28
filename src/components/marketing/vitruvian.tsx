import type { CSSProperties } from "react";

/*
 * The hero drawing: a pencil study after Leonardo's Vitruvian figure, drawn in on first paint.
 * Built to his canon: the square is the figure's height (= arm span) and is centred on the groin;
 * the circle is centred on the navel and meets the square at the feet; the head is an eighth of
 * the height; the raised hands and spread feet land on the circle. Above and below, rows of
 * mirror-script; on the shadow side, left-handed hatching. The ember point at the navel (the
 * circle's centre) is Credo's mark: the core that joins the pillars.
 *
 * Static geometry, computed once at import. Motion lives in marketing.css (.mk-draw) and only
 * runs with prefers-reduced-motion: no-preference; otherwise the drawing is simply shown.
 */

type Pt = readonly [number, number];
type Line = readonly Pt[];

// Canon: square 60..340 (side 280 = height), circle centred on the navel, touching the base.
const SQ = { x0: 60, y0: 60, x1: 340, y1: 340 } as const;
const C: Pt = [200, 170];
const R = 170;

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Smooth path through points (Catmull-Rom as cubic Béziers). */
function smooth(pts: Line) {
  let d = `M${r1(pts[0]![0])} ${r1(pts[0]![1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    d +=
      `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ` +
      `${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}

function poly(pts: Line) {
  return pts.map((p, i) => `${i ? "L" : "M"}${r1(p[0])} ${r1(p[1])}`).join("");
}

const mx = (p: Pt): Pt => [400 - p[0], p[1]];

function rot(p: Pt, c: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180;
  const dx = p[0] - c[0];
  const dy = p[1] - c[1];
  return [c[0] + dx * Math.cos(a) - dy * Math.sin(a), c[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}

function scaleFrom(p: Pt, c: Pt, s: number): Pt {
  return [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s];
}

/** Left and right contours around a centre line, each side with its own width profile. */
function sides(center: Line, wl: readonly number[], wr: readonly number[]) {
  const l: Pt[] = [];
  const r: Pt[] = [];
  center.forEach((p, i) => {
    const a = center[Math.max(0, i - 1)]!;
    const b = center[Math.min(center.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    l.push([p[0] + nx * wl[i]!, p[1] + ny * wl[i]!]);
    r.push([p[0] - nx * wr[i]!, p[1] - ny * wr[i]!]);
  });
  return { l, r };
}

// ── Left arm, held level (pose A). Shoulder to fingertips = half the span less the shoulder. ──
const ARM_C: Line = [
  [178, 112],
  [166, 111.5],
  [150, 112],
  [131, 113],
  [118, 113],
  [100, 113],
  [89, 113],
  [80, 113],
  [72, 113],
  [65, 113],
];
const ARM_TOP = [10, 10, 7.4, 5.4, 6.4, 4.8, 3.9, 4.6, 4.3, 3.6];
const ARM_BOT = [9, 8.6, 7.8, 5.8, 6.6, 4.8, 3.9, 5, 4.5, 3.6];
const armSides = sides(ARM_C, ARM_TOP, ARM_BOT);
const ARM_OUTLINE: Line = [...armSides.l, [61.6, 113], ...armSides.r.slice().reverse()];
const ARM_DETAIL: Line[] = [
  // Thumb over the top of the hand (palm forward), and the fingers' partings.
  [
    [84, 108.6],
    [79, 106.2],
    [75.5, 107.8],
  ],
  [
    [71, 111.2],
    [63.5, 111.6],
  ],
  [
    [71, 113],
    [62.5, 113],
  ],
  [
    [71, 114.8],
    [63.5, 114.6],
  ],
  // Biceps and forearm folds.
  [
    [146, 117.5],
    [138, 118.6],
    [132, 117.8],
  ],
  [
    [121, 108.6],
    [112, 109.4],
  ],
];
// Leonardo's measures across the arm: wrist, elbow, shoulder.
const ARM_MEASURES: Line[] = [88, 130, 165].map((x) => [
  [x, 105.5],
  [x, 120.5],
]);

// ── Left leg, standing (pose A). Knee a quarter of the height up; feet turned out. ──
const LEG_C: Line = [
  [189, 198],
  [188, 222],
  [189, 248],
  [190, 268],
  [190, 288],
  [191, 308],
  [192, 326],
];
const LEG_OUT = [13, 12, 9.6, 7, 8.2, 5.6, 3.8];
const LEG_IN = [10, 8.6, 7, 6.4, 7.6, 5, 3.8];
const legSides = sides(LEG_C, LEG_OUT, LEG_IN);
const FOOT: Line = [
  [188.2, 326],
  [186, 332],
  [180, 336.5],
  [174.5, 338.8],
  [176, 340.2],
  [186, 340.2],
  [195, 340],
  [196.6, 334],
  [195.8, 326],
];
const LEG_DETAIL: Line[] = [
  [
    [185.5, 263.5],
    [189.5, 267.5],
    [194, 264.5],
  ],
  [
    [186.5, 273],
    [190, 275.5],
    [193.5, 273.5],
  ],
  [
    [193.5, 286],
    [195, 296],
    [194, 306],
  ],
];

// The arm's raised pose: rotated about the shoulder until the fingertips meet the circle.
const SHOULDER: Pt = [170, 112];
const ARM_LIFT = (() => {
  const tip: Pt = [61.6, 113];
  for (let a = 0; a < 60; a += 0.25) {
    const p = rot(tip, SHOULDER, a);
    if (Math.hypot(p[0] - C[0], p[1] - C[1]) >= R - 0.5) return a;
  }
  return 33;
})();

// The legs' spread pose: swung out about the hip and lengthened a touch so the sole meets the
// circle (Leonardo's spread figure is lower; one torso serves both here).
const HIP: Pt = [189, 200];
const LEG_SWING = 17;
const LEG_STRETCH = (() => {
  const sole = rot([176, 340.2], HIP, LEG_SWING);
  const v: Pt = [sole[0] - HIP[0], sole[1] - HIP[1]];
  const w: Pt = [HIP[0] - C[0], HIP[1] - C[1]];
  const a = v[0] ** 2 + v[1] ** 2;
  const b = 2 * (v[0] * w[0] + v[1] * w[1]);
  const c = w[0] ** 2 + w[1] ** 2 - R * R;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
})();

const liftArm = (l: Line) => l.map((p) => rot(p, SHOULDER, ARM_LIFT));
const spreadLeg = (l: Line) => l.map((p) => scaleFrom(rot(p, HIP, LEG_SWING), HIP, LEG_STRETCH));
const both = (l: Line): Line[] => [l, l.map(mx)];

const POSE_A = {
  arms: [...both(ARM_OUTLINE)],
  armDetail: ARM_DETAIL.flatMap(both),
  measures: ARM_MEASURES.flatMap(both),
  legs: [...both(legSides.l), ...both(legSides.r), ...both(FOOT)],
  legDetail: LEG_DETAIL.flatMap(both),
};
const POSE_B = {
  arms: both(liftArm(ARM_OUTLINE)),
  armDetail: ARM_DETAIL.slice(0, 4).map(liftArm).flatMap(both),
  legs: [spreadLeg(legSides.l), spreadLeg(legSides.r), spreadLeg(FOOT)].flatMap(both),
};

// ── Torso (left half, mirrored). Navel at the circle's centre, groin at the square's. ──
const TORSO: Line[] = [
  [
    [193.5, 92],
    [192.2, 98],
    [191.5, 104],
  ], // neck
  [
    [191.5, 104],
    [185, 103],
    [178, 102.2],
  ], // trapezius
  [
    [180, 123],
    [181.5, 140],
    [184.5, 158],
    [185.5, 168],
    [184, 182],
    [178.5, 197],
  ], // flank
];
const TORSO_DETAIL: Line[] = [
  [
    [197, 108],
    [190, 108.5],
    [180, 106.5],
  ], // collarbone
  [
    [181, 127],
    [186, 135.5],
    [193, 137.5],
    [199.5, 134.5],
  ], // pectoral
  [
    [193, 147],
    [197, 148.5],
    [200, 148],
  ], // abdomen
  [
    [194, 158],
    [197, 159.2],
    [200, 158.6],
  ],
  [
    [185, 178],
    [190, 190],
    [196, 200],
    [200, 206],
  ], // groin line
];

// ── Head: an eighth of the height, crown on the square's top. ──
const FACE =
  "M200 60C213 60 214 74 212 82C210 91 205 95.5 200 95.5C195 95.5 190 91 188 82C186 74 187 60 200 60Z";
const FEATURES: Line[] = [
  [
    [191, 74.2],
    [194.5, 72.6],
    [198, 74],
  ], // brow
  [
    [192, 77.6],
    [194.8, 76.2],
    [197.6, 77.6],
  ], // eye
];
const NOSE_MOUTH = "M200 75.5L199.4 84.2Q201 85.8 202.6 84.6M196.6 89.4Q200 88.8 203.4 89.4";
const HAIR: Line[] = Array.from({ length: 8 }, (_, k) => {
  const base: Line = [
    [199 - k * 0.9, 59.6],
    [190 - k * 0.9, 61 + k * 0.8],
    [185.5 - k * 1.3, 70 + k * 0.5],
    [185 - k * 1.4, 80],
    [184.5 - k * 1.5, 90],
    [186 - k * 1.2, 99 + k],
    [188.5 - k * 0.6, 104.5 + k * 0.7],
  ];
  return base.map(
    ([x, y], i) => [i > 1 && i < 6 ? x + Math.sin(i * 1.9 + k) * 1.5 : x, y] as const,
  );
});

// ── Left-handed hatching ("\"), on the shadow side. ──
function lerpX(table: readonly Pt[], y: number) {
  for (let i = 0; i < table.length - 1; i++) {
    const [ya, xa] = table[i]!;
    const [yb, xb] = table[i + 1]!;
    if (y >= ya && y <= yb) return xa + ((xb - xa) * (y - ya)) / (yb - ya);
  }
  return table[table.length - 1]![1];
}
function hatch(from: number, to: number, step: number, xAt: (y: number) => number, len: number) {
  let d = "";
  for (let y = from; y <= to; y += step) {
    const x = xAt(y);
    d += `M${r1(x - len)} ${r1(y - len * 0.6)}L${r1(x)} ${r1(y + len * 0.2)}`;
  }
  return d;
}
// [y, x] samples of the right flank and right leg's outer contour.
const FLANK_R: Pt[] = [
  [123, 220],
  [140, 218.5],
  [158, 215.5],
  [168, 214.5],
  [182, 216],
  [197, 221.5],
];
const LEG_R: Pt[] = [
  [198, 224],
  [222, 224],
  [248, 220.6],
  [268, 217],
  [288, 218.2],
  [308, 214.6],
  [326, 211.8],
];
const HATCHING = [
  hatch(128, 192, 4.5, (y) => lerpX(FLANK_R, y) - 2, 5),
  hatch(71, 90, 3, () => 209.5, 3.5),
  hatch(97, 104, 3, () => 206.5, 3),
  hatch(214, 322, 5, (y) => lerpX(LEG_R, y) - 1.8, 4.5),
  hatch(124, 133, 3, () => 220, 3),
].join("");

// ── Mirror-script rows above and below, as on Leonardo's sheet. Deterministic. ──
function script(rows: readonly (readonly [y: number, x0: number, x1: number])[], seed: number) {
  let s = seed;
  const rand = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  return rows.map(([y, x0, x1]) => {
    let d = "";
    let x = x0;
    while (x < x1) {
      const len = Math.min(x1 - x, 8 + rand() * 20);
      const pts: Pt[] = [];
      for (let i = 0, px = x; px <= x + len; i++, px += 1.8) {
        const tall = rand() < 0.1 ? -3.2 : 0;
        pts.push([px, y + (i % 2 ? -1.3 : 1.1) + tall]);
      }
      if (pts.length > 1) d += poly(pts);
      x += len + 4 + rand() * 4;
    }
    return d;
  });
}
const SCRIPT_TOP = script(
  [
    [-46, 64, 348],
    [-36, 44, 356],
    [-26, 44, 296],
  ],
  11,
);
const SCRIPT_BOTTOM = script(
  [
    [364, 44, 356],
    [374, 44, 236],
  ],
  29,
);

// The base of the square in eight parts, and a scale bar beneath it.
const BASE_TICKS = Array.from(
  { length: 9 },
  (_, i) => `M${SQ.x0 + i * 35} 340L${SQ.x0 + i * 35} 347`,
).join("");

function t(delay: number, duration: number): CSSProperties {
  return { "--d": `${delay}ms`, "--t": `${duration}ms` } as CSSProperties;
}

type Stroke = { d: string; w: number; delay: number; dur: number; cls?: string };

const STROKES: Stroke[] = [
  // Frame: square gone over twice, then the circle.
  { d: `M60 340L60 60L340 60L340 340Z`, w: 1.2, delay: 0, dur: 1400 },
  {
    d: `M61.4 338.6L59.2 61.4L338.6 59.2L340.8 339Z`,
    w: 0.6,
    delay: 250,
    dur: 1400,
    cls: "mk-faint",
  },
  {
    d: `M${C[0]} ${C[1] + R}A${R} ${R} 0 0 1 ${C[0]} ${C[1] - R}A${R} ${R} 0 0 1 ${C[0]} ${C[1] + R}`,
    w: 1.2,
    delay: 700,
    dur: 1700,
  },
  {
    d: `M${C[0] + 0.8} ${C[1] + R + 0.4}A${R + 1} ${R + 1} 0 0 1 ${C[0] + 0.8} ${C[1] - R - 1.6}A${R + 1} ${R + 1} 0 0 1 ${C[0] + 0.8} ${C[1] + R + 0.4}`,
    w: 0.6,
    delay: 950,
    dur: 1700,
    cls: "mk-faint",
  },
  { d: BASE_TICKS, w: 0.7, delay: 2000, dur: 500, cls: "mk-faint" },
  // Head and hair.
  { d: FACE, w: 1, delay: 2100, dur: 700 },
  ...FEATURES.flatMap(both).map((l, i) => ({
    d: smooth(l),
    w: 0.75,
    delay: 2500 + i * 60,
    dur: 300,
  })),
  { d: NOSE_MOUTH, w: 0.75, delay: 2700, dur: 400 },
  ...HAIR.flatMap(both).map((l, i) => ({
    d: smooth(l),
    w: 0.7,
    delay: 2600 + i * 50,
    dur: 600,
    cls: "mk-hair",
  })),
  // Torso.
  ...TORSO.flatMap(both).map((l, i) => ({ d: smooth(l), w: 1.05, delay: 3000 + i * 80, dur: 600 })),
  // Standing, arms level: the square.
  ...POSE_A.arms.map((l, i) => ({ d: smooth(l), w: 1.05, delay: 3400 + i * 150, dur: 900 })),
  ...POSE_A.legs.map((l, i) => ({ d: smooth(l), w: 1.05, delay: 3700 + i * 90, dur: 700 })),
  // Spread, arms raised: the circle.
  ...POSE_B.arms.map((l, i) => ({ d: smooth(l), w: 0.95, delay: 4500 + i * 150, dur: 900 })),
  ...POSE_B.legs.map((l, i) => ({ d: smooth(l), w: 0.95, delay: 4800 + i * 90, dur: 700 })),
  // Anatomy and measures.
  ...[
    ...TORSO_DETAIL.flatMap(both),
    ...POSE_A.armDetail,
    ...POSE_A.legDetail,
    ...POSE_B.armDetail,
  ].map((l, i) => ({
    d: smooth(l),
    w: 0.7,
    delay: 5400 + i * 25,
    dur: 300,
  })),
  ...POSE_A.measures.map((l, i) => ({
    d: poly(l),
    w: 0.6,
    delay: 5900 + i * 40,
    dur: 200,
    cls: "mk-faint",
  })),
  { d: HATCHING, w: 0.5, delay: 6000, dur: 1200, cls: "mk-hatch" },
  // The notes.
  ...[...SCRIPT_TOP, ...SCRIPT_BOTTOM].map((d, i) => ({
    d,
    w: 0.55,
    delay: 6200 + i * 250,
    dur: 900,
    cls: "mk-script",
  })),
];

export function Vitruvian({ className }: { className?: string }) {
  return (
    <svg viewBox="24 -58 352 440" aria-hidden className={className} overflow="visible">
      <defs>
        <filter id="mk-pencil" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.9"
            numOctaves={2}
            seed={7}
            result="n"
          />
          <feDisplacementMap in="SourceGraphic" in2="n" scale={1.1} />
        </filter>
      </defs>
      <g filter="url(#mk-pencil)" className="mk-vitruvian">
        {STROKES.map((s, i) => (
          <path
            key={i}
            className={s.cls ? `mk-draw ${s.cls}` : "mk-draw"}
            pathLength={1}
            strokeWidth={s.w}
            style={t(s.delay, s.dur)}
            d={s.d}
          />
        ))}
      </g>
      {/* The core, at the navel: the circle's centre. */}
      <circle className="mk-core" style={t(7200, 900)} cx={C[0]} cy={C[1]} r={3} />
    </svg>
  );
}
