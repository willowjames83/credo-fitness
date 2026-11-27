"use client";

import { useRef, useState } from "react";
import { Activity, Download, Dumbbell, Egg, FileJson, Scale, Trash2, Upload } from "lucide-react";
import {
  Button,
  ListGroup,
  ListRow,
  SegmentedControl,
  Sheet,
  TextField,
  toast,
} from "@/components/ui";
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  ImportError,
  exportAllAsJson,
  importAll,
  wipeAll,
} from "@/data/transfer";
import { COLLECTION_NAMES, type CollectionName, type UserData } from "@/domain";
import { bodyMetricsCsv, cardioCsv, proteinCsv, workoutsCsv } from "@/domain/export/csv";
import { fileDate, saveFile } from "./file-transfer";
import { SharedLinksList } from "@/components/share";
import { SettingsScreen, SettingsSection } from "./settings-screen";

export function DataScreen() {
  return (
    <SettingsScreen
      title="Data"
      description="Everything you log is yours. Take it with you, bring it back, or erase it."
    >
      {({ data }) => <DataBody data={data} />}
    </SettingsScreen>
  );
}

/** Plain names for the collections shown in the import preview. */
const COLLECTION_LABEL: Record<CollectionName, string> = {
  profile: "Profile",
  preferences: "Settings",
  gymProfiles: "Gyms",
  programs: "Programs",
  programState: "Program progress",
  workouts: "Workouts",
  customExercises: "Custom exercises",
  exerciseSettings: "Exercise favourites and notes",
  cardioSessions: "Cardio sessions",
  mobilitySessions: "Mobility sessions",
  benchmarkResults: "Benchmark results",
  proteinEntries: "Protein entries",
  proteinPresets: "Protein presets",
  bodyMetrics: "Body metrics",
  coachMessages: "Coach messages",
};

interface Preview {
  file: File;
  exportedAt: number | null;
  counts: Array<{ name: CollectionName; count: number }>;
  total: number;
}

const BOM = "﻿";
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Light check before showing the preview; `importAll` validates every record on confirm. */
async function readPreview(file: File): Promise<Preview> {
  if (file.size > 200 * 1024 * 1024)
    throw new ImportError("This file is too large to be a Credo export.");
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    throw new ImportError("This file isn't valid JSON. Choose the .json file Credo exported.");
  }
  const env = raw as {
    format?: unknown;
    version?: unknown;
    exportedAt?: unknown;
    collections?: unknown;
  };
  if (!env || typeof env !== "object" || env.format !== EXPORT_FORMAT) {
    throw new ImportError(
      "This isn't a Credo export. Choose a file named like credo-export-2026-01-31.json.",
    );
  }
  if (env.version !== EXPORT_VERSION) {
    throw new ImportError(
      "This export comes from a newer version of Credo. Update the app and try again.",
    );
  }
  const cols = (env.collections ?? {}) as Record<string, unknown>;
  const counts = COLLECTION_NAMES.map((name) => ({
    name,
    count: Array.isArray(cols[name]) ? (cols[name] as unknown[]).length : 0,
  })).filter((c) => c.count > 0);
  return {
    file,
    exportedAt: typeof env.exportedAt === "number" ? env.exportedAt : null,
    counts,
    total: counts.reduce((a, c) => a + c.count, 0),
  };
}

