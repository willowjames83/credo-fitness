"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { resultFromInputs, type BenchmarkInputs } from "@/components/benchmarks/benchmark-format";
import { Disclosure } from "@/components/ui/disclosure";
import { NumberField } from "@/components/ui/number-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { getBenchmark } from "@/domain/catalog/benchmarks";
import {
  FITNESS_TEST_AGE,
  FITNESS_TEST_GYM,
  FITNESS_TEST_HOME,
  FITNESS_TEST_WEIGHT_KG,
  ageGroupLabel,
  decodeSharedResults,
  fitnessTestResult,
  massUnitForLocale,
  type FitnessTestResult,
} from "@/domain/scoring/fitness-test";
import type { BenchmarkId, MassUnit, Sex } from "@/domain/types";
import { fromDisplayMass } from "@/domain/units";
import { cn } from "@/lib/cn";
import { PANEL, Results, SharedResults } from "./results";
import { TestField } from "./test-field";
import { onToolEvent } from "./tool-events";

const TESTS: readonly BenchmarkId[] = [...FITNESS_TEST_HOME, ...FITNESS_TEST_GYM];
const LEFT_SHARED = "credo:fitness-test-taken";

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  window.addEventListener(LEFT_SHARED, cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener(LEFT_SHARED, cb);
  };
}

/**
 * The public fitness test. Everything is worked out here, in the browser, with the app's own
 * scoring; nothing typed is sent or stored. A share link's fragment shows that result instead.
 */
export function FitnessTest() {
  const fragment = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  const [taking, setTaking] = useState(false);
  const shared = decodeSharedResults(fragment);

  if (shared.length > 0) {
    return (
      <SharedResults
        results={shared}
        onTake={() => {
          setTaking(true);
          window.history.replaceState(null, "", window.location.pathname);
          window.dispatchEvent(new Event(LEFT_SHARED));
        }}
      />
    );
  }
  return <TestForm focusFirst={taking} />;
}

type Entries = Partial<Record<BenchmarkId, BenchmarkInputs>>;

function isStarted(v: BenchmarkInputs | undefined): v is BenchmarkInputs {
  return v != null && Object.values(v).some((x) => x != null && x !== "");
}

const noChange = () => () => {};

/** Ties a field to its message, which sits under the row so three narrow columns stay aligned. */
const problem = (wrong: boolean, noteId: string) => (wrong ? { "aria-invalid": true, "aria-describedby": noteId } : {});

