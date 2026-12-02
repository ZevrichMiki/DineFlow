import type { PrismaClient, Prisma, Product, ModifierGroup } from '@prisma/client';
import {
  catalogProducts,
  catalogRelease,
  categoryNames,
  categoryIcons,
  stationNames,
  ingredientDefinitions,
  modifierDefinitions,
  catalogImage,
  legacyRecipe,
  type Recipe,
  type IngredientKey,
} from './catalog-data.js';

type Tx = Prisma.TransactionClient;
function sameRecipe(
  actual: { ingredientId: string; quantity: number }[],
  expected: Recipe,
  ingredients: Map<IngredientKey, string>,
) {
  const normalized = new Map(
    Object.entries(expected).map(([key, quantity]) => [
      ingredients.get(key as IngredientKey),
      quantity,
    ]),
  );
  return (
    actual.length === normalized.size &&
    actual.every((row) => normalized.get(row.ingredientId) === row.quantity)
  );
}
function recipeRows(recipe: Recipe, ingredients: Map<IngredientKey, string>) {
  return Object.entries(recipe).map(([key, quantity]) => {
    const ingredientId = ingredients.get(key as IngredientKey);
    if (!ingredientId || !Number.isSafeInteger(quantity) || quantity <= 0)
      throw new Error('Invalid catalog ingredient quantity.');
    return { ingredientId, quantity };
  });
}
async function applyCatalog(tx: Tx) {
  const completed = await tx.auditLog.findFirst({
    where: { action: 'CATALOG_RELEASE', entityId: catalogRelease },
  });
  if (completed) return { applied: false, created: 0, updated: 0, products: [] as Product[] };
  const categories = [];
  for (const [i, name] of categoryNames.entries())
    categories.push(
      await tx.category.upsert({
        where: { name },
        create: { name, icon: categoryIcons[i], sortOrder: i },
        update: {},
      }),
    );
  const stations = [];
  for (const name of stationNames)
    stations.push(
      await tx.kitchenStation.upsert({ where: { name }, create: { name }, update: {} }),
    );
  const ingredientIds = new Map<IngredientKey, string>();
  for (const definition of ingredientDefinitions) {
    const existing = await tx.ingredient.findUnique({ where: { sku: definition.sku } });
    if (existing && (existing.unit !== definition.unit || existing.name !== definition.name))
      throw new Error(`Catalog SKU conflict: ${definition.sku}.`);
    const ingredient =
      existing ??
      (await tx.ingredient.create({
        data: {
          name: definition.name,
          sku: definition.sku,
          unit: definition.unit,
          stock: definition.stock,
          cost: definition.cost,
          minimum: definition.minimum,
          category: definition.unit === 'pcs' ? 'Fresh' : 'Pantry',
        },
      }));
    ingredientIds.set(definition.key, ingredient.id);
    if (!existing)
      await tx.inventoryTransaction.create({
        data: {
          ingredientId: ingredient.id,
          type: 'STOCK_IN',
          quantity: ingredient.stock,
          balance: ingredient.stock,
          note: `Catalog opening inventory: ${catalogRelease}`,
        },
      });
  }
  const groups: ModifierGroup[] = [];
  const oldOptionRecipe: Record<string, Recipe> = {
    'Extra cheese': { cheese: 1 },
    'Extra patty': { beef: 1 },
    'Extra sauce': { sauce: 15 },
    'House Iced Tea': { tea: 20 },
    'Mango Cooler': { mango: 30 },
    'Calamansi Juice': { calamansi: 30 },
    'Garlic rice': { rice: 20 },
    'Extra rice': { rice: 150 },
    'Large serving': { fries: 50 },
  };
  for (const definition of modifierDefinitions) {
    let group = await tx.modifierGroup.findFirst({
      where: { name: definition.name },
      orderBy: { createdAt: 'asc' },
    });
    group ??= await tx.modifierGroup.create({
      data: {
        name: definition.name,
        minSelections: definition.minSelections,
        maxSelections: definition.maxSelections,
      },
    });
    groups.push(group);
    for (const option of definition.options) {
      const existing = await tx.modifierOption.findFirst({
        where: { groupId: group.id, name: option.name },
        include: { recipes: true },
      });
      const rows = recipeRows(option.recipe as Recipe, ingredientIds);
      if (!existing)
        await tx.modifierOption.create({
          data: {
            groupId: group.id,
            name: option.name,
            price: option.price,
            recipes: { create: rows },
          },
        });
      else if (sameRecipe(existing.recipes, oldOptionRecipe[option.name], ingredientIds)) {
        await tx.modifierRecipe.deleteMany({ where: { optionId: existing.id } });
        await tx.modifierRecipe.createMany({
          data: rows.map((row) => ({ ...row, optionId: existing.id })),
        });
      }
    }
  }
  let created = 0,
    updated = 0;
  const products: Product[] = [];
  const preservedRecipes: string[] = [];
  for (const [index, definition] of catalogProducts.entries()) {
    const existing = await tx.product.findMany({
      where: { name: definition.name, categoryId: categories[definition.category].id },
      include: { recipes: true, modifierGroups: { include: { group: true } }, images: true },
    });
    if (existing.length > 1) throw new Error(`Ambiguous catalog product: ${definition.name}.`);
    const old = existing[0];
    const imageUrl = catalogImage(definition.slug);
    const recipes = recipeRows(definition.recipe, ingredientIds);
    const data = {
      name: definition.name,
      description: definition.description,
      price: definition.price,
      categoryId: categories[definition.category].id,
      imageUrl,
      stationId:
        stations[
          definition.category === 5
            ? 2
            : definition.category === 6
              ? 3
              : definition.category === 0 || definition.category === 2
                ? 0
                : 1
        ].id,
      featured: [0, 4, 12, 27, 33, 44].includes(index),
      bestseller: [0, 4, 12, 15, 23].includes(index),
      isCombo: definition.category >= 7,
      allergens: definition.allergens,
      dietary: definition.dietary,
    };
    let saved: Product;
    if (!old) {
      saved = await tx.product.create({
        data: {
          ...data,
          recipes: { create: recipes },
          modifierGroups: { create: definition.groups.map((i) => ({ groupId: groups[i].id })) },
          images: { create: { url: imageUrl, alt: definition.name } },
        },
      });
      created++;
    } else {
      const originalRecipe =
        index < 33 &&
        sameRecipe(
          old.recipes,
          legacyRecipe(index, definition.category, definition.name),
          ingredientIds,
        );
      const managedImage =
        /^\/assets\/(burger|chicken|rice|pasta|fries|drink|dessert)\.jpg$/.test(old.imageUrl) ||
        old.imageUrl === imageUrl;
      // Keep staff prices, availability, custom recipes, stations and all historical order snapshots.
      saved = await tx.product.update({
        where: { id: old.id },
        data: {
          imageUrl,
          ...(originalRecipe && managedImage
            ? { description: data.description, allergens: data.allergens, dietary: data.dietary }
            : {}),
        },
      });
      if (originalRecipe) {
        await tx.productRecipe.deleteMany({ where: { productId: old.id } });
        await tx.productRecipe.createMany({
          data: recipes.map((row) => ({ ...row, productId: old.id })),
        });
      } else if (!sameRecipe(old.recipes, definition.recipe, ingredientIds))
        preservedRecipes.push(definition.name);
      const oldGroups =
        definition.category === 0
          ? [0]
          : definition.category === 1 || definition.category === 2
            ? [2]
            : definition.category === 4
              ? [3]
              : definition.category === 7
                ? [0, 1]
                : [];
      const oldNames = oldGroups.map((i) => modifierDefinitions[i].name);
      if (
        old.modifierGroups.length === oldNames.length &&
        old.modifierGroups.every((row) => oldNames.includes(row.group.name))
      ) {
        await tx.productModifierGroup.deleteMany({ where: { productId: old.id } });
        await tx.productModifierGroup.createMany({
          data: definition.groups.map((i) => ({ productId: old.id, groupId: groups[i].id })),
        });
      }
      const primary = old.images.find((row) => row.url === old.imageUrl);
      if (primary)
        await tx.productImage.update({
          where: { id: primary.id },
          data: { url: imageUrl, alt: definition.name },
        });
      else if (!old.images.some((row) => row.url === imageUrl))
        await tx.productImage.create({
          data: { productId: old.id, url: imageUrl, alt: definition.name, sortOrder: 0 },
        });
      updated++;
    }
    products.push(saved);
  }
  for (const [i, product] of products.entries())
    if ([0, 7].includes(catalogProducts[i].category) && !product.recommendationIds.length)
      await tx.product.update({
        where: { id: product.id },
        data: { recommendationIds: [products[15].id, products[23].id, products[19].id] },
      });
  await tx.auditLog.create({
    data: {
      action: 'CATALOG_RELEASE',
      entity: 'catalog',
      entityId: catalogRelease,
      details: {
        created,
        updated,
        products: products.length,
        ingredients: ingredientIds.size,
        preservedRecipes,
      },
    },
  });
  return { applied: true, created, updated, products };
}
export async function synchronizeCatalog(db: PrismaClient) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7142026)`;
      return applyCatalog(tx);
    },
    { maxWait: 30000, timeout: 180000 },
  );
}
