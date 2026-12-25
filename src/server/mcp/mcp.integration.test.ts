import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { COLLECTION_NAMES, SINGLETON_ID, type CollectionName, type UserData } from "@/domain/types";
import { validateRecord } from "@/data/schemas";
import { EXERCISES as ALL_EXERCISES } from "@/domain/catalog/exercises";
import { buildDemoData } from "@/data/dev-seed";
import { requireDb } from "../db";
import { mcpTokens, mcpWrites } from "../db/schema";
import { readCollection, readRecord, writeRecords } from "../records";
import { syncForUser } from "../sync";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { ALL_TOOLS } from "./server";
import { createToken, revokeToken } from "./tokens";
import { appFetch, connectWithToken, createUser, MCP_URL, rpc } from "./test/harness";
import { MAX_TOOL_CALLS_PER_REQUEST } from "./tools/define";

const reachable = await setupTestDatabase();
afterAll(teardownTestDatabase);

type ToolResult = CallToolResult & { structuredContent?: Record<string, unknown> };

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> {
  return (await client.callTool({ name, arguments: args })) as ToolResult;
}

function text(r: ToolResult): string {
  return r.content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
}

async function ok(client: Client, name: string, args: Record<string, unknown> = {}) {
  const r = await call(client, name, args);
  if (r.isError) throw new Error(`${name} failed: ${text(r)}`);
  expect(r.structuredContent, name).toBeTruthy();
  return r.structuredContent!;
}

function toChangeSet(data: UserData): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const name of COLLECTION_NAMES) {
    if (name === "coachMessages") continue;
    const v = (data as unknown as Record<string, unknown>)[name];
    if (v == null) continue;
    out[name] = Array.isArray(v) ? v : [v];
  }
  return out;
}

async function pullAll(userId: string) {
  const res = await syncForUser(userId, { cursor: 0, userId });
  return res.changes as Record<string, Array<{ id: string }>>;
}

