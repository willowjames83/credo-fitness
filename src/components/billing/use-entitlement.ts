"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useUserData } from "@/data/hooks";
import { useSyncStatus } from "@/data/sync";
import { useNow } from "@/lib/app-hooks";
import {
  UNLOCKED,
  can,
  resolvePlan,
  type Entitlement,
  type Feature,
  type SubscriptionState,
} from "@/lib/entitlements";

/**
 * The client side of entitlements.
 *
 *   const ent = useEntitlement();        // Entitlement & { known, signedIn, mode, offline }
 *   const allowed = useCan("credo_score");
 *   await refreshBillingStatus({ fromStripe: true });   // after checkout, "Refresh status"
 *
 * Backed by `GET /api/billing/status`, cached in localStorage so gating works offline and does
 * not flicker on load, and refreshed on focus. The plan is resolved here with the same pure
 * `resolvePlan` the server uses, at the device's current time, so a trial ends on time offline.
 * Guests' trials run from `profile.onboardedAt`; accounts use the trial start the server stored
 * on first sight; neither counts from before the server's `billingLaunchedAt`. Until anything is
 * known, everything is unlocked (generous, never a flash of locks for a paying user).
 */

/** Mirror of the server's `BillingStatus` (src/server/billing/checkout.ts). */
export interface BillingStatus {
  billingEnabled: boolean;
  mode: "stripe" | "fake" | "off";
  signedIn: boolean;
  userId: string | null;
  trialDays: number;
  /** When billing went live (ms). Missing from copies cached by an older version. */
  billingLaunchedAt?: number | null;
  account: {
    trialStartedAt: number | null;
    subscription: SubscriptionState | null;
    lifetime: boolean;
    hasBillingAccount: boolean;
    pendingCheckout: { interval: "month" | "year" | "lifetime"; expiresAt: number } | null;
  } | null;
  serverNow: number;
}

interface StoreState {
  status: BillingStatus | null;
  /** When `status` was fetched (ms), from the cache or the network. */
  fetchedAt: number | null;
  /** The last request failed (offline or server error); `status` is the cached copy. */
  offline: boolean;
  loading: boolean;
}

const STORAGE_KEY = "credo-billing-status";
const FOCUS_REFRESH_AFTER_MS = 30_000;

let state: StoreState = { status: null, fetchedAt: null, offline: false, loading: true };
let started = false;
/** A status request has succeeded since the page loaded. */
let networkAnswered = false;
const FIRST_FETCH_WAIT_MS = 1_200;
let inflight: Promise<BillingStatus | null> | null = null;
let onboardedAtHint: number | null = null;
/** The account id the last sign-in/out check saw (`undefined` before the first check). */
let lastAccountId: string | null | undefined;
const listeners = new Set<() => void>();

function emit(patch: Partial<StoreState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

function readCache(): { status: BillingStatus; fetchedAt: number } | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { status?: BillingStatus; fetchedAt?: number };
    if (!v.status || typeof v.status.billingEnabled !== "boolean") return null;
    return { status: v.status, fetchedAt: v.fetchedAt ?? 0 };
  } catch {
    return null;
  }
}

function writeCache(status: BillingStatus, fetchedAt: number) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ status, fetchedAt }));
  } catch {
    // Storage unavailable: gating still works for this page load.
  }
}

