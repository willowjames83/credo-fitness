"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { getDb } from "@/data/db";
import { remove } from "@/data/repo";
import type { CoachMessage, Id } from "@/domain";

/**
 * Coach conversations live in the synced `coachMessages` collection: a thread is just the set
 * of messages sharing a `threadId`. The open thread is remembered per device.
 */

export const DEFAULT_THREAD_ID = "default";
const THREAD_KEY = "credo-coach-thread";

const threadListeners = new Set<() => void>();

function readThreadId(): Id {
  try {
    return localStorage.getItem(THREAD_KEY) || DEFAULT_THREAD_ID;
  } catch {
    return DEFAULT_THREAD_ID;
  }
}

export function setCurrentThreadId(id: Id): void {
  try {
    localStorage.setItem(THREAD_KEY, id);
  } catch {
    // private mode: the thread is remembered for this page only
  }
  memo = id;
  for (const l of threadListeners) l();
}

let memo: Id | null = null;

/** The open thread id (`"default"` until the user starts another). */
export function useCurrentThreadId(): Id {
  return useSyncExternalStore(
    (l) => {
      threadListeners.add(l);
      return () => threadListeners.delete(l);
    },
    () => (memo ??= readThreadId()),
    () => DEFAULT_THREAD_ID,
  );
}

/** Messages of one thread, oldest first. `undefined` while loading. */
export function useThreadMessages(threadId: Id): CoachMessage[] | undefined {
  return useLiveQuery(
    () =>
      getDb()
        .coachMessages.where("[threadId+createdAt]")
        .between([threadId, -Infinity], [threadId, Infinity])
        .filter((m) => m.deletedAt == null)
        .toArray(),
    [threadId],
  );
}

export interface ThreadSummary {
  id: Id;
  title: string;
  updatedAt: number;
  count: number;
}

/** Every thread with at least one message, newest activity first. */
export function useThreads(): ThreadSummary[] | undefined {
  return useLiveQuery(async () => {
    const all = await getDb().coachMessages.filter((m) => m.deletedAt == null).toArray();
    const map = new Map<Id, { first: CoachMessage | null; updatedAt: number; count: number }>();
    for (const m of all.sort((a, b) => a.createdAt - b.createdAt)) {
      const t = map.get(m.threadId) ?? { first: null, updatedAt: 0, count: 0 };
      if (!t.first && m.role === "user") t.first = m;
      t.updatedAt = Math.max(t.updatedAt, m.createdAt);
      t.count++;
      map.set(m.threadId, t);
    }
    return [...map.entries()]
      .map(([id, t]) => ({ id, title: titleFrom(t.first?.content ?? "Conversation"), updatedAt: t.updatedAt, count: t.count }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, []);
}

export function titleFrom(text: string): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > 64 ? `${one.slice(0, 63).trimEnd()}…` : one;
}

/** Soft-delete every message in a thread (syncs as deletes). */
export async function deleteThread(threadId: Id): Promise<void> {
  const ids = await getDb()
    .coachMessages.where("threadId")
    .equals(threadId)
    .filter((m) => m.deletedAt == null)
    .primaryKeys();
  for (const id of ids) await remove("coachMessages", String(id));
}

/** `navigator.onLine`, live. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (l) => {
      window.addEventListener("online", l);
      window.addEventListener("offline", l);
      return () => {
        window.removeEventListener("online", l);
        window.removeEventListener("offline", l);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/**
 * Height of the on-screen keyboard (px), from the visual viewport. 0 when closed or unknown.
 * Lets the composer sit right above the keyboard on iOS, where fixed elements don't move.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  const update = useCallback(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const hidden = window.innerHeight - vv.height - vv.offsetTop;
    setInset(hidden > 80 ? Math.round(hidden) : 0);
  }, []);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [update]);
  return inset;
}
