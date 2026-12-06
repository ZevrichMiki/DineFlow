import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

// Package reviewed camera photographs; never generate or reconstruct food imagery.
const plan = JSON.parse(await readFile('docs/assets/product-photo-sources.json', 'utf8'));
if (plan.products.length !== 54 || new Set(plan.products.map((item) => item.slug)).size !== 54)
  throw new Error('Expected the unchanged 54-product catalog.');
if (
  plan.sources.length !== 54 ||
  new Set(plan.products.map((item) => item.sourceId)).size !== 54 ||
  new Set(plan.sources.map((item) => item.downloadedSha256)).size !== 54
)
  throw new Error('Every product needs its own independently reviewed original photograph.');
const modifications =
  'Entire original frame retained; orientation correction, proportional resizing and WebP encoding only. No crop, zoom or generated content.';
const xml = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
function licenseMetadata(source) {
  return (
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/" xmlns:cc="http://creativecommons.org/ns#"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">' +
    xml(source.title) +
    '</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>' +
    xml(source.author) +
    '</rdf:li></rdf:Seq></dc:creator><dc:source>' +
    xml(source.pageUrl) +
    '</dc:source><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">' +
    xml(
      source.author +
        ' - ' +
        source.license +
        '. ' +
        modifications +
        ' Supplied credit: ' +
        source.credit +
        '. License terms include their disclaimer of warranties; no endorsement implied.',
    ) +
    '</rdf:li></rdf:Alt></dc:rights><cc:license rdf:resource="' +
    xml(source.licenseUrl) +
    '"/><xmpRights:WebStatement>' +
    xml(source.licenseUrl) +
    '</xmpRights:WebStatement></rdf:Description></rdf:RDF></x:xmpmeta>'
  );
}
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
  const source = sources.find((item) => item.id === product.sourceId);
  const variants = [];
  for (const width of [320, 640, 960]) {
    const filename = `${product.slug}${width === 960 ? '' : `-${width}`}.webp`;
    let buffer;
    for (const quality of [81, 76, 71]) {
      buffer = await photo
        .clone()
        .resize({ width, withoutEnlargement: true })
        .withXmp(licenseMetadata(source))
        .webp({ quality, effort: 5 })
        .toBuffer();
      if (buffer.length < 160000) break;
    }
    if (buffer.length >= 160000) throw new Error('Photo exceeds menu image budget: ' + filename);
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
  products.push({
    ...product,
    source: 'Real camera photograph',
    originalSha256: source.downloadedSha256,
    framing: 'entire-source',
    sourceWidth: info.width,
    sourceHeight: info.height,
    adaptations: modifications,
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
const notices =
  [
    'DineFlow bundled product photographs - image license notices',
    'The ordering screens do not display photo-credit links. This file and the XMP metadata bundled inside each WebP retain the required creator, source, license and modification notices. Each image keeps its own license. No photographer endorsement is implied.',
    'Technical modifications: ' + modifications,
    'Creative Commons works are supplied as-is, without warranties, under the terms and disclaimers at their individual license URLs. ShareAlike image files retain the source license. The app code license does not replace these image licenses.',
    ...products.map((product) => {
      const source = sources.find((item) => item.id === product.sourceId);
      return [
        product.name,
        ...product.variants.map((item) => item.url),
        source.title,
        'Creator: ' + source.author,
        'Source: ' + source.pageUrl,
        'Supplied credit: ' + source.credit,
        'License: ' + source.license + ' - ' + source.licenseUrl,
        'Changes: ' + modifications,
      ].join('\n');
    }),
  ].join('\n\n') + '\n';
await writeFile('client/public/assets/image-notices.txt', notices);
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
