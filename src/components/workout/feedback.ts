"use client";

/**
 * End-of-rest feedback: a vibration, a short generated tone (Web Audio, user-toggleable) and a
 * local notification when the page is hidden and permission was granted. Device preferences
 * (sound on/off) live in localStorage: they belong to this phone, not to the synced profile.
 */
import { useCallback, useSyncExternalStore } from "react";

const SOUND_KEY = "credo-rest-sound";
const listeners = new Set<() => void>();

function readSound(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function useRestSound(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readSound,
    () => true,
  );
  const set = useCallback((next: boolean) => {
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      /* private mode: keep the in-memory default */
    }
    listeners.forEach((l) => l());
  }, []);
  return [on, set];
}

let ctx: AudioContext | null = null;

/** Create/resume the audio context. Call from a user gesture (e.g. Complete set) so iOS allows sound later. */
export function primeAudio(): void {
  if (typeof window === "undefined") return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Two soft sine pips (A5 then E6), ~0.4 s in total. */
export function playRestTone(): void {
  if (!readSound()) return;
  primeAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  [
    [880, 0],
    [1318.5, 0.18],
  ].forEach(([freq, offset]) => {
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = "sine";
    osc.frequency.value = freq!;
    const start = t0 + offset!;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.22, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(start);
    osc.stop(start + 0.22);
  });
}

export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission(): NotificationPermission | "unsupported" {
  return notificationsSupported() ? Notification.permission : "unsupported";
}

export async function requestNotifications(): Promise<NotificationPermission | "unsupported"> {
  if (!notificationsSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** A local notification (via the service worker when one is active, so it works on Android). */
export async function notify(title: string, body: string): Promise<void> {
  if (notificationPermission() !== "granted") return;
  const options: NotificationOptions = { body, tag: "credo-rest", silent: false };
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg?.active) {
      await reg.showNotification(title, options);
      return;
    }
    new Notification(title, options);
  } catch {
    /* some browsers only allow notifications from a service worker */
  }
}

/** Everything that should happen when a rest ends. */
export function restFinished(nextLabel: string | null): void {
  vibrate([180, 90, 180]);
  playRestTone();
  if (typeof document !== "undefined" && document.visibilityState === "hidden") {
    void notify("Rest over", nextLabel ? `Next: ${nextLabel}` : "Time for your next set.");
  }
}
