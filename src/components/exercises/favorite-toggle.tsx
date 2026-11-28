"use client";

import { useState } from "react";
import { FavoriteButton } from "@/components/ui/favorite-button";
import { useExerciseSetting } from "@/lib/app-hooks";
import { toast } from "@/components/ui/toast";

/**
 * The heart for one exercise: one tap, no confirmation, optimistic (the local state flips
 * immediately and the write follows).
 */
export function FavoriteToggle({
  exerciseId,
  name,
  size = "md",
  className,
}: {
  exerciseId: string;
  name: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const { favorite, toggleFavorite } = useExerciseSetting(exerciseId);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const pressed = optimistic ?? favorite;
  if (optimistic !== null && optimistic === favorite) setOptimistic(null);

  return (
    <FavoriteButton
      pressed={pressed}
      itemName={name}
      size={size}
      className={className}
      onPressedChange={(next) => {
        setOptimistic(next);
        toggleFavorite().catch(() => {
          setOptimistic(null);
          toast({ title: "Could not save the favourite", type: "error" });
        });
      }}
    />
  );
}
