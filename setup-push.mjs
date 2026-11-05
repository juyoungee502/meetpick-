// Local setup only: secret values remain in ignored files.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import webpush from 'web-push';
if (existsSync('.env.push')) process.loadEnvFile('.env.push');
const keys = process.env.MEETPICK_VAPID_PUBLIC_KEY && process.env.MEETPICK_VAPID_PRIVATE_KEY
  ? { publicKey: process.env.MEETPICK_VAPID_PUBLIC_KEY, privateKey: process.env.MEETPICK_VAPID_PRIVATE_KEY }
  : webpush.generateVAPIDKeys();
const secret = process.env.MEETPICK_PUSH_SECRET || randomBytes(32).toString('hex');
const sql = await readFile('supabase/host-push.sql', 'utf8');
await writeFile('supabase/.host-push-private.sql', sql.replaceAll('__MEETPICK_PUSH_SECRET__', secret));
await writeFile('.env.push', `MEETPICK_PUSH_SECRET=${secret}\nMEETPICK_VAPID_PRIVATE_KEY=${keys.privateKey}\nMEETPICK_VAPID_PUBLIC_KEY=${keys.publicKey}\n`);
await writeFile('dist/push-config.js', `globalThis.MEETPICK_VAPID_PUBLIC_KEY = ${JSON.stringify(keys.publicKey)};\n`);
console.log('Push configuration prepared in ignored local files.');
