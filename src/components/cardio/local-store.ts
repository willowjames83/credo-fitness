"use client";

import { useSyncExternalStore } from "react";

/**
 * A tiny localStorage-backed store for in-progress state that must survive a reload (a running
 * cardio timer, a routine half-way through). Reads are cached by the raw string so
 * `useSyncExternalStore` gets a stable snapshot; storage errors (private mode, quota) are ignored.
 */
export interface LocalStore<T> {
  get(): T | null;
  set(value: T | null): void;
  /** Subscribes a component; null on the server and before hydration. */
  useValue(): T | null;
}

export function createLocalStore<T>(
  key: string,
  validate: (value: unknown) => value is T,
): LocalStore<T> {
  const listeners = new Set<() => void>();
  let cacheRaw: string | null | undefined;
  let cacheValue: T | null = null;
  /** Used when localStorage throws, so state at least lasts as long as the page. */
  let memoryRaw: string | null = null;

  const read = (): T | null => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      raw = memoryRaw;
    }
    if (raw === cacheRaw) return cacheValue;
    cacheRaw = raw;
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      cacheValue = parsed !== null && validate(parsed) ? parsed : null;
    } catch {
      cacheValue = null;
    }
    return cacheValue;
  };

  const emit = () => listeners.forEach((l) => l());

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  return {
    get: () => (typeof window === "undefined" ? null : read()),
    set(value) {
      memoryRaw = value === null ? null : JSON.stringify(value);
      try {
        if (memoryRaw === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, memoryRaw);
      } catch {
        // Storage unavailable: the state lives only as long as this page (memoryRaw).
      }
      emit();
    },
    useValue() {
      return useSyncExternalStore(subscribe, read, () => null);
    },
  };
}

/** A boolean preference kept in localStorage (e.g. cue sounds on/off). */
export function createFlag(key: string, fallback: boolean) {
  const store = createLocalStore<boolean>(key, (v): v is boolean => typeof v === "boolean");
  return {
    get: () => store.get() ?? fallback,
    set: (value: boolean) => store.set(value),
    useValue: () => store.useValue() ?? fallback,
  };
}
