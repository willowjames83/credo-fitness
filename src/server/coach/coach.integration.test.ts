import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { programShareSnapshot, workoutShareSnapshot } from "@/domain/coach";
import { heavyUser } from "@/domain/coach/testing";
import { requireDb } from "../db";
import { coachUsage, shares, user } from "../db/schema";
import { createShare, getPublicShare, listShares, recordView, revokeShare } from "../share/store";
import { setupTestDatabase, teardownTestDatabase } from "../test/pg";
import { QUOTAS, QuotaExceededError, consumeQuota, readQuota, refundQuota } from "./usage";

const reachable = await setupTestDatabase();
afterAll(teardownTestDatabase);

async function createUser(): Promise<string> {
  const id = randomUUID();
  await requireDb().insert(user).values({ id, name: "t", email: `${id}@test.local`, updatedAt: new Date() });
  return id;
}

describe.skipIf(!reachable)("coach quota (Postgres)", () => {
  it("allows 50 messages per rolling day, then refuses with a reset time", async () => {
    const uid = await createUser();
    const t0 = 1_800_000_000_000;
    for (let i = 0; i < QUOTAS.coach.max; i++) {
      const { state } = await consumeQuota(uid, "coach", t0 + i * 1000);
      expect(state.remaining).toBe(QUOTAS.coach.max - i - 1);
    }
    const err = await consumeQuota(uid, "coach", t0 + 60_000).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(QuotaExceededError);
    expect((err as QuotaExceededError).state).toMatchObject({ remaining: 0, used: 50, resetAt: t0 + QUOTAS.coach.windowMs });

    // The plan quota is separate.
    expect((await consumeQuota(uid, "plan", t0)).state.remaining).toBe(QUOTAS.plan.max - 1);

    // The window rolls: after the first message ages out, one slot frees up.
    const later = t0 + QUOTAS.coach.windowMs + 500;
    expect((await readQuota(uid, "coach", later)).remaining).toBe(1);
    await consumeQuota(uid, "coach", later);
    await expect(consumeQuota(uid, "coach", later)).rejects.toBeInstanceOf(QuotaExceededError);
    // Expired rows were pruned.
    const rows = await requireDb().select().from(coachUsage).where(eq(coachUsage.userId, uid));
    expect(rows.filter((r) => r.kind === "coach")).toHaveLength(50);
  });

  it("refunds a slot, only for its owner", async () => {
    const a = await createUser();
    const b = await createUser();
    const { usageId } = await consumeQuota(a, "coach");
    await refundQuota(b, usageId);
    expect((await readQuota(a, "coach")).used).toBe(1);
    await refundQuota(a, usageId);
    expect((await readQuota(a, "coach")).used).toBe(0);
  });

  it("does not let concurrent requests overrun the limit", async () => {
    const uid = await createUser();
    const now = Date.now();
    const results = await Promise.allSettled(Array.from({ length: QUOTAS.plan.max + 4 }, () => consumeQuota(uid, "plan", now)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(QUOTAS.plan.max);
  });
});

describe.skipIf(!reachable)("share links (Postgres)", () => {
  const data = heavyUser();
  const workoutSnap = workoutShareSnapshot(data.workouts.at(-1)!, data);

  it("creates, reads publicly, lists for the owner, and revokes", async () => {
    const owner = await createUser();
    const { code } = await createShare(owner, workoutSnap);
    const pub = await getPublicShare(code);
    expect(pub?.snapshot).toEqual(workoutSnap);
    expect((await listShares(owner)).map((s) => s.code)).toEqual([code]);
    expect(await revokeShare(owner, code)).toBe(true);
    expect(await getPublicShare(code)).toBeNull();
    expect(await listShares(owner)).toEqual([]);
    expect(await revokeShare(owner, code)).toBe(false);
  });

  it("only the owner can revoke", async () => {
    const owner = await createUser();
    const other = await createUser();
    const { code } = await createShare(owner, programShareSnapshot(data.programs[0]!));
    expect(await revokeShare(other, code)).toBe(false);
    expect(await getPublicShare(code)).not.toBeNull();
    expect(await listShares(other)).toEqual([]);
  });

  it("counts views of live links only, and ignores unknown codes", async () => {
    const owner = await createUser();
    const { code } = await createShare(owner, workoutSnap);
    await recordView(code);
    await recordView(code);
    expect((await getPublicShare(code))?.viewCount).toBe(2);
    await revokeShare(owner, code);
    await recordView(code);
    const [row] = await requireDb().select().from(shares).where(eq(shares.code, code));
    expect(row?.viewCount).toBe(2);
    expect(await getPublicShare("nope")).toBeNull();
    expect(await getPublicShare("ABCDEFGHJKLM")).toBeNull();
  });

  it("counts one view per viewer per window, so reloads and scripts cannot inflate it", async () => {
    const owner = await createUser();
    const { code } = await createShare(owner, workoutSnap);
    for (let i = 0; i < 5; i++) await recordView(code, "203.0.113.7");
    await recordView(code, "198.51.100.4");
    expect((await getPublicShare(code))?.viewCount).toBe(2);
  });

  it("hides a stored snapshot that no longer validates", async () => {
    const owner = await createUser();
    const { code } = await createShare(owner, workoutSnap);
    await requireDb().update(shares).set({ data: { kind: "workout", evil: "<script>" } }).where(eq(shares.code, code));
    expect(await getPublicShare(code)).toBeNull();
  });

  it("deleting the account removes its links", async () => {
    const owner = await createUser();
    const { code } = await createShare(owner, workoutSnap);
    await requireDb().delete(user).where(eq(user.id, owner));
    expect(await getPublicShare(code)).toBeNull();
  });
});
