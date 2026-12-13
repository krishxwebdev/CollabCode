import 'dotenv/config';
import { openDatabase } from './database.js';
import { localSecret } from './auth.js';
import { createProduct } from './product.js';

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const origin = process.env.APP_ORIGIN ?? `http://localhost:${port}`;
if (process.env.NODE_ENV === 'production' && !origin.startsWith('https://')) throw new Error('Production APP_ORIGIN must use HTTPS.');
const db = await openDatabase();
const { server, live } = createProduct(db, { origin, secret: await localSecret() });
server.listen(port, process.env.HOST ?? '127.0.0.1', () => {
  console.log(`CollabCode: ${origin}`);
  console.log(`Database: ${db.engine}`);
});

server.on('error', (error) => {
  console.error(`Could not start backend: ${error.code ?? error.name}`);
  process.exitCode = 1;
  db.close().catch(() => {});
});

async function shutdown() {
  server.close(); await live.close(); await db.close(); process.exit(0);
}
process.once('SIGINT', shutdown); process.once('SIGTERM', shutdown);
