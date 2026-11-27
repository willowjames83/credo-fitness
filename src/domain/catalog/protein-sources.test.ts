import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_IDS,
  PROTEIN_SOURCES,
  PROTEIN_SOURCE_BY_ID,
  QUICK_PROTEIN_ADDS,
  searchProteinSources,
} from "./protein-sources";

describe("protein sources", () => {
  it("has unique snake_case ids and complete entries", () => {
    const ids = new Set<string>();
    for (const source of PROTEIN_SOURCES) {
      expect(source.id).toMatch(/^[a-z0-9_]+$/);
      expect(ids.has(source.id)).toBe(false);
      ids.add(source.id);
      expect(source.name.length).toBeGreaterThan(2);
      expect(source.serving.length).toBeGreaterThan(2);
      expect(Number.isInteger(source.proteinG)).toBe(true);
      expect(source.proteinG).toBeGreaterThanOrEqual(6);
      expect(source.proteinG).toBeLessThanOrEqual(90);
    }
    expect(PROTEIN_SOURCES.length).toBeGreaterThanOrEqual(150);
  });

  it("resolves every default staple", () => {
    for (const id of DEFAULT_SOURCE_IDS) expect(PROTEIN_SOURCE_BY_ID[id]).toBeDefined();
  });

  it("has sane reference values", () => {
    expect(PROTEIN_SOURCE_BY_ID.chicken_breast?.proteinG).toBe(35);
    expect(PROTEIN_SOURCE_BY_ID.whey_protein?.proteinG).toBe(24);
    expect(QUICK_PROTEIN_ADDS).toEqual([10, 20, 30, 40, 50]);
  });

  it("returns staples for an empty query", () => {
    const results = searchProteinSources("  ");
    expect(results.map((r) => r.id)).toEqual(DEFAULT_SOURCE_IDS);
    expect(searchProteinSources("", 5)).toHaveLength(5);
  });

  it("ranks whole-word and prefix matches first and tolerates case, plurals and accents", () => {
    expect(searchProteinSources("chicken breast")[0]?.id).toBe("chicken_breast");
    expect(searchProteinSources("EGGS")[0]?.name.toLowerCase()).toContain("egg");
    expect(searchProteinSources("yog").every((r) => r.name.toLowerCase().includes("yog"))).toBe(true);
    expect(searchProteinSources("salmón")[0]?.name.toLowerCase()).toContain("salmon");
  });

  it("requires every token to match and returns nothing for nonsense", () => {
    expect(searchProteinSources("greek yogurt").every((r) => /greek/i.test(r.name))).toBe(true);
    expect(searchProteinSources("zzzzqq")).toEqual([]);
  });
});
