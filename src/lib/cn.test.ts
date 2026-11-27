import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("keeps a font size and a text colour together", () => {
    expect(cn("text-15 text-text-2")).toBe("text-15 text-text-2");
  });
  it("resolves conflicting sizes and colours", () => {
    expect(cn("text-15 text-text", "text-22 text-ember-ink")).toBe("text-22 text-ember-ink");
  });
  it("resolves custom radii", () => {
    expect(cn("rounded-control", "rounded-card")).toBe("rounded-card");
  });
});
