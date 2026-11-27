import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { CollectionName, Collections } from "@/domain/types";
import { sampleRecords } from "@/data/sync/test-fixtures";
import { requireDb } from "./db";
import { syncRecords, user } from "./db/schema";
import { HttpError } from "./http";
import {
  RecordValidationError,
  deleteAccount,
  deleteAllUserData,
  pullPage,
  readCollection,
  readUserData,
  writeRecords,
} from "./records";
import { SYNC_LIMITS, currentEpoch, syncForUser, type SyncResponse } from "./sync";
import { setupTestDatabase, teardownTestDatabase } from "./test/pg";

const reachable = await setupTestDatabase();

afterAll(teardownTestDatabase);

async function createUser(): Promise<string> {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: `${id}@test.local`, updatedAt: new Date() });
  return id;
}

/** A minimal in-memory device: local records, dirty set, cursor, client-side LWW. */
class Device {
  records = new Map<string, Record<string, unknown> & { id: string; updatedAt: number }>();
  dirty = new Set<string>();
  cursor = 0;
  constructor(readonly userId: string) {}

  write<C extends CollectionName>(collection: C, record: Collections[C]) {
    this.records.set(`${collection}/${record.id}`, record as never);
    this.dirty.add(`${collection}/${record.id}`);
  }

  get<C extends CollectionName>(collection: C, id: string): Collections[C] | undefined {
    return this.records.get(`${collection}/${id}`) as Collections[C] | undefined;
  }

  async sync(): Promise<SyncResponse[]> {
    const changes: Record<string, unknown[]> = {};
    for (const key of this.dirty) {
      const [collection] = key.split("/") as [string];
      (changes[collection] ??= []).push(this.records.get(key));
    }
    const responses: SyncResponse[] = [];
    let first = true;
    for (;;) {
      const res = await syncForUser(this.userId, { cursor: this.cursor, changes: first ? changes : {}, userId: this.userId });
      responses.push(res);
      if (first) for (const a of res.accepted) this.dirty.delete(`${a.collection}/${a.id}`);
      first = false;
      for (const [collection, rows] of Object.entries(res.changes)) {
        for (const row of rows as { id: string; updatedAt: number }[]) {
          const key = `${collection}/${row.id}`;
          const local = this.records.get(key);
          if (!local || row.updatedAt >= local.updatedAt) {
            this.records.set(key, row as never);
            this.dirty.delete(key);
          }
        }
      }
      this.cursor = res.cursor;
      if (!res.hasMore) break;
    }
    return responses;
  }
}

