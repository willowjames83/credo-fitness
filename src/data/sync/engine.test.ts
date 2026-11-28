// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { CollectionName } from "@/domain/types";
import { getDb, getMeta, resetDbForTests, setMeta } from "../db";
import { create, get, put, update } from "../repo";
import { countDirty } from "../sync-support";
import { SYNC_META, backoffDelay, createSyncEngine, type SyncEngineDeps } from "./engine";
import type { SessionInfo, SyncRequestBody, SyncResult, SyncTransport } from "./transport";
import { sampleRecords } from "./test-fixtures";

type Row = { collection: CollectionName; data: { id: string; updatedAt: number }; seq: number };

/** In-memory stand-in for POST /api/sync with the server's LWW rules. */
class FakeServer implements SyncTransport {
  rows = new Map<string, Row>();
  seq = 0;
  calls: SyncRequestBody[] = [];
  session: SessionInfo | null = { userId: "user-a", email: "a@example.com" };
  /** Queue of forced results (consumed before normal handling). */
  forced: SyncResult[] = [];
  onSync?: (body: SyncRequestBody) => Promise<void> | void;
  concurrent = 0;
  maxConcurrent = 0;
  pageSize = 1_000;
  /** The server database's epoch (`null`: an older server that sends none). */
  epoch: string | null = null;

  seed<T extends { id: string; updatedAt: number }>(collection: CollectionName, data: T) {
    this.rows.set(`${collection}/${data.id}`, { collection, data, seq: ++this.seq });
  }

  async getSession() {
    return this.session;
  }

  async sync(body: SyncRequestBody): Promise<SyncResult> {
    this.calls.push(structuredClone(body));
    this.concurrent++;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.concurrent);
    try {
      await new Promise((r) => setTimeout(r, 5));
      await this.onSync?.(body);
      const forced = this.forced.shift();
      if (forced) return forced;
      if (!this.session) return { ok: false, kind: "unauthorized" };
      if (body.userId && body.userId !== this.session.userId) return { ok: false, kind: "user_mismatch" };
      const accepted: { collection: CollectionName; id: string; updatedAt: number }[] = [];
      const lost: string[] = [];
      const mine = new Set<number>();
      // Like the server: a cursor beyond everything stored means the server lost data.
      const maxSeq = Math.max(0, ...[...this.rows.values()].map((r) => r.seq));
      const cursorReset =
        body.cursor > 0 && ((body.epoch !== undefined && this.epoch !== null && body.epoch !== this.epoch) || body.cursor > maxSeq);
      const from = cursorReset ? 0 : body.cursor;
      for (const [collection, records] of Object.entries(body.changes) as [CollectionName, { id: string; updatedAt: number }[]][]) {
        for (const r of records) {
          const key = `${collection}/${r.id}`;
          const existing = this.rows.get(key);
          if (!existing || r.updatedAt > existing.data.updatedAt) {
            const seq = ++this.seq;
            this.rows.set(key, { collection, data: structuredClone(r), seq });
            accepted.push({ collection, id: r.id, updatedAt: r.updatedAt });
            mine.add(seq);
          } else lost.push(key);
        }
      }
      const after = [...this.rows.values()].filter((r) => r.seq > from).sort((a, b) => a.seq - b.seq);
      const page = after.slice(0, this.pageSize);
      const changes: Record<string, unknown[]> = {};
      for (const r of page) if (!mine.has(r.seq)) (changes[r.collection] ??= []).push(structuredClone(r.data));
      for (const key of lost) {
        const r = this.rows.get(key)!;
        if (!page.includes(r)) (changes[r.collection] ??= []).push(structuredClone(r.data));
      }
      return {
        ok: true,
        body: {
          cursor: page.at(-1)?.seq ?? from,
          changes,
          accepted,
          hasMore: after.length > page.length,
          userId: this.session.userId,
          ...(this.epoch ? { epoch: this.epoch } : {}),
          ...(cursorReset ? { cursorReset: true } : {}),
        },
      };
    } finally {
      this.concurrent--;
    }
  }
}

interface Timer {
  fn: () => void;
  ms: number;
  id: number;
}

function harness(overrides: Partial<SyncEngineDeps> = {}) {
  const server = new FakeServer();
  const timers: Timer[] = [];
  let nextId = 1;
  const features = { accounts: true, ai: false, billing: false };
  let online = true;
  const engine = createSyncEngine({
    transport: server,
    loadFeatures: async () => features,
    now: () => 42_000,
    isOnline: () => online,
    isVisible: () => true,
    setTimer: (fn, ms) => {
      const t = { fn, ms, id: nextId++ };
      timers.push(t);
      return t.id;
    },
    clearTimer: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    random: () => 0.5,
    withLock: (fn) => fn(),
    ...overrides,
  });
  return {
    engine,
    server,
    timers,
    features,
    setOnline: (v: boolean) => {
      online = v;
    },
    retryTimers: () => timers.filter((t) => t.ms < 60_000),
  };
}

