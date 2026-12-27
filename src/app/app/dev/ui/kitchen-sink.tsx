"use client";

/*
 * Kitchen sink. The ONLY place in the app where sample values are allowed: everything below is
 * illustrative and exists to review primitives and charts in both themes.
 */

import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  Bell,
  Dumbbell,
  Egg,
  Ellipsis,
  HeartPulse,
  Moon,
  Play,
  Plus,
  Ruler,
  Search,
  Share,
  Trash2,
  Weight,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  ChipGroup,
  ConfirmDialog,
  Divider,
  EmptyState,
  FavoriteButton,
  IconButton,
  ListGroup,
  ListRow,
  NumberField,
  PageHeader,
  ProgressBar,
  SectionHeader,
  SegmentedControl,
  Select,
  Sheet,
  Skeleton,
  Spinner,
  Stat,
  Stepper,
  Switch,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextArea,
  TextField,
  toast,
} from "@/components/ui";
import {
  BarChart,
  HeatStrip,
  LineChart,
  PercentileBar,
  Ring,
  ScoreRing,
  Sparkline,
  StrengthWheel,
  ZoneBar,
} from "@/components/charts";
import { useTheme } from "@/components/providers/theme-provider";
import { saveProfile } from "@/data/repo";
import { wipeAll } from "@/data/transfer";
import type { ThemePreference } from "@/lib/theme";

const WEIGHTS = { strength: 35, cardio: 35, stability: 15, nutrition: 15 };
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 8, 7);

const scoreSeries = Array.from({ length: 12 }, (_, i) => ({
  x: T0 + i * 7 * DAY,
  y: Math.round(56 + i * 1.3 + Math.sin(i * 1.7) * 2.4),
}));
const lastPeriod = Array.from({ length: 12 }, (_, i) => ({
  x: T0 + i * 7 * DAY,
  y: Math.round(52 + i * 0.6 + Math.cos(i * 1.3) * 2),
}));
const bodyweight = Array.from({ length: 30 }, (_, i) => 81.4 - i * 0.05 + Math.sin(i / 2) * 0.35);
const proteinWeek = [118, 142, 96, 151, 133, null, 104];
const heat = Array.from({ length: 7 * 16 }, (_, i) => {
  const v = (Math.sin(i * 2.3) + Math.cos(i * 0.7)) / 2;
  return { key: `d${i}`, value: i > 7 * 16 - 4 ? null : v < -0.3 ? 0 : Math.min(1, v + 0.5), current: i === 7 * 16 - 4 };
});
const week = [
  { key: "mon", value: 1 },
  { key: "tue", value: 0.4 },
  { key: "wed", value: 0 },
  { key: "thu", value: 0.75 },
  { key: "fri", value: 1, current: true },
  { key: "sat", value: null },
  { key: "sun", value: null },
];

const fmtWeek = (x: number) =>
  new Date(x).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function Section({ id, title, children, note }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-border pt-8 pb-12">
      <SectionHeader as="h2" title={<span id={id}>{title}</span>} description={note} />
      <div className="mt-3 flex flex-col gap-6">{children}</div>
    </section>
  );
}

