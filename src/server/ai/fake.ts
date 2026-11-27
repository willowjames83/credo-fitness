import { EXERCISES, generateProgram, getExercise, inferRole, type Equipment, type Preferences } from "@/domain";
import { FOCUS_GOAL, PLAN_FOCUS_LABEL, type PlanFocus } from "@/domain/coach";
import { AiError, type AiJsonRequest, type AiProvider, type AiRequest } from "./provider";

/**
 * A deterministic stand-in for Claude, used by tests and whenever `CREDO_AI_FAKE=1`.
 *
 * - Chat answers are built from the request itself (the latest question and a few lines of the
 *   rendered context), streamed word by word, so the whole pipeline — prompt assembly, streaming,
 *   persistence — runs end to end without a key.
 * - Plan generation reads the `<catalogue>` block of the request and composes a valid week
 *   from it (favourites first), so validation, repair and saving run for real.
 * - Magic words in the last user message exercise failure paths: `[fake:overloaded]` fails
 *   mid-stream, `[fake:refuse]` refuses, `[fake:slow]` streams slowly, `[fake:thin-plan]` returns
 *   an unusable plan, `[fake:no-carry]` a plan without a carry (repairable).
 */

export interface FakeProviderOptions {
  /** Delay between streamed chunks in ms (default 12; tests pass 0). */
  chunkDelayMs?: number;
  /** Replace the chat answer. */
  chat?: (request: AiRequest) => string;
  /** Replace the JSON answer; return a value or throw an `AiError`. Called once per request. */
  json?: (request: AiJsonRequest, call: number) => unknown;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new AiError("aborted"));
      },
      { once: true },
    );
  });

