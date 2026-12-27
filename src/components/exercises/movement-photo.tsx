import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import type { ExerciseDefinition } from "@/domain";
import { cn } from "@/lib/cn";
import { exercisePhoto, type MovementPhoto as Photo } from "@/lib/movement-photos";
import { MuscleTile } from "./body-map";

/*
 * `unoptimized` on purpose: the files are already sized, and only their /_next/static URLs are
 * kept by the service worker for offline use (/_next/image URLs are not).
 */

/** Square picture of an exercise for list rows: its photo, else the muscles it trains. Decorative (the name is beside it). */
export function ExerciseThumb({ exercise, className }: { exercise: ExerciseDefinition | undefined; className?: string }) {
  const photo = exercise ? exercisePhoto(exercise.id) : null;
  return (
    <span aria-hidden className={cn("block size-12 shrink-0 overflow-hidden rounded-control bg-surface-2", className)}>
      {photo ? (
        <Image src={photo.thumb} alt="" width={144} height={144} unoptimized className="size-full object-cover" />
      ) : (
        <MuscleTile primary={exercise?.primaryMuscles ?? []} className="size-full" />
      )}
    </span>
  );
}

/** A movement photo cropped to its box. Size and shape come from `className`. */
export function MovementPhoto({ photo, eager, className }: { photo: Photo; eager?: boolean; className?: string }) {
  return (
    <Image
      src={photo.src}
      alt={photo.alt}
      width={900}
      height={1125}
      unoptimized
      loading={eager ? "eager" : "lazy"}
      style={{ objectPosition: `50% ${photo.focusY}%` }}
      className={cn("object-cover", className)}
    />
  );
}

/**
 * A photo with content over it. The area uses the dark theme's tokens in both themes, so the usual
 * `text-text`, `text-text-2`, links and badges read correctly on it.
 *
 * - `cover`: the photo fills the area (give it a height); content sits on its shaded lower edge.
 * - `side`: the photo fades in on the right behind content that sets the height. Keep text that is
 *   not on the last line within the left 60%. `mirror` turns the photo round when the person would
 *   otherwise sit under the text.
 *
 * `link` (cover only) makes the whole photo open something and names it in the corner; buttons and
 * links in the content stay tappable.
 */
export function PhotoHeader({
  photo,
  variant = "cover",
  mirror,
  link,
  className,
  children,
}: {
  photo: Photo;
  variant?: "cover" | "side";
  mirror?: boolean;
  link?: { href: string; label: string };
  className?: string;
  children: ReactNode;
}) {
  if (variant === "side") {
    return (
      <div data-theme="dark" className={cn("relative isolate overflow-hidden bg-bg text-text", className)}>
        <div className="absolute inset-y-0 right-0 -z-10 w-3/5">
          <MovementPhoto photo={photo} eager className={cn("size-full", mirror && "-scale-x-100")} />
          <div className="absolute -inset-x-px inset-y-0 bg-linear-to-r from-bg via-bg/80 via-33% to-transparent to-55%" />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-bg via-bg/80 via-60% to-transparent" />
        </div>
        {children}
      </div>
    );
  }
  return (
    <div data-theme="dark" className={cn("relative isolate flex flex-col justify-end overflow-hidden bg-bg text-text", className)}>
      <MovementPhoto photo={photo} eager className="absolute inset-0 -z-10 size-full" />
      {link ? (
        <Link
          href={link.href}
          className="absolute top-3 right-3 flex items-center gap-1 rounded-full bg-bg/60 py-1.5 pr-2 pl-3 text-13 font-medium text-text after:absolute after:-top-3 after:-right-3 after:h-[100vh] after:w-[100vw]"
        >
          {link.label}
          <ChevronRight aria-hidden className="size-3.5" />
        </Link>
      ) : null}
      <div
        className={cn(
          "bg-linear-to-t from-bg/95 via-bg/80 via-70% to-transparent px-5 pt-14 pb-4",
          link && "pointer-events-none relative [&_a]:pointer-events-auto [&_button]:pointer-events-auto",
        )}
      >
        {children}
      </div>
    </div>
  );
}
