import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as schema from './auth-schema.js';

export async function localSecret() {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  if (process.env.NODE_ENV === 'production') throw new Error('Set BETTER_AUTH_SECRET in production.');
  const folder = resolve(process.env.DATA_DIR ?? './data/postgres', '..');
  await mkdir(folder, { recursive: true });
  const file = resolve(folder, 'auth-secret');
  try { return await readFile(file, 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const secret = randomBytes(48).toString('hex');
    await writeFile(file, secret, { flag: 'wx', mode: 0o600 });
    return secret;
  }
}

export function createAuth(db, { origin, secret }) {
  return betterAuth({
    appName: 'CollabCode', baseURL: origin, secret,
    database: drizzleAdapter(db.orm, { provider: 'pg', schema, transaction: true }),
    trustedOrigins: [origin],
    emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
    user: { changeEmail: { enabled: false } },
    session: { expiresIn: 60 * 60 * 24 * 7, cookieCache: { enabled: false } },
    rateLimit: { enabled: true, window: 60, max: 30,
      customRules: { '/sign-up/email': { window: 60, max: 10 }, '/sign-in/email': { window: 60, max: 10 } } },
    advanced: { useSecureCookies: origin.startsWith('https:'), ipAddress: { ipAddressHeaders: ['x-real-ip'] } },
  });
}
