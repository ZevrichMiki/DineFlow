import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import {
  catalogProducts,
  categoryNames,
  ingredientDefinitions,
  modifierDefinitions,
  catalogImage,
} from '../server/prisma/catalog-data.js';

test('Expanded menu has six distinct products per category and valid inventory recipes', () => {
  assert.equal(catalogProducts.length, 54);
  assert.equal(new Set(catalogProducts.map((p) => p.slug)).size, 54);
  assert.equal(new Set(catalogProducts.map((p) => p.name)).size, 54);
  for (const [index] of categoryNames.entries())
    assert.equal(catalogProducts.filter((p) => p.category === index).length, 6);
  const keys = new Set(ingredientDefinitions.map((i) => i.key));
  for (const product of catalogProducts) {
    assert(Number.isSafeInteger(product.price) && product.price > 0);
    assert(Object.keys(product.recipe).length > 0);
    for (const [key, quantity] of Object.entries(product.recipe)) {
      assert(
        keys.has(key as (typeof ingredientDefinitions)[number]['key']),
        `${product.name}: unknown ingredient ${key}`,
      );
      assert(Number.isSafeInteger(quantity) && quantity > 0);
    }
    if (product.category === 7) {
      assert(product.groups.includes(1), `${product.name} needs a drink choice`);
      assert(
        !product.recipe.tea && !product.recipe.mango && !product.recipe.calamansi,
        'Drink ingredients must come from the selected option once.',
      );
    }
    for (const group of product.groups) assert(modifierDefinitions[group]);
  }
  const sandwich = catalogProducts.find((p) => p.slug === 'chicken-fillet-sandwich')!;
  assert.equal(sandwich.recipe.fillet, 1);
  assert.equal(sandwich.recipe.beef, undefined);
  const double = catalogProducts.find((p) => p.slug === 'double-burger-feast')!;
  assert.equal(double.recipe.bun, 1);
  assert.equal(double.recipe.beef, 2);
  const chickenPasta = catalogProducts.find((p) => p.slug === 'chicken-spaghetti-combo')!;
  assert.equal(chickenPasta.recipe.rice, undefined);
  assert.equal(chickenPasta.recipe.fries, undefined);
  assert.equal(catalogProducts.find((p) => p.slug === 'family-chicken-bundle')!.recipe.chicken, 6);
});

test('All 54 products use sourced real photographs and valid responsive WebP files', async () => {
  const manifest = JSON.parse(await readFile('docs/assets/product-image-manifest.json', 'utf8'));
  assert.equal(manifest.mediaType, 'real-photographs');
  const notices = await readFile('client/public/assets/image-notices.txt', 'utf8');
  const imageWidths = JSON.parse(
    await readFile('client/src/data/product-image-widths.json', 'utf8'),
  );
  const sourceIds = new Set(manifest.sources.map((source: { id: string }) => source.id));
  assert.equal(sourceIds.size, 54);
  assert.equal(
    new Set(manifest.products.map((image: { originalSha256: string }) => image.originalSha256))
      .size,
    54,
    'Products must not reuse the same original photograph.',
  );
  assert.equal(
    new Set(
      manifest.products.map(
        (image: { variants: { sha256: string }[] }) => image.variants[2].sha256,
      ),
    ).size,
    54,
  );
  for (const source of manifest.sources) {
    assert.equal(source.type, 'photograph');
    assert.equal(source.visuallyReviewed, true);
    assert(source.author && source.title && source.downloadedSha256);
    assert.match(source.pageUrl, /^https:\/\//);
    assert.match(
      source.licenseUrl,
      /^https:\/\/(?:creativecommons\.org\/|www\.pexels\.com\/license\/)/,
    );
    assert.match(
      source.license,
      /^(CC BY(?:-SA)? (?:2\.0|2\.5|3\.0|4\.0)|CC0|Public domain|Pexels License)$/,
    );
  }
  assert.equal(manifest.products.length, 54);
  for (const product of catalogProducts) {
    const entry = manifest.products.find((image: { slug: string }) => image.slug === product.slug);
    assert(entry, product.name);
    assert(sourceIds.has(entry.sourceId), product.name);
    const source = manifest.sources.find((image: { id: string }) => image.id === entry.sourceId);
    assert(
      notices.includes(product.name) &&
        notices.includes(source.author) &&
        notices.includes(source.pageUrl) &&
        notices.includes(source.licenseUrl),
    );
    if (product.category >= 7) assert.equal(entry.depicts, 'main-dish');
    assert.equal(entry.framing, 'entire-source');
    assert.equal(Object.hasOwn(entry, 'crop'), false);
    assert(entry.sourceWidth >= 640 && entry.sourceHeight > 0);
    assert.equal(entry.variants.length, 3);
    assert.equal(entry.variants[2].url, catalogImage(product.slug));
    assert.equal(imageWidths[entry.variants[2].url], entry.variants[2].width);
    assert(entry.variants[2].width <= entry.sourceWidth, 'Photographs must not be upscaled.');
    for (const variant of entry.variants) {
      const buffer = await readFile(`client/public${variant.url}`);
      assert.equal(createHash('sha256').update(buffer).digest('hex'), variant.sha256);
      const metadata = await sharp(buffer).metadata();
      assert.equal(metadata.format, 'webp');
      assert(metadata.xmp, variant.url + ' must preserve image license metadata');
      assert(metadata.xmp.toString().includes(source.licenseUrl.replaceAll('&', '&amp;')));
      assert(metadata.xmp.toString().includes(source.author.replaceAll('&', '&amp;')));
      assert.equal(metadata.width, variant.width);
      assert.equal(metadata.height, variant.height);
      assert(
        Math.abs(metadata.height! - (variant.width * entry.sourceHeight) / entry.sourceWidth) <= 1,
        variant.url + ' must retain the full source aspect ratio',
      );
      assert(buffer.length < 160000, `${variant.url} should stay light enough for the menu`);
    }
  }
});
