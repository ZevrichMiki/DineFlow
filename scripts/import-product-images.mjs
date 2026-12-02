import {mkdir, readFile, writeFile, copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const sources = JSON.parse(Buffer.concat(input).toString('utf8').replace(/^\uFEFF/, ''));
const prompts = JSON.parse(await readFile('docs/assets/product-image-prompts.json', 'utf8'));
if (sources.length !== prompts.products.length || new Set(sources.map(item => item.slug)).size !== sources.length) throw new Error('Expected one unique generated image per product.');
await mkdir('work/menu-images/raw', {recursive: true});
await mkdir('client/public/assets/products', {recursive: true});
const manifest = [];
for (const spec of prompts.products) {
  const source = sources.find(item => item.slug === spec.slug);
  if (!source || !/^[a-z0-9-]+$/.test(spec.slug)) throw new Error('Missing product image.');
  const raw = `work/menu-images/raw/${spec.slug}.png`;
  await copyFile(source.source, raw);
  const metadata = await sharp(raw).metadata();
  if (!metadata.width || !metadata.height || metadata.width < 960 || metadata.width <= metadata.height) throw new Error('Expected a high-resolution landscape product photograph.');
  const variants = [];
  for (const width of [320, 640, 960]) {
    const filename = `${spec.slug}${width === 960 ? '' : `-${width}`}.webp`;
    const buffer = await sharp(raw).resize({width, withoutEnlargement: true}).webp({quality: 83, effort: 5}).toBuffer();
    await writeFile(`client/public/assets/products/${filename}`, buffer);
    variants.push({url: `/assets/products/${filename}`, width, bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex')});
  }
  manifest.push({slug: spec.slug, name: spec.name, source: 'Built-in image_gen', originalSha256: createHash('sha256').update(await readFile(raw)).digest('hex'), variants});
}
await writeFile('docs/assets/product-image-manifest.json', JSON.stringify({generatedOn: '2026-12-02', note: 'AI-generated menu illustrations. Serving descriptions and prompts are in product-image-prompts.json.', products: manifest}, null, 2)+'\n');
console.log(JSON.stringify({products: manifest.length, webpFiles: manifest.length * 3, totalBytes: manifest.flatMap(item => item.variants).reduce((sum, item) => sum + item.bytes, 0)}));
