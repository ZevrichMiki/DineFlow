import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isHostedVercel, resolveAppOrigin, resolveTrustedOrigins } from '../server/src/platform.js';

test('Local and Vercel development retain their explicitly configured origin', () => {
  assert.equal(resolveAppOrigin({ APP_ORIGIN: 'http://127.0.0.1:5173' }), 'http://127.0.0.1:5173');
  assert.equal(isHostedVercel({ VERCEL: '1', VERCEL_ENV: 'development' }), false);
});
test('Preview authentication uses the actual deployment host and trusted branch alias', () => {
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    VERCEL_URL: 'dineflow-abc.vercel.app',
    VERCEL_BRANCH_URL: 'dineflow-git-main.vercel.app',
    APP_ORIGIN: 'https://dineflow.vercel.app',
  };
  const origin = resolveAppOrigin(env)!;
  assert.equal(origin, 'https://dineflow-abc.vercel.app');
  const allowed = resolveTrustedOrigins(env, origin);
  assert(allowed.has('https://dineflow-git-main.vercel.app'));
  assert(!allowed.has('https://attacker.example'));
  assert(!allowed.has('http://127.0.0.1:5173'));
});
test('Deployment host parsing rejects paths and injected URL credentials', () => {
  for (const host of ['attacker.example/path', 'user:password@attacker.example', 'example.com?x=1'])
    assert.throws(() => resolveAppOrigin({ VERCEL: '1', VERCEL_URL: host }));
});

test('The production domain is trusted only on production deployments', () => {
  const env = {
    VERCEL: '1',
    VERCEL_ENV: 'production',
    VERCEL_URL: 'dineflow-abc.vercel.app',
    VERCEL_PROJECT_PRODUCTION_URL: 'dineflow-kiosk-six.vercel.app',
  };
  const origin = resolveAppOrigin(env)!;
  assert(resolveTrustedOrigins(env, origin).has('https://dineflow-kiosk-six.vercel.app'));
  assert(
    !resolveTrustedOrigins({ ...env, VERCEL_ENV: 'preview' }, origin).has(
      'https://dineflow-kiosk-six.vercel.app',
    ),
  );
});