function TestForm({ focusFirst }: { focusFirst: boolean }) {
  const router = useRouter();
  const ageId = useId();
  const [age, setAge] = useState<number | null>(null);
  const [sex, setSex] = useState<Sex | null>(null);
  const [weight, setWeight] = useState<number | null>(null);
  const [entries, setEntries] = useState<Entries>({});
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [chosenUnit, setUnit] = useState<MassUnit | null>(null);
  const localUnit = useSyncExternalStore<MassUnit>(
    noChange,
    () => massUnitForLocale(navigator.language),
    () => "lb",
  );
  const unit = chosenUnit ?? localUnit;

  // From a shared link's "Take the test": go straight to the first field.
  useEffect(() => {
    if (focusFirst) document.getElementById(ageId)?.focus();
  }, [focusFirst, ageId]);

  const started = useRef(false);
  function begin() {
    if (started.current) return;
    started.current = true;
    onToolEvent("tool_started");
  }
  /** Problems are only pointed out once someone has moved on from a field. */
  const leave = (field: string) => setLeft((s) => (s.has(field) ? s : new Set(s).add(field)));

  const ageOk = age != null && age >= FITNESS_TEST_AGE.min && age <= FITNESS_TEST_AGE.max;
  const massKg = weight ? fromDisplayMass(weight, unit) : null;
  const massOk = massKg != null && massKg >= FITNESS_TEST_WEIGHT_KG.min && massKg <= FITNESS_TEST_WEIGHT_KG.max;

  const ageWrong = left.has("age") && age != null && !ageOk;
  const massWrong = left.has("weight") && weight != null && !massOk;

  const errors: Partial<Record<BenchmarkId, string>> = {};
  const results: FitnessTestResult[] = [];
  const needWeight: string[] = [];
  let entered = 0;
  for (const id of TESTS) {
    const input = entries[id];
    if (!isStarted(input)) continue;
    const parsed = resultFromInputs(id, input, unit);
    if (!parsed.ok) {
      const zero = input.reps === 0 || input.seconds === 0;
      errors[id] = zero ? "Zero can't be scored. Leave it blank for now." : parsed.error;
      continue;
    }
    entered++;
    if (getBenchmark(id).relativeToBodyweight && !massOk) {
      needWeight.push(getBenchmark(id).name);
      continue;
    }
    if (!ageOk || !sex) continue;
    const r = fitnessTestResult(id, parsed.value, { sex, age, bodyMassKg: massOk ? massKg : null }, unit);
    if (r) results.push(r);
  }

  const complete = results.length > 0;
  const completed = useRef(false);
  useEffect(() => {
    if (!complete || completed.current) return;
    completed.current = true;
    onToolEvent("tool_completed");
    // Ready for "Build my plan", without weighing on the first load.
    void import("./start-plan").catch(() => {});
  }, [complete]);

  async function build() {
    try {
      const { savePlanDraft } = await import("./start-plan");
      const lift = (id: BenchmarkId) => ({ weight: entries[id]?.weight ?? null, reps: entries[id]?.reps ?? null });
      await savePlanDraft({
        age,
        sex,
        massUnit: unit,
        weight,
        lifts: {
          bench_press: lift("bench_press"),
          back_squat: lift("back_squat"),
          hex_bar_deadlift: lift("hex_bar_deadlift"),
        },
      });
    } catch {
      // Storage blocked or offline: onboarding asks for these itself.
    }
    router.push("/app");
  }

  const missing = [
    !ageOk && "your age",
    !sex && "who to compare with",
    entered === 0 && "one test",
    entered > 0 && needWeight.length === entered && "your weight",
  ].filter((x): x is string => Boolean(x));

  const field = (id: BenchmarkId) => (
    <TestField
      key={id}
      id={id}
      value={entries[id] ?? {}}
      unit={unit}
      error={left.has(id) ? (errors[id] ?? null) : null}
      onChange={(v) => {
        begin();
        setEntries((e) => ({ ...e, [id]: v }));
      }}
      onLeave={() => leave(id)}
    />
  );

  return (
    <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
      <div className="flex min-w-0 flex-col gap-10">
        <section aria-labelledby="about-title" className="flex flex-col gap-5">
          <h2 id="about-title" className="text-17 font-semibold text-text">
            About you
          </h2>
          <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_6.5rem] items-start gap-2">
            <NumberField
              id={ageId}
              label="Age"
              value={age}
              onValueChange={(v) => {
                begin();
                setAge(v);
              }}
              onBlur={() => leave("age")}
              integer
              min={0}
              max={120}
              enterKeyHint="next"
              {...problem(ageWrong, "age-note")}
            />
            <NumberField
              label="Weight"
              value={weight}
              onValueChange={(v) => {
                begin();
                setWeight(v);
              }}
              onBlur={() => leave("weight")}
              min={0}
              max={1000}
              maxDecimals={1}
              unit={unit}
              {...problem(massWrong, "weight-note")}
            />
            <SegmentedControl
              className="mt-[26px]"
              label="Weight in"
              value={unit}
              options={[
                { value: "lb", label: "lb" },
                { value: "kg", label: "kg" },
              ]}
              onValueChange={setUnit}
            />
            <div className="col-span-3 text-13 text-danger-ink empty:hidden" role="alert">
              {ageWrong ? (
                <p id="age-note">
                  Enter an age between {FITNESS_TEST_AGE.min} and {FITNESS_TEST_AGE.max}.
                </p>
              ) : null}
              {massWrong ? (
                <p id="weight-note">That weight looks off. Check the number and the unit.</p>
              ) : null}
            </div>
          </div>
          <SexPicker
            value={sex}
            onChange={(v) => {
              begin();
              setSex(v);
            }}
          />
        </section>

        <section aria-labelledby="numbers-title">
          <h2 id="numbers-title" className="text-17 font-semibold text-text">
            Your numbers
          </h2>
          <p className="mt-1 text-13 text-text-2">
            Fill in any you know. Stop if something hurts, and check with a clinician first if you have a health condition.
          </p>
          <div className="mt-4 divide-y divide-border rounded-card border border-border bg-surface">
            {FITNESS_TEST_HOME.map(field)}
          </div>
          <Disclosure className="mt-3" variant="card" title="Add gym numbers" contentClassName="divide-y divide-border p-0">
            {FITNESS_TEST_GYM.map(field)}
          </Disclosure>
        </section>
      </div>

      <section aria-label="Your results" className={cn(PANEL, "min-w-0 lg:sticky lg:top-24")}>
        <p role="status" className="sr-only">
          {complete ? `${results.length} ${results.length === 1 ? "result" : "results"} shown` : ""}
        </p>
        {complete ? (
          <Results
            results={results}
            unit={unit}
            group={`${sex === "female" ? "women" : "men"} aged ${ageGroupLabel(age!)}`}
            note={needWeight.length > 0 ? `Add your weight to compare ${needWeight.join(", ")}.` : null}
            onBuild={build}
          />
        ) : (
          <>
            <h2 className="font-display display-tight text-30 text-text">Your results appear here</h2>
            <p className="mt-2 text-15 text-text-2">
              Add {new Intl.ListFormat("en", { type: "conjunction" }).format(missing)}.
            </p>
          </>
        )}
        <p className="mt-6 border-t border-border pt-4 text-13 text-text-3">
          Worked out on your device. Nothing you type is sent.
        </p>
      </section>
    </div>
  );
}

const STANDARDS: ReadonlyArray<{ value: Sex; label: string }> = [
  { value: "female", label: "Women's standards" },
  { value: "male", label: "Men's standards" },
];

/** The same question, words and look as onboarding's, on native radio inputs. */
function SexPicker({ value, onChange }: { value: Sex | null; onChange: (v: Sex) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1.5 text-13 font-semibold text-text-2">Compare me with</legend>
      <div className="grid grid-cols-2 gap-2">
        {STANDARDS.map((s) => (
          <label
            key={s.value}
            className={cn(
              "relative flex h-12 cursor-pointer items-center justify-center rounded-control border text-15 font-medium transition-colors duration-150",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-text",
              value === s.value ? "border-text bg-text text-bg" : "border-border-strong/55 bg-surface text-text hover:border-border-strong",
            )}
          >
            <input
              type="radio"
              name={name}
              value={s.value}
              checked={value === s.value}
              onChange={() => onChange(s.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {s.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
