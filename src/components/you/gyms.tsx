"use client";

import { useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Chip,
  ChipGroup,
  ConfirmDialog,
  ListGroup,
  SegmentedControl,
  Sheet,
  TextField,
  toast,
} from "@/components/ui";
import { create, remove, update, updatePreferences } from "@/data/repo";
import {
  ALL_EQUIPMENT,
  EQUIPMENT_PRESETS,
  type Equipment,
  type GymProfile,
  type UserData,
} from "@/domain";
import { EQUIPMENT_LABEL, LOCATION_LABEL } from "./labels";
import { SettingsScreen, SettingsSection } from "./settings-screen";

const PRESET_LABEL: Record<keyof typeof EQUIPMENT_PRESETS, string> = {
  full_gym: "Full gym",
  dumbbells_home: "Dumbbells at home",
  bodyweight_only: "Bodyweight only",
};

export function GymsScreen() {
  return (
    <SettingsScreen
      title="Gyms and equipment"
      description="Credo only plans exercises your active gym can do."
    >
      {({ data }) => <Gyms data={data} />}
    </SettingsScreen>
  );
}

function sameSet(a: readonly Equipment[], b: readonly Equipment[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function Gyms({ data }: { data: UserData }) {
  const gyms = [...data.gymProfiles].sort((a, b) => a.createdAt - b.createdAt);
  const activeId = gyms.some((g) => g.id === data.preferences?.activeGymProfileId)
    ? data.preferences!.activeGymProfileId!
    : (gyms[0]?.id ?? null);
  const [editing, setEditing] = useState<GymProfile | "new" | null>(null);
  const [open, setOpen] = useState(false);

  function openEditor(g: GymProfile | "new") {
    setEditing(g);
    setOpen(true);
  }

  async function makeActive(g: GymProfile) {
    await updatePreferences({ activeGymProfileId: g.id });
    toast({ title: `${g.name} is now your active gym`, type: "success" });
  }

  return (
    <>
      <SettingsSection
        title="Your gyms"
        note="Switch gyms before a workout and the next session is built from what that gym has."
      >
        {gyms.length === 0 ? (
          <p className="rounded-card border border-dashed border-border-strong/45 p-5 text-15 text-text-2">
            No gyms yet. Add the place you train and what it has.
          </p>
        ) : (
          <ListGroup>
            {gyms.map((g) => {
              const active = g.id === activeId;
              return (
                <div key={g.id} className="flex min-h-16 items-center gap-2 pr-3">
                  <button
                    type="button"
                    onClick={() => openEditor(g)}
                    className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 text-left transition-colors hover:bg-surface-2/60 active:bg-surface-2"
                  >
                    <span className="flex min-w-0 flex-1 flex-col py-3">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-15 font-medium text-text">{g.name}</span>
                        {active ? <Badge>Active</Badge> : null}
                      </span>
                      <span className="truncate text-13 text-text-2">
                        {LOCATION_LABEL[g.location]} · {equipmentSummary(g.equipment)}
                      </span>
                    </span>
                  </button>
                  {active ? (
                    <Check aria-label="Active gym" className="mx-2 size-5 shrink-0 text-text" />
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void makeActive(g)}
                      aria-label={`Make ${g.name} active`}
                    >
                      Use
                    </Button>
                  )}
                </div>
              );
            })}
          </ListGroup>
        )}
        <Button
          className="mt-3"
          variant="secondary"
          size="lg"
          block
          leadingIcon={<Plus />}
          onClick={() => openEditor("new")}
        >
          Add a gym
        </Button>
      </SettingsSection>

      <Sheet open={open} onOpenChange={setOpen} title={editing === "new" ? "New gym" : "Edit gym"}>
        {editing ? (
          <GymForm
            key={editing === "new" ? "new" : editing.id}
            gym={editing === "new" ? null : editing}
            isActive={editing !== "new" && editing.id === activeId}
            canDelete={gyms.length > 1}
            gyms={gyms}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function equipmentSummary(eq: readonly Equipment[]): string {
  for (const [key, list] of Object.entries(EQUIPMENT_PRESETS)) {
    if (sameSet(eq, list)) return PRESET_LABEL[key as keyof typeof EQUIPMENT_PRESETS];
  }
  const items = eq.filter((e) => e !== "bodyweight");
  if (items.length === 0) return "Bodyweight only";
  return items.length <= 2
    ? items.map((e) => EQUIPMENT_LABEL[e]).join(", ")
    : `${items.length} kinds of equipment`;
}

function GymForm({
  gym,
  isActive,
  canDelete,
  gyms,
  onDone,
}: {
  gym: GymProfile | null;
  isActive: boolean;
  canDelete: boolean;
  gyms: readonly GymProfile[];
  onDone: () => void;
}) {
  const [name, setName] = useState(gym?.name ?? "");
  const [location, setLocation] = useState<GymProfile["location"]>(
    gym?.location ?? "commercial_gym",
  );
  const [equipment, setEquipment] = useState<Equipment[]>(
    gym ? [...gym.equipment] : [...EQUIPMENT_PRESETS.full_gym],
  );
  const [makeActive, setMakeActive] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [touched, setTouched] = useState(false);
  const nameError =
    touched && !name.trim() ? "Give it a name, like “Home” or “Downtown gym”." : undefined;

  async function save() {
    setTouched(true);
    if (!name.trim()) return;
    const withBodyweight = equipment.includes("bodyweight")
      ? equipment
      : [...equipment, "bodyweight" as const];
    const ordered = ALL_EQUIPMENT.filter((e) => withBodyweight.includes(e));
    if (gym) {
      await update("gymProfiles", gym.id, { name: name.trim(), location, equipment: ordered });
      if (makeActive) await updatePreferences({ activeGymProfileId: gym.id });
      toast({ title: "Gym saved", type: "success" });
    } else {
      const created = await create("gymProfiles", {
        name: name.trim(),
        location,
        equipment: ordered,
      });
      if (makeActive) await updatePreferences({ activeGymProfileId: created.id });
      toast({
        title: makeActive ? `${created.name} added and active` : `${created.name} added`,
        type: "success",
      });
    }
    onDone();
  }

  async function del() {
    if (!gym) return;
    await remove("gymProfiles", gym.id);
    if (isActive) {
      const next = gyms.find((g) => g.id !== gym.id);
      if (next) await updatePreferences({ activeGymProfileId: next.id });
    }
    toast({ title: `${gym.name} deleted` });
    onDone();
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <TextField
        label="Name"
        placeholder="Home"
        value={name}
        maxLength={40}
        error={nameError}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => setTouched(true)}
      />
      <div className="flex flex-col gap-1.5">
        <span className="label-caps text-text-2">Where</span>
        <SegmentedControl<GymProfile["location"]>
          label="Where"
          value={location}
          onValueChange={setLocation}
          options={(Object.keys(LOCATION_LABEL) as GymProfile["location"][]).map((v) => ({
            value: v,
            label: LOCATION_LABEL[v],
          }))}
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <span className="label-caps text-text-2">Equipment</span>
          <span className="text-13 text-text-3">
            <span className="font-mono tabular-nums">{equipment.length}</span> selected
          </span>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Equipment presets">
          {(Object.keys(EQUIPMENT_PRESETS) as (keyof typeof EQUIPMENT_PRESETS)[]).map((key) => {
            const on = sameSet(equipment, EQUIPMENT_PRESETS[key]);
            return (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={on ? "primary" : "secondary"}
                aria-pressed={on}
                onClick={() => setEquipment([...EQUIPMENT_PRESETS[key]])}
              >
                {PRESET_LABEL[key]}
              </Button>
            );
          })}
        </div>
        <ChipGroup
          label="Equipment"
          multiple
          value={equipment}
          onValueChange={(v) => setEquipment(v as Equipment[])}
        >
          {ALL_EQUIPMENT.map((e) => (
            <Chip key={e} value={e} disabled={e === "bodyweight"}>
              {EQUIPMENT_LABEL[e]}
            </Chip>
          ))}
        </ChipGroup>
        <p className="text-13 text-text-3">Bodyweight is always included.</p>
      </div>

      {!isActive ? (
        <Checkbox
          checked={makeActive}
          onCheckedChange={setMakeActive}
          label="Make this my active gym"
          description="The next session is built from its equipment."
        />
      ) : (
        <p className="text-13 text-text-2">This is your active gym.</p>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" variant="ember" size="lg" block>
          {gym ? "Save gym" : "Add gym"}
        </Button>
        {gym ? (
          <Button
            type="button"
            variant="ghost"
            className="text-danger-ink"
            leadingIcon={<Trash2 />}
            disabled={!canDelete}
            onClick={() => setConfirming(true)}
          >
            {canDelete ? "Delete gym" : "Your only gym can't be deleted"}
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${gym?.name ?? "gym"}?`}
        description={
          isActive
            ? "It's your active gym, so your next gym in the list becomes active."
            : "Past workouts keep their history."
        }
        confirmLabel="Delete"
        destructive
        onConfirm={del}
      />
    </form>
  );
}
