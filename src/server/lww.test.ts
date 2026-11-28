import { describe, expect, it } from "vitest";
import { dedupeByLww, lwwWinner } from "./lww";

describe("lwwWinner", () => {
  it("stores the incoming record when the server has none", () => {
    expect(lwwWinner(null, { updatedAt: 1 })).toBe("incoming");
    expect(lwwWinner(undefined, { updatedAt: 0 })).toBe("incoming");
  });

  it("stores the incoming record only when strictly newer", () => {
    expect(lwwWinner({ updatedAt: 10 }, { updatedAt: 11 })).toBe("incoming");
    expect(lwwWinner({ updatedAt: 10 }, { updatedAt: 9 })).toBe("server");
  });

  it("keeps the server row on ties", () => {
    expect(lwwWinner({ updatedAt: 10 }, { updatedAt: 10 })).toBe("server");
  });
});

describe("dedupeByLww", () => {
  it("keeps the newest version of each id, the first on ties", () => {
    const out = dedupeByLww([
      { id: "a", updatedAt: 1, v: "a1" },
      { id: "b", updatedAt: 5, v: "b1" },
      { id: "a", updatedAt: 3, v: "a3" },
      { id: "b", updatedAt: 5, v: "b2" },
      { id: "a", updatedAt: 2, v: "a2" },
    ]);
    expect(out).toEqual([
      { id: "a", updatedAt: 3, v: "a3" },
      { id: "b", updatedAt: 5, v: "b1" },
    ]);
  });
});