describe.skipIf(!reachable)("sync against Postgres", () => {
  let samples: ReturnType<typeof sampleRecords>;
  beforeAll(() => {
    samples = sampleRecords(1_000);
  });

  it("two devices: push, pull, conflicting edits resolve by updatedAt, deletes propagate", async () => {
    const uid = await createUser();
    const a = new Device(uid);
    const b = new Device(uid);

    a.write("workouts", samples.workouts);
    a.write("profile", samples.profile);
    const [pushA] = await a.sync();
    expect(pushA!.accepted).toHaveLength(2);
    // A's own writes are not echoed back.
    expect(Object.values(pushA!.changes).flat()).toHaveLength(0);
    expect(a.dirty.size).toBe(0);

    await b.sync();
    expect(b.get("workouts", "w-1")).toEqual(samples.workouts);
    expect(b.get("profile", "me")?.name).toBe("Ada");

    // Both edit the same record; B's edit is later.
    a.write("workouts", { ...samples.workouts, name: "A edit", updatedAt: 2_000 });
    b.write("workouts", { ...samples.workouts, name: "B edit", updatedAt: 3_000 });
    await a.sync();
    const [pushB] = await b.sync();
    expect(pushB!.accepted.map((r) => r.id)).toEqual(["w-1"]);
    await a.sync();
    expect(a.get("workouts", "w-1")?.name).toBe("B edit");
    expect(b.get("workouts", "w-1")?.name).toBe("B edit");

    // An older edit loses, and the loser gets the server version back immediately.
    a.write("workouts", { ...samples.workouts, name: "stale", updatedAt: 2_500 });
    const [stale] = await a.sync();
    expect(stale!.accepted).toHaveLength(0);
    expect(stale!.changes.workouts?.[0]?.name).toBe("B edit");
    expect(a.get("workouts", "w-1")?.name).toBe("B edit");

    // Delete on A propagates to B as a soft-deleted record.
    a.write("workouts", { ...samples.workouts, name: "B edit", updatedAt: 4_000, deletedAt: 4_000 });
    await a.sync();
    await b.sync();
    expect(b.get("workouts", "w-1")?.deletedAt).toBe(4_000);
    expect((await readUserData(uid)).workouts).toHaveLength(0);
    expect((await readCollection(uid, "workouts")).length).toBe(0);
  });

  it("ties keep the server row", async () => {
    const uid = await createUser();
    await writeRecords(uid, { proteinPresets: [{ ...samples.proteinPresets, name: "server" }] });
    const res = await writeRecords(uid, { proteinPresets: [{ ...samples.proteinPresets, name: "client" }] });
    expect(res.accepted).toHaveLength(0);
    expect(res.rejected).toHaveLength(1);
    expect((await readCollection(uid, "proteinPresets"))[0]?.name).toBe("server");
  });

  it("guest adoption merges with the account by the same LWW rule (singletons included)", async () => {
    const uid = await createUser();
    // The account already has data from another device.
    await writeRecords(uid, {
      profile: [{ ...samples.profile, name: "Server name", updatedAt: 5_000 }],
      preferences: [{ ...samples.preferences, daysPerWeek: 3, updatedAt: 1_000 }],
      cardioSessions: [samples.cardioSessions],
    });
    // A guest device with its own data signs in and pushes everything.
    const guest = new Device(uid);
    guest.write("profile", { ...samples.profile, name: "Guest name", updatedAt: 4_000 });
    guest.write("preferences", { ...samples.preferences, daysPerWeek: 5, updatedAt: 6_000 });
    guest.write("proteinEntries", samples.proteinEntries);
    await guest.sync();

    expect(guest.get("profile", "me")?.name).toBe("Server name");
    expect(guest.get("preferences", "me")?.daysPerWeek).toBe(5);
    expect(guest.get("cardioSessions", "c-1")).toEqual(samples.cardioSessions);
    const server = await readUserData(uid);
    expect(server.profile?.name).toBe("Server name");
    expect(server.preferences?.daysPerWeek).toBe(5);
    expect(server.proteinEntries).toHaveLength(1);
    expect(server.cardioSessions).toHaveLength(1);
  });

  it("isolates users: B can never read or overwrite A's rows", async () => {
    const ua = await createUser();
    const ub = await createUser();
    await writeRecords(ua, { workouts: [{ ...samples.workouts, name: "A's" }] });

    // B pulls from zero: nothing of A's.
    const pull = await syncForUser(ub, { cursor: 0 });
    expect(Object.values(pull.changes).flat()).toHaveLength(0);

    // B writes the same (collection, id) with a newer timestamp: stored as B's own row.
    await syncForUser(ub, { cursor: 0, changes: { workouts: [{ ...samples.workouts, name: "B's", updatedAt: 9_999 }] } });
    expect((await readCollection(ua, "workouts"))[0]?.name).toBe("A's");
    expect((await readCollection(ub, "workouts"))[0]?.name).toBe("B's");

    // A client that believes it is syncing A cannot push into B's session.
    await expect(syncForUser(ub, { cursor: 0, userId: ua, changes: {} })).rejects.toMatchObject({
      status: 409,
      code: "user_mismatch",
    });

    await deleteAllUserData(ub);
    expect(await readCollection(ub, "workouts")).toHaveLength(0);
    expect(await readCollection(ua, "workouts")).toHaveLength(1);
  });

  it("rejects an invalid payload atomically with a precise path", async () => {
    const uid = await createUser();
    const bad = { ...samples.workouts, id: "w-bad", exercises: [{ ...samples.workouts.exercises[0]!, sets: [{ id: "x", kind: "nope", massKg: 1 }] }] };
    const error = await syncForUser(uid, {
      cursor: 0,
      changes: { proteinEntries: [samples.proteinEntries], workouts: [samples.workouts, bad] },
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 400,
      code: "invalid_record",
      details: { collection: "workouts", id: "w-bad", index: 1, path: ["exercises", 0, "sets", 0, "kind"] },
    });
    const rows = await requireDb().select().from(syncRecords).where(eq(syncRecords.userId, uid));
    expect(rows).toHaveLength(0);

    await expect(writeRecords(uid, { proteinEntries: [{ ...samples.proteinEntries, grams: -5 }] })).rejects.toBeInstanceOf(
      RecordValidationError,
    );
    await expect(syncForUser(uid, { cursor: 0, changes: { nope: [] } })).rejects.toMatchObject({ code: "invalid_request" });
    await expect(syncForUser(uid, { cursor: -1 })).rejects.toMatchObject({ code: "invalid_request" });
    await expect(
      syncForUser(uid, { cursor: 0, changes: { proteinEntries: Array(1_001).fill(samples.proteinEntries) } }),
    ).rejects.toMatchObject({ code: "invalid_request" });
  });

  it("paginates large pulls with hasMore and a moving cursor", async () => {
    const uid = await createUser();
    const entries = Array.from({ length: 1_203 }, (_, i) => ({
      ...samples.proteinEntries,
      id: `p-${i}`,
      updatedAt: 1_000 + i,
    }));
    for (let i = 0; i < entries.length; i += 1_000) await writeRecords(uid, { proteinEntries: entries.slice(i, i + 1_000) });

    const device = new Device(uid);
    const pages = await device.sync();
    expect(pages.length).toBe(3);
    expect(pages.slice(0, -1).every((p) => p.hasMore)).toBe(true);
    expect(pages.at(-1)!.hasMore).toBe(false);
    expect(device.records.size).toBe(1_203);
    const cursors = pages.map((p) => p.cursor);
    expect([...cursors].sort((x, y) => x - y)).toEqual(cursors);

    // Byte budget also splits pages.
    const small = await pullPage(requireDb(), uid, 0, new Set(), { maxRows: 500, maxBytes: 1_000 });
    expect(small.hasMore).toBe(true);
    expect(small.count).toBeLessThan(10);

    // Nothing new: an empty page and the same cursor.
    const again = await syncForUser(uid, { cursor: device.cursor });
    expect(again).toMatchObject({ cursor: device.cursor, hasMore: false, accepted: [] });
  });

  it("readUserData assembles the domain shape and skips coach messages", async () => {
    const uid = await createUser();
    const all = sampleRecords(1_000);
    await writeRecords(
      uid,
      Object.fromEntries(Object.entries(all).map(([k, v]) => [k, [v]])) as Record<string, unknown[]>,
    );
    const data = await readUserData(uid);
    expect(data.profile).toEqual(all.profile);
    expect(data.preferences).toEqual(all.preferences);
    expect(data.programState).toEqual(all.programState);
    expect(data.workouts).toEqual([all.workouts]);
    expect("coachMessages" in data).toBe(false);
    expect(await readCollection(uid, "coachMessages")).toEqual([all.coachMessages]);
  });

  it("returns the database epoch and resets a cursor from another epoch or beyond the server's data", async () => {
    const uid = await createUser();
    const first = await syncForUser(uid, { cursor: 0, changes: { proteinPresets: [samples.proteinPresets] } });
    expect(first.epoch).toMatch(/^[0-9a-f-]{16,}$/);
    expect(first.cursorReset).toBeUndefined();
    const epoch = first.epoch!;
    expect(await currentEpoch()).toBe(epoch);

    // Same epoch, valid cursor: an ordinary pull.
    const again = await syncForUser(uid, { cursor: first.cursor, epoch });
    expect(again).toMatchObject({ changes: {}, cursor: first.cursor });
    expect(again.cursorReset).toBeUndefined();

    // A cursor beyond anything this account stored (server restored from an older backup).
    const beyond = await syncForUser(uid, { cursor: first.cursor + 1_000_000, epoch });
    expect(beyond.cursorReset).toBe(true);
    expect(beyond.changes.proteinPresets?.map((r) => r.id)).toEqual([samples.proteinPresets.id]);
    expect(beyond.cursor).toBe(first.cursor);

    // A cursor from another database (epoch differs), even though it is in range.
    const other = await syncForUser(uid, { cursor: first.cursor, epoch: "some-other-database" });
    expect(other.cursorReset).toBe(true);
    expect(other.changes.proteinPresets).toHaveLength(1);

    // Cursor 0 never resets, and an older client without an epoch only gets the cursor check.
    expect((await syncForUser(uid, { cursor: 0, epoch: "x" })).cursorReset).toBeUndefined();
    expect((await syncForUser(uid, { cursor: first.cursor })).cursorReset).toBeUndefined();
  });

  it("refuses pushes beyond the per-account storage limit", async () => {
    const uid = await createUser();
    const limits = SYNC_LIMITS as { maxStoredRecords: number };
    const original = limits.maxStoredRecords;
    limits.maxStoredRecords = 2;
    try {
      const s = samples;
      await syncForUser(uid, { cursor: 0, changes: { proteinPresets: [s.proteinPresets, { ...s.proteinPresets, id: "pp-2" }] } });
      const err = await syncForUser(uid, { cursor: 0, changes: { proteinPresets: [{ ...s.proteinPresets, id: "pp-3" }] } }).catch((e) => e);
      expect(err).toBeInstanceOf(HttpError);
      expect(err).toMatchObject({ status: 413, code: "payload_too_large" });
      // Pulling still works at the limit.
      expect((await syncForUser(uid, { cursor: 0 })).changes.proteinPresets).toHaveLength(2);
    } finally {
      limits.maxStoredRecords = original;
    }
  });

  it("deleteAccount removes the user and all their records", async () => {
    const uid = await createUser();
    await writeRecords(uid, { workouts: [samples.workouts] });
    await deleteAccount(uid);
    expect(await requireDb().select().from(user).where(eq(user.id, uid))).toHaveLength(0);
    expect(await requireDb().select().from(syncRecords).where(eq(syncRecords.userId, uid))).toHaveLength(0);
  });
});

