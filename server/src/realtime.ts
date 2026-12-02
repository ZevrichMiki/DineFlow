import { Server } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { trustedOrigins } from './config.js';
import { resolveActor } from './auth.js';
let io: Server | undefined;
export function attachSockets(server: HttpServer) {
  io = new Server(server, {
    cors: { origin: [...trustedOrigins], credentials: true },
    allowRequest: (req, done) =>
      done(null, !req.headers.origin || trustedOrigins.has(req.headers.origin)),
  });
  io.on('connection', async (socket) => {
    const cookies = Object.fromEntries(
      (socket.handshake.headers.cookie ?? '')
        .split(';')
        .filter((x) => x.includes('='))
        .map((x) => {
          const i = x.indexOf('=');
          return [x.slice(0, i).trim(), decodeURIComponent(x.slice(i + 1))];
        }),
    );
    const actor = await resolveActor(cookies.df_access);
    await socket.join('public');
    if (actor) {
      await socket.join(actor.roleId === 'KITCHEN' ? 'kitchen' : 'staff');
      socket.data.actor = actor;
    }
    socket.emit('sync', { connected: true });
    const timer = setInterval(async () => {
      if (actor && !(await resolveActor(cookies.df_access))) socket.disconnect(true);
    }, 30000);
    socket.on('disconnect', () => clearInterval(timer));
  });
  return io;
}
export function publish(kind = 'orders:updated') {
  io?.to('staff').to('kitchen').emit(kind, { resync: true });
  io?.to('public').emit('queue:updated', { resync: true });
  if (kind === 'menu:updated' || kind === 'inventory:updated')
    io?.to('public').emit('menu:updated', { resync: true });
}