const samples = sampleRecords(1_000);

beforeEach(async () => {
  await resetDbForTests();
});

function signIn(h: ReturnType<typeof harness>, session = h.server.session!) {
  return h.engine.signedIn(session);
}

describe("sync engine", () => {
  it("pushes dirty records, marks them clean and persists the cursor", async () => {
    const h = harness();
    await create("proteinEntries", { day: "2026-11-27", loggedAt: 1, grams: 30, label: null, sourceId: null });
    await create("proteinPresets", { name: "Shake", grams: 30 });
    expect(await countDirty()).toBe(2);

    await signIn(h);
    expect(h.server.rows.size).toBe(2);
    expect(await countDirty()).toBe(0);
    const cursor = await getMeta<number>(SYNC_META.cursor);
    expect(cursor).toBe(2);
    expect(h.engine.getStatus()).toMatchObject({ state: "idle", pending: 0, lastSyncedAt: 42_000, error: null });

    // The next cycle sends the stored cursor and nothing to push.
    await h.engine.syncNow();
    expect(h.server.calls.at(-1)).toMatchObject({ cursor: 2, changes: {}, userId: "user-a" });
  });

  it("re-pushes everything when the server lost its data (cursor beyond the server's max)", async () => {
    const h = harness();
    await create("proteinEntries", { day: "2026-11-27", loggedAt: 1, grams: 30, label: null, sourceId: null });
    await create("proteinPresets", { name: "Shake", grams: 30 });
    await signIn(h);
    expect(await getMeta<number>(SYNC_META.cursor)).toBe(2);

    // The server database is reset: no rows, sequence restarted. One row arrives from elsewhere.
    h.server.rows.clear();
    h.server.seq = 0;
    h.server.seed("proteinPresets", { ...samples.proteinPresets, id: "pp-remote", updatedAt: 2_000 });

    await h.engine.syncNow();
    // The reset page came from zero (the remote row arrived), then everything local went back up.
    expect(await getDb().proteinPresets.get("pp-remote")).toBeTruthy();
    expect(h.server.rows.size).toBe(3);
    expect(await countDirty()).toBe(0);
    expect(await getMeta<number>(SYNC_META.cursor)).toBe(h.server.seq);
    // And it settles: the next cycle is an ordinary one.
    const calls = h.server.calls.length;
    await h.engine.syncNow();
    expect(h.server.calls.length).toBe(calls + 1);
    expect(h.server.calls.at(-1)).toMatchObject({ changes: {} });
  });

  it("re-pulls and re-pushes when the server epoch changes, even if its sequence caught up", async () => {
    const h = harness();
    h.server.epoch = "epoch-1";
    await create("proteinPresets", { name: "Shake", grams: 30 });
    await signIn(h);
    expect(await getMeta<string>(SYNC_META.epoch)).toBe("epoch-1");
    expect(h.server.calls.at(-1)?.epoch).toBeUndefined();

    // A new database whose sequence is already past our cursor: only the epoch tells.
    h.server.rows.clear();
    h.server.epoch = "epoch-2";
    for (let i = 0; i < 4; i++) h.server.seed("proteinPresets", { ...samples.proteinPresets, id: `pp-new-${i}`, updatedAt: 2_000 });
    await h.engine.syncNow();
    expect(h.server.calls.find((c) => c.epoch === "epoch-1")).toBeTruthy();
    expect(await getDb().proteinPresets.count()).toBe(5);
    expect(h.server.rows.size).toBe(5);
    expect(await getMeta<string>(SYNC_META.epoch)).toBe("epoch-2");
    expect(await countDirty()).toBe(0);
  });

  it("pulls remote records and pages until hasMore is false", async () => {
    const h = harness();
    h.server.pageSize = 2;
    for (let i = 0; i < 5; i++) h.server.seed("proteinPresets", { ...samples.proteinPresets, id: `pp-${i}`, updatedAt: 1_000 + i });
    await signIn(h);
    expect(h.server.calls).toHaveLength(3);
    expect((await getDb().proteinPresets.count())).toBe(5);
    expect(await countDirty()).toBe(0);
    expect(await getMeta(SYNC_META.cursor)).toBe(5);
  });

  it("keeps a record dirty when it changed while its push was in flight", async () => {
    const h = harness();
    const preset = await create("proteinPresets", { name: "Shake", grams: 30 });
    h.server.onSync = async (body) => {
      if (body.changes.proteinPresets) await update("proteinPresets", preset.id, { grams: 35 });
    };
    await signIn(h);
    // The pushed version was accepted, but the newer local edit must still go out.
    expect(await countDirty()).toBe(1);
    h.server.onSync = undefined;
    await h.engine.syncNow();
    expect(await countDirty()).toBe(0);
    expect((h.server.rows.get(`proteinPresets/${preset.id}`)!.data as unknown as { grams: number }).grams).toBe(35);
  });

  it("is single-flight: concurrent calls coalesce into one follow-up cycle", async () => {
    const h = harness();
    await signIn(h);
    const before = h.server.calls.length;
    const calls = [h.engine.syncNow(), h.engine.syncNow(), h.engine.syncNow()];
    await Promise.all(calls);
    expect(h.server.maxConcurrent).toBe(1);
    expect(h.server.calls.length - before).toBe(2);
  });

  it("backs off exponentially on failure and resets after success", async () => {
    expect([1, 2, 3, 4, 10].map((n) => backoffDelay(n, () => 0.5))).toEqual([5_000, 10_000, 20_000, 40_000, 300_000]);
    expect(backoffDelay(1, () => 0)).toBe(4_000);
    expect(backoffDelay(1, () => 1)).toBe(6_000);

    const h = harness();
    await signIn(h);
    const network: SyncResult = { ok: false, kind: "network", message: "down" };
    h.server.forced.push(network, network, network);

    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: "error", error: { code: "network" } });
    expect(h.retryTimers().map((t) => t.ms)).toEqual([5_000]);

    // (A retry firing calls syncNow; call it directly so the test can await the cycle.)
    await h.engine.syncNow();
    expect(h.retryTimers().map((t) => t.ms)).toEqual([10_000]);
    await h.engine.syncNow();
    expect(h.retryTimers().map((t) => t.ms)).toEqual([20_000]);

    await h.engine.syncNow(); // succeeds
    expect(h.engine.getStatus().state).toBe("idle");
    expect(h.retryTimers()).toHaveLength(0);
    h.server.forced.push(network);
    await h.engine.syncNow();
    expect(h.retryTimers().map((t) => t.ms)).toEqual([5_000]);
  });

  it("honours Retry-After when rate limited", async () => {
    const h = harness();
    await signIn(h);
    h.server.forced.push({ ok: false, kind: "rate_limited", retryAfterS: 30 });
    await h.engine.syncNow();
    expect(h.retryTimers().map((t) => t.ms)).toEqual([30_000]);
  });

  it("stops cleanly when the session is gone (401) or accounts are disabled", async () => {
    const h = harness();
    await signIn(h);
    h.server.session = null;
    await h.engine.syncNow();
    expect(h.engine.getStatus().state).toBe("signed_out");
    expect(await getMeta(SYNC_META.active)).toBe(false);
    const n = h.server.calls.length;
    await h.engine.syncNow();
    expect(h.server.calls.length).toBe(n); // no more requests while signed out
    expect(h.retryTimers()).toHaveLength(0);

    const d = harness();
    d.features.accounts = false;
    await d.engine.signedIn(d.server.session!);
    await d.engine.syncNow();
    expect(d.engine.getStatus().state).toBe("disabled");
    expect(d.server.calls).toHaveLength(0);
  });

  it("does nothing while offline", async () => {
    const h = harness();
    h.setOnline(false);
    await h.engine.signedIn(h.server.session!);
    await h.engine.syncNow();
    expect(h.engine.getStatus().state).toBe("offline");
    expect(h.server.calls).toHaveLength(0);
  });

  it("adopts guest data on first sign-in and merges singletons by updatedAt", async () => {
    const h = harness();
    h.server.seed("profile", { ...samples.profile, name: "Server", updatedAt: 9_999_999_999_999 });
    h.server.seed("cardioSessions", samples.cardioSessions);
    // Guest data written before any account existed, then marked clean (e.g. a restored backup).
    await put("preferences", { ...samples.preferences });
    await getDb().dirty.clear();
    await create("proteinPresets", { name: "Guest preset", grams: 25 });
    await put("profile", { ...samples.profile, name: "Guest" });

    expect(await signIn(h)).toBe("ok");
    const pushed = h.server.calls[0]!.changes;
    expect(Object.keys(pushed).sort()).toEqual(["preferences", "profile", "proteinPresets"]);
    expect((await get("profile", "me"))?.name).toBe("Server");
    expect(await get("cardioSessions", "c-1")).toEqual(samples.cardioSessions);
    expect(h.server.rows.has("preferences/me")).toBe(true);
    expect(await getMeta(SYNC_META.userId)).toBe("user-a");
  });

  it("converges on the server copy when a push loses on an exact updatedAt tie", async () => {
    const h = harness();
    h.server.seed("proteinPresets", { ...samples.proteinPresets, name: "Server copy" });
    await getDb().proteinPresets.put({ ...samples.proteinPresets, name: "Local copy" });
    await getDb().dirty.put({ collection: "proteinPresets", id: samples.proteinPresets.id, updatedAt: samples.proteinPresets.updatedAt });
    await signIn(h);
    expect((await get("proteinPresets", samples.proteinPresets.id))?.name).toBe("Server copy");
    expect(await countDirty()).toBe(0);
  });

  it("sets aside records that fail validation and still syncs the rest", async () => {
    const h = harness();
    await getDb().proteinPresets.put({ ...samples.proteinPresets, grams: -1 });
    await getDb().dirty.put({ collection: "proteinPresets", id: samples.proteinPresets.id, updatedAt: samples.proteinPresets.updatedAt });
    await create("proteinEntries", { day: "2026-11-27", loggedAt: 1, grams: 30, label: null, sourceId: null });
    await signIn(h);
    expect(h.server.calls[0]!.changes.proteinPresets).toBeUndefined();
    expect(h.server.calls[0]!.changes.proteinEntries).toHaveLength(1);
    expect(h.engine.getStatus()).toMatchObject({ state: "idle", pending: 1, rejected: 1 });

    // Editing the record makes it eligible again.
    await update("proteinPresets", samples.proteinPresets.id, { grams: 20 });
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ pending: 0, rejected: 0 });
  });

  it("quarantines a record the server refuses and retries the rest immediately", async () => {
    const h2 = harness();
    await create("proteinPresets", { name: "Fine", grams: 10 });
    const bad = await create("proteinEntries", { day: "2026-11-27", loggedAt: 1, grams: 30, label: null, sourceId: null });
    h2.server.forced.push({
      ok: false,
      kind: "invalid_record",
      issue: { collection: "proteinEntries", id: bad.id, index: 0, path: ["grams"], message: "too big" },
    });
    await signIn(h2);
    expect(h2.engine.getStatus()).toMatchObject({ state: "idle", rejected: 1 });
    expect([...h2.server.rows.values()].map((r) => r.collection)).toEqual(["proteinPresets"]);
    expect(await countDirty()).toBe(1);
  });

  it("detects a different account and only syncs after the user chooses", async () => {
    const h = harness();
    await create("proteinPresets", { name: "A's preset", grams: 30 });
    await signIn(h);
    await h.engine.signedOut();
    expect(await getMeta(SYNC_META.cursor)).toBe(0);
    expect(await getDb().proteinPresets.count()).toBe(1); // local data kept

    const b = { userId: "user-b", email: "b@example.com" };
    h.server.session = b;
    h.server.rows.clear();
    h.server.seed("proteinPresets", { ...samples.proteinPresets, id: "b-preset", name: "B's preset" });
    const before = h.server.calls.length;
    expect(await h.engine.signedIn(b)).toBe("conflict");
    await h.engine.syncNow();
    expect(h.server.calls.length).toBe(before); // nothing pushed or pulled
    expect(h.engine.getStatus().state).toBe("signed_out");

    // Even if something tries to sync with the old owner, the server refuses (user_mismatch).
    await setMeta(SYNC_META.active, true);
    await h.engine.syncNow();
    expect(h.engine.getStatus()).toMatchObject({ state: "error", error: { code: "account_mismatch" } });
    expect([...h.server.rows.keys()]).toEqual(["proteinPresets/b-preset"]);

    await h.engine.resolveConflict("replace", b);
    const names = (await getDb().proteinPresets.toArray()).map((p) => p.name);
    expect(names).toEqual(["B's preset"]);
    expect(await getMeta(SYNC_META.userId)).toBe("user-b");
    expect(h.engine.getStatus().state).toBe("idle");
  });

  it("signing in again as the same account pulls everything and pushes edits made while signed out", async () => {
    const h = harness();
    h.server.seed("proteinPresets", { ...samples.proteinPresets });
    await signIn(h);
    await h.engine.signedOut();
    await create("proteinEntries", { day: "2026-11-27", loggedAt: 1, grams: 20, label: null, sourceId: null });
    const before = h.server.calls.length;
    expect(await signIn(h)).toBe("ok");
    expect(h.server.calls[before]!.cursor).toBe(0);
    expect(Object.keys(h.server.calls[before]!.changes)).toEqual(["proteinEntries"]);
    expect(h.server.rows.size).toBe(2);
    expect(await countDirty()).toBe(0);
  });

  it("after account deletion local data becomes guest data, or is wiped on request", async () => {
    const h = harness();
    await create("proteinPresets", { name: "Mine", grams: 30 });
    await signIn(h);
    await h.engine.accountDeleted({ wipeLocal: false });
    expect(await getMeta(SYNC_META.userId)).toBeUndefined();
    expect(await getDb().proteinPresets.count()).toBe(1);
    expect(h.engine.getStatus()).toMatchObject({ state: "signed_out", account: null });

    await h.engine.accountDeleted({ wipeLocal: true });
    expect(await getDb().proteinPresets.count()).toBe(0);
  });
});
