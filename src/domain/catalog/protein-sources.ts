/**
 * Protein reference: how much protein is in a typical serving of common foods.
 *
 * Credo tracks one nutrition number — daily protein — so this is a lookup for quick adds, not a
 * food diary. Values follow USDA FoodData Central or typical US nutrition labels, rounded to the
 * gram. Meats and fish are cooked weights unless the serving says "raw".
 */
import type { ProteinSource } from "../types";

function s(id: string, name: string, serving: string, proteinG: number, brand?: string): ProteinSource {
  return brand ? { id, name, serving, proteinG, brand } : { id, name, serving, proteinG };
}

// prettier-ignore
export const PROTEIN_SOURCES: ProteinSource[] = [
  // Meat, fish, eggs and plant protein
  s("chicken_breast", "Chicken breast, skinless, roasted", "4 oz cooked (113 g)", 35),
  s("chicken_thigh", "Chicken thigh, skinless, roasted", "4 oz cooked (113 g)", 28),
  s("chicken_thigh_skin", "Chicken thigh with skin, roasted", "1 thigh (85 g)", 20),
  s("chicken_drumstick", "Chicken drumsticks, skinless, roasted", "2 drumsticks, meat only (88 g)", 25),
  s("chicken_wings", "Chicken wings, roasted", "4 wings, edible portion (100 g)", 27),
  s("rotisserie_chicken", "Rotisserie chicken, meat and skin", "4 oz (113 g)", 28),
  s("ground_chicken", "Ground chicken, raw", "4 oz raw (113 g)", 20),
  s("chicken_sausage", "Chicken sausage, cooked", "1 link (85 g)", 14),
  s("canned_chicken", "Chicken breast, canned, drained", "2 oz (56 g)", 12),
  s("ground_turkey_93", "Ground turkey 93/7, raw", "4 oz raw (113 g)", 21),
  s("ground_turkey_99", "Ground turkey breast 99% lean, raw", "4 oz raw (113 g)", 28),
  s("turkey_breast_roasted", "Turkey breast, roasted", "4 oz cooked (113 g)", 34),
  s("turkey_breast_deli", "Turkey breast, deli-sliced", "2 oz (56 g)", 12),
  s("duck_breast", "Duck breast, skinless, roasted", "4 oz cooked (113 g)", 27),
  s("ground_beef_95", "Ground beef 95/5, raw", "4 oz raw (113 g)", 24),
  s("ground_beef_90", "Ground beef 90/10, raw", "4 oz raw (113 g)", 23),
  s("ground_beef_80", "Ground beef 80/20, raw", "4 oz raw (113 g)", 19),
  s("steak_sirloin", "Top sirloin steak, broiled", "4 oz cooked (113 g)", 33),
  s("steak_ribeye", "Ribeye steak, grilled", "4 oz cooked (113 g)", 27),
  s("flank_steak", "Flank steak, broiled", "4 oz cooked (113 g)", 32),
  s("beef_tenderloin", "Beef tenderloin (filet), broiled", "4 oz cooked (113 g)", 31),
  s("beef_brisket", "Beef brisket, braised", "4 oz cooked (113 g)", 32),
  s("roast_beef_deli", "Roast beef, deli-sliced", "2 oz (56 g)", 12),
  s("ground_bison", "Ground bison, raw", "4 oz raw (113 g)", 23),
  s("lamb_chop", "Lamb loin chop, lean, broiled", "1 chop (85 g)", 26),
  s("pork_tenderloin", "Pork tenderloin, roasted", "4 oz cooked (113 g)", 30),
  s("pork_chop", "Pork loin chop, boneless, broiled", "4 oz cooked (113 g)", 31),
  s("pulled_pork", "Pulled pork, no sauce", "4 oz cooked (113 g)", 26),
  s("bacon", "Bacon, pan-fried", "3 slices (24 g)", 9),
  s("pork_sausage", "Pork breakfast sausage, cooked", "2 links (48 g)", 9),
  s("ham_deli", "Ham, deli-sliced", "2 oz (56 g)", 10),
  s("prosciutto", "Prosciutto", "1 oz (28 g)", 8),
  s("salami", "Genoa salami", "1 oz (28 g)", 6),
  s("salmon", "Salmon, Atlantic, baked", "4 oz cooked (113 g)", 25),
  s("salmon_wild", "Sockeye salmon, wild, baked", "4 oz cooked (113 g)", 30),
  s("salmon_canned", "Pink salmon, canned, drained", "3 oz (85 g)", 20),
  s("smoked_salmon", "Smoked salmon (lox)", "2 oz (56 g)", 10),
  s("tuna_canned", "Tuna, light, canned in water", "1 can, drained (113 g)", 29),
  s("tuna_canned_oil", "Tuna, canned in oil, drained", "1 can, drained (113 g)", 33),
  s("tuna_steak", "Yellowfin tuna steak, seared", "4 oz cooked (113 g)", 33),
  s("shrimp", "Shrimp, cooked", "4 oz cooked (113 g)", 27),
  s("tilapia", "Tilapia, baked", "4 oz cooked (113 g)", 30),
  s("cod", "Cod fillet, baked", "4 oz cooked (113 g)", 26),
  s("halibut", "Halibut, baked", "4 oz cooked (113 g)", 25),
  s("trout", "Rainbow trout, baked", "4 oz cooked (113 g)", 27),
  s("sardines", "Sardines, canned in oil, drained", "1 can (92 g)", 23),
  s("mackerel", "Atlantic mackerel, baked", "4 oz cooked (113 g)", 27),
  s("scallops", "Scallops, cooked", "4 oz cooked (113 g)", 23),
  s("crab", "Crab meat, cooked", "3 oz (85 g)", 17),
  s("lobster", "Lobster meat, cooked", "3 oz (85 g)", 16),
  s("mussels", "Mussels, steamed", "3 oz, shelled (85 g)", 20),
  s("eggs_whole", "Egg, whole", "1 large (50 g)", 6),
  s("egg_whites", "Egg whites", "4 large (132 g)", 14),
  s("liquid_egg_whites", "Liquid egg whites", "1/2 cup (122 g)", 13),
  s("scrambled_eggs", "Scrambled eggs with butter", "2 large eggs (110 g)", 13),
  s("tofu_firm", "Tofu, firm", "1/2 cup (126 g)", 10),
  s("tofu_extra_firm", "Tofu, extra-firm", "3 oz (85 g)", 11),
  s("tempeh", "Tempeh", "3 oz (85 g)", 17),
  s("seitan", "Seitan", "3 oz (85 g)", 21),
  s("edamame", "Edamame, shelled", "1 cup (155 g)", 18),
  s("tvp", "Textured vegetable protein, dry", "1/4 cup (24 g)", 12),
  s("veggie_burger", "Veggie burger patty", "1 patty (71 g)", 11),
  s("plant_burger", "Plant-based burger patty", "1 patty (113 g)", 19),
  s("lentils", "Lentils, cooked", "1 cup (198 g)", 18),
  s("black_beans", "Black beans, cooked", "1 cup (172 g)", 15),
  s("chickpeas", "Chickpeas, cooked", "1 cup (164 g)", 15),
  s("kidney_beans", "Kidney beans, cooked", "1 cup (177 g)", 15),
  s("pinto_beans", "Pinto beans, cooked", "1 cup (171 g)", 15),
  s("split_peas", "Split peas, cooked", "1 cup (196 g)", 16),
  s("refried_beans", "Refried beans, canned", "1/2 cup (121 g)", 6),

  // Dairy
  s("greek_yogurt", "Greek yogurt, nonfat, plain", "3/4 cup (170 g)", 17),
  s("greek_yogurt_2", "Greek yogurt, 2%, plain", "3/4 cup (170 g)", 17),
  s("greek_yogurt_full", "Greek yogurt, whole milk, plain", "3/4 cup (170 g)", 15),
  s("skyr", "Skyr, nonfat, plain", "1 cup (150 g)", 16),
  s("yogurt_plain_whole", "Yogurt, whole milk, plain", "1 cup (245 g)", 9),
  s("yogurt_fruit_lowfat", "Yogurt, low-fat, fruit", "1 container (170 g)", 7),
  s("cottage_cheese", "Cottage cheese, 2%", "1/2 cup (113 g)", 12),
  s("cottage_cheese_4", "Cottage cheese, 4%", "1/2 cup (113 g)", 13),
  s("whole_milk", "Milk, whole", "1 cup (244 g)", 8),
  s("milk_2", "Milk, 2%", "1 cup (244 g)", 8),
  s("skim_milk", "Milk, skim", "1 cup (245 g)", 8),
  s("ultrafiltered_milk", "Ultra-filtered milk, 2%", "1 cup (240 g)", 13),
  s("chocolate_milk", "Chocolate milk, low-fat", "1 cup (250 g)", 8),
  s("kefir", "Kefir, low-fat, plain", "1 cup (243 g)", 11),
  s("cheddar_cheese", "Cheddar cheese", "1 oz (28 g)", 7),
  s("mozzarella", "Mozzarella, part-skim", "1 oz (28 g)", 7),
  s("swiss_cheese", "Swiss cheese", "1 oz (28 g)", 8),
  s("string_cheese", "String cheese, part-skim", "1 stick (28 g)", 7),
  s("ricotta", "Ricotta, part-skim", "1/4 cup (62 g)", 7),

  // Powders and shakes
  s("whey_protein", "Whey protein powder", "1 scoop (32 g)", 24),
  s("whey_isolate", "Whey protein isolate", "1 scoop (30 g)", 25),
  s("casein_protein", "Casein protein powder", "1 scoop (33 g)", 24),
  s("pea_protein", "Pea protein powder", "1 scoop (33 g)", 24),
  s("plant_protein_blend", "Plant protein powder, blend", "1 scoop (40 g)", 21),
  s("collagen_peptides", "Collagen peptides", "2 scoops (20 g)", 18),
  s("mass_gainer", "Mass gainer powder", "1 serving (100 g)", 25),

  // Bars and snacks
  s("protein_bar", "Protein bar, whey-based", "1 bar (60 g)", 20),
  s("protein_bar_low_sugar", "Protein bar, low-sugar", "1 bar (60 g)", 20),
  s("protein_chips", "Protein chips", "1 bag (32 g)", 19),
  s("beef_jerky", "Beef jerky", "1 oz (28 g)", 13),
  s("roasted_edamame", "Edamame, dry-roasted", "1/4 cup (30 g)", 14),
  s("energy_bar", "Energy bar, oat-based", "1 bar (68 g)", 10),
  s("blueberry_muffin", "Blueberry muffin, bakery", "1 muffin (113 g)", 6),

  // Meals
  s("chicken_rice_bowl", "Chicken and rice bowl", "1 bowl (350 g)", 40),
  s("steak_potato", "Steak and baked potato", "1 plate (400 g)", 38),
  s("salmon_veggies", "Salmon with roasted vegetables", "1 plate (340 g)", 30),
  s("ground_beef_rice", "Ground beef and rice", "1 bowl (350 g)", 32),
  s("burrito_bowl", "Chicken burrito bowl", "1 bowl (450 g)", 42),
  s("chicken_stir_fry", "Chicken stir-fry with rice", "1 plate (450 g)", 44),
  s("spaghetti_bolognese", "Spaghetti bolognese", "1 plate (400 g)", 34),
  s("beef_chili", "Beef and bean chili", "1 cup (253 g)", 22),
  s("beef_stew", "Beef stew", "1 cup (245 g)", 20),
  s("lasagna", "Lasagna with meat sauce", "1 piece (250 g)", 23),
  s("meatballs", "Beef meatballs", "4 meatballs (112 g)", 18),
  s("mac_and_cheese", "Macaroni and cheese", "1 cup (200 g)", 10),
  s("chicken_noodle_soup", "Chicken noodle soup", "1 cup (245 g)", 6),
  s("lentil_soup", "Lentil soup", "1 cup (248 g)", 9),
  s("chicken_tikka_masala", "Chicken tikka masala", "1 cup (240 g)", 29),
  s("turkey_sandwich", "Turkey sandwich", "1 sandwich (250 g)", 28),
  s("tuna_wrap", "Tuna wrap", "1 wrap (250 g)", 32),
  s("tuna_salad", "Tuna salad with mayonnaise", "1/2 cup (103 g)", 17),
  s("chicken_wrap", "Grilled chicken wrap", "1 wrap (280 g)", 36),
  s("grilled_cheese", "Grilled cheese sandwich", "1 sandwich (120 g)", 19),
  s("pb_sandwich", "Peanut butter and jelly sandwich", "1 sandwich (115 g)", 15),
  s("chicken_caesar_salad", "Chicken Caesar salad", "1 bowl (350 g)", 42),
  s("grilled_chicken_salad", "Grilled chicken salad with vinaigrette", "1 bowl (350 g)", 38),
  s("egg_toast", "Eggs on toast", "2 eggs and 2 slices (200 g)", 18),
  s("omelette_cheese", "Three-egg omelette with cheese", "1 omelette (190 g)", 26),
  s("egg_white_omelette", "Egg-white omelette with vegetables", "1 omelette (250 g)", 20),
  s("egg_bites", "Egg-white bites", "2 bites (130 g)", 12),
  s("breakfast_burrito", "Breakfast burrito (egg, cheese, potato)", "1 burrito (250 g)", 24),
  s("avocado_toast", "Avocado toast", "1 slice (125 g)", 7),
  s("avocado_toast_egg", "Avocado toast with egg", "1 slice (175 g)", 13),
  s("pb_banana_toast", "Peanut butter and banana toast", "2 slices (180 g)", 12),
  s("protein_oatmeal", "Protein oatmeal", "1 bowl (300 g)", 30),
  s("overnight_oats", "Overnight oats with milk and berries", "1 jar (300 g)", 14),
  s("protein_pancakes", "Protein pancakes", "3 pancakes (150 g)", 25),
  s("greek_yogurt_parfait", "Greek yogurt parfait", "1 bowl (280 g)", 22),
  s("smoothie_protein", "Protein smoothie", "16 fl oz (480 g)", 30),
  s("acai_bowl", "Açaí bowl", "1 bowl (340 g)", 6),
  s("cheese_pizza", "Cheese pizza", "1 slice, 14 inch (107 g)", 12),
  s("pepperoni_pizza", "Pepperoni pizza", "1 slice, 14 inch (111 g)", 13),
  s("hamburger", "Hamburger, single patty", "1 burger (100 g)", 12),
  s("cheeseburger", "Cheeseburger, single patty", "1 burger (114 g)", 15),
  s("hot_dog", "Hot dog in bun", "1 hot dog (98 g)", 9),
  s("chicken_burrito", "Chicken burrito with rice, beans and cheese", "1 burrito (600 g)", 58),
  s("beef_tacos", "Beef tacos, corn tortillas", "2 tacos (200 g)", 29),
  s("chicken_quesadilla", "Chicken quesadilla", "1 quesadilla (250 g)", 46),
  s("fried_chicken", "Fried chicken breast, breaded", "1 piece (140 g)", 35),
  s("chicken_tenders", "Breaded chicken tenders", "4 tenders (120 g)", 22),
  s("turkey_sub", "Turkey sub, 6 inch", "1 sub (230 g)", 19),
  s("california_roll", "California roll", "1 roll, 8 pieces (200 g)", 9),
  s("salmon_nigiri", "Salmon nigiri", "2 pieces (70 g)", 7),
  s("poke_bowl", "Tuna poke bowl", "1 bowl (450 g)", 40),
  s("pad_thai", "Chicken pad thai", "1 plate (400 g)", 34),
  s("falafel", "Falafel", "4 pieces (68 g)", 9),
  s("instant_ramen", "Instant ramen noodles", "1 package (85 g)", 8),
  s("big_mac", "Big Mac", "1 sandwich (219 g)", 25, "McDonald's"),
  s("egg_mcmuffin", "Egg McMuffin", "1 sandwich (137 g)", 17, "McDonald's"),
  s("grilled_nuggets_8", "Grilled nuggets, 8 count", "8 nuggets (113 g)", 25, "Chick-fil-A"),
  s("chipotle_chicken", "Chicken, bowl portion", "4 oz (113 g)", 32, "Chipotle"),

  // Grains and legumes
  s("pasta_cooked", "Pasta, cooked", "1 cup (140 g)", 8),
  s("pasta_whole_wheat", "Whole-wheat pasta, cooked", "1 cup (140 g)", 8),
  s("pasta_chickpea", "Chickpea pasta, dry", "2 oz (56 g)", 11),
  s("egg_noodles", "Egg noodles, cooked", "1 cup (160 g)", 7),
  s("couscous", "Couscous, cooked", "1 cup (157 g)", 6),
  s("quinoa", "Quinoa, cooked", "1 cup (185 g)", 8),
  s("bagel", "Bagel, plain", "1 bagel (105 g)", 11),
  s("naan", "Naan", "1 piece (90 g)", 9),

  // Nuts and seeds
  s("almonds", "Almonds", "1 oz (23 nuts, 28 g)", 6),
  s("peanuts", "Peanuts, dry-roasted", "1 oz (28 g)", 7),
  s("peanut_butter", "Peanut butter", "2 tbsp (32 g)", 7),
  s("almond_butter", "Almond butter", "2 tbsp (32 g)", 7),
  s("hemp_seeds", "Hemp seeds, hulled", "3 tbsp (30 g)", 10),
  s("pumpkin_seeds", "Pumpkin seeds (pepitas)", "1 oz (28 g)", 9),

  // Drinks
  s("latte", "Caffè latte, 2% milk", "16 fl oz (473 ml)", 13),
  s("cappuccino", "Cappuccino, 2% milk", "16 fl oz (473 ml)", 10),
  s("protein_shake_premade", "Protein shake, ready-to-drink", "1 bottle, 14 fl oz (414 ml)", 30),
  s("soy_milk", "Soy milk, unsweetened", "1 cup (240 ml)", 7),

  // Other
  s("green_peas", "Green peas, cooked", "1 cup (160 g)", 9),
];

