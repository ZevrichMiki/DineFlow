import 'dotenv/config';
import EmbeddedPostgres from 'embedded-postgres';
import { Client } from 'pg';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
if (process.env.NODE_ENV === 'production')
  throw new Error('Embedded PostgreSQL is for development only.');
const directory = path.resolve('work/postgres');
const probe = new Client({
  host: '127.0.0.1',
  port: 54329,
  database: 'postgres',
  user: 'dineflow',
  password: 'local-development-only',
  connectionTimeoutMillis: 2000,
});
let alreadyRunning = false;
try {
  await probe.connect();
  const result = await probe.query("SELECT current_setting('data_directory') AS directory");
  if (path.resolve(result.rows[0].directory).toLowerCase() !== directory.toLowerCase())
    throw new Error(
      'Port 54329 belongs to another PostgreSQL cluster. Configure another port or stop that instance before starting this project.',
    );
  alreadyRunning = true;
} catch (error) {
  if (!['ECONNREFUSED', 'ETIMEDOUT'].includes(error.code)) throw error;
} finally {
  await probe.end();
}
if (alreadyRunning) {
  console.log(
    'The project PostgreSQL cluster is already running at 127.0.0.1:54329. Continue with migration, seed, or npm run dev.',
  );
  process.exit(0);
}
mkdirSync(directory, { recursive: true });
const startupLog = [];
const pg = new EmbeddedPostgres({
  databaseDir: directory,
  user: 'dineflow',
  password: 'local-development-only',
  port: 54329,
  persistent: true,
  authMethod: 'scram-sha-256',
  postgresFlags: ['-h', '127.0.0.1'],
  onLog: (message) => {
    startupLog.push(String(message));
    if (startupLog.length > 20) startupLog.shift();
  },
  onError: (message) => console.error(String(message)),
});
try {
  if (!existsSync(path.join(directory, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
} catch (error) {
  throw new Error(
    `PostgreSQL could not start: ${error?.message ?? error ?? 'native process exited'}.\n${startupLog.join('')}`,
  );
}
const client = pg.getPgClient();
await client.connect();
if (!(await client.query("SELECT 1 FROM pg_database WHERE datname='dineflow'")).rowCount)
  await pg.createDatabase('dineflow');
await client.end();
console.log(
  'PostgreSQL ready at 127.0.0.1:54329. Data persists in work/postgres. Ctrl+C stops it.',
);
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await pg.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 60000);
