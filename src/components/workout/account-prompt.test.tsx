// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDbForTests, setMeta } from "@/data/db";
import { SYNC_META } from "@/data/sync/engine";
import type { Workout } from "@/domain";
import { resetFeaturesForTests } from "@/lib/features";
import { AccountPrompt } from "./account-prompt";
import { dismissPrompt, finishedCount, markPromptShown, milestones, promptFor, workoutFinished } from "./milestones";
import * as events from "./session-events";

vi.mock("./session-events", () => ({
  onAccountPromptShown: vi.fn(),
  onAccountPromptAccepted: vi.fn(),
  onFirstWorkoutCompleted: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ onClick, ...props }: React.ComponentProps<"a">) => (
    <a
      {...props}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
      }}
    />
  ),
}));

let online = true;

beforeEach(async () => {
  await resetDbForTests();
  localStorage.clear();
  vi.clearAllMocks();
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  resetFeaturesForTests({ accounts: true, ai: false, billing: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const workout = (id: string, status: Workout["status"] = "completed") => ({ id, status }) as Workout;

describe("when the card is due", () => {
  it("counts finished workouts, including one the snapshot still has as active", () => {
    expect(finishedCount([], workout("a"))).toBe(1);
    expect(finishedCount([workout("a", "active")], workout("a"))).toBe(1);
    expect(finishedCount([workout("a"), workout("b"), workout("c", "active")], workout("b"))).toBe(2);
  });

  it("is after the first and the third workout only", () => {
    expect([1, 2, 3, 4, 20].map((n) => promptFor(n, "w", null))).toEqual([1, null, 3, null, null]);
  });

  it("stays on its own summary until dismissed, then comes back once after the third", () => {
    expect(markPromptShown(1, "a")).toBe(true);
    expect(markPromptShown(1, "a")).toBe(false);
    expect(promptFor(1, "a", milestones.get())).toBe(1);
    // The first workout was deleted and another one finished: not asked again.
    expect(promptFor(1, "b", milestones.get())).toBeNull();
    dismissPrompt(1, "a");
    expect(promptFor(1, "a", milestones.get())).toBeNull();
    expect(promptFor(3, "c", milestones.get())).toBe(3);
    dismissPrompt(3, "c");
    expect(promptFor(3, "c", milestones.get())).toBeNull();
  });

  it("survives a damaged stored value", () => {
    localStorage.setItem("credo.milestones", "[broken");
    expect(promptFor(1, "a", milestones.get())).toBe(1);
    expect(markPromptShown(1, "a")).toBe(true);
  });
});

describe("when a workout is finished", () => {
  const storage = (persisted: boolean) => {
    const api = { persisted: vi.fn(async () => persisted), persist: vi.fn(async () => true) };
    vi.stubGlobal("navigator", { storage: api });
    return api;
  };
  const settled = () => new Promise((r) => setTimeout(r, 0));

  it("reports the first one once and asks for persistent storage once", async () => {
    const api = storage(false);
    workoutFinished(1);
    workoutFinished(1);
    workoutFinished(2);
    await settled();
    expect(events.onFirstWorkoutCompleted).toHaveBeenCalledTimes(1);
    expect(api.persist).toHaveBeenCalledTimes(1);
  });

  it("someone with a history is not a first workout, but their storage is asked for", async () => {
    const api = storage(false);
    workoutFinished(12);
    await settled();
    expect(events.onFirstWorkoutCompleted).not.toHaveBeenCalled();
    expect(api.persist).toHaveBeenCalledTimes(1);
  });

  it("does not ask when storage is already persistent, and copes without the API", async () => {
    const api = storage(true);
    workoutFinished(1);
    await settled();
    expect(api.persist).not.toHaveBeenCalled();
    localStorage.clear();
    vi.stubGlobal("navigator", {});
    expect(() => workoutFinished(1)).not.toThrow();
    await settled();
  });
});

describe("the card", () => {
  const card = () => screen.queryByTestId("account-prompt");
  /** Long enough for the IndexedDB reads behind the card. */
  const settle = () => act(() => new Promise((r) => setTimeout(r, 50)));

  it("offers a guest an account, with the way back, and reports it once", async () => {
    const { rerender } = render(<AccountPrompt workoutId="w 1" finished={1} />);
    const link = await screen.findByRole("link", { name: "Create a free account" });
    expect(link.getAttribute("href")).toBe(
      `/signup?next=${encodeURIComponent("/app/train/session?summary=w%201")}`,
    );
    rerender(<AccountPrompt workoutId="w 1" finished={1} />);
    expect(events.onAccountPromptShown).toHaveBeenCalledTimes(1);
    fireEvent.click(link);
    expect(events.onAccountPromptAccepted).toHaveBeenCalledTimes(1);
  });

  it("goes away on Not now", async () => {
    const onDismissed = vi.fn();
    render(<AccountPrompt workoutId="w" finished={1} onDismissed={onDismissed} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(card()).toBeNull();
    expect(onDismissed).toHaveBeenCalledOnce();
  });

  it("is not shown to someone signed in, or on a device whose data belongs to an account", async () => {
    await setMeta(SYNC_META.active, true);
    const { unmount } = render(<AccountPrompt workoutId="w" finished={1} />);
    await settle();
    expect(card()).toBeNull();
    unmount();
    await setMeta(SYNC_META.active, false);
    await setMeta(SYNC_META.userId, "u1");
    render(<AccountPrompt workoutId="w" finished={1} />);
    await settle();
    expect(card()).toBeNull();
    // Signing in while it is up takes it away.
    await act(() => getDb().meta.clear());
    expect(await screen.findByTestId("account-prompt")).toBeTruthy();
    await act(() => setMeta(SYNC_META.active, true));
    await settle();
    expect(card()).toBeNull();
  });

  it("is not shown offline or without accounts, and neither counts as shown", async () => {
    online = false;
    const { unmount } = render(<AccountPrompt workoutId="w" finished={1} />);
    await settle();
    expect(card()).toBeNull();
    unmount();
    online = true;
    resetFeaturesForTests({ accounts: false, ai: false, billing: false });
    render(<AccountPrompt workoutId="w" finished={1} />);
    await settle();
    expect(card()).toBeNull();
    expect(milestones.get()).toBeNull();
    expect(events.onAccountPromptShown).not.toHaveBeenCalled();
  });
});