describe.skipIf(!reachable)("MCP server over Streamable HTTP", () => {
  let alice: string;
  let bob: string;
  let aliceRw: string;
  let aliceRead: string;
  let bobRw: string;
  let client: Client;
  let readClient: Client;
  let bobClient: Client;
  const now = Date.now();

  beforeAll(async () => {
    alice = await createUser();
    bob = await createUser();
    const demo = buildDemoData(now, 8);
    await writeRecords(alice, toChangeSet(demo));
    const bobProfile = { ...demo.profile!, name: "Bob", units: { mass: "kg" as const, distance: "km" as const }, updatedAt: now };
    await writeRecords(bob, { profile: [bobProfile] });
    aliceRw = (await createToken(alice, { name: "rw", scope: "read_write", expiresAt: null })).token;
    aliceRead = (await createToken(alice, { name: "ro", scope: "read", expiresAt: null })).token;
    bobRw = (await createToken(bob, { name: "bob", scope: "read_write", expiresAt: null })).token;
    client = await connectWithToken(aliceRw);
    readClient = await connectWithToken(aliceRead);
    bobClient = await connectWithToken(bobRw);
  }, 60_000);

  afterAll(async () => {
    await Promise.all([client?.close(), readClient?.close(), bobClient?.close()]);
  });

  it("negotiates initialize with name, version and instructions", () => {
    const info = client.getServerVersion();
    expect(info?.name).toBe("credo");
    expect(info?.version).toMatch(/^\d+\.\d+\.\d+/);
    const instructions = client.getInstructions() ?? "";
    expect(instructions).toMatch(/four pillars|strength 35%/i);
    expect(instructions).toMatch(/protein only/i);
    expect(instructions).toMatch(/SI/);
    expect(client.getServerCapabilities()?.tools).toBeTruthy();
  });

  it("lists every tool with schemas and correct annotations", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(ALL_TOOLS.map((t) => t.name).sort());
    for (const t of tools) {
      const def = ALL_TOOLS.find((d) => d.name === t.name)!;
      expect(t.description?.length, t.name).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe("object");
      expect(t.outputSchema?.type, t.name).toBe("object");
      expect(t.annotations?.readOnlyHint, t.name).toBe(def.kind === "read");
      if (def.kind === "read") expect(t.annotations?.destructiveHint).toBe(false);
    }
    expect(tools.find((t) => t.name === "delete_record")?.annotations?.destructiveHint).toBe(true);
    expect(tools.length).toBe(31);
  });

  it("answers ping and lists prompts", async () => {
    await expect(client.ping()).resolves.toBeTruthy();
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(expect.arrayContaining(["weekly_review", "plan_next_session", "why_score_changed"]));
    const p = await client.getPrompt({ name: "plan_next_session", arguments: { minutes: "40" } });
    expect(JSON.stringify(p.messages)).toContain("40 minutes");
  });

  it("runs every read tool against a seeded user", async () => {
    const profile = await ok(client, "get_profile");
    expect((profile.profile as { name: string }).name).toBe("Alex");
    expect(profile.units).toEqual({ mass: "lb", distance: "mi" });

    const scores = await ok(client, "get_scores");
    expect((scores.credo as { score: number | null }).score).toEqual(expect.any(Number));
    expect((scores.pillars as unknown[]).length).toBe(4);

    const history = await ok(client, "get_score_history", { weeks: 4 });
    expect((history.weeks as unknown[]).length).toBe(4);

    const strength = await ok(client, "get_strength_breakdown");
    expect((strength.subscores as unknown[]).length).toBe(8);
    expect(strength.unit).toBe("lb");

    const workouts = await ok(client, "list_workouts", { limit: 3 });
    const list = workouts.workouts as Array<{ id: string }>;
    expect(list.length).toBe(3);
    expect(workouts.nextCursor).toBe("3");
    const page2 = await ok(client, "list_workouts", { limit: 3, cursor: "3" });
    expect((page2.workouts as Array<{ id: string }>)[0]!.id).not.toBe(list[0]!.id);

    const workout = await ok(client, "get_workout", { workout_id: list[0]!.id });
    const exercises = (workout.workout as { exercises: Array<{ exerciseId: string }> }).exercises;
    expect(exercises.length).toBeGreaterThan(0);
    const exerciseId = exercises[0]!.exerciseId;

    const exHistory = await ok(client, "get_exercise_history", { exercise_id: exerciseId, limit: 5 });
    expect((exHistory.sessions as unknown[]).length).toBeGreaterThan(0);

    await ok(client, "get_personal_records");
    const program = await ok(client, "get_program");
    expect(program.program).toBeTruthy();
    expect(((program.nextSession as { exercises: unknown[] }).exercises).length).toBeGreaterThan(0);
    const first = (program.nextSession as { exercises: Array<{ workingSets: Array<{ targetRir: number | null }> }> }).exercises.find((e) => e.workingSets.length > 0)!;
    expect(first.workingSets[0]!.targetRir).toEqual(expect.any(Number));
    const volume = await ok(client, "get_volume");
    expect((volume.weeks as unknown[]).length).toBeGreaterThanOrEqual(4);
    expect(volume.thisWeek).toBeTruthy();
    const block = await ok(client, "get_block_status");
    expect((block.block as { detail: string }).detail).toEqual(expect.any(String));
    const programs = await ok(client, "list_programs");
    expect((programs.library as unknown[]).length).toBeGreaterThanOrEqual(6);

    const recovery = await ok(client, "get_recovery");
    expect((recovery.regions as unknown[]).length).toBe(6);
    await ok(client, "get_progression_insights");

    const cardio = await ok(client, "list_cardio_sessions");
    expect(cardio.distanceUnit).toBe("mi");
    const summary = await ok(client, "get_cardio_summary", { weeks: 4 });
    expect((summary.weeks as unknown[]).length).toBe(4);
    expect((summary.vo2max as { value: number }).value).toBe(44);

    await ok(client, "get_stability_summary");
    const protein = await ok(client, "get_protein", { from: new Date(now - 6 * 86_400_000).toISOString().slice(0, 10) });
    expect((protein.days as unknown[]).length).toBeGreaterThanOrEqual(6);
    expect(protein.targetGrams).toEqual(expect.any(Number));

    const benchmarks = await ok(client, "list_benchmarks");
    const vo2 = (benchmarks.benchmarks as Array<{ id: string; latest: { percentile: number | null } | null }>).find((b) => b.id === "vo2max");
    expect(vo2?.latest?.percentile).toEqual(expect.any(Number));

    const search = await ok(client, "search_exercises", { query: "bench" });
    expect((search.exercises as Array<{ id: string }>).some((e) => e.id === "bench_press")).toBe(true);
    const filtered = await ok(client, "search_exercises", { muscle: "glutes", at_my_gym: true, limit: 5 });
    expect((filtered.exercises as unknown[]).length).toBe(5);
    const ex = await ok(client, "get_exercise", { exercise_id: "goblet_squat" });
    expect(((ex.exercise as { cues: string[] }).cues).length).toBeGreaterThan(0);
  }, 60_000);

  it("rejects bad tool input with a helpful message", async () => {
    const r1 = await call(client, "get_score_history", { weeks: 500 });
    expect(r1.isError).toBe(true);
    const r2 = await call(client, "get_exercise", { exercise_id: "bench_pres" });
    expect(r2.isError).toBe(true);
    expect(text(r2)).toMatch(/bench_press/);
    const r3 = await call(client, "get_workout", { workout_id: "nope" });
    expect(r3.isError).toBe(true);
    const r4 = await call(client, "list_workouts", { cursor: "-3" });
    expect(r4.isError).toBe(true);
  });

  it("runs every write tool: records exist, are schema-valid and reach /api/sync", async () => {
    const before = new Set(Object.values(await pullAll(alice)).flat().map((r) => r.id));

    const wk = await ok(client, "log_workout", {
      name: "MCP push day",
      started_at: new Date(now - 2 * 3_600_000).toISOString(),
      duration_min: 50,
      exercises: [
        { exercise_id: "bench_press", sets: [{ weight: 95, reps: 8, warmup: true }, { weight: 400, reps: 5, rir: 1 }, { weight: 405, reps: 5 }] },
        { exercise_id: "plank", sets: [{ duration_s: 60 }] },
        { exercise_id: "farmer_carry", sets: [{ weight: 70, distance_m: 40 }] },
      ],
    });
    const workoutId = wk.workoutId as string;
    // 400 lb bench is far above the demo history: it must register as a PR, in lb.
    expect((wk.prs as Array<{ exerciseId: string; set: { weight: number } }>)[0]).toMatchObject({ exerciseId: "bench_press", set: { weight: 405 } });
    const stored = await readRecord(alice, "workouts", workoutId);
    expect(stored?.status).toBe("completed");
    expect(stored?.exercises[0]!.sets[1]!.massKg).toBeCloseTo(181.437, 2);
    expect(stored?.bodyMassKg).toBeGreaterThan(50);

    const cardio = await ok(client, "log_cardio_session", { type: "run", protocol: "zone2", duration_min: 40, distance: 4, avg_hr: 135 });
    const run = await readRecord(alice, "cardioSessions", cardio.sessionId as string);
    expect(run?.distanceM).toBeCloseTo(6437.4, 0);

    const protein = await ok(client, "log_protein", { grams: 32, label: "Shake" });
    expect(protein.dayTotalGrams).toBeGreaterThanOrEqual(32);

    const bm = await ok(client, "log_benchmark", { benchmark_id: "back_squat", weight: 225, reps: 5 });
    expect(bm.unit).toBe("lb");
    expect(bm.value).toBeCloseTo(262.5, 0);
    const pu = await ok(client, "log_benchmark", { benchmark_id: "pull_ups", value: 12 });
    expect(pu.percentile).toEqual(expect.any(Number));

    const metric = await ok(client, "log_body_metric", { kind: "weight", value: 180 });
    expect(metric.storedValue).toBeCloseTo(81.647, 2);
    const metricKg = await ok(client, "log_body_metric", { kind: "weight", value: 82, unit: "kg" });
    expect(metricKg.storedValue).toBe(82);

    const pref = await ok(client, "set_exercise_preference", { exercise_id: "goblet_squat", favorite: true, note: "heels elevated" });
    expect(pref).toMatchObject({ favorite: true, avoid: false, note: "heels elevated" });
    const avoid = await ok(client, "set_exercise_preference", { exercise_id: "goblet_squat", avoid: true });
    expect(avoid).toMatchObject({ favorite: false, avoid: true, note: "heels elevated" });

    const created = await ok(client, "create_program", {
      name: "MCP two-day",
      days: [
        { label: "A", exercises: [{ exercise_id: "back_squat", sets: 3, rep_min: 5, rep_max: 5 }, { exercise_id: "bench_press", sets: 3, rep_min: 5, rep_max: 8 }] },
        { label: "B", exercises: [{ exercise_id: "deadlift", sets: 2, rep_min: 5, rep_max: 5 }, { exercise_id: "pullup", sets: 3, rep_min: 5, rep_max: 10 }] },
      ],
    });
    const programId = created.programId as string;
    const bad = await call(client, "create_program", { name: "x", days: [{ label: "A", exercises: [{ exercise_id: "squatz", sets: 3, rep_min: 5, rep_max: 5 }] }] });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toMatch(/Did you mean|search_exercises/);

    const act = await ok(client, "set_active_program", { program_id: programId });
    expect(act.programId).toBe(programId);
    expect((await readRecord(alice, "programState", SINGLETON_ID))?.activeProgramId).toBe(programId);
    const lib = await ok(client, "set_active_program", { program_id: "longevity_foundations_3day" });
    expect(lib.created).toBe(true);
    const again = await ok(client, "set_active_program", { program_id: lib.programId as string });
    expect(again.created).toBe(false);

    // Everything is schema-valid and arrives in a sync pull.
    const pulled = await pullAll(alice);
    const ids: Array<[CollectionName, string]> = [
      ["workouts", workoutId],
      ["cardioSessions", cardio.sessionId as string],
      ["proteinEntries", protein.entryId as string],
      ["benchmarkResults", bm.resultId as string],
      ["bodyMetrics", metric.metricId as string],
      ["exerciseSettings", "goblet_squat"],
      ["programs", programId],
      ["programState", SINGLETON_ID],
    ];
    for (const [collection, id] of ids) {
      const row = (pulled[collection] ?? []).find((r) => r.id === id);
      expect(row, `${collection}/${id} in pull`).toBeTruthy();
      expect(validateRecord(collection, row, 0).ok, `${collection}/${id} valid`).toBe(true);
      if (collection !== "exerciseSettings" && collection !== "programState") expect(before.has(id)).toBe(false);
    }
  }, 60_000);

  describe("import_history", () => {
    let carol: string;
    let carolClient: Client;
    beforeAll(async () => {
      carol = await createUser();
      carolClient = await connectWithToken((await createToken(carol, { name: "carol", scope: "read_write", expiresAt: null })).token);
    });
    afterAll(() => carolClient?.close());

    const at = now - 200 * 86_400_000;
    const sync = { createdAt: at, updatedAt: at + 3_600_000 };
    const custom = {
      id: "import-custom-1",
      ...sync,
      definition: {
        ...ALL_EXERCISES.find((e) => e.id === "leg_press")!,
        id: "import-custom-1",
        name: "Machine Leg Press",
      },
    };
    const workout = (id: string, exerciseId: string, more: object = {}) => ({
      id,
      ...sync,
      status: "completed",
      kind: "strength",
      name: "Old session",
      startedAt: at,
      endedAt: at + 3_600_000,
      bodyMassKg: 0,
      warmupDone: false,
      exercises: [
        {
          id: `${id}-e`,
          exerciseId,
          target: { sets: 1, repMin: 5, repMax: 5, restS: 90 },
          sets: [{ id: `${id}-s`, kind: "working", massKg: 100, reps: 5, completedAt: at + 600_000 }],
        },
      ],
      ...more,
    });
    const ride = { id: "import-ride-1", ...sync, type: "cycle", protocol: "free", startedAt: at, durationS: 1800, source: "import" };

    it("adds records as given, and a repeat adds nothing", async () => {
      const args = { custom_exercises: [custom], workouts: [workout("import-w1", custom.id)], cardio_sessions: [ride] };
      expect(await ok(carolClient, "import_history", args)).toMatchObject({
        added: { customExercises: 1, workouts: 1, cardioSessions: 1 },
        alreadyThere: 0,
      });
      expect(await readRecord(carol, "workouts", "import-w1")).toEqual(args.workouts[0]);
      expect((await pullAll(carol)).cardioSessions?.map((r) => r.id)).toContain(ride.id);
      expect(await ok(carolClient, "import_history", args)).toMatchObject({ added: { workouts: 0 }, alreadyThere: 3 });
      // The custom exercise is now known to later calls and to the read tools.
      await ok(carolClient, "import_history", { workouts: [workout("import-w2", custom.id)] });
      expect((await ok(carolClient, "get_exercise_history", { exercise_id: custom.id })).sessions).toHaveLength(2);
      expect(await readRecord(alice, "workouts", "import-w1")).toBeNull();
    });

    it("never changes or revives what is already there", async () => {
      const newer = { ...workout("import-w1", "bench_press"), name: "Changed", updatedAt: now };
      expect(await ok(carolClient, "import_history", { workouts: [newer] })).toMatchObject({ added: { workouts: 0 }, alreadyThere: 1 });
      expect((await readRecord(carol, "workouts", "import-w1"))?.name).toBe("Old session");
      await ok(carolClient, "delete_record", { kind: "workouts", id: "import-w2" });
      await ok(carolClient, "import_history", { workouts: [{ ...workout("import-w2", custom.id), updatedAt: Date.now() + 60_000 }] });
      expect(await readRecord(carol, "workouts", "import-w2")).toBeNull();
    });

    it("saves nothing when a record is wrong", async () => {
      const good = workout("import-good", "bench_press");
      const cases: Array<[Record<string, unknown>, RegExp]> = [
        [{ workouts: [good, workout("import-x", "bench_pres")] }, /bench_press/],
        [{ workouts: [good, workout("import-x", "bench_press", { surprise: 1 })] }, /workouts\[1\] is not valid/],
        [{ workouts: [good, workout("import-x", "bench_press", { status: "active", endedAt: null })] }, /Only completed/],
        [{ workouts: [good], cardio_sessions: [{ ...ride, id: "import-x", startedAt: now + 86_400_000 }] }, /future/],
        [{ workouts: [good, workout("import-x", "bench_press", { deletedAt: at })] }, /Deleted records/],
        [{ workouts: [good], custom_exercises: [{ ...custom, id: "bench_press", definition: { ...custom.definition, id: "bench_press" } }] }, /own exercises/],
        [{ workouts: [good], custom_exercises: [{ ...custom, id: "import-x" }] }, /same id/],
        [{}, /at least one/],
      ];
      for (const [args, message] of cases) {
        const r = await call(carolClient, "import_history", args);
        expect(r.isError, String(message)).toBe(true);
        expect(text(r)).toMatch(message);
      }
      expect(await readRecord(carol, "workouts", "import-good")).toBeNull();
    });

    it("needs a read and write connection", async () => {
      const r = await call(readClient, "import_history", { cardio_sessions: [ride] });
      expect(r.isError).toBe(true);
      expect(await readRecord(alice, "cardioSessions", ride.id)).toBeNull();
    });
  });

  it("days: an explicit timezone decides 'today', and the user's own today is never 'in the future'", async () => {
    const zones = ["Pacific/Kiritimati", "Pacific/Pago_Pago"]; // UTC+14 and UTC−11
    for (const timezone of zones) {
      const expected = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(Date.now());
      const p = await ok(client, "log_protein", { grams: 5, timezone });
      expect(p.day).toBe(expected);
      const day = await ok(client, "get_protein", { timezone });
      expect((day.days as { day: string }[])[0]!.day).toBe(expected);
      // The same day passed explicitly is accepted, whatever the server's own date.
      expect((await ok(client, "log_body_metric", { kind: "steps", value: 1000, day: expected })).day).toBe(expected);
    }
    const bad = await call(client, "log_protein", { grams: 5, timezone: "Mars/Olympus" });
    expect(bad.isError).toBe(true);
    const future = await call(client, "log_protein", { grams: 5, day: "2999-01-01" });
    expect(text(future)).toMatch(/future/);
  });

  it("a JSON-RPC batch cannot multiply the work of one rate-limited request", async () => {
    const batch = Array.from({ length: 12 }, (_, i) => ({
      jsonrpc: "2.0",
      id: i + 1,
      method: "tools/call",
      params: { name: "get_scores", arguments: {} },
    }));
    const res = await appFetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-03-26",
        Authorization: `Bearer ${aliceRw}`,
      },
      body: JSON.stringify(batch),
    });
    const text = await res.text();
    if (res.status !== 200) {
      // Protocol versions without batching refuse the whole batch: equally fine.
      expect(res.status).toBeGreaterThanOrEqual(400);
      return;
    }
    const results = JSON.parse(text) as { result: { isError?: boolean; content: { text: string }[] } }[];
    expect(results).toHaveLength(12);
    expect(results.filter((r) => !r.result.isError)).toHaveLength(MAX_TOOL_CALLS_PER_REQUEST);
    expect(results.at(-1)!.result.content[0]!.text).toMatch(/At most/);
  });

  it("read-only tokens cannot write", async () => {
    const countBefore = (await readCollection(alice, "proteinEntries")).length;
    const r = await call(readClient, "log_protein", { grams: 20 });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/read-only/);
    expect((await readCollection(alice, "proteinEntries")).length).toBe(countBefore);
    // Reads still work.
    await ok(readClient, "get_profile");
  });

  it("keeps users apart", async () => {
    const mine = await ok(bobClient, "get_profile");
    expect((mine.profile as { name: string }).name).toBe("Bob");
    const aliceWorkout = (await readCollection(alice, "workouts"))[0]!;
    const r = await call(bobClient, "get_workout", { workout_id: aliceWorkout.id });
    expect(r.isError).toBe(true);
    const list = await ok(bobClient, "list_workouts", { from: "2000-01-01" });
    expect(list.total).toBe(0);
    // Bob's write lands in Bob's data only.
    const aliceProtein = (await readCollection(alice, "proteinEntries")).length;
    const p = await ok(bobClient, "log_protein", { grams: 40 });
    expect(await readRecord(bob, "proteinEntries", p.entryId as string)).toBeTruthy();
    expect(await readRecord(alice, "proteinEntries", p.entryId as string)).toBeNull();
    expect((await readCollection(alice, "proteinEntries")).length).toBe(aliceProtein);
    // Bob cannot undo Alice's MCP writes.
    const aliceEntry = (await requireDb().select().from(mcpWrites).where(eq(mcpWrites.userId, alice)).limit(1))[0]!;
    const del = await call(bobClient, "delete_record", { kind: aliceEntry.collection, id: aliceEntry.recordId });
    expect(del.isError).toBe(true);
  });

  it("delete_record only undoes recent MCP writes", async () => {
    const p = await ok(client, "log_protein", { grams: 11, label: "oops" });
    const id = p.entryId as string;
    const del = await ok(client, "delete_record", { kind: "proteinEntries", id });
    expect(del.deleted).toBe(true);
    expect(await readRecord(alice, "proteinEntries", id)).toBeNull();
    const pulled = await pullAll(alice);
    expect((pulled.proteinEntries ?? []).find((r) => r.id === id)).toMatchObject({ deletedAt: expect.any(Number) });

    // A record created in the app (not through MCP) cannot be deleted.
    const appEntry = (await readCollection(alice, "proteinEntries")).find((e) => e.id.startsWith("demo-"))!;
    const r1 = await call(client, "delete_record", { kind: "proteinEntries", id: appEntry.id });
    expect(r1.isError).toBe(true);
    expect(await readRecord(alice, "proteinEntries", appEntry.id)).toBeTruthy();

    // An MCP write older than 24 hours cannot be deleted either.
    const old = await ok(client, "log_protein", { grams: 12 });
    await requireDb()
      .update(mcpWrites)
      .set({ createdAt: Date.now() - 25 * 3_600_000 })
      .where(and(eq(mcpWrites.userId, alice), eq(mcpWrites.recordId, old.entryId as string)));
    const r2 = await call(client, "delete_record", { kind: "proteinEntries", id: old.entryId });
    expect(r2.isError).toBe(true);
    expect(text(r2)).toMatch(/24 hours/);
  });

  it("answers 401 with WWW-Authenticate for missing, malformed, unknown, revoked and expired tokens", async () => {
    const none = await rpc(null, "tools/list");
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toMatch(/^Bearer .*resource_metadata="http:\/\/localhost:3202\/\.well-known\/oauth-protected-resource\/api\/mcp"/);

    const malformed = await rpc("credo_pat_short", "tools/list");
    expect(malformed.status).toBe(401);
    expect(malformed.headers.get("www-authenticate")).toMatch(/error="invalid_token"/);

    const basic = await rpc(null, "tools/list", {}, { Authorization: "Basic abc" });
    expect(basic.status).toBe(401);

    const unknown = await rpc(`credo_pat_${"A".repeat(43)}`, "tools/list");
    expect(unknown.status).toBe(401);

    const { token, summary } = await createToken(alice, { name: "temp", scope: "read", expiresAt: null });
    expect((await rpc(token, "tools/list")).status).toBe(200);
    await revokeToken(alice, summary.id);
    expect((await rpc(token, "tools/list")).status).toBe(401);

    const expired = await createToken(alice, { name: "exp", scope: "read", expiresAt: Date.now() + 1_000 });
    await requireDb().update(mcpTokens).set({ expiresAt: Date.now() - 1 }).where(eq(mcpTokens.id, expired.summary.id));
    expect((await rpc(expired.token, "tools/list")).status).toBe(401);

    // Only a hash is stored.
    const [row] = await requireDb().select().from(mcpTokens).where(eq(mcpTokens.id, expired.summary.id));
    expect(JSON.stringify(row)).not.toContain(expired.token);
  });

  it("speaks JSON-RPC to a plain client and enforces transport rules", async () => {
    const res = await rpc(aliceRw, "tools/call", { name: "get_profile", arguments: {} });
    expect(res.status).toBe(200);
    expect((res.body as { result: { structuredContent: { profile: { name: string } } } }).result.structuredContent.profile.name).toBe("Alex");

    const unknownMethod = await rpc(aliceRw, "nope/nothing");
    expect((unknownMethod.body as { error: { code: number } }).error.code).toBe(-32601);

    const get = await appFetch(MCP_URL, { method: "GET", headers: { Authorization: `Bearer ${aliceRw}`, Accept: "text/event-stream" } });
    expect(get.status).toBe(405);
    const del = await appFetch(MCP_URL, { method: "DELETE", headers: { Authorization: `Bearer ${aliceRw}` } });
    expect(del.status).toBe(405);

    const evil = await rpc(aliceRw, "tools/list", {}, { Origin: "https://evil.example" });
    expect(evil.status).toBe(403);
    const claude = await rpc(aliceRw, "tools/list", {}, { Origin: "https://claude.ai" });
    expect(claude.status).toBe(200);
    expect(claude.headers.get("access-control-allow-origin")).toBe("https://claude.ai");

    const badVersion = await rpc(aliceRw, "tools/list", {}, { "MCP-Protocol-Version": "1999-01-01" });
    expect(badVersion.status).toBe(400);
  });

  it("rate limits per token", async () => {
    const { token, summary } = await createToken(alice, { name: "rl", scope: "read", expiresAt: null });
    expect((await rpc(token, "ping")).status).toBe(200);
    await requireDb().execute(sql`update rate_limit set count = 1000 where key = ${`app:mcp:pat:${summary.id}`}`);
    const limited = await rpc(token, "ping");
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // Other tokens are unaffected.
    expect((await rpc(aliceRw, "ping")).status).toBe(200);
  });

  it("updates last-used coarsely", async () => {
    const { token, summary } = await createToken(alice, { name: "lu", scope: "read", expiresAt: null });
    await rpc(token, "ping");
    const [a] = await requireDb().select().from(mcpTokens).where(eq(mcpTokens.id, summary.id));
    expect(a!.lastUsedAt).toEqual(expect.any(Number));
    await rpc(token, "ping");
    const [b] = await requireDb().select().from(mcpTokens).where(eq(mcpTokens.id, summary.id));
    expect(b!.lastUsedAt).toBe(a!.lastUsedAt);
  });
});