function Row({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap items-center gap-3 ${className ?? ""}`}>{children}</div>;
}

export function KitchenSink() {
  const { preference, setPreference } = useTheme();
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [weight, setWeight] = useState<number | null>(82.5);
  const [reps, setReps] = useState<number | null>(8);
  const [grams, setGrams] = useState<number | null>(30);
  const [bodyMass, setBodyMass] = useState<number | null>(78.4);
  const [name, setName] = useState("Morning shake");
  const [goal, setGoal] = useState<string | null>("longevity");
  const [range, setRange] = useState("8w");
  const [single, setSingle] = useState<string | null>("barbell");
  const [multi, setMulti] = useState<string[]>(["chest", "back"]);
  const [standalone, setStandalone] = useState(true);
  const [warmup, setWarmup] = useState(true);
  const [rest, setRest] = useState(false);
  const [agree, setAgree] = useState(true);
  const [fav, setFav] = useState(true);
  const [fav2, setFav2] = useState(false);

  return (
    <div>
      <PageHeader
        eyebrow="Development"
        title="Kitchen sink"
        description="Every primitive and chart with sample values. Not shipped to production."
        actions={<IconButton label="More" icon={<Ellipsis />} />}
      >
        <SegmentedControl<ThemePreference>
          label="Theme"
          value={preference}
          onValueChange={setPreference}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
      </PageHeader>

      <Section id="strength-wheel" title="Strength wheel" note="Angle is weight, length is percentile, the ring is consistency.">
        <Card padding="lg">
          <WheelDemo />
        </Card>
      </Section>

      <Section id="score" title="Score ring" note="Four arcs sized 35 / 35 / 15 / 15, filled by score.">
        <Card padding="lg" className="flex flex-col items-center gap-6 py-8">
          <ScoreRing
            score={72}
            tier="Thriving"
            size={264}
            pillars={{
              strength: { score: 81, weight: WEIGHTS.strength },
              cardio: { score: 64, weight: WEIGHTS.cardio },
              stability: { score: 58, weight: WEIGHTS.stability },
              nutrition: { score: 77, weight: WEIGHTS.nutrition },
            }}
          />
          <div className="grid w-full grid-cols-4 gap-2 text-center">
            {[
              ["Strength", 81, "text-strength-ink"],
              ["Cardio", 64, "text-cardio-ink"],
              ["Stability", 58, "text-stability-ink"],
              ["Nutrition", 77, "text-nutrition-ink"],
            ].map(([label, v, c]) => (
              <div key={label as string} className="flex flex-col gap-1">
                <span className="label-caps text-text-2">{label}</span>
                <span className={`font-mono text-22 font-medium ${c}`}>{v}</span>
              </div>
            ))}
          </div>
        </Card>
        <Row className="justify-between gap-4">
          <ScoreRing
            score={44}
            tier="Progressing"
            size={160}
            pillars={{
              strength: { score: 52, weight: 35 },
              cardio: { score: null, weight: 35 },
              stability: { score: 30, weight: 15 },
              nutrition: { score: 61, weight: 15 },
            }}
          />
          <ScoreRing
            score={null}
            size={120}
            showLabel={false}
            pillars={{
              strength: { score: null, weight: 35 },
              cardio: { score: null, weight: 35 },
              stability: { score: null, weight: 15 },
              nutrition: { score: null, weight: 15 },
            }}
          />
          <ScoreRing
            score={88}
            size={96}
            pillars={{
              strength: { score: 92, weight: 35 },
              cardio: { score: 86, weight: 35 },
              stability: { score: 80, weight: 15 },
              nutrition: { score: 90, weight: 15 },
            }}
          />
        </Row>
      </Section>

      <Section id="type" title="Type">
        <div className="flex flex-col gap-3">
          <p className="font-display display-tight text-72 leading-none">Train for decades</p>
          <p className="font-display display-tight text-44">Upper body · Week 3</p>
          <p className="font-display text-30">Today&apos;s session</p>
          <p className="text-22 font-semibold">Back squat</p>
          <p className="text-17">Keep the bar over mid-foot and brace before each rep.</p>
          <p className="text-15 text-text-2">Interface text at 15 px in text-2.</p>
          <p className="text-13 text-text-3">Captions at 13 px in text-3.</p>
          <p className="label-caps text-text-2">Label · 11 px caps</p>
          <p className="font-mono text-30 font-medium tracking-tight">
            142.5 <span className="text-15 text-text-2">kg</span> × 5 · 01:32
          </p>
        </div>
      </Section>

      <Section id="colour" title="Colour">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[
            ["bg", "bg-bg"],
            ["surface", "bg-surface"],
            ["surface-2", "bg-surface-2"],
            ["border", "bg-border"],
            ["text-2", "bg-text-2"],
            ["text", "bg-text"],
            ["ember", "bg-ember"],
            ["cardio", "bg-cardio"],
            ["stability", "bg-stability"],
            ["nutrition", "bg-nutrition"],
            ["success", "bg-success"],
            ["danger", "bg-danger"],
          ].map(([n, c]) => (
            <div key={n} className="flex flex-col gap-1.5">
              <span className={`h-12 rounded-control border border-border ${c}`} />
              <span className="font-mono text-[11px] text-text-2">{n}</span>
            </div>
          ))}
        </div>
        <Row>
          <Badge tone="ember">Strength</Badge>
          <Badge tone="cardio">Cardio</Badge>
          <Badge tone="stability">Stability</Badge>
          <Badge tone="nutrition">Nutrition</Badge>
          <Badge tone="success">PR</Badge>
          <Badge tone="warning">Deload</Badge>
          <Badge tone="danger">Missed</Badge>
          <Badge>Draft</Badge>
          <Badge variant="outline">Weakest</Badge>
        </Row>
      </Section>

      <Section id="buttons" title="Buttons">
        <Button variant="ember" size="lg" block leadingIcon={<Play />}>
          Start workout
        </Button>
        <Row>
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger" leadingIcon={<Trash2 />}>
            Delete
          </Button>
        </Row>
        <Row>
          <Button size="sm">Small</Button>
          <Button size="md" variant="secondary" trailingIcon={<ArrowRight />}>
            Medium
          </Button>
          <Button size="lg" variant="secondary">
            Large
          </Button>
        </Row>
        <Row>
          <Button loading>Saving</Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
          <Button variant="ghost" href="/app">
            Link button
          </Button>
        </Row>
        <Row>
          <IconButton label="Add" icon={<Plus />} variant="secondary" />
          <IconButton label="Share" icon={<Share />} />
          <IconButton label="Notifications" icon={<Bell />} variant="secondary" round />
          <IconButton label="Start" icon={<Play />} variant="primary" size="lg" round />
          <IconButton label="Search" icon={<Search />} size="sm" />
          <FavoriteButton itemName="Romanian deadlift" pressed={fav} onPressedChange={setFav} />
          <FavoriteButton itemName="Goblet squat" pressed={fav2} onPressedChange={setFav2} />
        </Row>
      </Section>

      <Section id="cards" title="Cards and stats">
        <div className="grid grid-cols-2 gap-3">
          <Card>
            <Stat label="Volume" value="12,480" unit="kg" delta={{ value: 6.2, label: "+6%", context: "vs last" }} />
          </Card>
          <Card>
            <Stat label="Resting HR" value={54} unit="bpm" delta={{ value: -2, goodWhen: "down", context: "4 wk" }} />
          </Card>
          <Card>
            <Stat label="Zone 2" value={96} unit="/ 150 min" size="sm" />
          </Card>
          <Card>
            <Stat label="VO₂ max" value={null} size="sm" />
          </Card>
        </div>
        <Card href="/app/train" padding="lg" className="flex items-center gap-4">
          <span className="flex size-11 items-center justify-center rounded-full bg-ember-tint text-ember-ink">
            <Dumbbell className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block label-caps text-text-2">Today · 55 min</span>
            <span className="block font-display text-30 leading-tight">Lower body A</span>
            <span className="block text-13 text-text-2">Back squat, Romanian deadlift, split squat +3</span>
          </span>
        </Card>
        <Stat label="Estimated 1RM" value={142.5} unit="kg" size="lg" delta={{ value: 2.5, label: "+2.5 kg", context: "this block" }} />
      </Section>

      <Section id="logging" title="Logging controls" note="Hold − or + to repeat. Tap the value to type it.">
        <Card padding="lg" className="flex flex-col gap-5">
          <Stepper label="Weight" value={weight} onValueChange={setWeight} step={2.5} unit="kg" max={500} size="lg" />
          <Stepper label="Reps" value={reps} onValueChange={setReps} integer max={100} unit="reps" />
          <Button variant="primary" size="lg" block>
            Complete set
          </Button>
        </Card>
      </Section>

      <Section id="forms" title="Forms">
        <TextField label="Preset name" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField label="Search exercises" hideLabel placeholder="Search exercises" leading={<Search />} />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Protein" value={grams} onValueChange={setGrams} unit="g" integer hint="Per serving" />
          <NumberField
            label="Bodyweight"
            value={bodyMass}
            onValueChange={setBodyMass}
            unit="kg"
            error={bodyMass !== null && bodyMass < 30 ? "That looks too low" : undefined}
          />
        </div>
        <Select
          label="Goal"
          value={goal}
          onValueChange={setGoal}
          options={[
            { value: "longevity", label: "Longevity" },
            { value: "build_muscle", label: "Build muscle" },
            { value: "increase_strength", label: "Increase strength" },
            { value: "general_fitness", label: "General fitness" },
          ]}
        />
        <TextArea label="Notes" placeholder="How did it feel?" hint="Only you can see this." />
        <TextField label="Email" type="email" defaultValue="not-an-email" error="Enter a valid email address" />
        <Card padding="none" className="px-4">
          <Switch label="Warm-up before workouts" description="Generated from today's session" checked={warmup} onCheckedChange={setWarmup} />
          <Divider />
          <Switch label="Auto-start rest timer" checked={rest} onCheckedChange={setRest} />
          <Divider />
          <Checkbox label="Count dead hangs as grip work" description="Used by the Strength Score" checked={agree} onCheckedChange={setAgree} />
        </Card>
      </Section>

      <Section id="selection" title="Selection">
        <SegmentedControl
          label="Range"
          value={range}
          onValueChange={setRange}
          options={[
            { value: "4w", label: "4 wk" },
            { value: "8w", label: "8 wk" },
            { value: "12w", label: "12 wk" },
            { value: "all", label: "All" },
          ]}
        />
        <SegmentedControl
          label="Unit"
          size="sm"
          value="kg"
          options={[
            { value: "kg", label: "kg" },
            { value: "lb", label: "lb" },
          ]}
          className="w-40"
        />
        <ChipGroup label="Equipment" value={single} onValueChange={setSingle}>
          <Chip value="barbell">Barbell</Chip>
          <Chip value="dumbbell">Dumbbell</Chip>
          <Chip value="kettlebell">Kettlebell</Chip>
          <Chip value="bodyweight">Bodyweight</Chip>
        </ChipGroup>
        <ChipGroup label="Focus muscles" multiple value={multi} onValueChange={setMulti} layout="scroll">
          {["chest", "back", "shoulders", "quads", "hamstrings", "glutes", "core"].map((m) => (
            <Chip key={m} value={m} tone="ember">
              {m[0]!.toUpperCase() + m.slice(1)}
            </Chip>
          ))}
        </ChipGroup>
        <Row>
          <Chip pressed={standalone} onPressedChange={setStandalone} tone="cardio" icon={<HeartPulse />}>
            Zone 2 only
          </Chip>
        </Row>
        <Tabs defaultValue="overview">
          <TabList>
            <Tab value="overview">Overview</Tab>
            <Tab value="history">History</Tab>
            <Tab value="records">Records</Tab>
          </TabList>
          <TabPanel value="overview">
            <p className="text-15 text-text-2">Overview panel.</p>
          </TabPanel>
          <TabPanel value="history">
            <p className="text-15 text-text-2">History panel.</p>
          </TabPanel>
          <TabPanel value="records">
            <p className="text-15 text-text-2">Records panel.</p>
          </TabPanel>
        </Tabs>
      </Section>

      <Section id="feedback" title="Feedback">
        <ProgressBar label="Protein today" value={96} max={140} valueLabel="96 / 140 g" tone="nutrition" />
        <ProgressBar label="Zone 2 this week" value={96} max={150} valueLabel="96 / 150 min" tone="cardio" />
        <ProgressBar label="Block progress" hideLabel value={3} max={5} size="sm" />
        <Row>
          <Button variant="secondary" onClick={() => toast({ title: "Set logged", description: "82.5 kg × 8", type: "success" })}>
            Toast
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast({ title: "Entry deleted", action: { label: "Undo", onClick: () => toast("Restored") } })}
          >
            Toast with undo
          </Button>
          <Button variant="secondary" onClick={() => setSheet(true)}>
            Open sheet
          </Button>
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            Confirm
          </Button>
          <Spinner />
        </Row>
        <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading example">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-24 w-full rounded-card" />
          <div className="flex gap-2">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="h-11 flex-1" />
          </div>
        </div>
        <EmptyState
          icon={<HeartPulse />}
          title="No cardio yet"
          body="Log a walk, ride or run and your Zone 2 minutes start counting toward this week."
          action={<Button leadingIcon={<Plus />}>Log cardio</Button>}
        />
      </Section>

      <Section id="lists" title="Lists">
        <SectionHeader title="Settings" action={<Button variant="ghost" size="sm">Edit</Button>} />
        <ListGroup>
          <ListRow href="/app/you/profile" leading={<Weight />} title="Units" trailing="kg · km" />
          <ListRow href="/app/you/targets" leading={<Egg />} title="Protein target" description="From bodyweight and goal" trailing="140 g" />
          <ListRow onClick={() => setPreference(preference === "dark" ? "light" : "dark")} leading={<Moon />} title="Toggle theme" chevron={false} />
          <ListRow
            leading={<Ruler />}
            title="Show plate math"
            trailing={<Switch aria-label="Show plate math" checked={warmup} onCheckedChange={setWarmup} />}
          />
          <ListRow onClick={() => setWipe(true)} leading={<Trash2 />} title="Delete all data" destructive chevron={false} />
        </ListGroup>
        <Divider label="or" />
      </Section>

      <Section id="charts" title="Charts">
        <Card padding="lg" className="flex items-center gap-5">
          <Ring value={96} max={140} size={96} tone="nutrition" label="Protein: 96 of 140 g">
            <span className="font-mono text-22 font-medium">96</span>
            <span className="mt-1 text-11 text-text-2">of 140 g</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <span className="label-caps text-text-2">Protein today</span>
            <p className="mt-1 font-display text-30 leading-tight">44 g to go</p>
            <p className="text-13 text-text-2">About one shake and a chicken breast.</p>
          </div>
        </Card>
        <Card padding="lg">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="label-caps text-text-2">Bodyweight · 30 days</span>
            <span className="font-mono text-15">79.9 kg</span>
          </div>
          <Sparkline data={bodyweight} height={40} label="Bodyweight over 30 days, from 81.4 to 79.9 kg" />
        </Card>
        <Card padding="lg">
          <SectionHeader title="Credo Score · 12 weeks" description="Grey line: the previous 12 weeks" />
          <LineChart
            series={{ label: "Credo Score", points: scoreSeries }}
            comparison={{ label: "Previous period", points: lastPeriod }}
            tone="ember"
            formatX={fmtWeek}
            label="Credo Score over 12 weeks, rising from 56 to 71"
          />
        </Card>
        <Card padding="lg">
          <SectionHeader title="Protein · this week" description="Dashed line: 140 g target" />
          <BarChart
            data={proteinWeek.map((v, i) => ({ label: ["M", "T", "W", "T", "F", "S", "S"][i]!, value: v }))}
            target={140}
            highlightIndex={6}
            tone="nutrition"
            label="Protein per day this week against a 140 g target"
          />
        </Card>
        <Card padding="lg" className="flex flex-col gap-6">
          <div>
            <p className="mb-2 text-15 font-medium">Grip strength</p>
            <PercentileBar value={72} tone="ember" label="Grip strength percentile, women 40–49" />
          </div>
          <div>
            <p className="mb-2 text-15 font-medium">VO₂ max</p>
            <PercentileBar value={38} tone="cardio" label="VO₂ max percentile" />
          </div>
        </Card>
        <Card padding="lg">
          <p className="mb-3 text-15 font-medium">Zones · this week</p>
          <ZoneBar seconds={[1200, 5760, 1500, 840, 240]} />
        </Card>
        <Card padding="lg" className="flex flex-col gap-6">
          <div>
            <p className="mb-3 text-15 font-medium">This week</p>
            <HeatStrip cells={week} tone="ember" axisLabels={["M", "T", "W", "T", "F", "S", "S"]} label="Training days this week" />
          </div>
          <div className="overflow-x-auto">
            <p className="mb-3 text-15 font-medium">16 weeks</p>
            <HeatStrip cells={heat} variant="grid" tone="stability" label="Mobility practice over 16 weeks" />
          </div>
        </Card>
      </Section>

      <Section id="dev" title="Dev tools" note="Local data on this device only.">
        <Row>
          <Button
            variant="secondary"
            onClick={async () => {
              await saveProfile({
                name: "Dev",
                birthYear: 1984,
                sex: "female",
                heightCm: 168,
                massKg: 64,
                experience: "intermediate",
                goal: "longevity",
                units: { mass: "kg", distance: "km" },
                onboardedAt: Date.now(),
              });
              toast({ title: "Dev profile saved", type: "success" });
            }}
          >
            Create onboarded profile
          </Button>
          <Button variant="danger" onClick={() => setWipe(true)}>
            Wipe local data
          </Button>
        </Row>
      </Section>

      <Sheet
        open={sheet}
        onOpenChange={setSheet}
        title="Add protein"
        description="Quick add or save a preset."
        footer={
          <>
            <Button variant="secondary" size="lg" onClick={() => setSheet(false)} className="md:h-11 md:text-15">
              Cancel
            </Button>
            <Button
              variant="ember"
              size="lg"
              className="md:h-11 md:text-15"
              onClick={() => {
                setSheet(false);
                toast({ title: `Added ${grams ?? 0} g`, type: "success" });
              }}
            >
              Add {grams ?? 0} g
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <ChipGroup label="Quick add" value={String(grams)} onValueChange={(v) => setGrams(v ? Number(v) : null)}>
            {[10, 20, 30, 40, 50].map((g) => (
              <Chip key={g} value={String(g)} tone="nutrition">
                {g} g
              </Chip>
            ))}
          </ChipGroup>
          <Stepper label="Amount" value={grams} onValueChange={setGrams} step={5} unit="g" integer max={300} />
          <TextField label="Label (optional)" placeholder="Protein shake" />
        </div>
      </Sheet>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Finish workout?"
        description="2 sets are not checked off and will be left out."
        confirmLabel="Finish"
        onConfirm={() => {
          toast({ title: "Workout saved", type: "success" });
        }}
      />
      <ConfirmDialog
        open={wipe}
        onOpenChange={setWipe}
        destructive
        title="Delete all data?"
        description="Everything stored on this device is removed. This cannot be undone."
        confirmLabel="Delete everything"
        onConfirm={async () => {
          await wipeAll();
          toast("Local data deleted");
        }}
      />
    </div>
  );
}

const WHEEL_DEMO = [
  { key: "upper_pull", label: "Upper Pull", weight: 15, value: 68 },
  { key: "grip", label: "Grip", weight: 10, value: 100 },
  { key: "carry", label: "Carry", weight: 10, value: 4 },
  { key: "lower_pull", label: "Lower Pull", weight: 15, value: 47 },
  { key: "lower_push", label: "Lower Push", weight: 15, value: 50 },
  { key: "core", label: "Core", weight: 10, value: null },
  { key: "endurance", label: "Endurance", weight: 10, value: 0 },
  { key: "upper_push", label: "Upper Push", weight: 15, value: 85 },
].map((s) => ({ ...s, description: `${s.label}, ${s.value ?? "no result yet"}` }));

function WheelDemo() {
  const [selected, setSelected] = useState<string | null>(null);
  return <StrengthWheel score={61} ring={70} segments={WHEEL_DEMO} selected={selected} onSelect={setSelected} label="Strength score demo" />;
}
