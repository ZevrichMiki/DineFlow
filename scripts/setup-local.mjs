import {randomBytes} from 'node:crypto';
import {existsSync,writeFileSync} from 'node:fs';
if(!existsSync('.env')){
 writeFileSync('.env',`NODE_ENV=development\nPORT=4000\nDATABASE_URL=postgresql://dineflow:local-development-only@127.0.0.1:54329/dineflow?schema=public\nJWT_SECRET=${randomBytes(48).toString('hex')}\nPAYMENT_WEBHOOK_SECRET=${randomBytes(48).toString('hex')}\nAPP_ORIGIN=http://127.0.0.1:5173\nBUSINESS_TIMEZONE=Asia/Manila\nPAYMENT_MODE=sandbox\nSEED_PASSWORD=DineFlow2026!\nSEED_DEMO_DATA=true\n`);
 console.log('Created local .env with independently generated secrets.');
} else console.log('Preserved existing .env.');
