// Prices are centavos; recipe quantities use each ingredient's declared unit.
export const catalogRelease = '2026-12-02-product-photos-54';
export const categoryNames = [
  'Burgers',
  'Chicken Meals',
  'Rice Meals',
  'Pasta',
  'Snacks & Sides',
  'Beverages',
  'Desserts',
  'Combo Meals',
  'Family Meals',
] as const;
export const categoryIcons = [
  'Sandwich',
  'Drumstick',
  'CookingPot',
  'Utensils',
  'FrenchFries',
  'CupSoda',
  'IceCreamBowl',
  'Package',
  'Users',
];
export const stationNames = [
  'Grill Station',
  'Frying Station',
  'Beverage Station',
  'Dessert Station',
];
const legacyNames = [
  'Burger Bun',
  'Beef Patty',
  'Cheese Slice',
  'Lettuce',
  'House Sauce',
  'Chicken Piece',
  'Steamed Rice',
  'Cooking Oil',
  'Spaghetti Pasta',
  'Tomato Sauce',
  'Hotdog',
  'French Fries',
  'Tea Concentrate',
  'Sugar',
  'Mango Puree',
  'Calamansi Juice',
  'Soft Serve Mix',
  'Chocolate Syrup',
  'Ube Mix',
  'Pie Shell',
  'Peach Mango Filling',
  'Gravy',
  'Pork Sisig',
  'Bacon',
  'Cream',
  'Onion Rings',
  'Nugget',
];
export const legacyIngredientKeys = [
  'bun',
  'beef',
  'cheese',
  'lettuce',
  'sauce',
  'chicken',
  'rice',
  'oil',
  'pasta',
  'tomatoSauce',
  'hotdog',
  'fries',
  'tea',
  'sugar',
  'mango',
  'calamansi',
  'softServe',
  'chocolate',
  'ube',
  'pieShell',
  'pieFilling',
  'gravy',
  'pork',
  'bacon',
  'cream',
  'onionRings',
  'nuggets',
] as const;
const addedIngredients = [
  ['fillet', 'Chicken Fillet', 'pcs'],
  ['mushrooms', 'Mushrooms', 'g'],
  ['swiss', 'Swiss Cheese Slice', 'pcs'],
  ['garlic', 'Garlic', 'g'],
  ['onion', 'Onion', 'g'],
  ['mozzarella', 'Mozzarella', 'g'],
  ['spicySauce', 'Spicy Sauce', 'ml'],
  ['bread', 'Bread Roll', 'pcs'],
  ['butter', 'Butter', 'g'],
  ['milk', 'Milk', 'ml'],
  ['caramel', 'Caramel Syrup', 'ml'],
  ['brownie', 'Chocolate Brownie', 'pcs'],
  ['ice', 'Food Grade Ice', 'g'],
  ['beans', 'Sweet Beans', 'g'],
  ['jelly', 'Coconut Jelly', 'g'],
  ['corn', 'Sweet Corn', 'g'],
  ['halaya', 'Ube Halaya', 'g'],
  ['banana', 'Sweet Saba Banana', 'g'],
  ['flan', 'Leche Flan', 'g'],
  ['lemon', 'Lemon Juice', 'ml'],
  ['teriyaki', 'Teriyaki Sauce', 'ml'],
  ['bbq', 'BBQ Sauce', 'ml'],
  ['tomato', 'Tomato', 'g'],
  ['cone', 'Wafer Cone', 'pcs'],
  ['parmesan', 'Parmesan', 'g'],
] as const;
export type IngredientKey =
  | (typeof legacyIngredientKeys)[number]
  | (typeof addedIngredients)[number][0];
