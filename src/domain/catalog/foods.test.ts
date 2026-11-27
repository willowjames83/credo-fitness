import { describe, expect, it } from "vitest";
import type { FoodItem } from "../types";
import {
  DEFAULT_FOOD_IDS,
  FOODS,
  FOOD_BY_ID,
  QUICK_PROTEIN_ADDS,
  normalizeFoodText,
  searchFoods,
} from "./foods";

/** Every food id from the original iOS database (`ios/Credo/Credo/Data/FoodDatabase.swift`). */
const SWIFT_IDS = [
  // proteins
  "chicken_breast",
  "chicken_thigh",
  "ground_turkey_93",
  "ground_beef_90",
  "ground_beef_80",
  "salmon",
  "tuna_canned",
  "shrimp",
  "tilapia",
  "eggs_whole",
  "egg_whites",
  "steak_sirloin",
  "steak_ribeye",
  "pork_tenderloin",
  "tofu_firm",
  "tempeh",
  "whey_protein",
  "casein_protein",
  "turkey_breast_deli",
  "cod",
  // carbs
  "white_rice",
  "brown_rice",
  "oats",
  "pasta_cooked",
  "whole_wheat_bread",
  "white_bread",
  "potato",
  "sweet_potato",
  "quinoa",
  "tortilla_flour",
  "bagel",
  "granola",
  "cream_of_rice",
  // fats
  "avocado",
  "olive_oil",
  "almonds",
  "peanut_butter",
  "almond_butter",
  "walnuts",
  "cashews",
  "coconut_oil",
  "butter",
  "chia_seeds",
  "flax_seeds",
  // dairy
  "greek_yogurt",
  "greek_yogurt_full",
  "cottage_cheese",
  "whole_milk",
  "skim_milk",
  "cheddar_cheese",
  "mozzarella",
  "cream_cheese",
  // fruit
  "banana",
  "apple",
  "blueberries",
  "strawberries",
  "orange",
  // vegetables
  "broccoli",
  "spinach",
  "mixed_greens",
  "bell_pepper",
  "green_beans",
  // beverages
  "black_coffee",
  "orange_juice",
  "protein_shake_premade",
  "oat_milk",
  "almond_milk_unsweetened",
  // meals
  "chicken_rice_bowl",
  "steak_potato",
  "salmon_veggies",
  "turkey_sandwich",
  "protein_oatmeal",
  "ground_beef_rice",
  "burrito_bowl",
  "tuna_wrap",
  "egg_toast",
  "pb_banana_toast",
  "greek_yogurt_parfait",
  "smoothie_protein",
];

/** Drinks whose energy comes partly from alcohol (7 kcal/g), which 4/4/9 does not count. */
const ALCOHOLIC = new Set([
  "beer",
  "light_beer",
  "red_wine",
  "white_wine",
  "spirits",
  "hard_seltzer",
]);

const atwater = (food: FoodItem) => 4 * food.proteinG + 4 * food.carbsG + 9 * food.fatG;

function custom(id: string, name: string, proteinG = 20): FoodItem {
  return {
    id,
    name,
    category: "protein",
    serving: "1 serving (100 g)",
    servingG: 100,
    calories: proteinG * 4,
    proteinG,
    carbsG: 0,
    fatG: 0,
  };
}

