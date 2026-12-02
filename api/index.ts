import { createServer } from 'node:http';
import { createApp } from '../server/src/app.js';
import { attachSockets } from '../server/src/realtime.js';

// Vercel owns the listener and instance lifecycle; local startup stays in server/src/index.ts.
const server = createServer(createApp());
attachSockets(server);
export default server;
