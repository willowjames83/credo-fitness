"use client";

import { useState } from "react";
import { Bookmark, Trash2 } from "lucide-react";
import { Button, ListGroup, SectionHeader, Sheet, Stepper, TextField } from "@/components/ui";
import type { ProteinEntry, ProteinPreset } from "@/domain";
import { createPreset, deleteEntry, updateEntry } from "./actions";
import { timeInputValue, timeLabel, timestampAt } from "./format";
import { Grams } from "./grams";

/** The selected day's entries, oldest first; tap one to edit, delete or save it as a preset. */
export function EntryList({
  entries,
  total,
  dayLabel,
  presets,
  isToday,
  hasAnyEntries,
}: {
  entries: readonly ProteinEntry[];
  total: number;
  dayLabel: string;
  presets: readonly ProteinPreset[];
  isToday: boolean;
  hasAnyEntries: boolean;
}) {
  const [editing, setEditing] = useState<ProteinEntry | null>(null);
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="entries-heading" className="mt-10">
      <SectionHeader
        title={
          <span id="entries-heading">{isToday ? "Today's entries" : `Entries · ${dayLabel}`}</span>
        }
        action={
          entries.length ? (
            <span className="text-13 text-text-2">
              <Grams value={total} unitClassName="text-[1em]" /> total
            </span>
          ) : null
        }
      />
      {entries.length === 0 ? (
        <p className="rounded-card border border-dashed border-border-strong/45 px-5 py-6 text-center text-15 text-text-2">
          {hasAnyEntries
            ? "Nothing logged on this day yet."
            : "Your entries show up here. Most people log a shake or a meal in under two seconds."}
        </p>
      ) : (
        <ListGroup>
          {entries.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setEditing(e);
                setOpen(true);
              }}
              aria-label={`${e.label ?? "Protein"}, ${Math.round(e.grams)} grams at ${timeLabel(e.loggedAt)}. Edit`}
              className="flex min-h-14 w-full items-center gap-3 px-4 text-left transition-colors duration-100 hover:bg-surface-2/60 active:bg-surface-2"
            >
              <span className="w-[4.75rem] shrink-0 font-mono text-13 text-text-3 tabular-nums">
                {timeLabel(e.loggedAt)}
              </span>
              <span className="min-w-0 flex-1 truncate text-15 font-medium text-text">
                {e.label ?? "Protein"}
              </span>
              <Grams value={e.grams} className="shrink-0 text-15 font-medium text-text" />
            </button>
          ))}
        </ListGroup>
      )}
      <EntrySheet entry={editing} open={open} onOpenChange={setOpen} presets={presets} />
    </section>
  );
}

function EntrySheet({
  entry,
  open,
  onOpenChange,
  presets,
}: {
  entry: ProteinEntry | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presets: readonly ProteinPreset[];
}) {
  // Re-key the form on each entry so it starts from that entry's values.
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Edit entry">
      {entry ? (
        <EntryForm
          key={entry.id}
          entry={entry}
          presets={presets}
          onDone={() => onOpenChange(false)}
        />
      ) : null}
    </Sheet>
  );
}

function EntryForm({
  entry,
  presets,
  onDone,
}: {
  entry: ProteinEntry;
  presets: readonly ProteinPreset[];
  onDone: () => void;
}) {
  const [grams, setGrams] = useState<number>(Math.round(entry.grams));
  const [label, setLabel] = useState(entry.label ?? "");
  const [time, setTime] = useState(timeInputValue(entry.loggedAt));
  const valid = grams > 0 && grams <= 500;
  const alreadyPreset = presets.some(
    (p) =>
      p.name.trim().toLowerCase() === (label.trim() || "protein").toLowerCase() &&
      p.grams === grams,
  );

  async function save() {
    if (!valid) return;
    const loggedAt = timestampAt(entry.day, time) ?? entry.loggedAt;
    await updateEntry(entry.id, { grams, label: label.trim() ? label.trim() : null, loggedAt });
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <Stepper
        label="Protein"
        value={grams}
        onValueChange={setGrams}
        step={5}
        min={1}
        max={500}
        unit="g"
        size="lg"
        integer
      />
      <TextField
        label="What was it?"
        placeholder="Optional, e.g. Greek yogurt"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        maxLength={60}
      />
      <TextField label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      <div className="flex flex-col gap-2 pt-1">
        <Button type="submit" variant="ember" size="lg" block disabled={!valid}>
          Save
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="secondary"
            leadingIcon={<Bookmark />}
            disabled={!valid || alreadyPreset}
            onClick={async () => {
              await createPreset(label.trim() || "Protein", grams, presets);
            }}
          >
            {alreadyPreset ? "Saved as preset" : "Save as preset"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="text-danger-ink"
            leadingIcon={<Trash2 />}
            onClick={async () => {
              onDone();
              await deleteEntry(entry);
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    </form>
  );
}
