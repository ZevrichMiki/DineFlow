import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseConnectionString, isSupabaseDatabaseHost } from '../server/src/database-config.js';

test('Supabase database selection accepts its direct and pooler hosts', () => {
  assert(isSupabaseDatabaseHost('aws-0-ap-southeast-1.pooler.supabase.com'));
  assert(isSupabaseDatabaseHost('db.exampleprojectref.supabase.co'));
});

test('Supabase database selection rejects other providers and hostname suffix spoofing', () => {
  for (const hostname of [
    'localhost',
    'postgres.example.com',
    'aws-0-ap-southeast-1.pooler.supabase.com.attacker.invalid',
    'supabase.com',
  ]) {
    assert(!isSupabaseDatabaseHost(hostname));
  }
});

test('Supabase connections enforce verified TLS while local PostgreSQL keeps its configured transport', () => {
  const hosted = new URL(
    databaseConnectionString(
      'postgres://postgres.example:p%40ss@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=disable&pgbouncer=true',
    ),
  );
  assert.equal(hosted.searchParams.get('sslmode'), 'verify-full');
  assert.equal(hosted.searchParams.get('sslrootcert'), 'server/certs/supabase-ca.crt');
  assert.equal(hosted.searchParams.get('pgbouncer'), 'true');
  assert.equal(hosted.password, 'p%40ss');
  const local = 'postgresql://example:example@127.0.0.1:54329/example?schema=public';
  assert.equal(databaseConnectionString(local), local);
});