export const PROTEIN_SOURCE_BY_ID: Readonly<Record<string, ProteinSource>> = Object.fromEntries(
  PROTEIN_SOURCES.map((source) => [source.id, source]),
);

/** Shown when the search box is empty: everyday high-protein staples. */
export const DEFAULT_SOURCE_IDS: readonly string[] = [
  "chicken_breast",
  "eggs_whole",
  "greek_yogurt",
  "whey_protein",
  "cottage_cheese",
  "tuna_canned",
  "salmon",
  "ground_beef_90",
  "ground_turkey_93",
  "egg_whites",
  "skyr",
  "tofu_firm",
  "shrimp",
  "protein_shake_premade",
  "turkey_breast_deli",
  "tempeh",
  "lentils",
  "beef_jerky",
  "protein_bar",
  "string_cheese",
];

/** One-tap protein amounts in grams. */
export const QUICK_PROTEIN_ADDS: readonly number[] = [10, 20, 30, 40, 50];

// ───────────────────────────── search ─────────────────────────────

/** Lowercases, strips diacritics and punctuation: "Caffè Latte, 2%" → "caffe latte 2". */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const normalized = normalizeSearchText(text);
  return normalized ? normalized.split(" ") : [];
}

const DEFAULT_LIMIT = 25;
const STAPLE_IDS = new Set(DEFAULT_SOURCE_IDS);

