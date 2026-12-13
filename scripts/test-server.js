import { mkdir, mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
await mkdir('.test-data', { recursive: true });
process.env.DATA_DIR = await mkdtemp(resolve('.test-data', 'browser-'));
process.env.PORT = '3071'; process.env.APP_ORIGIN = 'http://localhost:3071';
process.env.BETTER_AUTH_SECRET = 'browser-test-only-secret-at-least-32-characters';
await import('../backend/src/server.js');
