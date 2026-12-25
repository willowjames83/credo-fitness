import type { ReactNode } from "react";
import type { MuscleGroup } from "@/domain";
import { cn } from "@/lib/cn";
import { muscleLabel } from "./labels";

type Shape = { d?: string; ellipse?: [cx: number, cy: number, rx: number, ry: number, rot?: number]; rect?: [x: number, y: number, w: number, h: number, r: number] };

/** Mirror a shape across the figure's centre line (x = 50). */
function mirror(s: Shape): Shape {
  if (s.ellipse) {
    const [cx, cy, rx, ry, rot = 0] = s.ellipse;
    return { ellipse: [100 - cx, cy, rx, ry, -rot] };
  }
  if (s.d) return { d: s.d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x, y) => `${100 - Number(x)},${y}`) };
  return s;
}
const pair = (s: Shape): Shape[] => [s, mirror(s)];

/** Muscles on the front and back figures (viewBox 0 0 100 228 each). Every one of the 12 groups is drawn. */
const FRONT: Partial<Record<MuscleGroup, Shape[]>> = {
  shoulders: pair({ ellipse: [31.5, 47, 7.5, 6.5, -25] }),
  chest: pair({ d: "M49,43 C44,42 38,43 36.5,48 C35.5,54 38,60 44,61 C47,61.5 49,60 49,57 Z" }),
  biceps: pair({ ellipse: [26, 65, 4.6, 10, 10] }),
  forearms: pair({ ellipse: [21.5, 90, 4, 11.5, 12] }),
  core: [{ rect: [41.5, 64, 17, 33, 6] }, ...pair({ d: "M39.5,66 C37.5,74 37.5,86 40,96 L40.5,66 Z" })],
  quads: pair({ d: "M48,112 C42,112 37.5,118 37,132 C36.5,146 39,156 42.5,158 C46,158 48.5,150 49,138 Z" }),
  calves: pair({ ellipse: [42.5, 178, 4, 12, 3] }),
  traps: pair({ d: "M44,37 C41,38.5 39,40.5 37.5,42.5 L45,41.5 Z" }),
};

const BACK: Partial<Record<MuscleGroup, Shape[]>> = {
  traps: [{ d: "M50,31 C46,35 41,38.5 37,42 C42,44 46,47 47,54 L50,60 L53,54 C54,47 58,44 63,42 C59,38.5 54,35 50,31 Z" }],
  shoulders: pair({ ellipse: [31.5, 47, 7.5, 6.5, -25] }),
  back: pair({ d: "M47,56 L37.5,48 C35.5,56 36.5,68 41,82 C44,86 47,86 49,84 L49,60 Z" }),
  triceps: pair({ ellipse: [26, 64, 4.6, 10.5, 10] }),
  forearms: pair({ ellipse: [21.5, 90, 4, 11.5, 12] }),
  core: [{ rect: [43, 86, 14, 12, 4] }],
  glutes: pair({ d: "M49.5,99 C44,98 38,101 37,108 C36.5,115 41,119 46,118 C48.5,117.5 49.5,115 49.5,112 Z" }),
  hamstrings: pair({ d: "M48,121 C43,121 38.5,126 38,138 C37.8,148 40,156 43,157 C46.5,157 48.5,150 49,138 Z" }),
  calves: pair({ ellipse: [42.5, 176, 4.8, 13, 3] }),
};

function ShapeEl({ s, className, children }: { s: Shape; className?: string; children?: ReactNode }) {
  if (s.ellipse) {
    const [cx, cy, rx, ry, rot = 0] = s.ellipse;
    return (
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} transform={rot ? `rotate(${rot} ${cx} ${cy})` : undefined} className={className}>
        {children}
      </ellipse>
    );
  }
  if (s.rect) {
    const [x, y, w, h, r] = s.rect;
    return (
      <rect x={x} y={y} width={w} height={h} rx={r} className={className}>
        {children}
      </rect>
    );
  }
  return (
    <path d={s.d} className={className}>
      {children}
    </path>
  );
}