describe.skipIf(!reachable)("HTTP: auth + /api/sync route", () => {
  const ORIGIN = "http://localhost:3202";

  async function routes() {
    const auth = await import("@/app/api/auth/[...all]/route");
    const sync = await import("@/app/api/sync/route");
    const account = await import("@/app/api/account/route");
    return { auth, sync, account };
  }

  function post(path: string, body: unknown, headers: Record<string, string> = {}) {
    return new Request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
      body: JSON.stringify(body),
    });
  }

  const cookieOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");

  it("signs up with a normalised email, syncs with the session cookie, and enforces origin", async () => {
    const { auth, sync } = await routes();
    const email = `  Mixed.${randomUUID().slice(0, 8)}@Example.COM `;
    const signUp = await auth.POST(post("/api/auth/sign-up/email", { email, password: "correct horse 1", name: "" }));
    expect(signUp.status).toBe(200);
    const setCookie = signUp.headers.getSetCookie().join("\n");
    expect(setCookie).toMatch(/credo\.session_token=/);
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const cookie = cookieOf(signUp);
    const created = (await signUp.json()) as { user: { id: string; email: string } };
    expect(created.user.email).toBe(email.trim().toLowerCase());

    // Signed in again with different casing/whitespace.
    const signIn = await auth.POST(post("/api/auth/sign-in/email", { email: email.toUpperCase(), password: "correct horse 1" }));
    expect(signIn.status).toBe(200);

    // Wrong password: generic error.
    const wrong = await auth.POST(post("/api/auth/sign-in/email", { email, password: "nope nope nope" }));
    expect(wrong.status).toBe(401);

    // Too-short password at sign-up.
    const short = await auth.POST(post("/api/auth/sign-up/email", { email: `s${randomUUID()}@x.io`, password: "short", name: "" }));
    expect(short.status).toBe(400);

    const ok = await sync.POST(post("/api/sync", { cursor: 0, changes: { proteinPresets: [samples().proteinPresets] } }, { cookie }));
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as SyncResponse;
    expect(body.userId).toBe(created.user.id);
    expect(body.accepted).toHaveLength(1);

    // No session → 401.
    const anon = await sync.POST(post("/api/sync", { cursor: 0 }));
    expect(anon.status).toBe(401);
    expect(await anon.json()).toEqual({ error: "unauthorized" });

    // Cross-site request with a valid cookie → 403, nothing written.
    const evil = await sync.POST(
      post(
        "/api/sync",
        { cursor: 0, changes: { proteinPresets: [{ ...samples().proteinPresets, id: "evil" }] } },
        { cookie, origin: "https://evil.example" },
      ),
    );
    expect(evil.status).toBe(403);
    expect(await readCollection(created.user.id, "proteinPresets")).toHaveLength(1);

    // Invalid record → 400 with a path, no stack.
    const invalid = await sync.POST(post("/api/sync", { cursor: 0, changes: { proteinPresets: [{ id: "x" }] } }, { cookie }));
    expect(invalid.status).toBe(400);
    const err = (await invalid.json()) as Record<string, unknown>;
    expect(err).toMatchObject({ error: "invalid_record", collection: "proteinPresets", index: 0 });
    expect(JSON.stringify(err)).not.toMatch(/\.ts:\d/);

    // Oversized body → 413.
    const huge = await sync.POST(
      new Request(`${ORIGIN}/api/sync`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN, cookie },
        body: JSON.stringify({ cursor: 0, pad: "x".repeat(5_100_000) }),
      }),
    );
    expect(huge.status).toBe(413);
  });

  it("deletes the account with password confirmation", async () => {
    const { auth, account } = await routes();
    const email = `del.${randomUUID().slice(0, 8)}@example.com`;
    const signUp = await auth.POST(post("/api/auth/sign-up/email", { email, password: "correct horse 2", name: "" }));
    const cookie = cookieOf(signUp);
    const { user: u } = (await signUp.json()) as { user: { id: string } };
    await writeRecords(u.id, { workouts: [samples().workouts] });

    const del = (body: unknown) =>
      account.DELETE(
        new Request(`${ORIGIN}/api/account`, {
          method: "DELETE",
          headers: { "content-type": "application/json", origin: ORIGIN, cookie },
          body: JSON.stringify(body),
        }),
      );
    expect((await del({ password: "correct horse 2" })).status).toBe(400);
    expect((await del({ password: "wrong password", confirm: "DELETE" })).status).toBe(403);
    expect(await readCollection(u.id, "workouts")).toHaveLength(1);

    const ok = await del({ password: "correct horse 2", confirm: "DELETE" });
    expect(ok.status).toBe(200);
    expect(ok.headers.getSetCookie().join("\n")).toMatch(/credo\.session_token=;/);
    expect(await requireDb().select().from(user).where(eq(user.id, u.id))).toHaveLength(0);
    expect(await requireDb().select().from(syncRecords).where(eq(syncRecords.userId, u.id))).toHaveLength(0);
  });
});

function samples() {
  return sampleRecords(1_000);
}
