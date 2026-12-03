import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Package reviewed camera photographs; never generate or reconstruct food imagery.
const plan = JSON.parse(await readFile('docs/assets/product-photo-sources.json', 'utf8'));
if (plan.products.length !== 54 || new Set(plan.products.map((item) => item.slug)).size !== 54)
  throw new Error('Expected the unchanged 54-product catalog.');
await mkdir('work/real-product-photos/originals', { recursive: true });
await mkdir('client/public/assets/products', { recursive: true });
await mkdir('client/src/data', { recursive: true });
const originals = new Map();
const sources = [];
for (const source of plan.sources) {
  if (
    source.type !== 'photograph' ||
    !source.visuallyReviewed ||
    !/^(CC BY(?:-SA)? (?:2\.0|2\.5|3\.0|4\.0)|CC0|Public domain|Pexels License|Unsplash License)$/.test(
      source.license,
    )
  )
    throw new Error(`Unreviewed or unsupported photographic source: ${source.id}`);
  for (const value of [source.pageUrl, source.downloadUrl, source.licenseUrl])
    if (!/^https:\/\//.test(value)) throw new Error('Source and license links must use HTTPS.');
  const path = `work/real-product-photos/originals/${source.id}.jpg`;
  let bytes;
  try {
    bytes = await readFile(path);
  } catch {
    if (!process.argv.includes('--download'))
      throw new Error(`Missing ${path}; use --download to retrieve the licensed photograph.`);
    const response = await fetch(source.downloadUrl, {
      headers: { 'User-Agent': 'DineFlowCatalog/1.0 (https://github.com/ZevrichMiki/DineFlow)' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Photo download failed (${response.status}): ${source.id}`);
    bytes = Buffer.from(await response.arrayBuffer());
    await writeFile(path, bytes);
  }
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== source.downloadedSha256)
    throw new Error(
      `Photograph changed; review its provenance and pixels before importing: ${source.id}`,
    );
  originals.set(source.id, bytes);
  sources.push({ ...source });
}
for (const product of plan.products) {
  if (Object.hasOwn(product, 'crop') || !originals.has(product.sourceId))
    throw new Error('Every product must reference an uncropped photograph.');
}
const products = [];
for (const product of plan.products) {
  const original = originals.get(product.sourceId);
  if (!original || !/^[a-z0-9-]+$/.test(product.slug))
    throw new Error('Missing product photograph.');
  if (Object.hasOwn(product, 'crop'))
    throw new Error(
      'Cropped product photos are forbidden; select a well-framed original photograph.',
    );
  const { data: fullPhoto, info } = await sharp(original)
    .rotate()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width < 640) throw new Error('Select a higher-resolution photograph: ' + product.slug);
  const photo = sharp(fullPhoto, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  });
  const variants = [];
  for (const width of [320, 640, 960]) {
    const filename = `${product.slug}${width === 960 ? '' : `-${width}`}.webp`;
    const buffer = await photo
      .clone()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 81, effort: 5 })
      .toBuffer();
    const metadata = await sharp(buffer).metadata();
    await writeFile(`client/public/assets/products/${filename}`, buffer);
    variants.push({
      url: `/assets/products/${filename}`,
      width: metadata.width,
      height: metadata.height,
      bytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
    });
  }
  const source = sources.find((item) => item.id === product.sourceId);
  products.push({
    ...product,
    source: 'Real camera photograph',
    originalSha256: source.downloadedSha256,
    framing: 'entire-source',
    sourceWidth: info.width,
    sourceHeight: info.height,
    adaptations:
      'Entire original frame retained; orientation correction, proportional resizing and WebP encoding only. No crop, zoom or generated content.',
    variants,
  });
}
await writeFile(
  'client/src/data/product-image-widths.json',
  JSON.stringify(
    Object.fromEntries(
      products.map((product) => [product.variants[2].url, product.variants[2].width]),
    ),
    null,
    2,
  ) + '\n',
);
const manifest = {
  updatedOn: plan.updatedOn,
  mediaType: 'real-photographs',
  note: 'Real photographs of the corresponding dishes. Combo and family-meal images show the main dish, as requested. Menu descriptions state the complete inclusions and serving counts.',
  sources,
  products,
};
await writeFile(
  'docs/assets/product-image-manifest.json',
  JSON.stringify(manifest, null, 2) + '\n',
);
await writeFile(
  'client/src/data/product-photo-credits.json',
  JSON.stringify(
    {
      note: manifest.note,
      sources: sources.map(
        ({ id, title, pageUrl, author, authorUrl, license, licenseUrl, takenOn }) => ({
          id,
          title,
          pageUrl,
          author,
          authorUrl,
          license,
          licenseUrl,
          takenOn,
        }),
      ),
      products: products.map(({ slug, name, sourceId, depicts, adaptations }) => ({
        slug,
        name,
        sourceId,
        depicts,
        adaptations,
      })),
    },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify({
    products: products.length,
    realPhotoSources: sources.length,
    webpFiles: products.length * 3,
    totalBytes: products
      .flatMap((item) => item.variants)
      .reduce((sum, item) => sum + item.bytes, 0),
  }),
);
