import { describe, expect, it } from "vitest";
import { importanceWhenOn, setImportance, type ScoreCategory } from "@/domain";
import { preferences } from "@/domain/testing/fixtures";
import { DESTINATIONS, destinationsFor } from "./nav";

const labels = (prefs: Parameters<typeof destinationsFor>[0]) => destinationsFor(prefs).map((d) => d.label);
const off = (c: ScoreCategory) => ({ ...preferences(), ...setImportance(preferences(), c, "off") });

describe("destinationsFor", () => {
  it("has every tab by default, and until preferences have loaded", () => {
    expect(labels(preferences())).toEqual(["Today", "Train", "Protein", "Progress", "You"]);
    expect(destinationsFor(undefined)).toEqual(DESTINATIONS);
    expect(destinationsFor(null)).toEqual(DESTINATIONS);
  });
  it("drops Protein while nutrition is off, and only then", () => {
    expect(labels(off("nutrition"))).toEqual(["Today", "Train", "Progress", "You"]);
    expect(labels(off("cardio"))).toContain("Protein");
    const back = { ...off("nutrition"), ...setImportance(off("nutrition"), "nutrition", importanceWhenOn("nutrition")) };
    expect(labels(back)).toContain("Protein");
  });
});
