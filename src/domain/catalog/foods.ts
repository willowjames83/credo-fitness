/**
 * Built-in food catalogue.
 *
 * Values are per serving and follow USDA FoodData Central (SR Legacy / FNDDS) or typical US
 * nutrition labels, rounded to one decimal. Meats and fish are cooked weights unless the serving
 * says "raw". Carbohydrate is total carbohydrate (fibre included), so high-fibre foods carry fewer
 * calories than 4/4/9 × macros would suggest; alcoholic drinks carry more.
 *
 * Restaurant items with a `brand` use the chain's published nutrition at the time of writing.
 */
import type { FoodItem } from "../types";

type Category = FoodItem["category"];

/**
 * Builds a food. `serving` is the household measure; the gram (or millilitre, for drinks) weight
 * is appended to the label automatically unless the label already carries one in parentheses.
 */
function f(
  id: string,
  name: string,
  category: Category,
  serving: string,
  servingG: number,
  calories: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  brand?: string,
): FoodItem {
  const unit = category === "beverage" ? "ml" : "g";
  const label = serving.includes("(") ? serving : `${serving} (${servingG} ${unit})`;
  const item: FoodItem = {
    id,
    name,
    category,
    serving: label,
    servingG,
    calories,
    proteinG,
    carbsG,
    fatG,
  };
  if (brand) item.brand = brand;
  return item;
}

// ───────────────────────────── protein: poultry ─────────────────────────────

// prettier-ignore
const POULTRY: FoodItem[] = [
  f("chicken_breast", "Chicken breast, skinless, roasted", "protein", "4 oz cooked", 113, 186, 35, 0, 4.1),
  f("chicken_thigh", "Chicken thigh, skinless, roasted", "protein", "4 oz cooked", 113, 202, 28, 0, 9.3),
  f("chicken_thigh_skin", "Chicken thigh with skin, roasted", "protein", "1 thigh", 85, 195, 19.8, 0, 12.5),
  f("chicken_drumstick", "Chicken drumsticks, skinless, roasted", "protein", "2 drumsticks, meat only", 88, 151, 24.9, 0, 5),
  f("chicken_wings", "Chicken wings, roasted", "protein", "4 wings, edible portion", 100, 290, 26.9, 0, 19.5),
  f("rotisserie_chicken", "Rotisserie chicken, meat and skin", "protein", "4 oz", 113, 230, 28, 0, 13),
  f("ground_chicken", "Ground chicken, raw", "protein", "4 oz raw", 113, 162, 19.7, 0, 9.2),
  f("chicken_sausage", "Chicken sausage, cooked", "protein", "1 link", 85, 140, 14, 3, 8),
  f("canned_chicken", "Chicken breast, canned, drained", "protein", "2 oz", 56, 60, 12, 0, 1),
  f("ground_turkey_93", "Ground turkey 93/7, raw", "protein", "4 oz raw", 113, 170, 21.1, 0, 9.4),
  f("ground_turkey_99", "Ground turkey breast 99% lean, raw", "protein", "4 oz raw", 113, 120, 28, 0, 1.5),
  f("turkey_breast_roasted", "Turkey breast, roasted", "protein", "4 oz cooked", 113, 166, 34, 0, 2.4),
  f("turkey_breast_deli", "Turkey breast, deli-sliced", "protein", "2 oz", 56, 60, 12, 1, 0.5),
  f("turkey_bacon", "Turkey bacon", "protein", "2 slices", 30, 70, 4.5, 0.5, 5),
  f("duck_breast", "Duck breast, skinless, roasted", "protein", "4 oz cooked", 113, 227, 26.6, 0, 12.7),
];

// ───────────────────────────── protein: red meat and pork ─────────────────────────────

// prettier-ignore
const MEAT: FoodItem[] = [
  f("ground_beef_95", "Ground beef 95/5, raw", "protein", "4 oz raw", 113, 155, 24.2, 0, 5.7),
  f("ground_beef_90", "Ground beef 90/10, raw", "protein", "4 oz raw", 113, 199, 22.6, 0, 11.3),
  f("ground_beef_80", "Ground beef 80/20, raw", "protein", "4 oz raw", 113, 287, 19.4, 0, 22.6),
  f("steak_sirloin", "Top sirloin steak, broiled", "protein", "4 oz cooked", 113, 220, 32.8, 0, 9),
  f("steak_ribeye", "Ribeye steak, grilled", "protein", "4 oz cooked", 113, 316, 27.1, 0, 22.6),
  f("flank_steak", "Flank steak, broiled", "protein", "4 oz cooked", 113, 217, 31.6, 0, 9.3),
  f("beef_tenderloin", "Beef tenderloin (filet), broiled", "protein", "4 oz cooked", 113, 240, 31, 0, 12.5),
  f("beef_brisket", "Beef brisket, braised", "protein", "4 oz cooked", 113, 283, 31.6, 0, 17),
  f("roast_beef_deli", "Roast beef, deli-sliced", "protein", "2 oz", 56, 70, 12, 1, 2),
  f("ground_bison", "Ground bison, raw", "protein", "4 oz raw", 113, 165, 22.6, 0, 8),
  f("lamb_chop", "Lamb loin chop, lean, broiled", "protein", "1 chop", 85, 184, 25.5, 0, 8.3),
  f("pork_tenderloin", "Pork tenderloin, roasted", "protein", "4 oz cooked", 113, 162, 29.6, 0, 4),
  f("pork_chop", "Pork loin chop, boneless, broiled", "protein", "4 oz cooked", 113, 223, 30.8, 0, 10.1),
  f("pulled_pork", "Pulled pork, no sauce", "protein", "4 oz cooked", 113, 262, 25.6, 0, 17),
  f("bacon", "Bacon, pan-fried", "protein", "3 slices", 24, 129, 9, 0.3, 10),
  f("pork_sausage", "Pork breakfast sausage, cooked", "protein", "2 links", 48, 156, 8.9, 0.7, 13),
  f("ham_deli", "Ham, deli-sliced", "protein", "2 oz", 56, 60, 10, 1.5, 1.5),
  f("prosciutto", "Prosciutto", "protein", "1 oz", 28, 70, 8, 0, 4),
  f("salami", "Genoa salami", "protein", "1 oz", 28, 110, 6, 0.5, 9.5),
];

