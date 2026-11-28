/**
 * Holds the browser's deferred install prompt (Chromium's `beforeinstallprompt`) from the moment the
 * page loads, so an install button rendered later, on any screen, can still use it.
 * `capturePwaInstallEvents()` is called once from the root layout's PWA client.
 */

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type State = { deferred: BeforeInstallPromptEvent | null; installed: boolean };

let state: State = { deferred: null, installed: false };
const listeners = new Set<() => void>();
let captured = false;

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function capturePwaInstallEvents() {
  if (captured || typeof window === "undefined") return;
  captured = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    set({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener("appinstalled", () => set({ deferred: null, installed: true }));
}

export function subscribeInstall(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getInstallState(): State {
  return state;
}

const SERVER_STATE: State = { deferred: null, installed: false };
export function getServerInstallState(): State {
  return SERVER_STATE;
}

/** Shows the native prompt. Resolves to true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = state.deferred;
  if (!event) return false;
  await event.prompt();
  const choice = await event.userChoice;
  // A deferred prompt can be used once.
  set({ deferred: null, installed: choice.outcome === "accepted" || state.installed });
  return choice.outcome === "accepted";
}
