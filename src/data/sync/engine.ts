import { liveQuery, type Subscription } from "dexie";
import { COLLECTION_NAMES, type CollectionName, type Collections } from "@/domain/types";
import type { Features } from "@/lib/features";
import { META_KEYS, getDb, getMeta, setMeta, table, type DirtyRow } from "../db";
import { validateRecord } from "../schemas";
import { applyRemote, countDirty, getDirty, hasAnyData, markClean, type DirtyBatch } from "../sync-support";
import { wipeAll } from "../transfer";
import type { RecordIssue, SessionInfo, SyncResponseBody, SyncTransport } from "./transport";

/**
 * The sync client: push dirty records, then pull everything after the stored cursor.
 *
 * - Single-flight: one cycle at a time per tab (and per browser via Web Locks where available);
 *   calls during a cycle coalesce into exactly one follow-up cycle.
 * - Triggers: start, local writes (debounced), `online`, tab focus/visibility, every few
 *   minutes while visible, and `syncNow()`.
 * - Failures back off exponentially (with jitter); success resets the backoff.
 * - Stops cleanly when signed out (401) or when the server has accounts disabled.
 *
 * Ownership: `meta.syncUserId` records which account the local data belongs to. It survives
 * sign-out, so signing in as a different account on this device is detected (`"conflict"`) and the
 * user must choose to replace the local data or cancel. Every push also carries that id; the
 * server refuses it for another session (409), so one account's data can never reach another.
 */

export const SYNC_META = {
  cursor: META_KEYS.syncCursor,
  /** The server database the cursor belongs to (`epoch` from the sync response). */
  epoch: "syncEpoch",
  /** Account the local data belongs to (kept after sign-out). */
  userId: "syncUserId",
  /** Email of that account, for display. */
  email: "syncEmail",
  /** We believe a session exists (cleared on sign-out and on 401). */
  active: "syncActive",
  lastSyncedAt: "syncLastSyncedAt",
  /** `{ "collection/id": updatedAt }` — versions the server refused; skipped until edited again. */
  quarantine: "syncQuarantine",
} as const;

export type SyncState = "disabled" | "signed_out" | "idle" | "syncing" | "error" | "offline";

export type SyncErrorCode =
  | "account_mismatch"
  | "network"
  | "server"
  | "rate_limited"
  | "unknown";

export interface SyncStatus {
  state: SyncState;
  lastSyncedAt: number | null;
  /** Local changes not yet acknowledged by the server. */
  pending: number;
  /** Local record versions the server cannot accept (invalid); they stay on this device. */
  rejected: number;
  error: { code: SyncErrorCode; message: string } | null;
  /** The account this device syncs with (also while signed out: the owner of the local data). */
  account: { userId: string; email: string } | null;
  /**
   * Set when someone signed in as an account other than the one this device's data belongs to.
   * Nothing syncs until `resolveConflict("replace" | "cancel")`.
   */
  conflict: SessionInfo | null;
}

export type SignInOutcome = "ok" | "conflict";

export interface SyncEngineDeps {
  transport: SyncTransport;
  loadFeatures: () => Promise<Features>;
  now?: () => number;
  isOnline?: () => boolean;
  isVisible?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  random?: () => number;
  /** Cross-tab mutual exclusion; defaults to Web Locks when present. */
  withLock?: <T>(fn: () => Promise<T>) => Promise<T>;
  /** Records per push request. */
  pushBatchSize?: number;
}

export const SYNC_TIMING = {
  /** Wait after the last local write before syncing. */
  debounceMs: 1_500,
  /** Periodic sync while the tab is visible. */
  intervalMs: 4 * 60_000,
  backoffBaseMs: 5_000,
  backoffMaxMs: 5 * 60_000,
  /** Safety cap on pages per cycle. */
  maxPagesPerCycle: 200,
} as const;

