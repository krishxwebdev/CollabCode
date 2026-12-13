import { WebSocketServer, WebSocket } from 'ws';
import * as Y from 'yjs';
import * as sync from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { fromNodeHeaders } from 'better-auth/node';
import { roomAccess } from './rooms.js';

const COLORS = ['#9c8cff', '#62c9b1', '#f3ad66', '#ef87b6', '#75b4ef'];
const colorFor = (id) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];
const packet = (kind, write) => {
  const encoder = encoding.createEncoder(); encoding.writeVarUint(encoder, kind); write(encoder);
  return encoding.toUint8Array(encoder);
};
const json = (ws, value) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(value)); };
const send = (ws, value) => {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.sessionExpiresAt && Date.now() >= ws.sessionExpiresAt) {
    json(ws, { type: 'session-expired' }); ws.close(4003, 'session-expired'); return;
  }
  if (ws.bufferedAmount > 2 * 1024 * 1024) return ws.close(1013, 'Slow connection');
  ws.send(value);
};

// One process owns every live document. Room queues serialize edits and permission changes.
export function createCollaboration(db, auth, origin) {
  const rooms = new Map(), queues = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
  let stopped = false;
  function exclusive(id, fn) {
    const previous = queues.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(fn);
    queues.set(id, next);
    next.finally(() => { if (queues.get(id) === next) queues.delete(id); }).catch(() => {});
    return next;
  }
  const broadcast = (room, data, except) => room.clients.forEach((ws) => { if (ws !== except) send(ws, data); });
  const notify = (id, value) => rooms.get(id)?.clients.forEach((ws) => json(ws, value));
  function kick(ws, reason) { json(ws, { type: reason }); ws.close(4003, reason); }
  async function identity(ws) {
    const current = await auth.api.getSession({ headers: fromNodeHeaders(ws.requestHeaders), query: { disableCookieCache: true } });
    if (!current || current.user.id !== ws.user.id) throw new Error('session-expired');
    ws.sessionExpiresAt = new Date(current.session.expiresAt).getTime();
    return current;
  }
  async function authorize(ws) {
    await identity(ws);
    return roomAccess(db, ws.roomId, ws.user.id);
  }
  async function load(id) {
    if (rooms.has(id)) return rooms.get(id);
    const { rows } = await db.query('SELECT id, state, revision FROM documents WHERE room_id = $1', [id]);
    if (!rows[0]) throw new Error('room-deleted');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(rows[0].state));
    const awareness = new awarenessProtocol.Awareness(doc); awareness.setLocalState(null);
    const room = { id, documentId: rows[0].id, doc, awareness, revision: rows[0].revision, savedRevision: rows[0].revision,
      dirty: false, clients: new Set(), retry: null };
    doc.on('update', (update, source) => {
      room.revision++; room.dirty = true;
      notify(id, { type: 'saving' });
      broadcast(room, packet(0, (e) => sync.writeUpdate(e, update)), source);
    });
    awareness.on('update', ({ added, updated, removed }) => {
      const changed = [...added, ...updated, ...removed];
      broadcast(room, packet(1, (e) => encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(awareness, changed))));
    });
    rooms.set(id, room);
    return room;
  }
  async function persist(room) {
    if (!room.dirty) return true;
    try {
      const state = Buffer.from(Y.encodeStateAsUpdate(room.doc));
      const result = await db.transaction(async (tx) => {
        const result = await tx.query('UPDATE documents SET state = $2, revision = $3, updated_at = now() WHERE room_id = $1 RETURNING updated_at', [room.id, state, room.revision]);
        await tx.query('UPDATE rooms SET updated_at = now() WHERE id = $1', [room.id]);
        return result;
      });
      if (!result.rows.length) return false;
      room.savedRevision = room.revision; room.dirty = false;
      notify(room.id, { type: 'persisted', revision: room.savedRevision, updatedAt: result.rows[0].updated_at });
      for (const ws of room.clients) {
        if (ws.checkpoint !== undefined) json(ws, { type: 'saved', sequence: ws.checkpoint, revision: room.savedRevision });
      }
      return true;
    } catch {
      console.error('Document persistence failed; retry scheduled.');
      notify(room.id, { type: 'save-failed' });
      if (!room.retry && !stopped) room.retry = setTimeout(() => {
        room.retry = null;
        exclusive(room.id, () => rooms.has(room.id) && persist(room)).catch(() => {});
      }, 1000);
      return false;
    }
  }
  function checkedUpdate(room, update) {
    // Test the merged state, since an individual update's byte length is not the text size.
    const candidate = new Y.Doc();
    try {
      Y.applyUpdate(candidate, Y.encodeStateAsUpdate(room.doc)); Y.applyUpdate(candidate, update);
      if (Buffer.byteLength(candidate.getText('content').toString(), 'utf8') > 100 * 1024) throw new Error('document-too-large');
      if (Object.keys(candidate.toJSON()).some((key) => key !== 'content')) throw new Error('invalid-document');
      if (Y.encodeStateAsUpdate(candidate).byteLength > 2 * 1024 * 1024) throw new Error('document-too-large');
    } finally { candidate.destroy(); }
  }
  function applyPresence(room, ws, payload) {
    if (payload.byteLength > 8192) throw new Error('invalid-presence');
    const decoder = decoding.createDecoder(payload);
    if (decoding.readVarUint(decoder) !== 1) throw new Error('invalid-presence');
    const clientId = decoding.readVarUint(decoder), clock = decoding.readVarUint(decoder);
    const state = JSON.parse(decoding.readVarString(decoder));
    if (ws.clientId !== undefined && ws.clientId !== clientId) throw new Error('invalid-presence');
    if ([...room.clients].some((other) => other !== ws && other.clientId === clientId)) throw new Error('invalid-presence');
    ws.clientId = clientId;
    const cleaned = state === null ? null : {
      user: { id: ws.user.id, name: ws.user.name.slice(0, 80), color: colorFor(ws.user.id) },
      ...(state.selection ? { selection: state.selection } : {}),
    };
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, 1); encoding.writeVarUint(encoder, clientId);
    encoding.writeVarUint(encoder, clock); encoding.writeVarString(encoder, JSON.stringify(cleaned));
    awarenessProtocol.applyAwarenessUpdate(room.awareness, encoding.toUint8Array(encoder), ws);
  }
  async function handle(room, ws, raw, binary) {
    if (ws.readyState !== WebSocket.OPEN || !rooms.has(room.id)) return;
    let access;
    try { access = await authorize(ws); }
    catch { return kick(ws, 'access-revoked'); }
    if (++ws.messageCount > 300 && Date.now() - ws.windowStart < 10000) return kick(ws, 'rate-limited');
    if (Date.now() - ws.windowStart >= 10000) { ws.windowStart = Date.now(); ws.messageCount = 1; }
    if (!binary) {
      const message = JSON.parse(raw.toString());
      if (message.type !== 'checkpoint' || !Number.isSafeInteger(message.sequence) || message.sequence < 0) throw new Error('invalid-message');
      ws.checkpoint = Math.max(ws.checkpoint ?? 0, message.sequence);
      if (await persist(room)) json(ws, { type: 'saved', sequence: ws.checkpoint, revision: room.savedRevision });
      return;
    }
    const decoder = decoding.createDecoder(new Uint8Array(raw));
    const kind = decoding.readVarUint(decoder);
    if (kind === 1) return applyPresence(room, ws, decoding.readVarUint8Array(decoder));
    if (kind !== 0) throw new Error('invalid-message');
    const subtype = decoding.readVarUint(decoder);
    if (subtype === sync.messageYjsSyncStep1) {
      const vector = decoding.readVarUint8Array(decoder);
      send(ws, packet(0, (e) => sync.writeSyncStep2(e, room.doc, vector)));
      if (access.role !== 'viewer') send(ws, packet(0, (e) => sync.writeSyncStep1(e, room.doc)));
      return;
    }
    if (![sync.messageYjsSyncStep2, sync.messageYjsUpdate].includes(subtype)) throw new Error('invalid-message');
    if (access.role === 'viewer') return kick(ws, 'write-denied');
    const update = decoding.readVarUint8Array(decoder);
    checkedUpdate(room, update);
    Y.applyUpdate(room.doc, update, ws);
    await persist(room);
  }
  function attach(server) {
    server.on('upgrade', async (req, socket, head) => {
      const reject = () => { if (!socket.destroyed) socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); };
      try {
        const url = new URL(req.url, origin);
        const match = url.pathname.match(/^\/collaboration\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/);
        if (!match || req.headers.origin !== origin) return reject();
        const current = await auth.api.getSession({ headers: fromNodeHeaders(req.headers), query: { disableCookieCache: true } });
        if (!current) return reject();
        await exclusive(match[1], async () => {
          const access = await roomAccess(db, match[1], current.user.id);
          if (match[2] !== access.documentId) return reject();
          const room = await load(match[1]);
          if (room.clients.size >= 15 || wss.clients.size >= 100) return reject();
          if (socket.destroyed) return;
          wss.handleUpgrade(req, socket, head, (ws) => {
            Object.assign(ws, { user: current.user, roomId: room.id, requestHeaders: req.headers,
              sessionId: current.session.id, sessionExpiresAt: new Date(current.session.expiresAt).getTime(),
              messageCount: 0, windowStart: Date.now(), alive: true, pendingMessages: 0 });
            room.clients.add(ws);
            json(ws, { type: 'ready', role: access.role, revision: room.savedRevision });
            send(ws, packet(1, (e) => encoding.writeVarUint8Array(e, awarenessProtocol.encodeAwarenessUpdate(room.awareness, [...room.awareness.getStates().keys()]))));
            ws.on('message', (raw, binary) => {
              if (++ws.pendingMessages > 100) return kick(ws, 'rate-limited');
              exclusive(room.id, () => handle(room, ws, raw, binary)).catch((error) => {
                kick(ws, ['document-too-large', 'invalid-document'].includes(error.message) ? error.message : 'invalid-message');
              }).finally(() => ws.pendingMessages--);
            });
            ws.on('pong', () => { ws.alive = true; });
            ws.on('error', () => {});
            ws.on('close', () => {
              room.clients.delete(ws);
              if (ws.clientId !== undefined) awarenessProtocol.removeAwarenessStates(room.awareness, [ws.clientId], ws);
              exclusive(room.id, async () => {
                if (room.clients.size === 0 && !room.dirty && rooms.get(room.id) === room) {
                  rooms.delete(room.id); room.awareness.destroy(); room.doc.destroy(); clearTimeout(room.retry);
                }
              }).catch(() => {});
            });
          });
        });
      } catch { reject(); }
    });
  }
  const sweep = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
      exclusive(ws.roomId, async () => {
        try { await authorize(ws); } catch { kick(ws, 'access-revoked'); }
      }).catch(() => {});
    }
  }, 5000);
  sweep.unref();
  return {
    attach, exclusive, notify,
    disconnectSession(sessionId) { wss.clients.forEach((ws) => { if (ws.sessionId === sessionId) kick(ws, 'session-expired'); }); },
    disconnectUser(id, userId, reason) { rooms.get(id)?.clients.forEach((ws) => { if (ws.user.id === userId) kick(ws, reason); }); },
    async refreshSessions() {
      await Promise.all([...wss.clients].map((ws) => exclusive(ws.roomId, async () => {
        try { await identity(ws); } catch { kick(ws, 'session-expired'); }
      })));
    },
    removeRoom(id) {
      const room = rooms.get(id); if (!room) return;
      rooms.delete(id); clearTimeout(room.retry);
      room.clients.forEach((ws) => kick(ws, 'room-deleted'));
      room.awareness.destroy(); room.doc.destroy();
    },
    async close() {
      stopped = true; clearInterval(sweep);
      for (const ws of wss.clients) ws.terminate();
      for (const room of rooms.values()) {
        clearTimeout(room.retry); await exclusive(room.id, () => persist(room));
        room.awareness.destroy(); room.doc.destroy();
      }
      rooms.clear(); await new Promise((resolve) => wss.close(resolve));
    },
  };
}
