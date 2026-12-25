"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { Spinner } from "@/components/ui/spinner";
import type { ExerciseDefinition } from "@/domain";
import { DEMO_DATA, exerciseDemo, type ExerciseDemo as Demo } from "@/lib/exercise-demos";
import { exercisePhoto } from "@/lib/movement-photos";
import type { ExercisePlayer } from "@/vendor/talktofit-player";
import { MovementPhoto } from "./movement-photo";

/**
 * How the exercise looks: its photo, and a 3D demo that opens in the same place. Renders nothing
 * for an exercise with neither. The player and its files load only when the demo is opened.
 */
export function ExerciseDemo({ exercise }: { exercise: ExerciseDefinition }) {
  const [open, setOpen] = useState(false);
  const photo = exercisePhoto(exercise.id);
  const demo = exerciseDemo(exercise.id);

  if (open && demo) return <DemoPlayer name={exercise.name} demo={demo} />;
  const watch = demo ? (
    <Button variant="secondary" leadingIcon={<Play />} onClick={() => setOpen(true)}>
      Watch demo
    </Button>
  ) : null;
  if (!photo) return watch && <div>{watch}</div>;
  return (
    <div className="relative">
      <MovementPhoto photo={photo} eager className="aspect-square w-full rounded-card" />
      {watch && <div className="absolute bottom-3 left-3">{watch}</div>}
    </div>
  );
}

function DemoPlayer({ name, demo }: { name: string; demo: Demo }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<ExercisePlayer | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [visible, setVisible] = useState(true);
  const [mistakeId, setMistakeId] = useState<string | null>(null);

  // The button that opened this is gone, so keep the keyboard's place.
  useEffect(() => canvas.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let live = true;
    let made: ExercisePlayer | null = null;
    (async () => {
      const { ExercisePlayer } = await import("@/vendor/talktofit-player");
      if (!live) return;
      made = new ExercisePlayer(el, {
        data: DEMO_DATA,
        accent: getComputedStyle(el).getPropertyValue("--ember").trim(),
      });
      made.pause();
      await made.load(demo.clip, demo.body, [...demo.shares]);
      if (!live) return;
      player.current = made;
      setStatus("ready");
    })().catch(() => {
      if (live) setStatus("failed");
    });
    return () => {
      live = false;
      player.current = null;
      made?.dispose();
    };
  }, [demo, attempt]);

  // Off screen it rests, so it does not drain the battery during a session.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) => setVisible(entry?.isIntersecting ?? true));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (status !== "ready") return;
    if (playing && visible) player.current?.play();
    else player.current?.pause();
  }, [status, playing, visible]);

  useEffect(() => {
    if (status !== "ready") return;
    const mistake = demo.mistakes.find((m) => m.id === mistakeId);
    player.current?.compare(mistake ? { id: mistake.id, region: mistake.region } : null);
  }, [status, demo, mistakeId]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-square w-full overflow-hidden rounded-card bg-surface-2">
        <canvas
          key={attempt}
          ref={canvas}
          role="img"
          tabIndex={-1}
          aria-label={`3D demo of ${name}. Drag sideways to turn it.`}
          className="size-full cursor-grab outline-none active:cursor-grabbing"
        />
        {status === "loading" ? (
          <div role="status" className="pointer-events-none absolute inset-0 grid place-items-center text-text-2">
            <Spinner size={24} label={null} />
            <span className="sr-only">Loading demo</span>
          </div>
        ) : null}
        {status === "failed" ? (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-15 text-text-2">
            The demo didn’t load. Check your connection.
            <Button
              variant="secondary"
              onClick={() => {
                setStatus("loading");
                setAttempt((n) => n + 1);
              }}
            >
              Try again
            </Button>
          </div>
        ) : null}
        {status === "ready" ? (
          <IconButton
            label={playing ? "Pause demo" : "Play demo"}
            variant="secondary"
            onClick={() => setPlaying(!playing)}
            className="absolute right-3 bottom-3"
            icon={playing ? <Pause /> : <Play />}
          />
        ) : null}
      </div>
      {status === "ready" ? (
        <ChipGroup label="Show" value={mistakeId ?? "good"} onValueChange={(v) => setMistakeId(v === "good" ? null : v)}>
          <Chip value="good">Correct form</Chip>
          {demo.mistakes.map((m) => (
            <Chip key={m.id} value={m.id}>
              {m.label}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}
    </div>
  );
}
