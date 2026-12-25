"use client";

import { useSyncExternalStore } from "react";

/**
 * Server feature flags, as the client sees them.
 *
 * - `accounts` — the server has a database and an auth secret: sign-up, sign-in and sync work.
 * - `ai` — the coach and AI plan generation are available.
 * - `billing` — Stripe is configured. When false, every feature is unlocked.
 * - `mail` — the server can send mail to an account: a forgotten password can be reset.
 *
 * The values come from `GET /api/features` (computed from the server environment at request
 * time, see `src/server/env.ts`). Fetched once per page load and shared by every caller.
 */
export interface Features {
  accounts: boolean;
  ai: boolean;
  billing: boolean;
  /** Optional: absent reads as false. */
  mail?: boolean;
}

export interface FeaturesState extends Features {
  /** True until the server answered (flags read as false meanwhile). */
  loading: boolean;
}

const OFF: Features = { accounts: false, ai: false, billing: false };

let state: FeaturesState = { ...OFF, loading: true };
let pending: Promise<Features> | null = null;
const listeners = new Set<() => void>();

function emit(next: FeaturesState) {
  state = next;
  for (const l of listeners) l();
}

/**
 * Resolve the flags (one request per page load; failures resolve to all-off, so an unreachable
 * server reads as local-only mode and the request is retried on the next call).
 */
export function loadFeatures(): Promise<Features> {
  if (!state.loading) return Promise.resolve(state);
  pending ??= fetch("/api/features", { credentials: "same-origin", cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as Partial<Features>;
      const flags: Features = {
        accounts: body.accounts === true,
        ai: body.ai === true,
        billing: body.billing === true,
        mail: body.mail === true,
      };
      emit({ ...flags, loading: false });
      remember(flags);
      return flags;
    })
    .catch(() => {
      // Offline or unreachable: use the last answer this browser saw, else local-only.
      pending = null;
      const flags = recall() ?? OFF;
      emit({ ...flags, loading: false });
      return flags;
    });
  return pending;
}

const STORAGE_KEY = "credo-features";

function remember(flags: Features) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
  } catch {
    // Storage unavailable (private mode): nothing to cache.
  }
}

function recall(): Features | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Features>;
    return { accounts: v.accounts === true, ai: v.ai === true, billing: v.billing === true, mail: v.mail === true };
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void loadFeatures();
  return () => listeners.delete(listener);
}

const SERVER_STATE: FeaturesState = { ...OFF, loading: true };

/** `{ accounts, ai, billing, mail, loading }` — re-renders once the server answers. */
export function useFeatures(): FeaturesState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  );
}

/** Test hook: forget the cached flags. */
export function resetFeaturesForTests(next?: Features): void {
  pending = null;
  state = next ? { ...next, loading: false } : { ...OFF, loading: true };
}
