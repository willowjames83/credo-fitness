"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";

export interface FavoriteButtonProps {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
  /** What is being favourited, for the accessible name: "Favourite Bench press". */
  itemName: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}

/**
 * Heart toggle (44 px target). Outline when off, filled ember when on, with a small spring "pop"
 * on toggle (skipped under reduced motion). Uses `aria-pressed`.
 */
export function FavoriteButton({
  pressed,
  onPressedChange,
  itemName,
  size = "md",
  disabled,
  className,
}: FavoriteButtonProps) {
  const reduced = useReducedMotion();
  const [pops, setPops] = useState(0);

  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={`Favourite ${itemName}`}
      title={pressed ? "Remove from favourites" : "Add to favourites"}
      disabled={disabled}
      onClick={() => {
        if (!pressed) setPops((n) => n + 1);
        onPressedChange(!pressed);
      }}
      className={cn(
        "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full transition-colors duration-150 hover:bg-surface-2 disabled:opacity-40",
        pressed ? "text-ember" : "text-text-2",
        className,
      )}
    >
      <motion.span
        key={pops}
        className="flex"
        initial={reduced || pops === 0 ? false : { scale: 0.6 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 520, damping: 13, mass: 0.6 }}
      >
        <Heart
          aria-hidden
          className={size === "sm" ? "size-5" : "size-[22px]"}
          strokeWidth={pressed ? 0 : 1.9}
          fill={pressed ? "currentColor" : "none"}
        />
      </motion.span>
    </button>
  );
}
