"use client";

/**
 * Cues for the guided players: a short generated tone (Web Audio, no files), a vibration and,
 * when the page is hidden and permission was granted, a local notification. Shared by the cardio
 * timer and the stability player.
 */
import { createFlag } from "./local-store";

export const soundPreference = createFlag("credo.cues.sound", true);

const NOTIFY_ASKED_KEY = "credo.cues.notify-asked";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx ??= new Ctor();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a tap (Start, Resume) so iOS lets the context play later without a gesture. */
export function unlockAudio(): void {
  const c = audio();
  if (c && c.state === "suspended") void c.resume().catch(() => {});
}

export type CueKind = "change" | "countdown" | "finish";

/** Notes in Hz and durations in seconds, per cue. */
const TONES: Record<CueKind, Array<[number, number]>> = {
  countdown: [[660, 0.09]],
  change: [
    [784, 0.12],
    [1046, 0.18],
  ],
  finish: [
    [659, 0.14],
    [784, 0.14],
    [1046, 0.32],
  ],
};

function tone(kind: CueKind): void {
  const c = audio();
  if (!c) return;
  if (c.state === "suspended") void c.resume().catch(() => {});
  let t = c.currentTime + 0.02;
  for (const [freq, dur] of TONES[kind]) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    t += dur * 0.9;
  }
}

function vibrate(kind: CueKind): void {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  const pattern =
    kind === "countdown" ? 20 : kind === "change" ? [120, 60, 120] : [200, 80, 200, 80, 300];
  try {
    navigator.vibrate(pattern);
  } catch {
    // Not allowed without a recent gesture in some browsers.
  }
}

async function notify(title: string, body?: string): Promise<void> {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted" || document.visibilityState === "visible") return;
  try {
    const reg =
      "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) await reg.showNotification(title, { body, tag: "credo-cue", silent: false });
    else new Notification(title, { body, tag: "credo-cue" });
  } catch {
    // Notifications are best-effort.
  }
}

/** Plays a cue: tone (if sound is on), vibration, and a notification while hidden. */
export function cue(kind: CueKind, message?: { title: string; body?: string }): void {
  if (soundPreference.get()) tone(kind);
  vibrate(kind);
  if (message && kind !== "countdown") void notify(message.title, message.body);
}

/**
 * Asks for notification permission once, from a tap that starts a guided session, so cues can
 * reach a locked phone. Never asks on load and never asks twice.
 */
export function maybeAskNotificationPermission(): void {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "default") return;
  try {
    if (window.localStorage.getItem(NOTIFY_ASKED_KEY)) return;
    window.localStorage.setItem(NOTIFY_ASKED_KEY, "1");
  } catch {
    return;
  }
  void Notification.requestPermission().catch(() => {});
}