// ───────────────────────────── protein: fish and seafood ─────────────────────────────

// prettier-ignore
const SEAFOOD: FoodItem[] = [
  f("salmon", "Salmon, Atlantic, baked", "protein", "4 oz cooked", 113, 233, 25, 0, 14),
  f("salmon_wild", "Sockeye salmon, wild, baked", "protein", "4 oz cooked", 113, 190, 29.9, 0, 7.5),
  f("salmon_canned", "Pink salmon, canned, drained", "protein", "3 oz", 85, 116, 19.6, 0, 4.1),
  f("smoked_salmon", "Smoked salmon (lox)", "protein", "2 oz", 56, 66, 10.3, 0, 2.4),
  f("tuna_canned", "Tuna, light, canned in water", "protein", "1 can, drained", 113, 131, 28.8, 0, 0.9),
  f("tuna_canned_oil", "Tuna, canned in oil, drained", "protein", "1 can, drained", 113, 224, 32.9, 0, 9.3),
  f("tuna_steak", "Yellowfin tuna steak, seared", "protein", "4 oz cooked", 113, 147, 33, 0, 0.7),
  f("shrimp", "Shrimp, cooked", "protein", "4 oz cooked", 113, 112, 27.1, 0.2, 0.3),
  f("tilapia", "Tilapia, baked", "protein", "4 oz cooked", 113, 145, 29.6, 0, 3.1),
  f("cod", "Cod fillet, baked", "protein", "4 oz cooked", 113, 119, 25.8, 0, 1),
  f("halibut", "Halibut, baked", "protein", "4 oz cooked", 113, 125, 25.4, 0, 1.8),
  f("trout", "Rainbow trout, baked", "protein", "4 oz cooked", 113, 190, 26.9, 0, 8.4),
  f("sardines", "Sardines, canned in oil, drained", "protein", "1 can", 92, 191, 22.6, 0, 10.6),
  f("mackerel", "Atlantic mackerel, baked", "protein", "4 oz cooked", 113, 296, 27, 0, 20.1),
  f("scallops", "Scallops, cooked", "protein", "4 oz cooked", 113, 125, 23.2, 6.1, 0.9),
  f("crab", "Crab meat, cooked", "protein", "3 oz", 85, 82, 16.5, 0, 1.3),
  f("lobster", "Lobster meat, cooked", "protein", "3 oz", 85, 76, 16.2, 0, 0.7),
  f("mussels", "Mussels, steamed", "protein", "3 oz, shelled", 85, 146, 20.2, 6.3, 3.8),
];

// ───────────────────────────── protein: eggs ─────────────────────────────

// prettier-ignore
const EGGS: FoodItem[] = [
  f("eggs_whole", "Egg, whole", "protein", "1 large", 50, 72, 6.3, 0.4, 4.8),
  f("egg_whites", "Egg white", "protein", "1 large", 33, 17, 3.6, 0.2, 0.1),
  f("liquid_egg_whites", "Liquid egg whites", "protein", "3 tbsp", 46, 25, 5, 0, 0),
  f("scrambled_eggs", "Scrambled eggs with butter", "protein", "2 large eggs", 110, 178, 12.6, 0.8, 13.4),
];

// ───────────────────────────── protein: plant and legumes ─────────────────────────────

// prettier-ignore
const PLANT_PROTEIN: FoodItem[] = [
  f("tofu_firm", "Tofu, firm", "protein", "1/2 cup", 126, 88, 10, 2.2, 5),
  f("tofu_extra_firm", "Tofu, extra-firm", "protein", "3 oz", 85, 102, 10.7, 2.2, 5.9),
  f("tofu_silken", "Tofu, silken", "protein", "3 oz", 85, 53, 5.9, 2, 2.3),
  f("tempeh", "Tempeh", "protein", "3 oz", 85, 163, 17.3, 6.5, 9.2),
  f("seitan", "Seitan", "protein", "3 oz", 85, 110, 21, 4, 1),
  f("edamame", "Edamame, shelled", "protein", "1 cup", 155, 188, 18.4, 13.8, 8.1),
  f("tvp", "Textured vegetable protein, dry", "protein", "1/4 cup", 24, 80, 12, 7, 0),
  f("veggie_burger", "Veggie burger patty", "protein", "1 patty", 71, 126, 11.1, 10.2, 4.5),
  f("plant_burger", "Plant-based burger patty", "protein", "1 patty", 113, 240, 19, 9, 14),
  f("lentils", "Lentils, cooked", "protein", "1 cup", 198, 230, 17.9, 39.9, 0.8),
  f("black_beans", "Black beans, cooked", "protein", "1 cup", 172, 227, 15.2, 40.8, 0.9),
  f("chickpeas", "Chickpeas, cooked", "protein", "1 cup", 164, 269, 14.5, 45, 4.2),
  f("kidney_beans", "Kidney beans, cooked", "protein", "1 cup", 177, 225, 15.3, 40.4, 0.9),
  f("pinto_beans", "Pinto beans, cooked", "protein", "1 cup", 171, 245, 15.4, 44.8, 1.1),
  f("split_peas", "Split peas, cooked", "protein", "1 cup", 196, 231, 16.3, 41.4, 0.8),
  f("refried_beans", "Refried beans, canned", "protein", "1/2 cup", 121, 110, 6.4, 18.6, 1.4),
];

// ───────────────────────────── supplements ─────────────────────────────

// prettier-ignore
const SUPPLEMENTS: FoodItem[] = [
  f("whey_protein", "Whey protein powder", "supplement", "1 scoop", 32, 120, 24, 3, 1.5),
  f("whey_isolate", "Whey protein isolate", "supplement", "1 scoop", 30, 110, 25, 1, 0.5),
  f("casein_protein", "Casein protein powder", "supplement", "1 scoop", 33, 120, 24, 3, 1),
  f("pea_protein", "Pea protein powder", "supplement", "1 scoop", 33, 120, 24, 1, 2),
  f("plant_protein_blend", "Plant protein powder, blend", "supplement", "1 scoop", 40, 150, 21, 7, 3.5),
  f("collagen_peptides", "Collagen peptides", "supplement", "2 scoops", 20, 70, 18, 0, 0),
  f("mass_gainer", "Mass gainer powder", "supplement", "1 serving", 100, 380, 25, 65, 2.5),
  f("creatine", "Creatine monohydrate", "supplement", "1 scoop", 5, 0, 0, 0, 0),
  f("fish_oil", "Fish oil", "supplement", "1 tsp", 4.5, 41, 0, 0, 4.5),
];

