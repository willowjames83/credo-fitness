import { cn } from "@/lib/cn";

/** A gram amount: mono tabular number, with a quieter sans "g" (mono spacing reads as a gap). */
export function Grams({
  value,
  className,
  unitClassName,
}: {
  value: number;
  className?: string;
  unitClassName?: string;
}) {
  return (
    <span className={cn("whitespace-nowrap", className)}>
      <span className="font-mono tabular-nums">{Math.round(value)}</span>
      <span className={cn("ml-0.5 font-sans text-[0.8em] text-text-2", unitClassName)}>g</span>
    </span>
  );
}