describe("FOODS catalogue", () => {
  it("has at least 250 foods", () => {
    expect(FOODS.length).toBeGreaterThanOrEqual(250);
  });

  it("has unique snake_case ids", () => {
    const ids = FOODS.map((food) => food.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/);
  });

  it("has unique names within a brand", () => {
    const keys = FOODS.map((food) => `${food.brand ?? ""}|${food.name.toLowerCase()}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("includes every food from the iOS database", () => {
    expect(SWIFT_IDS).toHaveLength(79);
    const missing = SWIFT_IDS.filter((id) => !FOOD_BY_ID[id]);
    expect(missing).toEqual([]);
  });

  it("has complete, non-negative fields and a serving label with its weight", () => {
    for (const food of FOODS) {
      expect(food.name.trim(), food.id).not.toBe("");
      expect(food.name.charAt(0), food.id).toBe(food.name.charAt(0).toUpperCase());
      expect(food.servingG, food.id).toBeGreaterThan(0);
      expect(food.serving, food.id).toMatch(/\((?:[^()]*, )?\d+(\.\d+)? (g|ml)\)$/);
      for (const value of [food.calories, food.proteinG, food.carbsG, food.fatG]) {
        expect(Number.isFinite(value), food.id).toBe(true);
        expect(value, food.id).toBeGreaterThanOrEqual(0);
      }
      // Macros cannot weigh more than the serving.
      expect(food.proteinG + food.carbsG + food.fatG, food.id).toBeLessThanOrEqual(food.servingG!);
    }
  });

  it("serving labels quote the same weight as servingG", () => {
    for (const food of FOODS) {
      const match = food.serving.match(/(\d+(?:\.\d+)?) (?:g|ml)\)$/);
      expect(Number(match?.[1]), food.id).toBe(food.servingG);
    }
  });

  it("calories agree with 4/4/9 × macros within ~10% (fibre lowers, alcohol raises)", () => {
    const off: string[] = [];
    for (const food of FOODS) {
      const expected = atwater(food);
      // Total carbohydrate includes fibre (≈2 kcal/g, not 4), so allow up to 15% below.
      const low = expected * 0.85 - 8;
      const high = ALCOHOLIC.has(food.id) ? Infinity : expected * 1.1 + 8;
      if (food.calories < low || food.calories > high) {
        off.push(`${food.id}: ${food.calories} kcal vs ${expected.toFixed(0)} from macros`);
      }
    }
    expect(off).toEqual([]);
  });

  it("alcoholic drinks carry more energy than their macros explain", () => {
    for (const id of ALCOHOLIC) {
      const food = FOOD_BY_ID[id]!;
      expect(food.calories).toBeGreaterThan(atwater(food));
    }
  });

  it("is protein-forward: the catalogue opens with protein foods and covers every category", () => {
    expect(FOODS[0]?.category).toBe("protein");
    const categories = new Set(FOODS.map((food) => food.category));
    for (const category of [
      "protein",
      "dairy",
      "carb",
      "fat",
      "fruit",
      "vegetable",
      "meal",
      "beverage",
      "snack",
      "supplement",
    ] as const) {
      expect(categories.has(category), category).toBe(true);
    }
    expect(FOODS.filter((food) => food.category === "protein").length).toBeGreaterThanOrEqual(60);
  });

  it("FOOD_BY_ID indexes every food", () => {
    expect(Object.keys(FOOD_BY_ID)).toHaveLength(FOODS.length);
    for (const food of FOODS) expect(FOOD_BY_ID[food.id]).toBe(food);
  });

  it("default staples exist and are high in protein", () => {
    for (const id of DEFAULT_FOOD_IDS) {
      const food = FOOD_BY_ID[id]!;
      // At least ~25% of energy from protein.
      expect((food.proteinG * 4) / food.calories, id).toBeGreaterThanOrEqual(0.25);
    }
  });

  it("quick protein adds are ascending positive grams", () => {
    expect(QUICK_PROTEIN_ADDS).toEqual([10, 20, 30, 40, 50]);
  });
});

describe("normalizeFoodText", () => {
  it("lowercases and strips diacritics and punctuation", () => {
    expect(normalizeFoodText("Caffè Latte, 2% milk")).toBe("caffe latte 2 milk");
    expect(normalizeFoodText("Açaí bowl")).toBe("acai bowl");
    expect(normalizeFoodText("McDonald's")).toBe("mcdonalds");
    expect(normalizeFoodText("  ")).toBe("");
  });
});

describe("searchFoods", () => {
  it("returns staples for an empty query", () => {
    const results = searchFoods("");
    expect(results.map((food) => food.id)).toEqual(DEFAULT_FOOD_IDS.slice(0, 25));
    expect(searchFoods("   ", { limit: 3 }).map((food) => food.id)).toEqual(
      DEFAULT_FOOD_IDS.slice(0, 3),
    );
  });

  it("puts custom foods first for an empty query", () => {
    const mine = custom("c1", "My shake");
    const results = searchFoods("", { custom: [mine], limit: 4 });
    expect(results[0]).toBe(mine);
    expect(results).toHaveLength(4);
  });

  it("is case- and diacritic-insensitive", () => {
    expect(searchFoods("ACAI")[0]?.id).toBe("acai_bowl");
    expect(searchFoods("caffè latte")[0]?.id).toBe("latte");
    expect(searchFoods("caffe")[0]?.id).toBe("latte");
  });

  it("requires every token to match, in any order", () => {
    const results = searchFoods("breast chicken");
    expect(results.length).toBeGreaterThan(0);
    for (const food of results) {
      const name = normalizeFoodText(food.name);
      expect(name).toContain("chicken");
      expect(name).toContain("breast");
    }
    expect(searchFoods("chicken zzzz")).toEqual([]);
  });

  it("ranks names that start with the query first", () => {
    expect(searchFoods("chicken breast")[0]?.id).toBe("chicken_breast");
    expect(searchFoods("salmon")[0]?.id).toBe("salmon");
    expect(searchFoods("greek")[0]?.category).toBe("dairy");
  });

  it("ranks whole-word matches above prefix matches", () => {
    const results = searchFoods("egg").map((food) => food.id);
    expect(results[0]).toBe("eggs_whole");
    // "Egg white" (whole word "egg") ranks above "Scrambled eggs" (prefix of "eggs").
    expect(results.indexOf("egg_whites")).toBeLessThan(results.indexOf("scrambled_eggs"));
  });

  it("matches prefixes while typing", () => {
    expect(searchFoods("cott").map((food) => food.id)).toEqual(
      expect.arrayContaining(["cottage_cheese", "cottage_cheese_4"]),
    );
    expect(searchFoods("tof")[0]?.id.startsWith("tofu")).toBe(true);
  });

  it("matches inside compound words as a last resort", () => {
    const ids = searchFoods("burger").map((food) => food.id);
    expect(ids).toEqual(expect.arrayContaining(["hamburger", "cheeseburger", "veggie_burger"]));
    // Whole-word "burger" ranks above the compound "cheeseburger".
    expect(ids.indexOf("veggie_burger")).toBeLessThan(ids.indexOf("cheeseburger"));
  });

  it("tolerates simple plurals", () => {
    expect(searchFoods("eggs").map((food) => food.id)).toContain("eggs_whole");
  });

  it("searches the brand", () => {
    const ids = searchFoods("mcdonalds").map((food) => food.id);
    expect(ids).toEqual(expect.arrayContaining(["big_mac", "egg_mcmuffin"]));
  });

  it("ranks custom foods ahead of built-in matches", () => {
    const mine = custom("c_chicken", "Chicken thighs, mum's recipe");
    const results = searchFoods("chicken", { custom: [mine] });
    expect(results[0]).toBe(mine);
  });

  it("does not duplicate a custom food that shadows a built-in id", () => {
    const shadow = { ...FOOD_BY_ID.salmon!, name: "Salmon, my portion" };
    const results = searchFoods("salmon", { custom: [shadow] });
    expect(results.filter((food) => food.id === "salmon")).toHaveLength(1);
    expect(results[0]).toBe(shadow);
  });

  it("honours the limit", () => {
    expect(searchFoods("chicken", { limit: 3 })).toHaveLength(3);
    expect(searchFoods("chicken", { limit: 0 })).toEqual([]);
  });

  it("is deterministic", () => {
    expect(searchFoods("rice").map((food) => food.id)).toEqual(
      searchFoods("rice").map((food) => food.id),
    );
  });
});