// ───────────────────────────── dairy ─────────────────────────────

// prettier-ignore
const DAIRY: FoodItem[] = [
  f("greek_yogurt", "Greek yogurt, nonfat, plain", "dairy", "3/4 cup", 170, 100, 17.3, 6.1, 0.7),
  f("greek_yogurt_2", "Greek yogurt, 2%, plain", "dairy", "3/4 cup", 170, 130, 17, 6, 3.8),
  f("greek_yogurt_full", "Greek yogurt, whole milk, plain", "dairy", "3/4 cup", 170, 165, 15.3, 6.6, 8.5),
  f("skyr", "Skyr, nonfat, plain", "dairy", "1 cup", 150, 90, 16, 5.5, 0.3),
  f("yogurt_plain_whole", "Yogurt, whole milk, plain", "dairy", "1 cup", 245, 149, 8.5, 11.4, 8),
  f("yogurt_fruit_lowfat", "Yogurt, low-fat, fruit", "dairy", "1 container", 170, 170, 6.8, 31.6, 1.9),
  f("cottage_cheese", "Cottage cheese, 2%", "dairy", "1/2 cup", 113, 90, 12, 5, 2.5),
  f("cottage_cheese_4", "Cottage cheese, 4%", "dairy", "1/2 cup", 113, 111, 12.6, 3.8, 4.9),
  f("whole_milk", "Milk, whole", "dairy", "1 cup", 244, 149, 7.7, 11.7, 7.9),
  f("milk_2", "Milk, 2%", "dairy", "1 cup", 244, 122, 8.1, 11.7, 4.8),
  f("skim_milk", "Milk, skim", "dairy", "1 cup", 245, 83, 8.3, 12.2, 0.2),
  f("ultrafiltered_milk", "Ultra-filtered milk, 2%", "dairy", "1 cup", 240, 120, 13, 6, 4.5),
  f("chocolate_milk", "Chocolate milk, low-fat", "dairy", "1 cup", 250, 160, 8, 26, 2.5),
  f("kefir", "Kefir, low-fat, plain", "dairy", "1 cup", 243, 110, 11, 12, 2),
  f("cheddar_cheese", "Cheddar cheese", "dairy", "1 oz", 28, 114, 7, 0.4, 9.4),
  f("mozzarella", "Mozzarella, part-skim", "dairy", "1 oz", 28, 72, 6.9, 0.8, 4.5),
  f("swiss_cheese", "Swiss cheese", "dairy", "1 oz", 28, 111, 7.5, 0.4, 8.8),
  f("parmesan", "Parmesan, grated", "dairy", "2 tbsp", 10, 42, 2.8, 1.4, 2.8),
  f("feta", "Feta cheese", "dairy", "1 oz", 28, 74, 4, 1.2, 6),
  f("goat_cheese", "Goat cheese, soft", "dairy", "1 oz", 28, 75, 5.3, 0, 6),
  f("string_cheese", "String cheese, part-skim", "dairy", "1 stick", 28, 80, 7, 1, 6),
  f("ricotta", "Ricotta, part-skim", "dairy", "1/4 cup", 62, 86, 7, 3.2, 4.9),
  f("cream_cheese", "Cream cheese", "dairy", "2 tbsp", 29, 99, 1.7, 1.6, 9.8),
];

// ───────────────────────────── carbohydrates ─────────────────────────────

// prettier-ignore
const CARBS: FoodItem[] = [
  f("white_rice", "White rice, cooked", "carb", "1 cup", 158, 206, 4.3, 45, 0.4),
  f("brown_rice", "Brown rice, cooked", "carb", "1 cup", 195, 216, 5, 45, 1.8),
  f("oats", "Rolled oats, dry", "carb", "1/2 cup", 40, 150, 5, 27, 2.5),
  f("oatmeal_cooked", "Oatmeal, cooked with water", "carb", "1 cup", 234, 166, 5.9, 28, 3.6),
  f("cream_of_rice", "Cream of rice, dry", "carb", "1/4 cup", 44, 170, 3, 38, 0),
  f("pasta_cooked", "Pasta, cooked", "carb", "1 cup", 140, 220, 8, 43, 1.3),
  f("pasta_whole_wheat", "Whole-wheat pasta, cooked", "carb", "1 cup", 140, 174, 7.5, 37.2, 0.8),
  f("pasta_chickpea", "Chickpea pasta, dry", "carb", "2 oz", 56, 190, 11, 32, 3.5),
  f("egg_noodles", "Egg noodles, cooked", "carb", "1 cup", 160, 221, 7.3, 40.3, 3.3),
  f("rice_noodles", "Rice noodles, cooked", "carb", "1 cup", 176, 190, 1.6, 42.2, 0.4),
  f("couscous", "Couscous, cooked", "carb", "1 cup", 157, 176, 6, 36.5, 0.3),
  f("barley", "Pearl barley, cooked", "carb", "1 cup", 157, 193, 3.6, 44.3, 0.7),
  f("quinoa", "Quinoa, cooked", "carb", "1 cup", 185, 222, 8.1, 39.4, 3.6),
  f("whole_wheat_bread", "Whole-wheat bread", "carb", "1 slice", 33, 81, 4, 14, 1.1),
  f("white_bread", "White bread", "carb", "1 slice", 30, 79, 2.7, 14.7, 1),
  f("sourdough_bread", "Sourdough bread", "carb", "1 slice", 50, 130, 5.3, 25, 0.9),
  f("rye_bread", "Rye bread", "carb", "1 slice", 32, 83, 2.7, 15.5, 1.1),
  f("english_muffin", "English muffin", "carb", "1 muffin", 57, 134, 4.4, 26, 1),
  f("bagel", "Bagel, plain", "carb", "1 bagel", 105, 275, 10.5, 53.5, 1.7),
  f("pita_bread", "Pita bread", "carb", "1 large pita", 60, 165, 5.5, 33.4, 0.7),
  f("naan", "Naan", "carb", "1 piece", 90, 262, 8.7, 45.4, 5.1),
  f("burger_bun", "Hamburger bun", "carb", "1 bun", 52, 144, 4.9, 25.4, 2.2),
  f("tortilla_flour", "Flour tortilla, 8 inch", "carb", "1 tortilla", 49, 146, 3.9, 24.3, 3.6),
  f("tortilla_flour_large", "Flour tortilla, 10 inch", "carb", "1 tortilla", 72, 218, 5.9, 35.6, 5.5),
  f("tortilla_corn", "Corn tortilla", "carb", "1 tortilla", 26, 57, 1.5, 11.6, 0.7),
  f("croissant", "Croissant, butter", "carb", "1 medium", 57, 231, 4.7, 26.1, 12),
  f("potato", "Potato, baked, with skin", "carb", "1 medium", 173, 161, 4.3, 36.6, 0.2),
  f("sweet_potato", "Sweet potato, baked", "carb", "1 medium", 114, 103, 2.3, 23.6, 0.2),
  f("mashed_potatoes", "Mashed potatoes with milk and butter", "carb", "1 cup", 210, 237, 3.9, 35.3, 8.9),
  f("french_fries", "French fries", "carb", "1 medium order", 117, 365, 4, 48, 17),
  f("granola", "Granola", "carb", "1/2 cup", 55, 240, 5.5, 34, 9),
  f("muesli", "Muesli", "carb", "1/2 cup", 55, 200, 5.5, 37, 3.4),
  f("bran_flakes", "Bran flakes cereal", "carb", "1 cup", 40, 128, 4, 32, 0.8),
  f("corn_flakes", "Corn flakes cereal", "carb", "1 cup", 28, 100, 2, 24, 0.1),
  f("oat_cereal", "Toasted oat cereal", "carb", "1 1/2 cups", 39, 140, 5, 29, 2.5),
  f("pancakes", "Pancakes, plain", "carb", "2 pancakes, 4 inch", 76, 175, 4.8, 21.8, 7.5),
  f("waffles_frozen", "Waffles, frozen", "carb", "2 waffles", 70, 190, 4.5, 30, 6),
  f("honey", "Honey", "carb", "1 tbsp", 21, 64, 0.1, 17.3, 0),
  f("maple_syrup", "Maple syrup", "carb", "1 tbsp", 20, 52, 0, 13.4, 0),
  f("jam", "Jam", "carb", "1 tbsp", 20, 56, 0.1, 13.8, 0),
  f("sugar", "Sugar, granulated", "carb", "1 tsp", 4.2, 16, 0, 4.2, 0),
];

