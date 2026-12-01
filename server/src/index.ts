import { createServer } from 'node:http';
import { createApp } from './app.js';
import { attachSockets } from './realtime.js';
import { config } from './config.js';
import { db } from './db.js';
import { expireOrders } from './orders.js';
const app = createApp();
const server = createServer(app);
const io = attachSockets(server);
await db.$connect();
await expireOrders();
server.listen(config.PORT, '127.0.0.1', () =>
  console.log(
    `DineFlow API http://127.0.0.1:${config.PORT} · electronic payments: ${config.PAYMENT_MODE}`,
  ),
);
const timer = setInterval(() => {
  expireOrders().catch((e) => console.error('Reservation expiry failed', e));
}, 15000);
async function shutdown() {
  clearInterval(timer);
  io.close();
  server.close();
  await db.$disconnect();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
