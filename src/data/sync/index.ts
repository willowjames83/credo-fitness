"use client";

import { useEffect, useSyncExternalStore } from "react";
import { loadFeatures } from "@/lib/features";
import { canUseDb } from "../db";
import { createSyncEngine, type SignInOutcome, type SyncEngine, type SyncStatus } from "./engine";
import { fetchTransport, type SessionInfo } from "./transport";

/**
 * Sync client entry point (browser only). See src/data/sync/README.md.
 *
 *   useSyncStatus()   → { state, lastSyncedAt, pending, rejected, error, account }
 *   syncNow()         → run a cycle now
 *   <SyncRunner />    → mounted once by the app shell; starts background sync
 */

let engine: SyncEngine | null = null;

export function getSyncEngine(): SyncEngine {
  engine ??= createSyncEngine({ transport: fetchTransport(), loadFeatures });
  return engine;
}

/** Start background sync (idempotent). */
export function startSync(): void {
  if (!canUseDb()) return;
  getSyncEngine().start();
}

/** Push local changes and pull remote ones now. Resolves when the cycle settles. */
export function syncNow(): Promise<void> {
  if (!canUseDb()) return Promise.resolve();
  return getSyncEngine().syncNow();
}

export function notifySignedIn(session: SessionInfo): Promise<SignInOutcome> {
  return getSyncEngine().signedIn(session);
}

export function notifySignedOut(): Promise<void> {
  return getSyncEngine().signedOut();
}

/** Answer a sign-in `"conflict"`: replace this device's data, or keep it (caller signs out). */
export function resolveAccountConflict(choice: "replace" | "cancel", session: SessionInfo): Promise<void> {
  return getSyncEngine().resolveConflict(choice, session);
}

export function notifyAccountDeleted(options: { wipeLocal: boolean }): Promise<void> {
  return getSyncEngine().accountDeleted(options);
}

const SERVER_STATUS: SyncStatus = {
  state: "disabled",
  lastSyncedAt: null,
  pending: 0,
  rejected: 0,
  error: null,
  account: null,
  conflict: null,
};

/** Live sync status for UI. */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (listener) => (canUseDb() ? getSyncEngine().subscribe(listener) : () => {}),
    () => (canUseDb() ? getSyncEngine().getStatus() : SERVER_STATUS),
    () => SERVER_STATUS,
  );
}

/** Starts background sync once the app shell mounts. Renders nothing. */
export function SyncRunner(): null {
  useEffect(() => {
    startSync();
  }, []);
  return null;
}

export type { SyncStatus, SyncState, SignInOutcome } from "./engine";
export type { SessionInfo } from "./transport";
