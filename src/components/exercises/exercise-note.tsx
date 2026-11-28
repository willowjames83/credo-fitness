"use client";

import { useState } from "react";
import { TextArea } from "@/components/ui/text-area";
import { useExerciseSetting } from "@/lib/app-hooks";
import { useUserData } from "@/data/hooks";
import { exerciseNote } from "@/domain";

/** The user's personal note on an exercise, saved when the field loses focus. */
export function ExerciseNote({ exerciseId, label = "Your note" }: { exerciseId: string; label?: string }) {
  const { data } = useUserData();
  const stored = exerciseNote(data, exerciseId) ?? "";
  const { setNote } = useExerciseSetting(exerciseId);
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextArea
      label={label}
      rows={2}
      placeholder="Grip, seat height, how your knee felt…"
      value={draft ?? stored}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null && draft.trim() !== stored.trim()) void setNote(draft);
        setDraft(null);
      }}
      hint="Shown on this exercise in every workout."
    />
  );
}