/** The neutral silhouette both figures share. */
function Silhouette({ className = "fill-surface-2 stroke-border" }: { className?: string }) {
  return (
    <g className={className} strokeWidth={0.8}>
      <circle cx={50} cy={16} r={10} />
      <rect x={45.5} y={24} width={9} height={10} rx={3} />
      <path d="M36,38 C42,33 58,33 64,38 C66,52 64,70 61,100 L39,100 C36,70 34,52 36,38 Z" />
      <path d="M38,98 L62,98 C64,106 63,114 60,118 L40,118 C37,114 36,106 38,98 Z" />
      {[0, 1].map((side) => (
        <g key={side} transform={side ? "translate(100 0) scale(-1 1)" : undefined}>
          <path d="M33,40 C27,42 24,48 23,56 L18,98 C17.5,102 21,104 23,101 L30,62 L35,52 Z" />
          <ellipse cx={19.5} cy={106} rx={3.6} ry={5} />
          <path d="M40,114 L49.5,114 L48.5,160 C48,166 47.5,172 47,192 C46.8,200 46,206 45,212 L40,212 C39,200 38,190 38,178 C37.5,166 38,160 37.5,150 C36.5,136 36.5,124 40,114 Z" />
          <path d="M39.5,211 L46,211 C47.5,216 47,220 44,221 L38,221 C36,220 37,214 39.5,211 Z" />
        </g>
      ))}
    </g>
  );
}

function Figure({ shapes, primary, secondary, label }: { shapes: Partial<Record<MuscleGroup, Shape[]>>; primary: Set<MuscleGroup>; secondary: Set<MuscleGroup>; label: string }) {
  return (
    <figure className="flex flex-1 flex-col items-center gap-2">
      <svg viewBox="0 0 100 228" className="h-auto w-full max-w-[150px]" aria-hidden>
        <Silhouette />
        {(Object.entries(shapes) as Array<[MuscleGroup, Shape[]]>).map(([m, list]) => {
          const tone = primary.has(m) ? "fill-ember" : secondary.has(m) ? "fill-[color-mix(in_srgb,var(--ember)_32%,var(--surface-2))]" : "fill-[color-mix(in_srgb,var(--text-3)_16%,var(--surface-2))]";
          return (
            <g key={m} data-muscle={m} className={cn(tone, "transition-[fill] duration-200")}>
              {list.map((s, i) => (
                <ShapeEl key={i} s={s}>
                  <title>{muscleLabel(m)}</title>
                </ShapeEl>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="label-caps text-text-3">{label}</figcaption>
    </figure>
  );
}

/**
 * Front and back body map: primary muscles in ember, secondary in a muted ember tint, the rest
 * in neutral. All twelve muscle groups are addressable (`data-muscle`).
 */
export function BodyMap({ primary, secondary, className }: { primary: readonly MuscleGroup[]; secondary: readonly MuscleGroup[]; className?: string }) {
  const p = new Set(primary);
  const s = new Set(secondary.filter((m) => !p.has(m)));
  const description = `Works ${primary.map(muscleLabel).join(", ") || "no listed muscles"}${s.size ? `; also ${[...s].map(muscleLabel).join(", ")}` : ""}.`;
  return (
    <div role="img" aria-label={description} className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-start justify-center gap-4">
        <Figure shapes={FRONT} primary={p} secondary={s} label="Front" />
        <Figure shapes={BACK} primary={p} secondary={s} label="Back" />
      </div>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-13 text-text-2" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-ember" /> Primary
        </li>
        {s.size ? (
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[color-mix(in_srgb,var(--ember)_32%,var(--surface-2))]" /> Secondary
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Square crops of the figures (viewBox units): upper body and legs. */
const UPPER = "4 22 92 92";
const LOWER = "4 104 92 92";
const TILE: Record<MuscleGroup, { side: "front" | "back"; box: string }> = {
  chest: { side: "front", box: UPPER },
  shoulders: { side: "front", box: UPPER },
  biceps: { side: "front", box: UPPER },
  forearms: { side: "front", box: UPPER },
  core: { side: "front", box: "4 34 92 92" },
  back: { side: "back", box: UPPER },
  traps: { side: "back", box: UPPER },
  triceps: { side: "back", box: UPPER },
  quads: { side: "front", box: LOWER },
  glutes: { side: "back", box: "4 76 92 92" },
  hamstrings: { side: "back", box: LOWER },
  calves: { side: "back", box: "4 134 92 92" },
};

/** The part of the body an exercise trains, as a small square: stands in where there is no photo. Decorative. */
export function MuscleTile({ primary, className }: { primary: readonly MuscleGroup[]; className?: string }) {
  const lead = primary[0];
  const { side, box } = lead ? TILE[lead] : { side: "front" as const, box: UPPER };
  const shapes = side === "front" ? FRONT : BACK;
  return (
    <svg viewBox={box} aria-hidden className={className}>
      <Silhouette className="fill-[color-mix(in_srgb,var(--text-3)_30%,var(--surface-2))]" />
      {primary.map((m) => shapes[m]?.map((s, i) => <ShapeEl key={`${m}-${i}`} s={s} className="fill-ember" />))}
    </svg>
  );
}
