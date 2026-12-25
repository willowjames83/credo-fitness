"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Ban } from "lucide-react";
import type { ExerciseDefinition } from "@/domain";
import { cn } from "@/lib/cn";
import { FavoriteToggle } from "./favorite-toggle";
import { exerciseMeta } from "./labels";
import { ExerciseThumb } from "./movement-photo";

/**
 * One exercise in a list: its picture, name, primary muscle and equipment, and a heart. The row itself is a
 * link (`href`) or a button (`onSelect`); the heart is a separate target.
 */
export function ExerciseRow({
  exercise,
  href,
  onSelect,
  detail,
  avoided,
  trailing,
  selectLabel,
  windowed,
  className,
}: {
  /** Skip rendering work while off-screen (long lists). */
  windowed?: boolean;
  exercise: ExerciseDefinition;
  href?: string;
  onSelect?: () => void;
  /** Replaces the default "Muscle · Equipment" line. */
  detail?: ReactNode;
  avoided?: boolean;
  /** Extra control before the heart. */
  trailing?: ReactNode;
  /** Accessible name for the row action, e.g. "Swap to Goblet squat". */
  selectLabel?: string;
  className?: string;
}) {
  const body = (
    <>
      <ExerciseThumb exercise={exercise} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-15 font-medium text-text">{exercise.name}</span>
        <span className="flex items-center gap-1.5 truncate text-13 text-text-2">
          {avoided ? <Ban aria-label="Not recommended" className="size-3.5 shrink-0 text-text-3" /> : null}
          <span className="truncate">{detail ?? exerciseMeta(exercise)}</span>
        </span>
      </span>
    </>
  );
  const main = "flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2 pl-3 text-left";
  return (
    <div
      className={cn(
        "flex items-center gap-1 pr-1.5 transition-colors duration-100 has-[>a:active]:bg-surface-2 has-[>button:first-child:active]:bg-surface-2",
        windowed && "[content-visibility:auto] [contain-intrinsic-size:auto_64px]",
        className,
      )}
    >
      {href ? (
        <Link href={href} className={main}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onSelect} className={main} aria-label={selectLabel}>
          {body}
        </button>
      )}
      {trailing}
      <FavoriteToggle exerciseId={exercise.id} name={exercise.name} size="sm" />
    </div>
  );
}
