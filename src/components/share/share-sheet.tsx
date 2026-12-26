"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Link2, Share } from "lucide-react";
import { UpgradePrompt, useCan } from "@/components/billing";
import { useTheme } from "@/components/providers/theme-provider";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { useUserData } from "@/data/hooks";
import {
  getExercise,
  type CredoScores,
  type PersonalRecord,
  type Program,
  type Workout,
} from "@/domain";
import { programShareSnapshot, workoutShareSnapshot, type ShareSnapshot } from "@/domain/coach";
import { cn } from "@/lib/cn";
import { workoutPhoto, type MovementPhoto } from "@/lib/movement-photos";
import { createShareLink } from "./api";
import {
  CARD_DIMENSIONS,
  prCardModel,
  scoreCardModel,
  workoutCardModel,
  type CardModel,
  type CardSize,
  type CardVariant,
} from "./card-model";
import { canvasToPng, cardFileName, renderCard } from "./render";

interface CommonProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Share anything worth posting. Mount it from any screen and control `open`:
 *
 *   <ShareSheet kind="pr" record={pr} open={open} onOpenChange={setOpen} />
 *   <ShareSheet kind="workout" workout={workout} open={open} onOpenChange={setOpen} />
 *   <ShareSheet kind="score" scores={scores} delta={wow.credo} open={open} onOpenChange={setOpen} />
 *   <ShareSheet kind="program" program={program} open={open} onOpenChange={setOpen} />
 *
 * PR, workout and score render a 1080 px card (square or story, Paper or Ink) that can be shared
 * through the system share sheet or downloaded. Workouts and programs can also get a public link
 * (`/s/[code]`, needs an account): a self-contained copy, revocable from `SharedLinksList`.
 */
export type ShareSheetProps = CommonProps &
  (
    | { kind: "pr"; record: PersonalRecord }
    | { kind: "workout"; workout: Workout }
    | { kind: "score"; scores: CredoScores; delta?: number | null }
    | { kind: "program"; program: Program }
  );

export function ShareSheet(props: ShareSheetProps) {
  const title =
    props.kind === "pr"
      ? "Share your PR"
      : props.kind === "workout"
        ? "Share this workout"
        : props.kind === "score"
          ? "Share your score"
          : "Share this program";
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange} title={title}>
      {props.open ? <ShareContent {...props} /> : null}
    </Sheet>
  );
}

/** Builds the card model and link snapshot (only while the sheet is open). */
function ShareContent(props: ShareSheetProps) {
  const { data } = useUserData();
  const units = data.profile?.units;
  const mass = units?.mass ?? "lb";
  const distance = units?.distance ?? "mi";
  const source =
    props.kind === "pr"
      ? props.record
      : props.kind === "workout"
        ? props.workout
        : props.kind === "score"
          ? props.scores
          : props.program;
  const delta = props.kind === "score" ? (props.delta ?? null) : null;
  const kind = props.kind;

  const snapshot: ShareSnapshot | null = useMemo(() => {
    if (kind === "workout") return workoutShareSnapshot(source as Workout, data);
    if (kind === "program") return programShareSnapshot(source as Program, { mass, distance });
    return null;
  }, [kind, source, data, mass, distance]);

  const model: CardModel | null = useMemo(() => {
    if (kind === "pr") {
      const record = source as PersonalRecord;
      return prCardModel(record, {
        exerciseName:
          getExercise(record.exerciseId, data.customExercises)?.name ?? "Personal record",
        unit: mass,
      });
    }
    if (kind === "workout") return snapshot?.kind === "workout" ? workoutCardModel(snapshot) : null;
    if (kind === "score") return scoreCardModel(source as CredoScores, { delta });
    return null;
  }, [kind, source, snapshot, mass, delta, data.customExercises]);

  const photo = kind === "workout" ? workoutPhoto(source as Workout, data.customExercises) : null;

  return <ShareBody model={model} snapshot={snapshot} photo={photo} />;
}