/** Fetch the status now. `fromStripe` re-reads the account from Stripe first (rate limited). */
export function refreshBillingStatus(options: { fromStripe?: boolean } = {}): Promise<BillingStatus | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (inflight && !options.fromStripe) return inflight;
  const params = new URLSearchParams();
  if (onboardedAtHint) params.set("onboardedAt", String(onboardedAtHint));
  if (options.fromStripe) params.set("refresh", "1");
  const p = fetch(`/api/billing/status${params.size ? `?${params}` : ""}`, { credentials: "same-origin", cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      const status = (await res.json()) as BillingStatus;
      const fetchedAt = Date.now();
      networkAnswered = true;
      writeCache(status, fetchedAt);
      emit({ status, fetchedAt, offline: false, loading: false });
      return status;
    })
    .catch(() => {
      emit({ offline: true, loading: false });
      return state.status;
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  const cached = readCache();
  if (cached) state = { ...state, status: cached.status, fetchedAt: cached.fetchedAt };
  // The first request waits briefly for the device's onboarding time (see useEntitlement), so a
  // new account's trial starts at onboarding rather than at this request.
  window.setTimeout(() => {
    if (!networkAnswered) void refreshBillingStatus();
  }, FIRST_FETCH_WAIT_MS);
  const onFocus = () => {
    if (document.visibilityState !== "visible") return;
    if (!state.fetchedAt || Date.now() - state.fetchedAt > FOCUS_REFRESH_AFTER_MS) void refreshBillingStatus();
  };
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener("online", () => void refreshBillingStatus());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  return () => listeners.delete(listener);
}

function getSnapshot(): StoreState {
  if (!started && typeof window !== "undefined") {
    // First read in the browser: use the cache synchronously so nothing flickers.
    const cached = readCache();
    if (cached && !state.status) state = { ...state, status: cached.status, fetchedAt: cached.fetchedAt };
  }
  return state;
}

const SERVER_STATE: StoreState = { status: null, fetchedAt: null, offline: false, loading: true };

/** The raw store: last known `BillingStatus` plus fetch state. */
export function useBillingStatus(): StoreState {
  return useSyncExternalStore(subscribe, getSnapshot, () => SERVER_STATE);
}

export interface ClientEntitlement extends Entitlement {
  /** False until the server (or the cache) has answered: the entitlement is `UNLOCKED` meanwhile. */
  known: boolean;
  signedIn: boolean;
  mode: BillingStatus["mode"];
  /** The last refresh failed; values are from the cache (`fetchedAt`). */
  offline: boolean;
  fetchedAt: number | null;
  hasBillingAccount: boolean;
}

/** Pure: the client's entitlement from the status, the guest's onboarding time and now. */
export function clientEntitlement(
  status: BillingStatus | null,
  guestOnboardedAt: number | null | undefined,
  now: number,
): Entitlement & { known: boolean } {
  if (!status) return { ...UNLOCKED, known: false };
  if (!status.billingEnabled) return { ...resolvePlan({ billingEnabled: false, now }), known: true };
  if (status.signedIn && status.account) {
    const a = status.account;
    return {
      ...resolvePlan({
        billingEnabled: true,
        subscription: a.subscription,
        lifetime: a.lifetime,
        trialStartedAt: a.trialStartedAt,
        billingLaunchedAt: status.billingLaunchedAt,
        trialDays: status.trialDays,
        now,
      }),
      known: true,
    };
  }
  // Guest: unknown until the profile has loaded.
  if (guestOnboardedAt === undefined) return { ...UNLOCKED, known: false };
  return {
    ...resolvePlan({
      billingEnabled: true,
      trialStartedAt: guestOnboardedAt,
      billingLaunchedAt: status.billingLaunchedAt,
      trialDays: status.trialDays,
      now,
    }),
    known: true,
  };
}

/** The current user's entitlement. Re-renders when the status, the profile or the clock changes. */
export function useEntitlement(): ClientEntitlement {
  const store = useBillingStatus();
  const { data, loading } = useUserData();
  const sync = useSyncStatus();
  const now = useNow();
  const onboardedAt = loading ? undefined : (data.profile?.onboardedAt ?? null);

  // Hand the onboarding time to the server (it only ever starts a trial earlier than now).
  useEffect(() => {
    if (onboardedAt === undefined) return;
    if (onboardedAt) onboardedAtHint = onboardedAt;
    // The profile is known: the first request can go now, with the hint.
    if (!networkAnswered && !inflight) void refreshBillingStatus();
  }, [onboardedAt]);

  // Signing in or out changes the answer.
  const accountId = sync.state === "signed_out" || sync.state === "disabled" ? null : (sync.account?.userId ?? null);
  useEffect(() => {
    if (store.loading || sync.state === "disabled" || accountId === lastAccountId) return;
    const changed = lastAccountId !== undefined;
    lastAccountId = accountId;
    if (changed || (store.status?.userId ?? null) !== accountId) void refreshBillingStatus();
  }, [accountId, store.status, store.loading, sync.state]);

  // useNow is the real time in the browser (0 only during prerender, when status is unknown).
  const at = now;
  return useMemo(() => {
    const e = clientEntitlement(store.status, onboardedAt, at);
    return {
      ...e,
      signedIn: store.status?.signedIn ?? false,
      mode: store.status?.mode ?? "off",
      offline: store.offline,
      fetchedAt: store.fetchedAt,
      hasBillingAccount: store.status?.account?.hasBillingAccount ?? false,
    };
  }, [store, onboardedAt, at]);
}

/** Is this Pro feature available right now? `true` when billing is off or nothing is known yet. */
export function useCan(feature: Feature): boolean {
  return can(feature, useEntitlement());
}

/** Should upgrade UI show at all? Only when billing is on and the answer is known. */
export function useShowUpgrades(): boolean {
  const e = useEntitlement();
  return e.known && e.billingEnabled;
}

/** Test hook. */
export function resetBillingStoreForTests(next?: BillingStatus | null): void {
  started = false;
  networkAnswered = false;
  inflight = null;
  onboardedAtHint = null;
  lastAccountId = undefined;
  state = { status: next ?? null, fetchedAt: next ? Date.now() : null, offline: false, loading: next == null };
}