function lastUser(request: AiRequest): string {
  return [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
}

function contextLine(request: AiRequest, prefix: string): string | null {
  const text = request.system.map((b) => b.text).join("\n");
  const line = text.split("\n").find((l) => l.startsWith(prefix));
  return line ? line.trim() : null;
}

export function defaultFakeChat(request: AiRequest): string {
  const question = lastUser(request).replace(/\[fake:[a-z-]+\]/g, "").trim();
  const score = contextLine(request, "Credo Score:");
  const weakest = contextLine(request, "Weakest pillar:");
  const zone2 = contextLine(request, "Zone 2+ this week:");
  const protein = contextLine(request, "Target ");
  const lines = [
    `Here's my read on “${question.slice(0, 120)}”.`,
    "",
    "**From your numbers**",
    ...[score, weakest, zone2, protein].filter(Boolean).map((l) => `- ${l}`),
    "",
    "**What I'd do this week**",
    "1. Keep your main lifts where they are and add one rep before adding load.",
    "2. Start every session with the McGill Big 3 — bird dog, curl-up, side plank.",
    "3. Finish with a heavy carry: two lengths, then stop while it still looks clean.",
    "",
    "This is the offline demo coach, so treat it as a sketch rather than advice.",
  ];
  return lines.join("\n");
}

interface CatalogueEntry {
  id: string;
  name: string;
  pattern: string;
  tracking: string;
  favorite: boolean;
  tags: string[];
}

/** Parse the `<catalogue>` block the plan prompt sends: `id | name | pattern | equipment | measure | flags`. */
export function parseCatalogue(text: string): CatalogueEntry[] {
  const m = text.match(/<catalogue>\n([\s\S]*?)\n<\/catalogue>/);
  if (!m) return [];
  return m[1]!
    .split("\n")
    .map((line) => line.split("|").map((s) => s.trim()))
    .filter((cols) => cols.length >= 5)
    .map(([id, name, pattern, , tracking, flags = ""]) => ({
      id: id!,
      name: name!,
      pattern: pattern!,
      tracking: tracking!,
      favorite: flags.includes("favourite"),
      tags: flags.split(/[ ,]+/).filter(Boolean),
    }));
}

function requested(text: string, key: string, fallback: number): number {
  const m = text.match(new RegExp(`${key}:\\s*(\\d+)`));
  return m ? Number(m[1]) : fallback;
}

function keyed<T extends string>(text: string, key: string, allowed: readonly T[]): T | null {
  const m = text.match(new RegExp(`\\b${key}=([a-z0-9_-]+)`));
  return m && (allowed as readonly string[]).includes(m[1]!) ? (m[1] as T) : null;
}

/**
 * A plan the way Credo's own engine would build it for the request, written in the model's
 * output format (with roles and progression modes): it honours the days, minutes, focus,
 * experience, preference keys and the catalogue (equipment, favourites, avoided), so it passes
 * the engine audit. McGill work is added where the focus leaves it out.
 */
export function defaultFakePlan(request: AiJsonRequest): unknown {
  const text = request.messages.map((m) => m.content).join("\n");
  const catalogue = parseCatalogue(text);
  const inCatalogue = new Set(catalogue.map((e) => e.id));
  const rows = text.match(/<catalogue>\n([\s\S]*?)\n<\/catalogue>/)?.[1]?.split("\n") ?? [];
  const equipment = new Set<Equipment>(["bodyweight"]);
  for (const r of rows) for (const e of (r.split("|")[3] ?? "").trim().split("+")) if (e) equipment.add(e as Equipment);
  const days = Math.min(6, Math.max(2, requested(text, "Days per week", 3)));
  const minutes = requested(text, "Session minutes", 60) as Preferences["sessionMinutes"];
  const focusLabel = text.match(/Focus:\s*(.+)/)?.[1]?.trim();
  const focus = (Object.keys(PLAN_FOCUS_LABEL) as PlanFocus[]).find((f) => PLAN_FOCUS_LABEL[f] === focusLabel) ?? "longevity";
  const experience = keyed(text.replace(/Experience:\s*/, "experience="), "experience", ["beginner", "intermediate", "advanced"] as const) ?? "intermediate";
  const supersetStyle = keyed(text, "supersets", ["none", "some", "mostly"] as const) ?? "some";
  const thin = text.includes("[fake:thin-plan]");
  const noCarry = text.includes("[fake:no-carry]");
  const program = generateProgram(
    { experience, goal: FOCUS_GOAL[focus] },
    {
      daysPerWeek: days as Preferences["daysPerWeek"],
      sessionMinutes: minutes,
      split: keyed(text, "split", ["auto", "full_body", "upper_lower", "push_pull", "push_pull_legs"] as const),
      emphasis: keyed(text, "emphasis", ["strength", "hypertrophy", "balanced"] as const),
      repRange: keyed(text, "repRange", ["4-6", "7-12", "8-15"] as const),
      supersetStyle,
      enableSupersets: supersetStyle !== "none",
      focusMuscles: [],
      excludeMuscles: [],
      updatedAt: 0,
    },
    [...equipment],
    {
      now: 0,
      id: "fake",
      exercisePrefs: {
        favorites: catalogue.filter((e) => e.favorite).map((e) => e.id),
        avoid: EXERCISES.map((e) => e.id).filter((id) => !inCatalogue.has(id)),
      },
    },
  );
  const mcgill = catalogue.filter((e) => e.tags.includes("mcgill")).slice(0, 3);
  // Credo's coach rules want a loaded carry every week; add one to the last day when the engine
  // left it out (it only programmes carries for longevity and general fitness).
  const carry = catalogue.find((e) => e.id === "farmer_carry") ?? catalogue.find((e) => e.pattern === "carry");
  const hasCarry = program.days.some((d) => d.exercises.some((e) => getExercise(e.exerciseId)?.pattern === "carry"));
  const lastDay = program.days[Math.min(days, program.days.length) - 1];
  return {
    name: "Durable Strength",
    summary: `${days} days a week of strength built for the long game.`,
    description:
      "Every working set stops one or two reps short of failure. Add reps, then load, for six weeks; then a lighter deload week before the next block.",
    difficulty: experience,
    progression: "double",
    blockWeeks: 6,
    days: program.days.slice(0, thin ? 1 : days).map((day) => {
      let exercises = day.exercises.map((e, i) => ({
        exerciseId: e.exerciseId,
        sets: e.sets,
        repMin: e.repMin,
        repMax: e.repMax,
        restS: e.restS,
        supersetGroup: e.supersetGroup ?? null,
        notes: e.notes ?? null,
        role: e.role ?? inferRole(day.exercises, i),
        progression: e.progression ?? "double",
      }));
      // Make room for what the coach rules add: drop the day's last accessory.
      const dropAccessory = () => {
        const i = exercises.map((e) => e.role).lastIndexOf("accessory");
        if (i >= 0) exercises.splice(i, 1);
      };
      if (!thin && mcgill.length > 0 && !exercises.some((e) => mcgill.some((m) => m.id === e.exerciseId))) {
        dropAccessory();
        exercises = [
          ...mcgill.map((m) => ({
            exerciseId: m.id,
            sets: 1,
            repMin: m.tracking.startsWith("seconds") ? 15 : 6,
            repMax: m.tracking.startsWith("seconds") ? 15 : 6,
            restS: 20,
            supersetGroup: null,
            notes: "Primer: slow and controlled.",
            role: "primer" as const,
            progression: "reps_to_load" as const,
          })),
          ...exercises,
        ];
      }
      if (!hasCarry && carry && day === lastDay) {
        dropAccessory();
        exercises.push({ exerciseId: carry.id, sets: 2, repMin: 40, repMax: 40, restS: 60, supersetGroup: null, notes: null, role: "carry", progression: "time_distance" });
      }
      if (thin) exercises = exercises.slice(0, 1);
      if (noCarry) exercises = exercises.filter((e) => getExercise(e.exerciseId)?.pattern !== "carry");
      return { label: day.label, focus: day.focus, exercises };
    }),
  };
}

export function createFakeProvider(options: FakeProviderOptions = {}): AiProvider {
  const delay = options.chunkDelayMs ?? 12;
  let jsonCalls = 0;
  return {
    id: "fake",
    chatModel: "credo-fake",

    async *streamText(request) {
      const question = lastUser(request);
      if (question.includes("[fake:refuse]")) throw new AiError("refused");
      const answer = (options.chat ?? defaultFakeChat)(request);
      const chunks = answer.match(/\S+\s*|\s+/g) ?? [];
      const slow = question.includes("[fake:slow]");
      for (let i = 0; i < chunks.length; i++) {
        if (request.signal?.aborted) throw new AiError("aborted");
        if (question.includes("[fake:overloaded]") && i === 6) throw new AiError("overloaded");
        await sleep(slow ? 250 : delay, request.signal);
        yield chunks[i]!;
      }
    },

    async generateJson(request) {
      const call = jsonCalls++;
      if (request.signal?.aborted) throw new AiError("aborted");
      await sleep(Math.min(delay * 10, 400), request.signal);
      if (options.json) return options.json(request, call);
      return defaultFakePlan(request);
    },
  };
}