// ───────────────────────────── fats, nuts and seeds ─────────────────────────────

// prettier-ignore
const FATS: FoodItem[] = [
  f("avocado", "Avocado", "fat", "1 medium", 150, 240, 3, 12.8, 22),
  f("guacamole", "Guacamole", "fat", "2 tbsp", 30, 47, 0.6, 2.6, 4.4),
  f("olive_oil", "Olive oil", "fat", "1 tbsp", 14, 119, 0, 0, 13.5),
  f("avocado_oil", "Avocado oil", "fat", "1 tbsp", 14, 124, 0, 0, 14),
  f("coconut_oil", "Coconut oil", "fat", "1 tbsp", 14, 121, 0, 0, 13.5),
  f("butter", "Butter", "fat", "1 tbsp", 14, 102, 0.1, 0, 11.5),
  f("ghee", "Ghee", "fat", "1 tbsp", 13, 112, 0, 0, 12.7),
  f("mayonnaise", "Mayonnaise", "fat", "1 tbsp", 14, 94, 0.1, 0.1, 10.3),
  f("sour_cream", "Sour cream", "fat", "2 tbsp", 24, 48, 0.6, 1.1, 4.7),
  f("heavy_cream", "Heavy cream", "fat", "1 tbsp", 15, 51, 0.4, 0.4, 5.4),
  f("half_and_half", "Half-and-half", "fat", "2 tbsp", 30, 39, 0.9, 1.3, 3.5),
  f("ranch_dressing", "Ranch dressing", "fat", "2 tbsp", 30, 129, 0.4, 1.8, 13.4),
  f("vinaigrette", "Balsamic vinaigrette", "fat", "2 tbsp", 30, 90, 0, 3, 9),
  f("pesto", "Basil pesto", "fat", "2 tbsp", 32, 150, 3, 2, 15),
  f("olives", "Olives, green or black", "fat", "10 large", 44, 51, 0.4, 2.8, 4.7),
  f("almonds", "Almonds", "fat", "1 oz (23 nuts, 28 g)", 28, 164, 6, 6.1, 14.2),
  f("cashews", "Cashews", "fat", "1 oz", 28, 157, 5.2, 8.6, 12.4),
  f("walnuts", "Walnuts", "fat", "1 oz", 28, 185, 4.3, 3.9, 18.5),
  f("pecans", "Pecans", "fat", "1 oz", 28, 196, 2.6, 3.9, 20.4),
  f("pistachios", "Pistachios, shelled", "fat", "1 oz", 28, 159, 5.7, 7.7, 12.8),
  f("peanuts", "Peanuts, dry-roasted", "fat", "1 oz", 28, 166, 6.7, 6.1, 14.1),
  f("macadamia_nuts", "Macadamia nuts", "fat", "1 oz", 28, 204, 2.2, 3.9, 21.5),
  f("brazil_nuts", "Brazil nuts", "fat", "1 oz", 28, 187, 4.1, 3.3, 19),
  f("mixed_nuts", "Mixed nuts, roasted", "fat", "1 oz", 28, 172, 5, 6, 15),
  f("peanut_butter", "Peanut butter", "fat", "2 tbsp", 32, 190, 7.1, 7.1, 16.4),
  f("almond_butter", "Almond butter", "fat", "2 tbsp", 32, 196, 6.7, 6, 17.8),
  f("tahini", "Tahini", "fat", "1 tbsp", 15, 89, 2.6, 3.2, 8),
  f("chia_seeds", "Chia seeds", "fat", "1 oz", 28, 138, 4.7, 12, 8.7),
  f("flax_seeds", "Flaxseed, ground", "fat", "1 tbsp", 7, 37, 1.3, 2, 3),
  f("hemp_seeds", "Hemp seeds, hulled", "fat", "3 tbsp", 30, 166, 9.5, 2.6, 14.6),
  f("pumpkin_seeds", "Pumpkin seeds (pepitas)", "fat", "1 oz", 28, 163, 8.5, 4.2, 13.9),
  f("sunflower_seeds", "Sunflower seeds, roasted", "fat", "1 oz", 28, 165, 5.5, 6.8, 14.1),
];

