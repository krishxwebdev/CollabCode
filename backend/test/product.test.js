import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import * as sync from 'y-protocols/sync';
import { openDatabase } from '../src/database.js';
import { createProduct } from '../src/product.js';

const origin = 'http://localhost:3061';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function eventually(fn, description = 'condition', timeout = 10000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { if (await fn()) return; await delay(25); }
  assert.fail(`Timed out waiting for ${description}`);
}

class Peer {
  constructor(base, room, cookie, role = 'editor') {
    this.doc = new Y.Doc(); this.room = room; this.cookie = cookie; this.role = role;
    this.base = base; this.messages = []; this.sequence = 0; this.synced = false; this.closed = false;
    this.doc.on('update', (update, source) => {
      if (source !== this && this.ws?.readyState === WebSocket.OPEN) {
        this.packet((e) => sync.writeUpdate(e, update)); this.checkpoint();
      }
    });
  }
  packet(write) {
    const encoder = encoding.createEncoder(); encoding.writeVarUint(encoder, 0); write(encoder);
    this.ws.send(encoding.toUint8Array(encoder));
  }
  checkpoint() { this.ws.send(JSON.stringify({ type: 'checkpoint', sequence: ++this.sequence })); }
  async connect() {
    this.closed = false; this.synced = false;
    this.ws = new WebSocket(`${this.base.replace('http', 'ws')}/collaboration/${this.room.id}/${this.room.documentId}`, {
      origin, headers: { Cookie: this.cookie },
    });
    this.ws.on('message', (raw, binary) => {
      if (!binary) { const m = JSON.parse(raw.toString()); this.messages.push(m); if (m.type === 'ready') this.role = m.role; return; }
      const decoder = decoding.createDecoder(new Uint8Array(raw));
      if (decoding.readVarUint(decoder) !== 0) return;
      const encoder = encoding.createEncoder(); encoding.writeVarUint(encoder, 0);
      const subtype = sync.readSyncMessage(decoder, encoder, this.doc, this);
      if (encoding.length(encoder) > 1 && this.role !== 'viewer') { this.ws.send(encoding.toUint8Array(encoder)); this.checkpoint(); }
      if (subtype === sync.messageYjsSyncStep2) { this.synced = true; this.checkpoint(); }
    });
    this.ws.on('close', () => { this.closed = true; }); this.ws.on('error', () => {});
    await once(this.ws, 'open'); this.packet((e) => sync.writeSyncStep1(e, this.doc));
    await eventually(() => this.synced, 'initial sync'); return this;
  }
  text() { return this.doc.getText('content'); }
  async disconnect() { if (this.ws.readyState === WebSocket.CLOSED) return; this.ws.close(); await eventually(() => this.closed, 'disconnect'); }
  destroy() { this.ws?.terminate(); this.doc.destroy(); }
}