function DataBody({ data }: { data: UserData }) {
  const units = {
    mass: data.profile?.units.mass ?? "lb",
    distance: data.profile?.units.distance ?? "mi",
  } as const;
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [wipeOpen, setWipeOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const setCount = data.workouts.reduce(
    (a, w) => a + w.exercises.reduce((b, e) => b + e.sets.length, 0),
    0,
  );

  async function exportJson() {
    setBusy("json");
    try {
      const json = await exportAllAsJson();
      const result = await saveFile(`credo-export-${fileDate()}.json`, json, "application/json");
      if (result !== "cancelled")
        toast({
          title: result === "shared" ? "Export ready" : "Export downloaded",
          type: "success",
        });
    } catch {
      toast({
        title: "Export failed",
        description: "Nothing was changed. Try again.",
        type: "error",
      });
    } finally {
      setBusy(null);
    }
  }

  async function exportCsv(kind: "workouts" | "cardio" | "protein" | "body") {
    const content =
      kind === "workouts"
        ? workoutsCsv(data.workouts, units, data.customExercises)
        : kind === "cardio"
          ? cardioCsv(data.cardioSessions, units)
          : kind === "protein"
            ? proteinCsv(data.proteinEntries)
            : bodyMetricsCsv(data.bodyMetrics, units);
    const name = {
      workouts: "workouts",
      cardio: "cardio",
      protein: "protein",
      body: "body-metrics",
    }[kind];
    await saveFile(`credo-${name}-${fileDate()}.csv`, BOM + content, "text/csv;charset=utf-8");
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    try {
      setPreview(await readPreview(file));
      setMode("merge");
    } catch (err) {
      setImportError(err instanceof ImportError ? err.message : "Couldn't read that file.");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function runImport() {
    if (!preview) return;
    setBusy("import");
    try {
      const result = await importAll(preview.file, mode);
      setPreview(null);
      toast({
        title: mode === "replace" ? "Data replaced" : "Import complete",
        description:
          result.total === 0
            ? "Everything in the file was already here."
            : `${plural(result.total, "record")} ${mode === "replace" ? "restored" : "added or updated"}.`,
        type: "success",
      });
    } catch (err) {
      setPreview(null);
      setImportError(
        err instanceof ImportError
          ? `${err.message} Nothing was imported.`
          : "Import failed. Nothing was imported.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function wipe() {
    setBusy("wipe");
    try {
      await wipeAll();
      // A full load, not a client navigation: nothing from before (kept-alive screens, an open
      // sheet's scroll lock, cached plan status) survives the wipe, and onboarding starts clean.
      window.location.replace("/app/onboarding");
    } catch {
      toast({ title: "Couldn't delete your data", description: "Try again.", type: "error" });
      setBusy(null);
    }
  }

  return (
    <>
      <SettingsSection
        title="Export"
        note="The JSON file holds everything and can be imported back into Credo on any device. CSV files open in any spreadsheet, in your units."
      >
        <Button
          variant="primary"
          size="lg"
          block
          leadingIcon={<FileJson />}
          loading={busy === "json"}
          onClick={() => void exportJson()}
        >
          Export everything (JSON)
        </Button>
        <ListGroup className="mt-3">
          <ListRow
            onClick={() => void exportCsv("workouts")}
            leading={<Dumbbell />}
            title="Workouts CSV"
            description={`One row per set · ${plural(setCount, "set")}`}
            trailing={<Download aria-hidden className="size-[18px]" />}
          />
          <ListRow
            onClick={() => void exportCsv("cardio")}
            leading={<Activity />}
            title="Cardio CSV"
            description={plural(data.cardioSessions.length, "session")}
            trailing={<Download aria-hidden className="size-[18px]" />}
          />
          <ListRow
            onClick={() => void exportCsv("protein")}
            leading={<Egg />}
            title="Protein CSV"
            description={plural(data.proteinEntries.length, "entry", "entries")}
            trailing={<Download aria-hidden className="size-[18px]" />}
          />
          <ListRow
            onClick={() => void exportCsv("body")}
            leading={<Scale />}
            title="Body metrics CSV"
            description={plural(data.bodyMetrics.length, "measurement")}
            trailing={<Download aria-hidden className="size-[18px]" />}
          />
        </ListGroup>
      </SettingsSection>

      <SettingsSection
        title="Import"
        note="Bring back a Credo export. You'll see what's in it before anything changes."
      >
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          aria-label="Credo export file"
          data-testid="import-file"
          onChange={(e) => void chooseFile(e.target.files?.[0])}
        />
        <Button
          variant="secondary"
          size="lg"
          block
          leadingIcon={<Upload />}
          onClick={() => inputRef.current?.click()}
        >
          Import a Credo export
        </Button>
        {importError ? (
          <p
            role="alert"
            className="mt-3 rounded-control bg-danger-tint px-4 py-3 text-15 text-danger-ink"
          >
            {importError}
          </p>
        ) : null}
      </SettingsSection>

      <SettingsSection
        title="Shared links"
        note="Public links to workouts and programs you shared. Revoke one and it stops working for everyone."
      >
        <SharedLinksList />
      </SettingsSection>

      <SettingsSection
        title="Delete"
        note="Erases everything stored in this browser. If you're signed in, your account's server copy is managed under Account and sync."
      >
        <ListGroup>
          <ListRow
            onClick={() => {
              setConfirmText("");
              setWipeOpen(true);
            }}
            leading={<Trash2 className="text-danger-ink" />}
            title="Delete all data on this device"
            destructive
            chevron={false}
          />
        </ListGroup>
      </SettingsSection>

      <Sheet
        open={preview !== null}
        onOpenChange={(o) => !o && busy !== "import" && setPreview(null)}
        title="Import this file?"
        description={
          preview
            ? `${preview.file.name}${preview.exportedAt ? ` · exported ${dateTime.format(preview.exportedAt)}` : ""}`
            : undefined
        }
        dismissible={busy !== "import"}
        footer={
          <Button
            variant={mode === "replace" ? "danger" : "ember"}
            size="lg"
            block
            loading={busy === "import"}
            disabled={!preview || preview.total === 0}
            onClick={() => void runImport()}
          >
            {mode === "replace" ? "Replace my data" : "Import"}
          </Button>
        }
      >
        {preview ? (
          <div className="flex flex-col gap-5">
            {preview.total === 0 ? (
              <p className="text-15 text-text-2">
                This export is empty. There is nothing to import.
              </p>
            ) : (
              <ul
                className="overflow-hidden rounded-card border border-border"
                aria-label="Contents"
              >
                {preview.counts.map((c) => (
                  <li
                    key={c.name}
                    className="flex items-center justify-between border-t border-border px-4 py-2.5 first:border-t-0"
                  >
                    <span className="text-15 text-text">{COLLECTION_LABEL[c.name]}</span>
                    <span className="font-mono text-15 text-text-2 tabular-nums">{c.count}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-2">
              <SegmentedControl<"merge" | "replace">
                label="Import mode"
                value={mode}
                onValueChange={setMode}
                options={[
                  { value: "merge", label: "Merge" },
                  { value: "replace", label: "Replace" },
                ]}
              />
              <p className="text-13 text-text-2">
                {mode === "merge"
                  ? "Keeps what's on this device and adds anything new. Where both have the same record, the newer one wins."
                  : "Deletes everything on this device first, then restores the file exactly. This can't be undone."}
              </p>
            </div>
          </div>
        ) : null}
      </Sheet>

      <Sheet
        open={wipeOpen}
        onOpenChange={(o) => busy !== "wipe" && setWipeOpen(o)}
        title="Delete all data?"
        description="Every workout, cardio session, protein entry, measurement and setting on this device is erased, and Credo starts over from the welcome screen."
        dismissible={busy !== "wipe"}
        footer={
          <Button
            variant="danger"
            size="lg"
            block
            loading={busy === "wipe"}
            disabled={confirmText.trim().toUpperCase() !== "DELETE"}
            onClick={() => void wipe()}
          >
            Delete everything
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-15 text-text-2">
            Export first if you might want it back. A signed-in account&apos;s server copy is not
            touched here; manage it under Account and sync.
          </p>
          <TextField
            label="Type DELETE to confirm"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      </Sheet>
    </>
  );
}