// ───────────────────────────── fruit ─────────────────────────────

// prettier-ignore
const FRUIT: FoodItem[] = [
  f("banana", "Banana", "fruit", "1 medium", 118, 105, 1.3, 27, 0.4),
  f("apple", "Apple", "fruit", "1 medium", 182, 95, 0.5, 25, 0.3),
  f("orange", "Orange", "fruit", "1 medium", 131, 62, 1.2, 15.4, 0.2),
  f("clementine", "Clementine", "fruit", "1 fruit", 74, 35, 0.6, 8.9, 0.1),
  f("grapefruit", "Grapefruit", "fruit", "1/2 fruit", 123, 52, 0.9, 13.1, 0.2),
  f("pear", "Pear", "fruit", "1 medium", 178, 101, 0.6, 27.1, 0.3),
  f("peach", "Peach", "fruit", "1 medium", 150, 59, 1.4, 14.3, 0.4),
  f("kiwi", "Kiwifruit", "fruit", "1 fruit", 69, 42, 0.8, 10.1, 0.4),
  f("blueberries", "Blueberries", "fruit", "1 cup", 148, 84, 1.1, 21.4, 0.5),
  f("strawberries", "Strawberries", "fruit", "1 cup", 152, 49, 1, 11.7, 0.5),
  f("raspberries", "Raspberries", "fruit", "1 cup", 123, 64, 1.5, 14.7, 0.8),
  f("blackberries", "Blackberries", "fruit", "1 cup", 144, 62, 2, 13.8, 0.7),
  f("grapes", "Grapes", "fruit", "1 cup", 151, 104, 1.1, 27.3, 0.2),
  f("cherries", "Cherries, sweet", "fruit", "1 cup", 138, 87, 1.5, 22.1, 0.3),
  f("mango", "Mango", "fruit", "1 cup, sliced", 165, 99, 1.4, 24.7, 0.6),
  f("pineapple", "Pineapple", "fruit", "1 cup, chunks", 165, 82, 0.9, 21.6, 0.2),
  f("watermelon", "Watermelon", "fruit", "1 cup, diced", 152, 46, 0.9, 11.5, 0.2),
  f("cantaloupe", "Cantaloupe", "fruit", "1 cup, diced", 160, 54, 1.3, 13, 0.3),
  f("pomegranate", "Pomegranate seeds", "fruit", "1/2 cup", 87, 72, 1.5, 16.3, 1),
  f("dates", "Medjool dates", "fruit", "2 dates", 48, 133, 0.9, 36, 0.1),
  f("raisins", "Raisins", "fruit", "1/4 cup", 40, 120, 1.2, 31.7, 0.2),
  f("applesauce", "Applesauce, unsweetened", "fruit", "1/2 cup", 122, 51, 0.2, 13.7, 0.1),
];

// ───────────────────────────── vegetables ─────────────────────────────

// prettier-ignore
const VEGETABLES: FoodItem[] = [
  f("broccoli", "Broccoli, cooked", "vegetable", "1 cup", 156, 55, 3.7, 11.2, 0.6),
  f("cauliflower", "Cauliflower, cooked", "vegetable", "1 cup", 124, 28, 2.3, 5.1, 0.6),
  f("brussels_sprouts", "Brussels sprouts, cooked", "vegetable", "1 cup", 156, 56, 4, 11.1, 0.8),
  f("green_beans", "Green beans, cooked", "vegetable", "1 cup", 125, 44, 2.4, 9.9, 0.4),
  f("asparagus", "Asparagus, cooked", "vegetable", "6 spears", 90, 20, 2.2, 3.7, 0.2),
  f("spinach", "Spinach, raw", "vegetable", "1 cup", 30, 7, 0.9, 1.1, 0.1),
  f("spinach_cooked", "Spinach, cooked", "vegetable", "1 cup", 180, 41, 5.3, 6.8, 0.5),
  f("kale", "Kale, raw", "vegetable", "1 cup, chopped", 21, 7, 0.6, 0.9, 0.3),
  f("mixed_greens", "Mixed salad greens", "vegetable", "2 cups", 85, 14, 1.2, 2.5, 0.2),
  f("romaine", "Romaine lettuce", "vegetable", "2 cups, shredded", 94, 16, 1.2, 3.1, 0.3),
  f("bell_pepper", "Bell pepper", "vegetable", "1 medium", 119, 31, 1.2, 7.2, 0.4),
  f("carrots", "Carrots, raw", "vegetable", "1 cup, chopped", 128, 52, 1.2, 12.3, 0.3),
  f("cucumber", "Cucumber", "vegetable", "1 cup, sliced", 104, 16, 0.7, 3.8, 0.1),
  f("celery", "Celery", "vegetable", "2 stalks", 80, 13, 0.6, 2.4, 0.1),
  f("tomato", "Tomato", "vegetable", "1 medium", 123, 22, 1.1, 4.8, 0.2),
  f("cherry_tomatoes", "Cherry tomatoes", "vegetable", "1 cup", 149, 27, 1.3, 5.8, 0.3),
  f("zucchini", "Zucchini, cooked", "vegetable", "1 cup", 180, 27, 2, 4.8, 0.6),
  f("mushrooms", "Mushrooms, white, raw", "vegetable", "1 cup", 70, 15, 2.2, 2.3, 0.2),
  f("onion", "Onion", "vegetable", "1 medium", 110, 44, 1.2, 10.3, 0.1),
  f("green_peas", "Green peas, cooked", "vegetable", "1 cup", 160, 134, 8.6, 25, 0.4),
  f("corn", "Sweet corn, cooked", "vegetable", "1 medium ear", 103, 99, 3.5, 21.6, 1.5),
  f("beets", "Beets, cooked", "vegetable", "1 cup", 170, 75, 2.9, 17, 0.3),
  f("butternut_squash", "Butternut squash, roasted", "vegetable", "1 cup", 205, 82, 1.8, 21.5, 0.2),
  f("sauerkraut", "Sauerkraut", "vegetable", "1/2 cup", 71, 13, 0.6, 3, 0.1),
  f("kimchi", "Kimchi", "vegetable", "1/2 cup", 75, 11, 0.8, 1.8, 0.4),
  f("salsa", "Salsa", "vegetable", "2 tbsp", 32, 10, 0.5, 2.1, 0.1),
];