/** Delay before retry `attempt` (1-based), ±20% jitter. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const raw = Math.min(SYNC_TIMING.backoffMaxMs, SYNC_TIMING.backoffBaseMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(raw * (0.8 + 0.4 * random()));
}

class CycleError extends Error {
  constructor(
    readonly code: SyncErrorCode,
    message: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

class StopCycle extends Error {}

type Listener = (status: SyncStatus) => void;

const INITIAL: SyncStatus = {
  state: "signed_out",
  lastSyncedAt: null,
  pending: 0,
  rejected: 0,
  error: null,
  account: null,
  conflict: null,
};

function webLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!locks?.request) return fn();
  return locks.request("credo-sync", fn) as Promise<T>;
}

export function createSyncEngine(deps: SyncEngineDeps) {
  const now = deps.now ?? (() => Date.now());
  const isOnline = deps.isOnline ?? (() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  const isVisible = deps.isVisible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const random = deps.random ?? Math.random;
  const withLock = deps.withLock ?? webLock;
  const batchSize = deps.pushBatchSize ?? 500;

  let status: SyncStatus = INITIAL;
  const listeners = new Set<Listener>();
  let inflight: Promise<void> | null = null;
  let rerun = false;
  let failures = 0;
  let retryTimer: unknown = null;
  let periodicTimer: unknown = null;
  let debounceTimer: unknown = null;
  let started = false;
  let dirtySub: Subscription | null = null;
  let lastDirtyCount = -1;
  const cleanups: Array<() => void> = [];

  function set(patch: Partial<SyncStatus>) {
    status = { ...status, ...patch };
    for (const l of listeners) l(status);
  }

  function clear(handle: unknown) {
    if (handle !== null) clearTimer(handle);
  }

  function scheduleRetry(ms: number) {
    clear(retryTimer);
    retryTimer = setTimer(() => {
      retryTimer = null;
      void syncNow();
    }, ms);
  }

  function schedulePeriodic() {
    clear(periodicTimer);
    if (!started) return;
    periodicTimer = setTimer(() => {
      periodicTimer = null;
      if (isVisible()) void syncNow();
      else schedulePeriodic();
    }, SYNC_TIMING.intervalMs);
  }

  function scheduleDebounced() {
    clear(debounceTimer);
    debounceTimer = setTimer(() => {
      debounceTimer = null;
      void syncNow();
    }, SYNC_TIMING.debounceMs);
  }

  async function readQuarantine(): Promise<Record<string, number>> {
    return (await getMeta<Record<string, number>>(SYNC_META.quarantine)) ?? {};
  }

  async function quarantine(issue: RecordIssue, updatedAt: number | undefined): Promise<boolean> {
    if (!issue.id || updatedAt === undefined) return false;
    const q = await readQuarantine();
    const key = `${issue.collection}/${issue.id}`;
    if (q[key] === updatedAt) return false;
    q[key] = updatedAt;
    await setMeta(SYNC_META.quarantine, q);
    return true;
  }

  async function refreshCounts() {
    const [pending, q] = await Promise.all([countDirty(), readQuarantine()]);
    set({ pending, rejected: Object.keys(q).length });
  }

  /** Dirty records split into push batches, minus invalid and quarantined versions. */
  async function collectPush(): Promise<DirtyBatch[]> {
    const dirty = await getDirty();
    const q = await readQuarantine();
    let qChanged = false;
    const flat: Array<{ collection: CollectionName; record: Collections[CollectionName] }> = [];
    for (const collection of COLLECTION_NAMES) {
      const records = (dirty[collection] ?? []) as Collections[CollectionName][];
      records.forEach((record, index) => {
        const key = `${collection}/${record.id}`;
        if (q[key] !== undefined) {
          if (q[key] === record.updatedAt) return;
          delete q[key]; // edited since: try again
          qChanged = true;
        }
        const check = validateRecord(collection, record, index);
        if (!check.ok) {
          q[key] = record.updatedAt;
          qChanged = true;
          return;
        }
        flat.push({ collection, record });
      });
    }
    if (qChanged) await setMeta(SYNC_META.quarantine, q);
    const batches: DirtyBatch[] = [];
    for (let i = 0; i < flat.length; i += batchSize) {
      const batch: Record<string, unknown[]> = {};
      for (const { collection, record } of flat.slice(i, i + batchSize)) (batch[collection] ??= []).push(record);
      batches.push(batch as DirtyBatch);
    }
    return batches;
  }

  /** Apply one response: clean acknowledged records, then take the server's changes. */
  async function applyResponse(pushed: DirtyBatch, body: SyncResponseBody) {
    const acceptedByCollection = new Map<CollectionName, Record<string, number>>();
    for (const ref of body.accepted ?? []) {
      const m = acceptedByCollection.get(ref.collection) ?? {};
      m[ref.id] = ref.updatedAt;
      acceptedByCollection.set(ref.collection, m);
    }
    for (const [collection, byId] of acceptedByCollection) {
      await markClean(collection, Object.keys(byId), byId);
    }

    for (const collection of COLLECTION_NAMES) {
      const incoming = body.changes?.[collection] as Collections[CollectionName][] | undefined;
      if (!incoming || incoming.length === 0) continue;
      await applyRemote(collection, incoming);

      // Pushed but not accepted: the server kept its row. On an exact `updatedAt` tie
      // applyRemote keeps ours, so adopt the server copy explicitly to converge.
      const accepted = acceptedByCollection.get(collection) ?? {};
      const pushedHere = (pushed[collection] ?? []) as Collections[CollectionName][];
      const lost = new Map(pushedHere.filter((r) => accepted[r.id] === undefined).map((r) => [r.id, r.updatedAt]));
      const ties = incoming.filter((r) => lost.get(r.id) === r.updatedAt);
      if (ties.length > 0) {
        const db = getDb();
        const t = table(collection);
        await db.transaction("rw", t, db.dirty, async () => {
          for (const remote of ties) {
            const local = await t.get(remote.id);
            if (local && local.updatedAt === remote.updatedAt) {
              await t.put(remote);
              await db.dirty.delete([collection, remote.id]);
            }
          }
        });
      }
    }
  }

  async function ensureOwner(): Promise<string> {
    const owner = await getMeta<string>(SYNC_META.userId);
    if (owner) return owner;
    // Active but no owner yet (signed in elsewhere): adopt this device's data.
    let session: SessionInfo | null;
    try {
      session = await deps.transport.getSession();
    } catch (error) {
      throw new CycleError("network", (error as Error).message);
    }
    if (!session) {
      await setMeta(SYNC_META.active, false);
      set({ state: "signed_out", error: null });
      throw new StopCycle();
    }
    await adopt(session);
    return session.userId;
  }

  async function adopt(session: SessionInfo) {
    await markEverythingDirty();
    await setMeta(SYNC_META.userId, session.userId);
    await setMeta(SYNC_META.email, session.email);
    await setMeta(SYNC_META.cursor, 0);
    await setMeta(SYNC_META.quarantine, {});
    set({ account: { userId: session.userId, email: session.email } });
  }

  async function cycle(): Promise<void> {
    let features: Features;
    try {
      features = await deps.loadFeatures();
    } catch {
      features = { accounts: false, ai: false, billing: false };
    }
    if (!features.accounts) {
      set({ state: "disabled", error: null });
      return;
    }
    if (!(await getMeta<boolean>(SYNC_META.active))) {
      set({ state: "signed_out", error: null });
      return;
    }
    if (!isOnline()) {
      set({ state: "offline" });
      return;
    }

    set({ state: "syncing" });
    const userId = await ensureOwner();

    const batches = await collectPush();
    let cursor = (await getMeta<number>(SYNC_META.cursor)) ?? 0;
    let epoch = (await getMeta<string>(SYNC_META.epoch)) ?? undefined;
    let repushAll = false;
    for (let page = 0; page < SYNC_TIMING.maxPagesPerCycle; page++) {
      const changes = batches.shift() ?? {};
      const result = await deps.transport.sync({ cursor, changes, userId, ...(epoch ? { epoch } : {}) });
      if (!result.ok) {
        switch (result.kind) {
          case "unauthorized":
            await setMeta(SYNC_META.active, false);
            await setMeta(SYNC_META.cursor, 0);
            set({ state: "signed_out", error: null });
            throw new StopCycle();
          case "disabled":
            set({ state: "disabled", error: null });
            throw new StopCycle();
          case "user_mismatch":
            throw new CycleError(
              "account_mismatch",
              "The data on this device belongs to a different account. Choose what to do on the Account screen.",
            );
          case "invalid_record": {
            const pushedRecords = (changes[result.issue.collection] ?? []) as Collections[CollectionName][];
            const bad = pushedRecords.find((r) => r.id === result.issue.id) ?? pushedRecords[result.issue.index];
            if (await quarantine({ ...result.issue, id: bad?.id ?? result.issue.id }, bad?.updatedAt)) {
              // Set the bad version aside and push the rest straight away.
              rerun = true;
              throw new StopCycle();
            }
            throw new CycleError("server", `The server refused a ${result.issue.collection} record.`);
          }
          case "rate_limited":
            throw new CycleError("rate_limited", "Syncing too often; will retry shortly.", result.retryAfterS * 1000);
          case "network":
            throw new CycleError("network", "Can't reach the server.");
          case "server":
            throw new CycleError("server", result.message);
        }
      }
      const body = result.body;
      if (body.userId && body.userId !== userId) {
        throw new CycleError("account_mismatch", "Signed in as a different account.");
      }
      await applyResponse(changes, body);
      // The server lost data it had acknowledged: after this pull (from zero), push everything.
      if (body.cursorReset) repushAll = true;
      cursor = body.cursor;
      await setMeta(SYNC_META.cursor, cursor);
      if (body.epoch && body.epoch !== epoch) {
        epoch = body.epoch;
        await setMeta(SYNC_META.epoch, epoch);
      }
      if (!body.hasMore && batches.length === 0) break;
    }

    if (repushAll) {
      await markEverythingDirty();
      rerun = true;
    }

    const at = now();
    await setMeta(SYNC_META.lastSyncedAt, at);
    failures = 0;
    set({ state: "idle", lastSyncedAt: at, error: null });
  }

  async function run(): Promise<void> {
    do {
      rerun = false;
      try {
        await withLock(cycle);
      } catch (error) {
        if (error instanceof StopCycle) {
          // Clean stop (signed out, disabled) or an immediate re-run (quarantine).
        } else {
          const code = error instanceof CycleError ? error.code : "unknown";
          const message = error instanceof Error ? error.message : "Sync failed";
          if (code === "account_mismatch") {
            set({ state: "error", error: { code, message } });
          } else if (!isOnline()) {
            set({ state: "offline", error: null });
          } else {
            failures++;
            const retryAfter = error instanceof CycleError ? error.retryAfterMs : undefined;
            scheduleRetry(Math.max(retryAfter ?? 0, backoffDelay(failures, random)));
            set({ state: "error", error: { code, message } });
          }
        }
      }
      await refreshCounts().catch(() => {});
    } while (rerun);
    schedulePeriodic();
  }

  /** Run a sync cycle now (coalesced with one in flight). Resolves when it settles. */
  function syncNow(): Promise<void> {
    clear(debounceTimer);
    debounceTimer = null;
    if (inflight) {
      rerun = true;
      return inflight;
    }
    clear(retryTimer);
    retryTimer = null;
    inflight = run().finally(() => {
      inflight = null;
    });
    return inflight;
  }

  async function markEverythingDirty() {
    const db = getDb();
    await db.transaction("rw", [...COLLECTION_NAMES.map((n) => table(n)), db.dirty], async () => {
      for (const collection of COLLECTION_NAMES) {
        const rows = await table(collection).toArray();
        if (rows.length === 0) continue;
        const dirtyRows: DirtyRow[] = rows.map((r) => ({ collection, id: r.id, updatedAt: r.updatedAt }));
        await db.dirty.bulkPut(dirtyRows);
      }
    });
  }

  async function loadStatus() {
    const [userId, email, lastSyncedAt] = await Promise.all([
      getMeta<string>(SYNC_META.userId),
      getMeta<string>(SYNC_META.email),
      getMeta<number>(SYNC_META.lastSyncedAt),
    ]);
    set({ account: userId ? { userId, email: email ?? "" } : null, lastSyncedAt: lastSyncedAt ?? null });
    await refreshCounts();
  }

  return {
    getStatus: () => status,
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    syncNow,

    /** Begin background sync (idempotent). Browser only. */
    start() {
      if (started) return;
      started = true;
      void loadStatus().catch(() => {});
      if (typeof window !== "undefined") {
        const onOnline = () => void syncNow();
        const onOffline = () => set({ state: status.state === "disabled" || status.state === "signed_out" ? status.state : "offline" });
        const onVisible = () => {
          if (isVisible()) void syncNow();
        };
        window.addEventListener("online", onOnline);
        window.addEventListener("offline", onOffline);
        window.addEventListener("focus", onVisible);
        document.addEventListener("visibilitychange", onVisible);
        cleanups.push(() => {
          window.removeEventListener("online", onOnline);
          window.removeEventListener("offline", onOffline);
          window.removeEventListener("focus", onVisible);
          document.removeEventListener("visibilitychange", onVisible);
        });
      }
      dirtySub = liveQuery(() => getDb().dirty.count()).subscribe({
        next: (n) => {
          const grew = lastDirtyCount >= 0 && n > lastDirtyCount;
          lastDirtyCount = n;
          set({ pending: n });
          if (grew && status.state !== "disabled" && status.state !== "signed_out") scheduleDebounced();
        },
        error: () => {},
      });
      void syncNow();
    },

    /** Stop timers and listeners (tests, teardown). Local data and meta are untouched. */
    stop() {
      started = false;
      for (const c of cleanups.splice(0)) c();
      dirtySub?.unsubscribe();
      dirtySub = null;
      lastDirtyCount = -1;
      for (const h of [retryTimer, periodicTimer, debounceTimer]) clear(h);
      retryTimer = periodicTimer = debounceTimer = null;
    },

    /**
     * Call right after a successful sign-in / sign-up. Adopts guest data (pushes everything and
     * merges by last-write-wins), continues with the same account, or reports `"conflict"` when
     * the local data belongs to another account (nothing is synced until `resolveConflict`).
     * Resolves after the first sync cycle settles (successfully or not).
     */
    async signedIn(session: SessionInfo): Promise<SignInOutcome> {
      const owner = await getMeta<string>(SYNC_META.userId);
      if (owner && owner !== session.userId && (await hasAnyData())) {
        await setMeta(SYNC_META.active, false);
        set({ state: "signed_out", conflict: session });
        return "conflict";
      }
      if (owner !== session.userId) await adopt(session);
      else await setMeta(SYNC_META.email, session.email);
      await setMeta(SYNC_META.active, true);
      set({ account: { userId: session.userId, email: session.email }, error: null, conflict: null });
      await syncNow();
      return "ok";
    },

    /**
     * After a `"conflict"`: `"replace"` wipes this device's data and takes the signed-in account's
     * data; `"cancel"` leaves everything as it was (the caller signs out).
     */
    async resolveConflict(choice: "replace" | "cancel", session: SessionInfo): Promise<void> {
      if (choice === "cancel") {
        await setMeta(SYNC_META.active, false);
        await loadStatus();
        set({ state: "signed_out", error: null, conflict: null });
        return;
      }
      await wipeAll();
      await adopt(session);
      await setMeta(SYNC_META.active, true);
      set({ error: null, lastSyncedAt: null, conflict: null });
      await syncNow();
    },

    /** After sign-out: stop syncing, reset the cursor, keep local data (and its owner). */
    async signedOut(): Promise<void> {
      await setMeta(SYNC_META.active, false);
      await setMeta(SYNC_META.cursor, 0);
      for (const h of [retryTimer, debounceTimer]) clear(h);
      retryTimer = debounceTimer = null;
      failures = 0;
      set({ state: "signed_out", error: null, conflict: null });
    },

    /** After the account was deleted: local data becomes guest data again (or is wiped). */
    async accountDeleted(options: { wipeLocal: boolean }): Promise<void> {
      await this.signedOut();
      if (options.wipeLocal) {
        await wipeAll();
      } else {
        for (const key of [SYNC_META.userId, SYNC_META.email, SYNC_META.lastSyncedAt, SYNC_META.quarantine]) {
          await getDb().meta.delete(key);
        }
      }
      set({ account: null, lastSyncedAt: null });
      await refreshCounts();
    },
  };
}

export type SyncEngine = ReturnType<typeof createSyncEngine>;
