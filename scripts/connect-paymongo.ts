import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { PayMongoClient } from '../server/src/paymongo.js';
const args = process.argv.slice(2);
const events = ['checkout_session.payment.paid', 'payment.refund.updated', 'payment.refunded'];
const webhook = z.object({
  id: z.string(),
  attributes: z.object({
    url: z.string(),
    livemode: z.boolean(),
    status: z.string(),
    secret_key: z.string().optional(),
    events: z.array(z.string()),
  }),
});
async function main() {
  if (args.includes('--help')) {
    console.log(
      'Check credentials: npm run payments:connect -- --check --mode test\nRegister webhook: npm run payments:connect -- --register --mode test --origin https://YOUR-PUBLIC-TEST-DEPLOYMENT\nReads PAYMONGO_SECRET_KEY from local .env; saves webhook ID/signing key to the ignored .env. Use --mode live only for an approved live merchant connection.',
    );
    return;
  }
  const modeValue = args.includes('--mode') ? args[args.indexOf('--mode') + 1] : 'test';
  const mode = z.enum(['test', 'live']).parse(modeValue);
  const key = process.env.PAYMONGO_SECRET_KEY ?? '';
  if (!key)
    throw new Error(
      'Add your PayMongo TEST secret key to PAYMONGO_SECRET_KEY in the local .env file first. Never put the key in chat or a command argument.',
    );
  const client = new PayMongoClient(key, mode === 'live' ? 'paymongo_live' : 'paymongo_test');
  const response = z
    .object({ data: z.array(webhook), has_more: z.boolean().optional() })
    .parse(await client.request('/v1/webhooks'));
  if (!args.includes('--register')) {
    console.log(
      JSON.stringify({
        connected: true,
        mode,
        registeredWebhookCount: response.data.filter(
          (item) => item.attributes.livemode === (mode === 'live'),
        ).length,
        secretValuesPrinted: false,
      }),
    );
    return;
  }
  const rawOrigin = args[args.indexOf('--origin') + 1];
  if (!args.includes('--origin') || !rawOrigin)
    throw new Error('Pass the public HTTPS deployment origin using --origin.');
  const origin = new URL(rawOrigin);
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)
  )
    throw new Error(
      'Webhook origin must be a public HTTPS origin without credentials, a path, query or fragment.',
    );
  const url = origin.origin + '/api/payments/paymongo/webhook';
  if (response.has_more)
    throw new Error(
      'This merchant has more webhook pages. Review existing endpoints before automatic registration to avoid duplicates.',
    );
  const matching = response.data.filter(
    (item) => item.attributes.url === url && item.attributes.livemode === (mode === 'live'),
  );
  if (matching.length > 1)
    throw new Error(
      'More than one webhook already uses this URL. Review duplicates in PayMongo before continuing.',
    );
  let endpoint = matching[0];
  if (!endpoint)
    endpoint = z
      .object({ data: webhook })
      .parse(await client.request('/v1/webhooks', 'POST', { url, events })).data;
  else if (events.some((event) => !endpoint.attributes.events.includes(event)))
    endpoint = z.object({ data: webhook }).parse(
      await client.request('/v1/webhooks/' + encodeURIComponent(endpoint.id), 'PUT', {
        url,
        events,
      }),
    ).data;
  if (endpoint.attributes.status !== 'enabled')
    throw new Error(
      'The webhook is disabled in PayMongo. Enable this endpoint in the merchant dashboard, then run the connection again.',
    );
  let signingKey = endpoint.attributes.secret_key;
  if (!signingKey && process.env.PAYMONGO_WEBHOOK_ID === endpoint.id)
    signingKey = process.env.PAYMONGO_WEBHOOK_SECRET;
  if (!signingKey)
    throw new Error(
      'Copy this existing endpoint signing secret from the merchant dashboard into PAYMONGO_WEBHOOK_SECRET and its ID into PAYMONGO_WEBHOOK_ID in .env. No duplicate endpoint was created.',
    );
  let env = await readFile('.env', 'utf8');
  for (const [name, value] of Object.entries({
    PAYMONGO_WEBHOOK_SECRET: signingKey,
    PAYMONGO_WEBHOOK_ID: endpoint.id,
  })) {
    const line = name + '=' + JSON.stringify(value);
    const pattern = new RegExp('^' + name + '=.*$', 'm');
    env = pattern.test(env) ? env.replace(pattern, () => line) : env.trimEnd() + '\n' + line + '\n';
  }
  await writeFile('.env', env);
  console.log(
    JSON.stringify({
      connected: true,
      mode,
      webhookUrl: url,
      events,
      signingKeySavedToIgnoredEnv: true,
      paymentModeChanged: false,
    }),
  );
}
main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'The PayMongo connection could not be completed.',
  );
  process.exitCode = 1;
});