// ───────────────────────────── beverages ─────────────────────────────

// prettier-ignore
const BEVERAGES: FoodItem[] = [
  f("black_coffee", "Coffee, black", "beverage", "8 fl oz", 237, 2, 0.3, 0, 0),
  f("espresso", "Espresso", "beverage", "1 shot", 30, 3, 0.1, 0.5, 0.1),
  f("latte", "Caffè latte, 2% milk", "beverage", "16 fl oz", 473, 190, 13, 19, 7),
  f("cappuccino", "Cappuccino, 2% milk", "beverage", "16 fl oz", 473, 140, 10, 14, 5),
  f("tea", "Tea, unsweetened", "beverage", "8 fl oz", 237, 2, 0, 0.7, 0),
  f("protein_shake_premade", "Protein shake, ready-to-drink", "beverage", "1 bottle, 14 fl oz", 414, 160, 30, 5, 2.5),
  f("soy_milk", "Soy milk, unsweetened", "beverage", "1 cup", 240, 80, 7, 4, 4),
  f("oat_milk", "Oat milk", "beverage", "1 cup", 240, 120, 3, 16, 5),
  f("almond_milk_unsweetened", "Almond milk, unsweetened", "beverage", "1 cup", 240, 30, 1, 1, 2.5),
  f("orange_juice", "Orange juice", "beverage", "1 cup", 248, 112, 1.7, 25.8, 0.5),
  f("apple_juice", "Apple juice", "beverage", "1 cup", 248, 114, 0.2, 28, 0.3),
  f("coconut_water", "Coconut water", "beverage", "1 cup", 240, 46, 1.7, 8.9, 0.5),
  f("kombucha", "Kombucha", "beverage", "8 fl oz", 240, 30, 0, 7, 0),
  f("cola", "Cola", "beverage", "1 can, 12 fl oz", 355, 140, 0, 39, 0),
  f("diet_cola", "Diet cola", "beverage", "1 can, 12 fl oz", 355, 0, 0, 0, 0),
  f("sports_drink", "Sports drink", "beverage", "1 bottle, 20 fl oz", 591, 140, 0, 34, 0),
  f("energy_drink", "Energy drink", "beverage", "1 can, 8.4 fl oz", 250, 110, 0, 28, 0),
  f("beer", "Beer, regular", "beverage", "1 can, 12 fl oz", 355, 153, 1.6, 12.6, 0),
  f("light_beer", "Beer, light", "beverage", "1 can, 12 fl oz", 355, 103, 0.9, 5.8, 0),
  f("red_wine", "Red wine", "beverage", "5 fl oz", 147, 125, 0.1, 3.8, 0),
  f("white_wine", "White wine", "beverage", "5 fl oz", 147, 121, 0.1, 3.8, 0),
  f("spirits", "Spirits, 80 proof", "beverage", "1.5 fl oz", 42, 97, 0, 0, 0),
  f("hard_seltzer", "Hard seltzer", "beverage", "1 can, 12 fl oz", 355, 100, 0, 2, 0),
];

// ───────────────────────────── meals: home-style ─────────────────────────────

// prettier-ignore
const MEALS: FoodItem[] = [
  f("chicken_rice_bowl", "Chicken and rice bowl", "meal", "1 bowl", 350, 450, 40, 50, 8),
  f("steak_potato", "Steak and baked potato", "meal", "1 plate", 400, 520, 38, 42, 18),
  f("salmon_veggies", "Salmon with roasted vegetables", "meal", "1 plate", 340, 380, 30, 18, 20),
  f("ground_beef_rice", "Ground beef and rice", "meal", "1 bowl", 350, 480, 32, 48, 16),
  f("burrito_bowl", "Chicken burrito bowl", "meal", "1 bowl", 450, 580, 42, 55, 18),
  f("chicken_stir_fry", "Chicken stir-fry with rice", "meal", "1 plate", 450, 590, 44, 61, 18),
  f("spaghetti_bolognese", "Spaghetti bolognese", "meal", "1 plate", 400, 580, 34, 75, 15),
  f("beef_chili", "Beef and bean chili", "meal", "1 cup", 253, 290, 22, 24, 12),
  f("beef_stew", "Beef stew", "meal", "1 cup", 245, 250, 20, 18, 11),
  f("lasagna", "Lasagna with meat sauce", "meal", "1 piece", 250, 378, 22.8, 37, 15),
  f("meatballs", "Beef meatballs", "meal", "4 meatballs", 112, 263, 18, 6.7, 18),
  f("mac_and_cheese", "Macaroni and cheese", "meal", "1 cup", 200, 350, 10, 47, 13),
  f("chicken_noodle_soup", "Chicken noodle soup", "meal", "1 cup", 245, 90, 6, 9.5, 3),
  f("lentil_soup", "Lentil soup", "meal", "1 cup", 248, 160, 9, 23, 3.5),
  f("chicken_tikka_masala", "Chicken tikka masala", "meal", "1 cup", 240, 336, 29, 14, 18),
  f("turkey_sandwich", "Turkey sandwich", "meal", "1 sandwich", 250, 350, 28, 34, 10),
  f("tuna_wrap", "Tuna wrap", "meal", "1 wrap", 250, 320, 32, 28, 8),
  f("tuna_salad", "Tuna salad with mayonnaise", "meal", "1/2 cup", 103, 192, 16.5, 9.7, 9.5),
  f("chicken_wrap", "Grilled chicken wrap", "meal", "1 wrap", 280, 495, 36, 40, 20),
  f("grilled_cheese", "Grilled cheese sandwich", "meal", "1 sandwich", 120, 420, 19.4, 30.2, 24.6),
  f("pb_sandwich", "Peanut butter and jelly sandwich", "meal", "1 sandwich", 115, 408, 15.2, 48.9, 18.6),
  f("chicken_caesar_salad", "Chicken Caesar salad", "meal", "1 bowl", 350, 470, 42, 15, 27),
  f("grilled_chicken_salad", "Grilled chicken salad with vinaigrette", "meal", "1 bowl", 350, 320, 37.7, 11.5, 13.6),
  f("egg_toast", "Eggs on toast", "meal", "2 eggs and 2 slices", 200, 280, 18, 28, 10),
  f("omelette_cheese", "Three-egg omelette with cheese", "meal", "1 omelette", 190, 364, 26, 1.6, 27.6),
  f("egg_white_omelette", "Egg-white omelette with vegetables", "meal", "1 omelette", 250, 155, 20, 7, 5.1),
  f("egg_bites", "Egg-white bites", "meal", "2 bites", 130, 170, 12, 11, 8),
  f("breakfast_burrito", "Breakfast burrito (egg, cheese, potato)", "meal", "1 burrito", 250, 550, 24, 46, 29),
  f("avocado_toast", "Avocado toast", "meal", "1 slice", 125, 250, 6.8, 31.4, 11.9),
  f("avocado_toast_egg", "Avocado toast with egg", "meal", "1 slice", 175, 322, 13.1, 31.8, 16.7),
  f("pb_banana_toast", "Peanut butter and banana toast", "meal", "2 slices", 180, 340, 12, 42, 16),
  f("protein_oatmeal", "Protein oatmeal", "meal", "1 bowl", 300, 340, 30, 38, 7),
  f("overnight_oats", "Overnight oats with milk and berries", "meal", "1 jar", 300, 355, 13.9, 52.5, 10.8),
  f("protein_pancakes", "Protein pancakes", "meal", "3 pancakes", 150, 300, 25, 33, 7),
  f("greek_yogurt_parfait", "Greek yogurt parfait", "meal", "1 bowl", 280, 310, 22, 36, 9),
  f("smoothie_protein", "Protein smoothie", "meal", "16 fl oz (480 g)", 480, 350, 30, 45, 6),
  f("acai_bowl", "Açaí bowl", "meal", "1 bowl", 340, 450, 6, 80, 13),
];

