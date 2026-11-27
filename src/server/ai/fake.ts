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

/** A sensible week from the catalogue: McGill primer, a squat or hinge, push, pull, lunge, carry. */
export function defaultFakePlan(request: AiJsonRequest): unknown {
  const text = request.messages.map((m) => m.content).join("\n");
  const catalogue = parseCatalogue(text);
  const days = Math.min(6, Math.max(2, requested(text, "Days per week", 3)));
  const minutes = requested(text, "Session minutes", 60);
  const pick = (pattern: string, n: number, skip: Set<string>) => {
    const pool = catalogue.filter((e) => e.pattern === pattern && !skip.has(e.id) && !e.tags.includes("mcgill"));
    pool.sort((a, b) => Number(b.favorite) - Number(a.favorite));
    return pool[n % Math.max(1, pool.length)];
  };
  const mcgill = catalogue.filter((e) => e.tags.includes("mcgill")).slice(0, 3);
  const thin = text.includes("[fake:thin-plan]");
  const noCarry = text.includes("[fake:no-carry]");
  const order = ["squat", "push", "pull", "hinge", "lunge", "carry"];
  const perDay = minutes <= 30 ? 4 : minutes <= 45 ? 5 : 6;
  return {
    name: "Durable Strength",
    summary: `${days} days a week of full-body strength built for the long game.`,
    description:
      "Each session opens with the McGill Big 3, then trains the big patterns, and finishes with a loaded carry. Add a rep before you add load; every fifth week is a lighter deload.",
    difficulty: "intermediate",
    progression: "double",
    blockWeeks: 4,
    days: Array.from({ length: thin ? 1 : days }, (_, d) => {
      const used = new Set<string>();
      const exercises: unknown[] = [];
      if (!thin) {
        for (const e of mcgill) {
          const timed = e.tracking.startsWith("seconds");
          exercises.push({
            exerciseId: e.id,
            sets: 2,
            repMin: timed ? 20 : 6,
            repMax: timed ? 30 : 8,
            restS: 30,
            supersetGroup: "primer",
            notes: "Primer: slow and controlled.",
          });
        }
      }
      const patterns = d % 2 === 0 ? order : ["hinge", "pull", "push", "squat", "lunge", "carry"];
      for (const pattern of patterns.slice(0, thin ? 1 : perDay)) {
        if (pattern === "carry" && noCarry) continue;
        const e = pick(pattern, d, used);
        if (!e) continue;
        used.add(e.id);
        const main = pattern === "squat" || pattern === "hinge";
        exercises.push({
          exerciseId: e.id,
          sets: main ? 4 : 3,
          repMin: pattern === "carry" ? 40 : main ? 5 : 8,
          repMax: pattern === "carry" ? 40 : main ? 8 : 12,
          restS: main ? 150 : pattern === "carry" ? 90 : 90,
          supersetGroup: null,
          notes: e.favorite ? "Your favourite, so it anchors this slot." : null,
        });
      }
      return { label: d % 2 === 0 ? `Day ${d + 1} · Squat and push` : `Day ${d + 1} · Hinge and pull`, focus: ["quads", "chest", "back"], exercises };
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