/**
 * Scores one source against the query tokens, or returns null when any token fails to match.
 * Per token: whole word 10, simple plural 8, word prefix 6, substring inside a word 2 (e.g.
 * "burger" in "cheeseburger"). Bonuses for a name that equals or starts with the query, for
 * matching the first word, and a small nudge for everyday staples.
 */
function scoreSource(source: ProteinSource, queryTokens: string[], queryText: string): number | null {
  const name = normalizeSearchText(source.name);
  const nameTokens = name.split(" ");
  const tokens = source.brand ? [...nameTokens, ...tokenize(source.brand)] : nameTokens;

  let score = 0;
  for (const q of queryTokens) {
    let best = 0;
    for (const t of tokens) {
      if (t === q) best = Math.max(best, 10);
      else if (t.startsWith(q)) best = Math.max(best, 6);
      else if (q.length >= 3 && t.includes(q)) best = Math.max(best, 2);
      // Plural tolerance: "eggs" matches "egg".
      else if (q.length >= 4 && q.endsWith("s") && t === q.slice(0, -1)) best = Math.max(best, 8);
    }
    if (best === 0) return null;
    score += best;
  }
  if (name === queryText) score += 30;
  else if (name.startsWith(queryText)) score += 15;
  if (queryTokens[0] && nameTokens[0]?.startsWith(queryTokens[0])) score += 5;
  if (STAPLE_IDS.has(source.id)) score += 3;
  return score;
}

/**
 * Searches the protein reference. Case-, diacritic- and punctuation-insensitive; every query word
 * must match a word of the name (or brand). Whole-word and prefix matches rank first, then shorter
 * names. An empty query returns the high-protein staples.
 */
export function searchProteinSources(query: string, limit: number = DEFAULT_LIMIT): ProteinSource[] {
  const max = Math.max(0, limit);
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    return DEFAULT_SOURCE_IDS.map((id) => PROTEIN_SOURCE_BY_ID[id])
      .filter((source): source is ProteinSource => source !== undefined)
      .slice(0, max);
  }
  const queryText = queryTokens.join(" ");
  const ranked: Array<{ source: ProteinSource; score: number; order: number; length: number }> = [];
  PROTEIN_SOURCES.forEach((source, order) => {
    const score = scoreSource(source, queryTokens, queryText);
    if (score === null) return;
    ranked.push({ source, score, order, length: normalizeSearchText(source.name).length });
  });
  ranked.sort((a, b) => b.score - a.score || a.length - b.length || a.order - b.order);
  return ranked.slice(0, max).map((entry) => entry.source);
}