// ───────────────────────────── meals: restaurant and takeaway ─────────────────────────────

// prettier-ignore
const RESTAURANT: FoodItem[] = [
  f("cheese_pizza", "Cheese pizza", "meal", "1 slice, 14 inch", 107, 285, 12.2, 35.7, 10.4),
  f("pepperoni_pizza", "Pepperoni pizza", "meal", "1 slice, 14 inch", 111, 313, 13, 35.5, 13.2),
  f("hamburger", "Hamburger, single patty", "meal", "1 burger", 100, 250, 12, 31, 9),
  f("cheeseburger", "Cheeseburger, single patty", "meal", "1 burger", 114, 300, 15, 32, 13),
  f("hot_dog", "Hot dog in bun", "meal", "1 hot dog", 98, 268, 9, 22.6, 15.2),
  f("chicken_burrito", "Chicken burrito with rice, beans and cheese", "meal", "1 burrito", 600, 975, 58, 117, 30),
  f("beef_tacos", "Beef tacos, corn tortillas", "meal", "2 tacos", 200, 395, 28.5, 25, 19.5),
  f("chicken_quesadilla", "Chicken quesadilla", "meal", "1 quesadilla", 250, 586, 46, 36, 27),
  f("fried_chicken", "Fried chicken breast, breaded", "meal", "1 piece", 140, 364, 34.7, 13.2, 18.5),
  f("chicken_tenders", "Breaded chicken tenders", "meal", "4 tenders", 120, 324, 21.6, 19.2, 18),
  f("turkey_sub", "Turkey sub, 6 inch", "meal", "1 sub", 230, 290, 19, 46, 4),
  f("california_roll", "California roll", "meal", "1 roll, 8 pieces", 200, 255, 9, 38, 7),
  f("salmon_nigiri", "Salmon nigiri", "meal", "2 pieces", 70, 114, 6.5, 12.5, 3.9),
  f("poke_bowl", "Tuna poke bowl", "meal", "1 bowl", 450, 640, 40, 78, 18),
  f("pad_thai", "Chicken pad thai", "meal", "1 plate", 400, 720, 34, 88, 26),
  f("fried_rice", "Vegetable fried rice", "meal", "1 cup", 137, 238, 5.5, 44.6, 4.1),
  f("falafel", "Falafel", "meal", "4 pieces", 68, 226, 9, 21.6, 12.1),
  f("instant_ramen", "Instant ramen noodles", "meal", "1 package", 85, 380, 8, 52, 14),
  f("big_mac", "Big Mac", "meal", "1 sandwich", 219, 590, 25, 46, 34, "McDonald's"),
  f("egg_mcmuffin", "Egg McMuffin", "meal", "1 sandwich", 137, 310, 17, 30, 13, "McDonald's"),
  f("grilled_nuggets_8", "Grilled nuggets, 8 count", "meal", "8 nuggets", 113, 130, 25, 1, 3, "Chick-fil-A"),
  f("chipotle_chicken", "Chicken, bowl portion", "meal", "4 oz", 113, 180, 32, 0, 7, "Chipotle"),
];

// ───────────────────────────── snacks ─────────────────────────────