export type Recipe = Partial<Record<IngredientKey, number>>;
export const ingredientDefinitions = [
  ...legacyIngredientKeys.map((key, i) => ({
    key,
    name: legacyNames[i],
    sku: `ING-${String(i + 1).padStart(3, '0')}`,
    unit: [3, 6, 8, 11, 13, 22, 23].includes(i)
      ? 'g'
      : [4, 7, 9, 12, 14, 15, 16, 17, 18, 21, 24].includes(i)
        ? 'ml'
        : 'pcs',
    stock: [3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 21, 23, 24].includes(i)
      ? 50000
      : 1500,
    cost: [0, 1, 2, 5, 19, 20, 26].includes(i)
      ? [1500, 2800, 800, 4200, 900, 1200, 800][[0, 1, 2, 5, 19, 20, 26].indexOf(i)]
      : 5,
    minimum: i === 2 ? 2000 : 100,
  })),
  ...addedIngredients.map(([key, name, unit], i) => ({
    key,
    name,
    unit,
    sku: `ING-${String(i + 28).padStart(3, '0')}`,
    stock: unit === 'pcs' ? 1500 : 50000,
    cost: unit === 'pcs' ? (key === 'fillet' ? 3500 : 1000) : 5,
    minimum: 100,
  })),
];
const burger: Recipe = { bun: 1, beef: 1, cheese: 1, lettuce: 20, tomato: 30, sauce: 15 };
const doubleBurger: Recipe = { bun: 1, beef: 2, cheese: 2, lettuce: 20, onion: 20, sauce: 15 };
const friedChicken: Recipe = { chicken: 1, rice: 150, gravy: 30, oil: 5 };
const spaghetti: Recipe = { pasta: 120, tomatoSauce: 80, hotdog: 1, cheese: 1 };
const carbonara: Recipe = { pasta: 120, cream: 80, bacon: 30, parmesan: 10 };
const fries: Recipe = { fries: 120, oil: 5 };
const nuggets: Recipe = { nuggets: 6, sauce: 15, oil: 5 };
const icedTea: Recipe = { tea: 30, sugar: 10, ice: 150, lemon: 5 };
function combine(...recipes: Recipe[]): Recipe {
  const result: Recipe = {};
  for (const recipe of recipes)
    for (const [key, quantity] of Object.entries(recipe))
      result[key as IngredientKey] = (result[key as IngredientKey] ?? 0) + quantity;
  return result;
}
function scale(recipe: Recipe, count: number): Recipe {
  return Object.fromEntries(Object.entries(recipe).map(([key, amount]) => [key, amount * count]));
}
export const modifierDefinitions = [
  {
    name: 'Make it yours',
    minSelections: 0,
    maxSelections: 3,
    options: [
      { name: 'Extra cheese', price: 2000, recipe: { cheese: 1 } },
      { name: 'Extra patty', price: 5500, recipe: { beef: 1 } },
      { name: 'Extra sauce', price: 1000, recipe: { sauce: 15 } },
    ],
  },
  {
    name: 'Choose your drink',
    minSelections: 1,
    maxSelections: 1,
    options: [
      { name: 'House Iced Tea', price: 0, recipe: icedTea },
      { name: 'Mango Cooler', price: 3000, recipe: { mango: 30, sugar: 10, ice: 150 } },
      { name: 'Calamansi Juice', price: 1000, recipe: { calamansi: 30, sugar: 10, ice: 150 } },
    ],
  },
  {
    name: 'Rice upgrade',
    minSelections: 0,
    maxSelections: 1,
    options: [
      { name: 'Garlic rice', price: 1500, recipe: { garlic: 5, oil: 5 } },
      { name: 'Extra rice', price: 3000, recipe: { rice: 150 } },
    ],
  },
  {
    name: 'Size up',
    minSelections: 0,
    maxSelections: 1,
    options: [{ name: 'Large serving', price: 2500, recipe: { fries: 50, oil: 2 } }],
  },
] satisfies {
  name: string;
  minSelections: number;
  maxSelections: number;
  options: { name: string; price: number; recipe: Recipe }[];
}[];
export interface CatalogProduct {
  slug: string;
  name: string;
  description: string;
  price: number;
  category: number;
  recipe: Recipe;
  groups: number[];
  allergens: string;
  dietary: string;
}
function product(
  slug: string,
  name: string,
  description: string,
  pesos: number,
  category: number,
  recipe: Recipe,
  groups: number[] = [],
): CatalogProduct {
  const milk = [
    'cheese',
    'swiss',
    'mozzarella',
    'parmesan',
    'cream',
    'butter',
    'milk',
    'softServe',
    'brownie',
  ].some((key) => recipe[key as IngredientKey]);
  const wheat = [
    'bun',
    'pasta',
    'bread',
    'pieShell',
    'cone',
    'brownie',
    'chicken',
    'fillet',
    'nuggets',
    'onionRings',
  ].some((key) => recipe[key as IngredientKey]);
  return {
    slug,
    name,
    description,
    price: pesos * 100,
    category,
    recipe,
    groups,
    allergens: [
      ...(milk ? ['Milk'] : []),
      ...(wheat ? ['Wheat'] : []),
      ...(['sauce', 'nuggets', 'bun', 'brownie'].some((key) => recipe[key as IngredientKey])
        ? ['Egg']
        : []),
      ...(['beef', 'teriyaki', 'sauce', 'bbq', 'gravy'].some((key) => recipe[key as IngredientKey])
        ? ['Soy']
        : []),
    ].join(', '),
    dietary: category === 5 ? 'Vegetarian' : '',
  };
}
// Original 33 entries stay first so optional demo selections remain stable.
export const catalogProducts: CatalogProduct[] = [
  product(
    'classic-cheeseburger',
    'Classic Cheeseburger',
    'One grilled beef patty, cheddar, lettuce, tomato and house sauce in a sesame bun.',
    129,
    0,
    burger,
    [0],
  ),
  product(
    'double-beef-burger',
    'Double Beef Burger',
    'Two beef patties, two cheddar slices, caramelized onions, lettuce and house sauce.',
    189,
    0,
    doubleBurger,
    [0],
  ),
  product(
    'chicken-fillet-sandwich',
    'Chicken Fillet Sandwich',
    'One crispy chicken fillet with lettuce and creamy house sauce in a sesame bun.',
    139,
    0,
    { bun: 1, fillet: 1, lettuce: 20, sauce: 15, oil: 5 },
    [0],
  ),
  product(
    'smoky-bbq-burger',
    'Smoky BBQ Burger',
    'One beef patty, cheddar, grilled onions, lettuce and smoky barbecue sauce.',
    159,
    0,
    { bun: 1, beef: 1, cheese: 1, onion: 30, lettuce: 20, bbq: 20 },
    [0],
  ),
  product(
    'crispy-fried-chicken',
    'Crispy Fried Chicken',
    'One crispy bone-in chicken thigh with steamed rice and a side of gravy.',
    149,
    1,
    friedChicken,
    [2],
  ),
  product(
    'two-piece-chicken-meal',
    '2-Piece Chicken Meal',
    'Two crispy chicken pieces with one serving of steamed rice and gravy.',
    229,
    1,
    { chicken: 2, rice: 150, gravy: 60, oil: 10 },
    [2],
  ),
  product(
    'spicy-chicken-meal',
    'Spicy Chicken Meal',
    'One spicy crispy chicken thigh with steamed rice and gravy.',
    159,
    1,
    combine(friedChicken, { spicySauce: 20 }),
    [2],
  ),
  product(
    'chicken-rice-meal',
    'Chicken Rice Meal',
    'One golden chicken drumstick with steamed rice and gravy.',
    139,
    1,
    friedChicken,
    [2],
  ),
  product(
    'burger-steak-meal',
    'Burger Steak Meal',
    'One beef patty in mushroom gravy with steamed rice.',
    119,
    2,
    { beef: 1, rice: 150, gravy: 60, mushrooms: 30 },
    [2],
  ),
  product(
    'pork-sisig-bowl',
    'Pork Sisig Bowl',
    'Chopped pork sisig, onion and house sauce over garlic rice. Served without egg.',
    169,
    2,
    { pork: 120, rice: 150, onion: 25, garlic: 5, sauce: 15, calamansi: 10, oil: 5 },
    [2],
  ),
  product(
    'chicken-teriyaki-bowl',
    'Chicken Teriyaki Bowl',
    'Sliced chicken fillet glazed with sweet teriyaki sauce over steamed rice.',
    159,
    2,
    { fillet: 1, rice: 150, teriyaki: 30 },
    [2],
  ),
  product(
    'garlic-rice',
    'Garlic Rice',
    'One serving of rice tossed with golden garlic and a little oil.',
    39,
    2,
    { rice: 150, garlic: 5, oil: 5 },
  ),
  product(
    'filipino-style-spaghetti',
    'Filipino-Style Spaghetti',
    'Sweet tomato spaghetti with sliced hotdogs and grated cheddar.',
    99,
    3,
    spaghetti,
  ),
  product(
    'creamy-carbonara',
    'Creamy Carbonara',
    'Spaghetti in a silky cream sauce with bacon and parmesan.',
    139,
    3,
    carbonara,
  ),
  product(
    'chicken-baked-pasta',
    'Chicken Baked Pasta',
    'Tomato pasta with chicken and cream, baked under golden mozzarella.',
    159,
    3,
    { pasta: 120, tomatoSauce: 70, fillet: 1, cream: 20, mozzarella: 40 },
  ),
  product(
    'french-fries',
    'French Fries',
    'A regular serving of lightly salted, golden French fries.',
    59,
    4,
    fries,
    [3],
  ),
  product(
    'cheesy-fries',
    'Cheesy Fries',
    'Golden fries topped with warm, creamy cheddar sauce.',
    89,
    4,
    combine(fries, { cheese: 2, cream: 20 }),
    [3],
  ),
  product(
    'chicken-nuggets',
    'Chicken Nuggets',
    'Six crispy chicken nuggets with a side of house dipping sauce.',
    109,
    4,
    nuggets,
  ),
  product(
    'onion-rings',
    'Onion Rings',
    'Battered onion rings, fried until crisp and golden.',
    79,
    4,
    { onionRings: 8, oil: 5 },
  ),
  product(
    'house-iced-tea',
    'House Iced Tea',
    'One glass of sweet house tea with a hint of lemon, served over ice.',
    49,
    5,
    icedTea,
  ),
  product(
    'mango-cooler',
    'Mango Cooler',
    'Philippine mango puree blended with ice for a bright, fruity cooler.',
    79,
    5,
    { mango: 30, sugar: 10, ice: 150 },
  ),
  product(
    'calamansi-juice',
    'Calamansi Juice',
    'A chilled glass of sweetened local calamansi juice over ice.',
    59,
    5,
    { calamansi: 30, sugar: 10, ice: 150 },
  ),
  product(
    'classic-lemonade',
    'Classic Lemonade',
    'Lemon juice with a touch of sweetness, served over ice.',
    59,
    5,
    { lemon: 30, sugar: 10, ice: 150 },
  ),
  product(
    'chocolate-sundae',
    'Chocolate Sundae',
    'Vanilla soft serve topped with rich chocolate syrup.',
    59,
    6,
    { softServe: 100, chocolate: 20 },
  ),
  product(
    'halo-halo-cup',
    'Halo-Halo Cup',
    'Sweet beans, coconut jelly, corn and saba with shaved ice, milk, ube ice cream, ube halaya and leche flan.',
    99,
    6,
    {
      beans: 20,
      jelly: 20,
      corn: 15,
      banana: 20,
      ice: 150,
      milk: 60,
      softServe: 40,
      ube: 15,
      halaya: 15,
      flan: 20,
    },
  ),
  product(
    'peach-mango-pie',
    'Peach Mango Pie',
    'One golden pastry filled with peach and mango, shown cut in half.',
    49,
    6,
    { pieShell: 1, pieFilling: 1, oil: 5 },
  ),
  product(
    'ube-soft-serve',
    'Ube Soft Serve',
    'Ube-flavored soft serve swirled into a crisp wafer cone.',
    69,
    6,
    { softServe: 80, ube: 20, cone: 1 },
  ),
  product(
    'burger-fries-combo',
    'Burger & Fries Combo',
    'One classic cheeseburger, regular fries and one drink. Iced tea shown; choose your drink below.',
    219,
    7,
    combine(burger, fries),
    [0, 1],
  ),
  product(
    'chicken-spaghetti-combo',
    'Chicken & Spaghetti Combo',
    'One crispy chicken piece, Filipino spaghetti and one drink. Iced tea shown; choose your drink below.',
    249,
    7,
    combine({ chicken: 1, oil: 5 }, spaghetti),
    [1],
  ),
  product(
    'double-burger-feast',
    'Double Burger Feast',
    'One double beef burger, large fries and one drink. Iced tea shown; choose your drink below.',
    299,
    7,
    combine(doubleBurger, { fries: 170, oil: 7 }),
    [0, 1],
  ),
  product(
    'family-chicken-bundle',
    'Family Chicken Bundle',
    'Six crispy chicken pieces, four servings of rice and a family portion of gravy.',
    699,
    8,
    { chicken: 6, rice: 600, gravy: 150, oil: 30 },
  ),
  product(
    'barkada-burger-box',
    'Barkada Burger Box',
    'Four classic cheeseburgers and two large servings of fries to share.',
    599,
    8,
    combine(scale(burger, 4), { fries: 340, oil: 14 }),
  ),
  product(
    'family-spaghetti-tray',
    'Family Spaghetti Tray',
    'A sharing tray of sweet Filipino spaghetti with hotdogs and cheddar. Serves 4–5.',
    459,
    8,
    scale(spaghetti, 5),
  ),
  product(
    'bacon-cheeseburger',
    'Bacon Cheeseburger',
    'One beef patty, two bacon strips, cheddar, lettuce, tomato and house sauce.',
    179,
    0,
    combine(burger, { bacon: 30 }),
    [0],
  ),
  product(
    'mushroom-swiss-burger',
    'Mushroom Swiss Burger',
    'One beef patty with Swiss cheese, sauteed mushrooms, lettuce and house sauce.',
    189,
    0,
    { bun: 1, beef: 1, swiss: 1, mushrooms: 40, lettuce: 20, sauce: 15 },
    [0],
  ),
  product(
    'chicken-fillet-rice-meal',
    'Chicken Fillet Rice Meal',
    'One crispy boneless chicken fillet, sliced for serving, with steamed rice and gravy.',
    169,
    1,
    { fillet: 1, rice: 150, gravy: 30, oil: 5 },
    [2],
  ),
  product(
    'nuggets-rice-meal',
    'Chicken Nuggets Rice Meal',
    'Six chicken nuggets with steamed rice and a side of gravy.',
    159,
    1,
    { nuggets: 6, rice: 150, gravy: 30, oil: 5 },
    [2],
  ),
  product(
    'beef-mushroom-rice-bowl',
    'Beef Mushroom Rice Bowl',
    'Two beef patties in mushroom gravy over steamed rice.',
    189,
    2,
    { beef: 2, mushrooms: 40, gravy: 60, rice: 150 },
    [2],
  ),
  product(
    'chicken-sisig-bowl',
    'Chicken Sisig Bowl',
    'Chopped crispy chicken fillet with onion and house sauce over garlic rice. Served without egg.',
    169,
    2,
    { fillet: 1, onion: 25, sauce: 15, rice: 150, garlic: 5, oil: 5 },
    [2],
  ),
  product(
    'cheesy-baked-spaghetti',
    'Cheesy Baked Spaghetti',
    'Sweet hotdog spaghetti baked under a golden mozzarella topping.',
    149,
    3,
    combine(spaghetti, { mozzarella: 40 }),
  ),
  product(
    'creamy-mushroom-pasta',
    'Creamy Mushroom Pasta',
    'Spaghetti in a creamy mushroom sauce with parmesan. Made without meat.',
    149,
    3,
    { pasta: 120, cream: 80, mushrooms: 60, parmesan: 10 },
  ),
  product(
    'spicy-chicken-spaghetti',
    'Spicy Chicken Spaghetti',
    'Tomato spaghetti with crispy chicken pieces, a spicy sauce and grated cheddar.',
    169,
    3,
    { pasta: 120, tomatoSauce: 80, fillet: 1, spicySauce: 20, cheese: 1, oil: 5 },
  ),
  product(
    'loaded-bacon-fries',
    'Loaded Bacon Fries',
    'Golden fries with cheddar sauce, bacon and a drizzle of house sauce.',
    129,
    4,
    combine(fries, { cheese: 2, cream: 20, bacon: 30, sauce: 15 }),
    [3],
  ),
  product(
    'garlic-bread',
    'Garlic Bread',
    'One toasted bread roll, split into two halves and spread with garlic butter.',
    49,
    4,
    { bread: 1, butter: 15, garlic: 5 },
  ),
  product(
    'chocolate-milkshake',
    'Chocolate Milkshake',
    'Milk and vanilla soft serve blended with chocolate syrup. Served without whipped cream.',
    119,
    5,
    { milk: 150, softServe: 100, chocolate: 30 },
  ),
  product(
    'vanilla-milkshake',
    'Vanilla Milkshake',
    'A smooth blend of milk and vanilla soft serve. Served without whipped cream.',
    109,
    5,
    { milk: 150, softServe: 100 },
  ),
  product(
    'caramel-sundae',
    'Caramel Sundae',
    'Vanilla soft serve finished with a ribbon of golden caramel syrup.',
    69,
    6,
    { softServe: 100, caramel: 20 },
  ),
  product(
    'chocolate-brownie',
    'Chocolate Brownie',
    'One rich, fudgy chocolate brownie square, served plain.',
    79,
    6,
    { brownie: 1 },
  ),
  product(
    'nuggets-fries-combo',
    'Nuggets & Fries Combo',
    'Six nuggets with dipping sauce, regular fries and one drink. Iced tea shown; choose your drink below.',
    219,
    7,
    combine(nuggets, fries),
    [1],
  ),
  product(
    'chicken-rice-drink-combo',
    'Chicken Rice & Drink Combo',
    'One crispy chicken piece with rice, gravy and one drink. Iced tea shown; choose your drink below.',
    199,
    7,
    friedChicken,
    [2, 1],
  ),
  product(
    'spaghetti-drink-combo',
    'Spaghetti & Drink Combo',
    'Filipino spaghetti with hotdogs, cheddar and one drink. Iced tea shown; choose your drink below.',
    149,
    7,
    spaghetti,
    [1],
  ),
  product(
    'family-carbonara-tray',
    'Family Carbonara Tray',
    'Creamy bacon and parmesan spaghetti in a sharing tray. Serves 4–5.',
    649,
    8,
    scale(carbonara, 5),
  ),
  product(
    'chicken-pasta-party-set',
    'Chicken & Pasta Party Set',
    'Four crispy chicken pieces, a family spaghetti tray and gravy. Serves four.',
    999,
    8,
    combine({ chicken: 4, oil: 20, gravy: 120 }, scale(spaghetti, 4)),
  ),
  product(
    'family-burger-chicken-box',
    'Family Burger & Chicken Box',
    'Two classic cheeseburgers, two crispy chicken pieces, one large fries and gravy.',
    799,
    8,
    combine(scale(burger, 2), { chicken: 2, fries: 170, gravy: 60, oil: 17 }),
  ),
];
export function catalogImage(slug: string) {
  return `/assets/products/${slug}.webp`;
}
// Replace only starter recipes; preserve subsequent staff recipe edits.
export function legacyRecipe(index: number, category: number, name: string): Recipe {
  const quantities: Record<number, number> =
    category === 0 || category === 7
      ? { 0: category === 7 && index === 29 ? 2 : 1, 1: 1, 2: 1, 3: 20, 4: 15 }
      : category === 1
        ? { 5: name.startsWith('2-') ? 2 : 1, 6: 150, 21: 30 }
        : category === 2
          ? {
              6: 150,
              ...(index === 8
                ? { 1: 1, 21: 30 }
                : index === 9
                  ? { 22: 120 }
                  : index === 10
                    ? { 5: 1 }
                    : {}),
            }
          : category === 3
            ? { 8: 120, 9: 80, 10: 1, 2: 1 }
            : category === 4
              ? { [index === 17 ? 26 : index === 18 ? 25 : 11]: index === 17 ? 6 : 120 }
              : category === 5
                ? { [index === 20 ? 14 : index === 21 ? 15 : 12]: 30, 13: 10 }
                : category === 6
                  ? {
                      [index === 25 ? 19 : 16]: index === 25 ? 1 : 80,
                      ...(index === 23
                        ? { 17: 20 }
                        : index === 26
                          ? { 18: 20 }
                          : index === 25
                            ? { 20: 1 }
                            : {}),
                    }
                  : index === 30
                    ? { 5: 6, 6: 600, 21: 150 }
                    : index === 31
                      ? { 0: 4, 1: 4, 2: 4, 11: 300 }
                      : { 8: 600, 9: 400, 10: 5, 2: 5 };
  if (category === 7) quantities[11] = 100;
  return Object.fromEntries(
    Object.entries(quantities).map(([key, amount]) => [legacyIngredientKeys[Number(key)], amount]),
  );
}