test('private rooms and collaboration integration', { timeout: 180000 }, async (t) => {
  const db = await openDatabase({ dataDir: 'memory://' });
  let failWrites = false;
  const instrumented = { ...db, transaction: (fn) => db.transaction((tx) => fn({
    query: (sql, params) => { if (failWrites && sql.startsWith('UPDATE documents')) throw new Error('Simulated persistence failure'); return tx.query(sql, params); },
  })) };
  const product = createProduct(instrumented, { origin, secret: 'integration-tests-secret-at-least-32-characters', serveFrontend: false });
  product.server.listen(0, '127.0.0.1'); await once(product.server, 'listening');
  const base = `http://127.0.0.1:${product.server.address().port}`;
  const peers = [];
  t.after(async () => { peers.forEach((peer) => peer.destroy()); await product.live.close(); await new Promise((r) => product.server.close(r)); await db.close(); });
  async function request(path, cookie, method = 'GET', body) {
    const response = await fetch(`${base}/api${path}`, { method, headers: { Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    const result = response.status === 204 ? null : await response.json();
    return { response, result, data: result?.data };
  }
  async function signup(name) {
    const { response, result } = await request('/auth/sign-up/email', null, 'POST', { name, email: `${name.toLowerCase()}@example.com`, password: 'Test-password-123' });
    assert.equal(response.status, 200, JSON.stringify(result));
    return { id: result.user.id, cookie: response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
  }
  const owner = await signup('Owner'), editor = await signup('Editor'), viewer = await signup('Viewer'), stranger = await signup('Stranger');
  const { data: room } = await request('/rooms', owner.cookie, 'POST', { name: '  Pair practice  ' });
  const { data: second } = await request('/rooms', stranger.cookie, 'POST', { name: 'Other room' });
  const peer = async (user, role = 'editor') => { const p = new Peer(base, room, user.cookie, role); peers.push(p); return p.connect(); };

  await t.test('sign-in, private room creation, validation, and ownership', async () => {
    assert.equal(room.name, 'Pair practice'); assert.equal(room.role, 'owner'); assert.equal(room.filename, 'main.js');
    assert.equal((await request('/rooms')).response.status, 401);
    assert.equal((await request(`/rooms/${room.id}`, stranger.cookie)).response.status, 404);
    assert.equal((await request(`/rooms/${second.id}`, owner.cookie)).response.status, 404);
    assert.equal((await request('/rooms', owner.cookie, 'POST', { name: ' ' })).response.status, 400);
    assert.equal((await request('/rooms', owner.cookie)).data.length, 1);
    const login = await request('/auth/sign-in/email', null, 'POST', { email: 'owner@example.com', password: 'Test-password-123' });
    assert.equal(login.response.status, 200);
    assert.equal((await request('/me', owner.cookie)).data.id, owner.id);
  });
  const editorInvite = (await request(`/rooms/${room.id}/invitations`, owner.cookie, 'POST', { role: 'editor' })).data;
  const viewerInvite = (await request(`/rooms/${room.id}/invitations`, owner.cookie, 'POST', { role: 'viewer' })).data;
  await t.test('invitation acceptance is explicit, idempotent, and preserves existing roles', async () => {
    assert.equal((await request('/invitations/preview', editor.cookie, 'POST', { token: editorInvite.token })).data.name, room.name);
    assert.equal((await request('/invitations/accept', editor.cookie, 'POST', { token: editorInvite.token })).data.role, 'editor');
    await request('/invitations/accept', editor.cookie, 'POST', { token: viewerInvite.token });
    await request('/invitations/accept', viewer.cookie, 'POST', { token: viewerInvite.token });
    assert.equal((await request(`/rooms/${room.id}`, editor.cookie)).data.role, 'editor');
    assert.equal((await request(`/rooms/${room.id}/members`, owner.cookie)).data.length, 3);
    assert.equal((await request(`/rooms/${room.id}`, editor.cookie, 'PATCH', { name: 'No' })).response.status, 403);
    assert.equal((await request(`/rooms/${room.id}/invitations`, editor.cookie, 'POST', { role: 'editor' })).response.status, 403);
    assert.equal((await request(`/rooms/${room.id}`, viewer.cookie, 'DELETE')).response.status, 403);
    assert.equal((await request(`/rooms/${room.id}/members/${owner.id}`, owner.cookie, 'PATCH', { role: 'viewer' })).response.status, 400);
  });
  await t.test('expired, revoked, and invalid invitation tokens are rejected', async () => {
    assert.equal((await request('/invitations/accept', stranger.cookie, 'POST', { token: 'invalid' })).response.status, 400);
    await request(`/rooms/${room.id}/invitations/${editorInvite.id}`, owner.cookie, 'DELETE');
    assert.equal((await request('/invitations/accept', stranger.cookie, 'POST', { token: editorInvite.token })).response.status, 400);
    await db.query('UPDATE invitations SET expires_at = now() - interval \'1 day\' WHERE id = $1', [viewerInvite.id]);
    assert.equal((await request('/invitations/accept', stranger.cookie, 'POST', { token: viewerInvite.token })).response.status, 400);
  });
  await t.test('unauthorized WebSocket subscriptions, mismatched documents, and bad origins are denied', async () => {
    for (const [cookie, documentId, requestOrigin] of [[stranger.cookie, room.documentId, origin], [owner.cookie, second.documentId, origin], [owner.cookie, room.documentId, 'https://evil.example']]) {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(`${base.replace('http', 'ws')}/collaboration/${room.id}/${documentId}`, { origin: requestOrigin, headers: { Cookie: cookie } });
        ws.on('unexpected-response', (req, res) => { assert.equal(res.statusCode, 403); res.resume(); ws.terminate(); resolve(); });
        ws.on('open', () => { ws.terminate(); reject(new Error('Unauthorized connection accepted')); }); ws.on('error', () => {});
      });
    }
  });
  const a = await peer(owner, 'owner'), b = await peer(editor), v = await peer(viewer, 'viewer');
  await t.test('five clients converge with measured remote latency and durable saves within two seconds', async () => {
    const fourth = await peer(owner, 'owner'), fifth = await peer(editor);
    const clients = [a, b, v, fourth, fifth], samples = [];
    for (let i = 0; i < 20; i++) {
      const started = performance.now();
      a.text().insert(a.text().length, 'x');
      const expected = a.text().toString();
      await eventually(() => clients.every((p) => p.text().toString() === expected), 'five-client delivery');
      samples.push(performance.now() - started);
      await eventually(() => a.messages.some((m) => m.type === 'saved' && m.sequence === a.sequence), 'durable checkpoint');
      assert.ok(performance.now() - started < 2000, 'Normal saves must finish within two seconds');
    }
    samples.sort((x, y) => x - y);
    t.diagnostic(`Five loopback WebSocket clients, 20 sequential one-character edits; measured p95 delivery ${samples[18].toFixed(1)} ms (25 ms polling resolution).`);
    a.text().delete(0, a.text().length);
    await eventually(() => clients.every((p) => p.text().length === 0), 'reset after latency measurement');
    await fourth.disconnect(); await fifth.disconnect();
  });
  await t.test('concurrent edits converge, duplicates are safe, and new participants receive current state', async () => {
    a.text().insert(0, 'hello'); b.text().insert(0, 'friend');
    await eventually(() => a.text().toString() === b.text().toString() && a.text().length === 11, 'convergence');
    for (let i = 0; i < 5; i++) { a.text().insert(1, 'A'); b.text().delete(0, 1); }
    await eventually(() => a.text().toString() === b.text().toString() && v.text().toString() === a.text().toString(), 'overlapping edits');
    const before = a.text().toString(), update = Y.encodeStateAsUpdate(a.doc);
    a.packet((e) => sync.writeUpdate(e, update)); a.packet((e) => sync.writeUpdate(e, update)); a.checkpoint();
    await eventually(() => a.messages.some((m) => m.type === 'saved' && m.sequence === a.sequence), 'duplicate checkpoint');
    assert.equal(a.text().toString(), before);
    const sameUserTab = await peer(owner, 'owner'); assert.equal(sameUserTab.text().toString(), before);
    await sameUserTab.disconnect();
  });
  await t.test('viewers receive changes but direct writes are rejected', async () => {
    const accepted = a.text().toString(); v.text().insert(0, 'FORBIDDEN');
    await eventually(() => v.closed, 'viewer rejection');
    assert.ok(v.messages.some((m) => m.type === 'write-denied')); assert.equal(a.text().toString(), accepted);
  });
  await t.test('offline edits converge after reconnecting', async () => {
    await b.disconnect(); b.text().insert(0, 'offline'); a.text().insert(0, 'online');
    await b.connect();
    await eventually(() => a.text().toString() === b.text().toString() && a.text().toString().includes('offline'), 'offline merge');
  });
  await t.test('a failed database write stays unsaved and retries durably', async () => {
    failWrites = true; a.messages = []; a.text().insert(0, 'retry');
    await eventually(() => a.messages.some((m) => m.type === 'save-failed'), 'failed save');
    assert.ok(!a.messages.some((m) => m.type === 'saved' && m.sequence === a.sequence));
    failWrites = false;
    await eventually(() => a.messages.some((m) => m.type === 'saved' && m.sequence === a.sequence), 'retry confirmation');
    const stored = await db.query('SELECT state FROM documents WHERE room_id = $1', [room.id]);
    const restored = new Y.Doc(); Y.applyUpdate(restored, stored.rows[0].state);
    assert.equal(restored.getText('content').toString(), a.text().toString()); restored.destroy();
  });
  await t.test('editor role reductions disconnect live clients and stop subsequent writes', async () => {
    await request(`/rooms/${room.id}/members/${editor.id}`, owner.cookie, 'PATCH', { role: 'viewer' });
    await eventually(() => b.closed, 'role reduction'); assert.ok(b.messages.some((m) => m.type === 'role-changed'));
    const downgraded = await peer(editor, 'viewer'); downgraded.text().insert(0, 'NO');
    await eventually(() => downgraded.closed, 'downgraded write rejection');
  });
  await t.test('offline revoked users cannot reconnect and send queued edits', async () => {
    b.text().insert(0, 'lost-access');
    await request(`/rooms/${room.id}/members/${editor.id}`, owner.cookie, 'DELETE');
    assert.equal((await request(`/rooms/${room.id}`, editor.cookie)).response.status, 404);
    await assert.rejects(() => b.connect());
    assert.ok(!a.text().toString().includes('lost-access'));
  });
  await t.test('oversized merged documents are rejected', async () => {
    const oversized = await peer(owner, 'owner'); oversized.text().insert(0, 'x'.repeat(102401));
    await eventually(() => oversized.closed, 'size rejection');
    assert.ok(oversized.messages.some((m) => m.type === 'document-too-large'));
    assert.ok(a.text().length < 102400);
  });
  await t.test('signing out invalidates REST access and active collaboration connections', async () => {
    const viewerPeer = await peer(viewer, 'viewer');
    await request('/auth/sign-out', viewer.cookie, 'POST', {});
    assert.equal((await request('/me', viewer.cookie)).response.status, 401);
    await eventually(() => viewerPeer.closed, 'sign-out disconnect');
  });
  await t.test('deleting a room disconnects participants and cascades related data', async () => {
    assert.equal((await request(`/rooms/${room.id}`, owner.cookie, 'DELETE')).response.status, 204);
    await eventually(() => a.closed, 'room deletion'); assert.ok(a.messages.some((m) => m.type === 'room-deleted'));
    for (const table of ['memberships', 'documents', 'invitations']) {
      assert.equal((await db.query(`SELECT count(*)::int AS total FROM ${table} WHERE room_id = $1`, [room.id])).rows[0].total, 0);
    }
  });
});

test('disk-backed PostgreSQL restores acknowledged snapshots after reopening', { timeout: 120000 }, async () => {
  const folder = await mkdtemp(resolve('.test-data-'));
  let db;
  try {
    db = await openDatabase({ dataDir: folder });
    await db.query('INSERT INTO "user"(id,name,email,"createdAt","updatedAt") VALUES ($1,$2,$3,now(),now())', ['persist-user', 'Student', 'persist@example.com']);
    const doc = new Y.Doc(); doc.getText('content').insert(0, 'saved after restart');
    await db.transaction(async (tx) => {
      await tx.query('INSERT INTO rooms(id,name,owner_id) VALUES ($1,$2,$3)', ['persist-room', 'Persistent', 'persist-user']);
      await tx.query('INSERT INTO documents(id,room_id,state,revision) VALUES ($1,$2,$3,1)', ['persist-doc', 'persist-room', Buffer.from(Y.encodeStateAsUpdate(doc))]);
    });
    doc.destroy(); await db.close(); db = await openDatabase({ dataDir: folder });
    const stored = (await db.query('SELECT state, revision FROM documents WHERE id = $1', ['persist-doc'])).rows[0];
    const restored = new Y.Doc(); Y.applyUpdate(restored, stored.state);
    assert.equal(restored.getText('content').toString(), 'saved after restart'); assert.equal(stored.revision, 1); restored.destroy();
  } finally {
    if (db) await db.close();
    assert.equal(dirname(resolve(folder)), resolve(process.cwd()), 'Temporary deletion must stay inside the workspace');
    assert.ok(folder.startsWith(resolve('.test-data-')));
    await rm(folder, { recursive: true, force: true });
  }
});