// prettier-ignore
const SNACKS: FoodItem[] = [
  f("protein_bar", "Protein bar, whey-based", "snack", "1 bar", 60, 220, 20, 23, 7),
  f("protein_bar_low_sugar", "Protein bar, low-sugar", "snack", "1 bar", 60, 200, 20, 20, 7.5),
  f("protein_chips", "Protein chips", "snack", "1 bag", 32, 140, 19, 5, 5),
  f("beef_jerky", "Beef jerky", "snack", "1 oz", 28, 82, 13, 6, 1),
  f("roasted_edamame", "Edamame, dry-roasted", "snack", "1/4 cup", 30, 130, 14, 9, 4),
  f("hummus", "Hummus", "snack", "2 tbsp", 30, 50, 2.4, 4.3, 2.9),
  f("apple_peanut_butter", "Apple with peanut butter", "snack", "1 apple and 1 tbsp", 198, 190, 4.1, 28.6, 8.5),
  f("trail_mix", "Trail mix", "snack", "1/4 cup", 37, 173, 5.1, 16.8, 11),
  f("rice_cake", "Rice cake, plain", "snack", "1 cake", 9, 35, 0.7, 7.3, 0.3),
  f("popcorn", "Popcorn, air-popped", "snack", "3 cups", 24, 93, 3, 18.6, 1.1),
  f("pretzels", "Pretzels", "snack", "1 oz", 28, 108, 2.9, 22.5, 0.8),
  f("whole_grain_crackers", "Whole-grain crackers", "snack", "6 crackers", 28, 120, 3, 20, 3.5),
  f("potato_chips", "Potato chips", "snack", "1 oz", 28, 152, 1.9, 15, 9.8),
  f("tortilla_chips", "Tortilla chips", "snack", "1 oz", 28, 138, 2, 18, 6.5),
  f("seaweed_snack", "Roasted seaweed snack", "snack", "1 pack", 5, 25, 1, 1, 2),
  f("granola_bar", "Granola bar, chewy", "snack", "1 bar", 28, 118, 1.5, 20, 4),
  f("energy_bar", "Energy bar, oat-based", "snack", "1 bar", 68, 250, 10, 42, 5),
  f("dark_chocolate", "Dark chocolate, 70–85%", "snack", "1 oz", 28, 170, 2.2, 13, 12.1),
  f("milk_chocolate", "Milk chocolate bar", "snack", "1 bar", 44, 235, 3.4, 26, 13),
  f("chocolate_chip_cookie", "Chocolate chip cookie", "snack", "1 medium cookie", 30, 146, 1.7, 19.3, 7.2),
  f("blueberry_muffin", "Blueberry muffin, bakery", "snack", "1 muffin", 113, 420, 6, 58, 18),
  f("glazed_doughnut", "Glazed doughnut", "snack", "1 medium", 64, 269, 4, 31, 14.6),
  f("ice_cream", "Vanilla ice cream", "snack", "1/2 cup", 66, 137, 2.3, 15.6, 7.3),
];

/** Every built-in food, protein-forward first. */
export const FOODS: FoodItem[] = [
  ...POULTRY,
  ...MEAT,
  ...SEAFOOD,
  ...EGGS,
  ...PLANT_PROTEIN,
  ...SUPPLEMENTS,
  ...DAIRY,
  ...CARBS,
  ...FATS,
  ...FRUIT,
  ...VEGETABLES,
  ...BEVERAGES,
  ...MEALS,
  ...RESTAURANT,
  ...SNACKS,
];

export const FOOD_BY_ID: Readonly<Record<string, FoodItem>> = Object.fromEntries(
  FOODS.map((food) => [food.id, food]),
);

/** Shown when the search box is empty: everyday high-protein staples. */
export const DEFAULT_FOOD_IDS: readonly string[] = [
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

/** One-tap protein amounts (grams) for the protein-first quick-add mode. */
export const QUICK_PROTEIN_ADDS: readonly number[] = [10, 20, 30, 40, 50];

// ───────────────────────────── search ─────────────────────────────

/** Lowercases, strips diacritics and punctuation: "Caffè Latte, 2%" → "caffe latte 2". */
export function normalizeFoodText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  const normalized = normalizeFoodText(text);
  return normalized ? normalized.split(" ") : [];
}

export interface FoodSearchOptions {
  /** The user's custom foods. They are searched too and rank ahead of built-in foods. */
  custom?: FoodItem[];
  /** Maximum results. Defaults to 25. */
  limit?: number;
}

const DEFAULT_LIMIT = 25;
const CUSTOM_BONUS = 1000;
const STAPLE_IDS = new Set(DEFAULT_FOOD_IDS);

/**
 * Scores one food against the query tokens, or returns null when any token fails to match.
 * Per token: whole word 10, simple plural 8, word prefix 6, substring inside a word 2 (e.g.
 * "burger" in "cheeseburger"). Bonuses for a name that equals or starts with the query, for
 * matching the first word, and a small nudge for everyday staples.
 */
function scoreFood(food: FoodItem, queryTokens: string[], queryText: string): number | null {
  const name = normalizeFoodText(food.name);
  const nameTokens = name.split(" ");
  const extraTokens = food.brand ? tokenize(food.brand) : [];
  const tokens = [...nameTokens, ...extraTokens];

  let score = 0;
  for (const q of queryTokens) {
    let best = 0;
    for (const t of tokens) {
      if (t === q) best = Math.max(best, 10);
      else if (t.startsWith(q)) best = Math.max(best, 6);
      else if (q.length >= 3 && t.includes(q)) best = Math.max(best, 2);
      // Plural tolerance: "eggs" matches "egg", "berries" matches "berry".
      else if (q.length >= 4 && q.endsWith("s") && t === q.slice(0, -1)) best = Math.max(best, 8);
    }
    if (best === 0) return null;
    score += best;
  }
  if (name === queryText) score += 30;
  else if (name.startsWith(queryText)) score += 15;
  if (queryTokens[0] && nameTokens[0]?.startsWith(queryTokens[0])) score += 5;
  if (STAPLE_IDS.has(food.id)) score += 3;
  return score;
}

/**
 * Searches built-in and custom foods. Case-, diacritic- and punctuation-insensitive; every query
 * word must match a word of the name (or brand). Custom foods rank first, then whole-word and
 * prefix matches, then shorter names. An empty query returns the custom foods followed by
 * high-protein staples.
 */
export function searchFoods(query: string, options: FoodSearchOptions = {}): FoodItem[] {
  const custom = options.custom ?? [];
  const limit = Math.max(0, options.limit ?? DEFAULT_LIMIT);
  const queryTokens = tokenize(query);
  const customIds = new Set(custom.map((food) => food.id));
  const builtIn = FOODS.filter((food) => !customIds.has(food.id));

  if (queryTokens.length === 0) {
    const staples = DEFAULT_FOOD_IDS.map((id) => FOOD_BY_ID[id]).filter(
      (food): food is FoodItem => food !== undefined && !customIds.has(food.id),
    );
    return [...custom, ...staples].slice(0, limit);
  }

  const queryText = queryTokens.join(" ");
  const ranked: Array<{ food: FoodItem; score: number; order: number; length: number }> = [];
  const pool = [...custom, ...builtIn];
  pool.forEach((food, order) => {
    const score = scoreFood(food, queryTokens, queryText);
    if (score === null) return;
    ranked.push({
      food,
      score: score + (order < custom.length ? CUSTOM_BONUS : 0),
      order,
      length: normalizeFoodText(food.name).length,
    });
  });
  ranked.sort((a, b) => b.score - a.score || a.length - b.length || a.order - b.order);
  return ranked.slice(0, limit).map((entry) => entry.food);
}
