import assert from 'node:assert/strict';
import { createHash, createCipheriv, randomBytes, X509Certificate } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import pg from 'pg';

// This is an explicitly invoked migration tool, never part of a normal app build.
assert.equal(
  process.env.DF_DATABASE_MIGRATION,
  '1',
  'Explicit migration authorization is required.',
);
const backupKey = Buffer.from(process.env.DF_MIGRATION_BACKUP_KEY || '', 'hex');
assert.equal(backupKey.length, 32, 'A private 256-bit backup key is required.');
const models = [
  ...(await readFile('server/prisma/schema.prisma', 'utf8')).matchAll(/^model (\w+)\s*\{/gm),
].map((match) => match[1]);
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
const table = (name) => `public.${quote(name)}`;
const connection = (value) => {
  const url = new URL(value);
  if (url.hostname.endsWith('.pooler.supabase.com')) {
    url.searchParams.set('sslmode', 'verify-full');
    url.searchParams.set('sslrootcert', 'server/certs/supabase-ca.crt');
  }
  return new pg.Client({
    connectionString: url.toString(),
    connectionTimeoutMillis: 30000,
    query_timeout: 45000,
  });
};
const privateValues = Object.entries(process.env)
  .filter(([key]) => /^DF_MIGRATION_(SOURCE|TARGET|BACKUP)/.test(key))
  .map(([, value]) => value);
for (const value of [...privateValues]) {
  try {
    privateValues.push(new URL(value).password, decodeURIComponent(new URL(value).password));
  } catch {}
}
const redact = (message) =>
  privateValues
    .filter((value) => value?.length >= 8)
    .reduce((text, value) => text.split(value).join('[redacted]'), String(message));
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(value[key])]),
    );
  return value;
}
function digest(rows) {
  return createHash('sha256')
    .update(
      rows
        .map((row) => JSON.stringify(canonical(row)))
        .sort()
        .join('\n'),
    )
    .digest('hex');
}
function insertOrder(edges) {
  const pending = new Set(models),
    ordered = [];
  while (pending.size) {
    const ready = [...pending]
      .filter(
        (name) =>
          !edges.some(
            (edge) => edge.child === name && pending.has(edge.parent) && edge.parent !== name,
          ),
      )
      .sort();
    assert(ready.length, 'Review circular foreign keys before importing data.');
    for (const name of ready) {
      ordered.push(name);
      pending.delete(name);
    }
  }
  return ordered;
}
async function snapshot(url) {
  const client = connection(url);
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const edges = (
      await client.query(`SELECT child.relname AS child, parent.relname AS parent
      FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid JOIN pg_class parent ON parent.oid=c.confrelid
      JOIN pg_namespace ns ON ns.oid=child.relnamespace WHERE c.contype='f' AND ns.nspname='public'`)
    ).rows;
    const rows = {},
      hashes = {};
    for (const name of models) {
      rows[name] = (
        await client.query(`SELECT row_to_json(t) AS row FROM ${table(name)} t`)
      ).rows.map((entry) => entry.row);
      hashes[name] = digest(rows[name]);
    }
    await client.query('COMMIT');
    return { capturedAt: new Date().toISOString(), rows, hashes, order: insertOrder(edges) };
  } finally {
    await client.end();
  }
}
async function migrateSchema(url) {
  const child = spawn(
    process.execPath,
    ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
    {
      env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url, DATABASE_URL_UNPOOLED: url },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  child.stdout.on('data', (part) => {
    output += part;
  });
  child.stderr.on('data', (part) => {
    output += part;
  });
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  console.log(redact(output.trim()));
  assert.equal(code, 0, 'Schema migration failed.');
}
async function restore(url, saved) {
  const client = connection(url);
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL TIME ZONE 'UTC'");
    const existing = {};
    for (const name of models)
      existing[name] = Number(
        (await client.query(`SELECT count(*) AS n FROM ${table(name)}`)).rows[0].n,
      );
    if (Object.values(existing).some(Boolean)) {
      for (const name of models) {
        const rows = (
          await client.query(`SELECT row_to_json(t) AS row FROM ${table(name)} t`)
        ).rows.map((entry) => entry.row);
        assert.equal(
          digest(rows),
          saved.hashes[name],
          `Nonempty target ${name} differs; preserved it for review.`,
        );
      }
    } else {
      for (const name of saved.order) {
        if (saved.rows[name].length)
          await client.query(
            `INSERT INTO ${table(name)} SELECT * FROM jsonb_populate_recordset(NULL::${table(name)}, $1::jsonb)`,
            [JSON.stringify(saved.rows[name])],
          );
      }
    }
    for (const name of models) {
      const rows = (
        await client.query(`SELECT row_to_json(t) AS row FROM ${table(name)} t`)
      ).rows.map((entry) => entry.row);
      assert.equal(digest(rows), saved.hashes[name], `Data verification failed for ${name}.`);
    }
    const security = await client.query(
      `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='public' AND tablename=ANY($1::text[])`,
      [models],
    );
    assert.equal(security.rows.length, models.length);
    assert(
      security.rows.every((row) => row.rowsecurity),
      'Every application table must enable RLS.',
    );
    const grants = await client.query(
      `SELECT t.tablename, r.rolname FROM pg_tables t CROSS JOIN pg_roles r
      WHERE t.schemaname='public' AND t.tablename=ANY($1::text[]) AND r.rolname IN ('anon','authenticated')
      AND has_table_privilege(r.rolname, format('%I.%I',t.schemaname,t.tablename), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')`,
      [models],
    );
    assert.equal(
      grants.rows.length,
      0,
      'Browser API roles must not receive restaurant table privileges.',
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}
async function main() {
  await mkdir('dist/migration', { recursive: true });
  const response = await fetch(
    'https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt',
    { signal: AbortSignal.timeout(20000) },
  );
  assert(response.ok, 'Could not download the Supabase database CA.');
  const pem = await response.text();
  const certificate = new X509Certificate(pem);
  assert.equal(
    certificate.fingerprint256,
    '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA',
  );
  assert(
    certificate.ca &&
      certificate.verify(certificate.publicKey) &&
      new Date(certificate.validTo) > new Date(),
  );
  await mkdir('server/certs', { recursive: true });
  await writeFile('server/certs/supabase-ca.crt', pem);
  await writeFile('dist/migration/supabase-ca.crt', pem);
  console.log('Supabase public CA verified; certificate and hostname verification remain enabled.');
  const manifest = { completedAt: '', environments: {} };
  for (const target of ['production', 'preview']) {
    const sourceUrl = process.env[`DF_MIGRATION_SOURCE_${target.toUpperCase()}`];
    const targetUrl = process.env[`DF_MIGRATION_TARGET_${target.toUpperCase()}`];
    assert(sourceUrl && targetUrl, `Missing ${target} migration connections.`);
    const destination = new URL(targetUrl);
    assert(
      destination.hostname.endsWith('.pooler.supabase.com') && destination.port === '5432',
      'Use the Supabase session pooler for migrations.',
    );
    assert.notEqual(sourceUrl, targetUrl);
    const saved = await snapshot(sourceUrl);
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', backupKey, iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(saved), 'utf8'),
      cipher.final(),
    ]);
    await writeFile(
      `dist/migration/${target}.backup.enc`,
      Buffer.concat([Buffer.from('DFDB1'), iv, cipher.getAuthTag(), ciphertext]),
    );
    await migrateSchema(targetUrl);
    await restore(targetUrl, saved);
    const counts = Object.fromEntries(models.map((name) => [name, saved.rows[name].length]));
    manifest.environments[target] = {
      capturedAt: saved.capturedAt,
      counts,
      hashes: saved.hashes,
      verified: true,
    };
    console.log(
      `${target}: ${models.length} tables copied and checksummed; ${counts.Product} products, ${counts.User} staff, ${counts.Order} orders; browser roles denied.`,
    );
  }
  manifest.completedAt = new Date().toISOString();
  await writeFile('dist/migration/manifest.json', JSON.stringify(manifest, null, 2));
  await writeFile(
    'dist/migration/index.html',
    '<!doctype html><html lang="en"><title>Database migration complete</title><body>Database migration complete. Use the application deployment.</body></html>',
  );
  console.log('DF_MIGRATION_COMPLETE');
}
main().catch((error) => {
  console.error(redact(error.message));
  process.exitCode = 1;
});