function ShareBody({
  model,
  snapshot,
  photo,
}: {
  model: CardModel | null;
  snapshot: ShareSnapshot | null;
  /** The lift the workout was led by; adds the Photo card and starts on it. */
  photo: MovementPhoto | null;
}) {
  const { resolved } = useTheme();
  const [variant, setVariant] = useState<CardVariant>(photo ? "photo" : resolved === "dark" ? "ink" : "paper");
  const [size, setSize] = useState<CardSize>("square");
  const [rendering, setRendering] = useState(true);
  const [busy, setBusy] = useState<"share" | "download" | "link" | null>(null);
  const [link, setLink] = useState<string | null>(null);
  // Public links are Pro. The server is the authority (402); `useCan` hides the action up front.
  const [linkLocked, setLinkLocked] = useState(false);
  const canLink = useCan("share_links") && !linkLocked;
  const linkable = snapshot && canLink ? snapshot : null;
  const canvas = useRef<HTMLCanvasElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!model || !canvas.current) return;
    let live = true;
    void renderCard(model, { variant, size, photo, canvas: canvas.current, isCurrent: () => live })
      .catch(() => toast({ title: "Couldn't draw the card", type: "error" }))
      .finally(() => live && setRendering(false));
    return () => {
      live = false;
    };
  }, [model, variant, size, photo]);

  async function pngFile(): Promise<File | null> {
    if (!model || !canvas.current) return null;
    await renderCard(model, { variant, size, photo, canvas: canvas.current });
    const blob = await canvasToPng(canvas.current);
    return new File([blob], cardFileName(model, size), { type: "image/png" });
  }

  async function ensureLink(): Promise<string | null> {
    if (link) return link;
    if (!snapshot) return null;
    const result = await createShareLink(snapshot);
    if (!result.ok && result.code === "payment_required") {
      setLinkLocked(true);
      return null;
    }
    if (!result.ok) {
      toast({
        title: result.message,
        type: "error",
        ...(result.code === "unauthorized"
          ? { action: { label: "Sign in", onClick: () => router.push("/login") } }
          : {}),
      });
      return null;
    }
    setLink(result.url);
    return result.url;
  }

  async function share() {
    setBusy("share");
    try {
      const file = await pngFile();
      if (
        file &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({ files: [file], title: "Credo" });
      } else if (!file && linkable) {
        const url = await ensureLink();
        if (url && typeof navigator.share === "function")
          await navigator.share({ url, title: "Credo" });
        else if (url) await copyText(url);
      } else if (file) {
        download(file);
      }
    } catch (error) {
      if ((error as DOMException)?.name !== "AbortError")
        toast({ title: "Couldn't share", type: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function onDownload() {
    setBusy("download");
    try {
      const file = await pngFile();
      if (file) download(file);
    } finally {
      setBusy(null);
    }
  }

  async function onCopyLink() {
    setBusy("link");
    try {
      const url = await ensureLink();
      if (url) await copyText(url);
    } finally {
      setBusy(null);
    }
  }

  const { width, height } = CARD_DIMENSIONS[size];

  return (
    <div className="flex flex-col gap-5 pt-1">
      {model ? (
        <>
          <div className="flex justify-center rounded-card bg-surface-2 p-4">
            <canvas
              ref={canvas}
              width={width}
              height={height}
              data-card-kind={model.kind}
              aria-label="Card preview"
              role="img"
              className={cn(
                "h-auto max-h-[44dvh] w-auto max-w-full rounded-[10px] shadow-float transition-opacity duration-200",
                rendering && "opacity-0",
              )}
              style={{ aspectRatio: `${width} / ${height}` }}
            />
          </div>
          <div className={cn("grid gap-3", photo ? "grid-cols-1 min-[480px]:grid-cols-2" : "grid-cols-2")}>
            <SegmentedControl
              label="Card style"
              size="sm"
              value={variant}
              onValueChange={setVariant}
              options={[
                ...(photo ? [{ value: "photo" as const, label: "Photo" }] : []),
                { value: "paper", label: "Paper" },
                { value: "ink", label: "Ink" },
              ]}
            />
            <SegmentedControl
              label="Card size"
              size="sm"
              value={size}
              onValueChange={setSize}
              options={[
                { value: "square", label: "Square" },
                { value: "story", label: "Story" },
              ]}
            />
          </div>
        </>
      ) : snapshot?.kind === "program" ? (
        <div className="rounded-card border border-border bg-surface p-4">
          <p className="label-caps text-text-3">{snapshot.days.length} days a week</p>
          <p className="mt-1.5 font-display display-tight text-30 text-text">{snapshot.name}</p>
          {snapshot.summary ? (
            <p className="mt-1.5 text-15 text-text-2">{snapshot.summary}</p>
          ) : null}
          <p className="mt-3 text-13 text-text-3">
            Anyone with the link can see this program and copy it into their Credo. Your logged
            history stays private.
          </p>
        </div>
      ) : null}

      {snapshot && !canLink ? (
        <UpgradePrompt
          feature="share_links"
          variant="inline"
          description={
            snapshot.kind === "program"
              ? "Public links to your programs are part of Pro."
              : "Public links are part of Pro. The card above is yours to share."
          }
        />
      ) : null}

      {link ? (
        <p
          className="truncate rounded-control bg-surface-2 px-3.5 py-2.5 font-mono text-13 text-text-2"
          aria-label="Share link"
        >
          {link}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        {model || linkable ? (
          <Button
            variant="ember"
            size="lg"
            block
            leadingIcon={<Share aria-hidden />}
            loading={busy === "share"}
            disabled={busy !== null}
            onClick={() => void share()}
          >
            {model ? "Share" : "Share link"}
          </Button>
        ) : null}
        <div className={cn("grid gap-2", model && linkable ? "grid-cols-2" : "grid-cols-1")}>
          {model ? (
            <Button
              variant="secondary"
              size="lg"
              block
              leadingIcon={<Download aria-hidden />}
              loading={busy === "download"}
              disabled={busy !== null}
              onClick={() => void onDownload()}
            >
              Download
            </Button>
          ) : null}
          {linkable ? (
            <Button
              variant="secondary"
              size="lg"
              block
              leadingIcon={<Link2 aria-hidden />}
              loading={busy === "link"}
              disabled={busy !== null}
              onClick={() => void onCopyLink()}
            >
              Copy link
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast({ title: "Link copied", type: "success", timeout: 2200 });
  } catch {
    toast({ title: "Link ready", description: text, type: "info" });
  }
}
