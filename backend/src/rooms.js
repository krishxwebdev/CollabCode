import { Router } from 'express';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import * as Y from 'yjs';
import { ApiError, requireName, requireRole } from './errors.js';

const hash = (token) => createHash('sha256').update(token).digest('hex');

export async function roomAccess(db, roomId, userId, ownerOnly = false) {
  const { rows } = await db.query(`SELECT r.id, r.name, r.owner_id AS "ownerId", r.created_at AS "createdAt",
    d.updated_at AS "updatedAt", d.id AS "documentId", d.filename, m.role
    FROM rooms r JOIN documents d ON d.room_id = r.id
    JOIN memberships m ON m.room_id = r.id AND m.user_id = $2 WHERE r.id = $1`, [roomId, userId]);
  if (!rows[0]) throw new ApiError(404, 'ROOM_NOT_FOUND', 'Room not found or you no longer have access.');
  if (ownerOnly && rows[0].role !== 'owner') throw new ApiError(403, 'OWNER_REQUIRED', 'Only the room owner can do this.');
  return rows[0];
}

export function roomRoutes(db, live) {
  const router = Router();
  router.get('/rooms', async (req, res) => {
    const { rows } = await db.query(`SELECT r.id, r.name, r.created_at AS "createdAt", d.updated_at AS "updatedAt",
      m.role, (SELECT count(*)::int FROM memberships WHERE room_id = r.id) AS "memberCount"
      FROM memberships m JOIN rooms r ON r.id = m.room_id JOIN documents d ON d.room_id = r.id
      WHERE m.user_id = $1 ORDER BY d.updated_at DESC`, [req.identity.user.id]);
    res.json({ data: rows });
  });
  router.post('/rooms', async (req, res) => {
    const name = requireName(req.body?.name);
    const roomId = randomUUID(), documentId = randomUUID(), userId = req.identity.user.id;
    const doc = new Y.Doc();
    const state = Buffer.from(Y.encodeStateAsUpdate(doc)); doc.destroy();
    await db.transaction(async (tx) => {
      await tx.query('INSERT INTO rooms(id, name, owner_id) VALUES ($1, $2, $3)', [roomId, name, userId]);
      await tx.query("INSERT INTO memberships(room_id, user_id, role) VALUES ($1, $2, 'owner')", [roomId, userId]);
      await tx.query('INSERT INTO documents(id, room_id, state) VALUES ($1, $2, $3)', [documentId, roomId, state]);
    });
    res.status(201).json({ data: await roomAccess(db, roomId, userId) });
  });
  router.get('/rooms/:roomId', async (req, res) => {
    res.json({ data: await roomAccess(db, req.params.roomId, req.identity.user.id) });
  });
  router.patch('/rooms/:roomId', async (req, res) => {
    const name = requireName(req.body?.name);
    await live.exclusive(req.params.roomId, async () => {
      await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      await db.query('UPDATE rooms SET name = $2, updated_at = now() WHERE id = $1', [req.params.roomId, name]);
      live.notify(req.params.roomId, { type: 'room-renamed', name });
    });
    res.json({ data: await roomAccess(db, req.params.roomId, req.identity.user.id) });
  });
  router.delete('/rooms/:roomId', async (req, res) => {
    await live.exclusive(req.params.roomId, async () => {
      await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      await db.query('DELETE FROM rooms WHERE id = $1', [req.params.roomId]);
      live.removeRoom(req.params.roomId);
    });
    res.status(204).end();
  });
  router.get('/rooms/:roomId/members', async (req, res) => {
    await roomAccess(db, req.params.roomId, req.identity.user.id);
    const { rows } = await db.query(`SELECT u.id, u.name, m.role FROM memberships m
      JOIN "user" u ON u.id = m.user_id WHERE m.room_id = $1 ORDER BY m.role, u.name`, [req.params.roomId]);
    res.json({ data: rows });
  });
  router.patch('/rooms/:roomId/members/:userId', async (req, res) => {
    const role = requireRole(req.body?.role);
    await live.exclusive(req.params.roomId, async () => {
      const room = await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      if (room.ownerId === req.params.userId) throw new ApiError(400, 'OWNER_LOCKED', 'Ownership cannot be changed in this release.');
      const result = await db.query("UPDATE memberships SET role = $3 WHERE room_id = $1 AND user_id = $2 AND role <> 'owner' RETURNING user_id", [room.id, req.params.userId, role]);
      if (!result.rows.length) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      live.disconnectUser(room.id, req.params.userId, 'role-changed');
    });
    res.json({ data: { role } });
  });
  router.delete('/rooms/:roomId/members/:userId', async (req, res) => {
    await live.exclusive(req.params.roomId, async () => {
      const room = await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      if (room.ownerId === req.params.userId) throw new ApiError(400, 'OWNER_LOCKED', 'The owner cannot be removed.');
      const result = await db.query('DELETE FROM memberships WHERE room_id = $1 AND user_id = $2 RETURNING user_id', [room.id, req.params.userId]);
      if (!result.rows.length) throw new ApiError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      live.disconnectUser(room.id, req.params.userId, 'access-revoked');
    });
    res.status(204).end();
  });
  router.get('/rooms/:roomId/invitations', async (req, res) => {
    await roomAccess(db, req.params.roomId, req.identity.user.id, true);
    const { rows } = await db.query(`SELECT id, role, expires_at AS "expiresAt", revoked_at AS "revokedAt"
      FROM invitations WHERE room_id = $1 ORDER BY created_at DESC`, [req.params.roomId]);
    res.json({ data: rows });
  });
  router.post('/rooms/:roomId/invitations', async (req, res) => {
    const role = requireRole(req.body?.role);
    const token = randomBytes(32).toString('base64url'), id = randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await live.exclusive(req.params.roomId, async () => {
      await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      await db.query('INSERT INTO invitations(id, room_id, token_hash, role, expires_at, creator_id) VALUES ($1,$2,$3,$4,$5,$6)',
        [id, req.params.roomId, hash(token), role, expiresAt, req.identity.user.id]);
    });
    res.status(201).json({ data: { id, token, role, expiresAt } });
  });
  router.delete('/rooms/:roomId/invitations/:inviteId', async (req, res) => {
    await live.exclusive(req.params.roomId, async () => {
      await roomAccess(db, req.params.roomId, req.identity.user.id, true);
      const result = await db.query('UPDATE invitations SET revoked_at = now() WHERE id = $1 AND room_id = $2 RETURNING id', [req.params.inviteId, req.params.roomId]);
      if (!result.rows.length) throw new ApiError(404, 'INVITE_NOT_FOUND', 'Invitation not found.');
    });
    res.status(204).end();
  });
  async function invitation(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(400, 'INVALID_INVITE', 'Invitation is invalid, expired, or revoked.');
    const { rows } = await db.query(`SELECT i.room_id AS "roomId", i.role, r.name, i.expires_at AS "expiresAt"
      FROM invitations i JOIN rooms r ON r.id = i.room_id
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`, [hash(token)]);
    if (!rows[0]) throw new ApiError(400, 'INVALID_INVITE', 'Invitation is invalid, expired, or revoked.');
    return rows[0];
  }
  router.post('/invitations/preview', async (req, res) => res.json({ data: await invitation(req.body?.token) }));
  router.post('/invitations/accept', async (req, res) => {
    const invite = await invitation(req.body?.token);
    await live.exclusive(invite.roomId, async () => {
      const current = await invitation(req.body.token);
      await db.transaction(async (tx) => {
        // Lock the parent room so concurrent acceptances enforce the five-member cap.
        await tx.query('SELECT id FROM rooms WHERE id = $1 FOR UPDATE', [current.roomId]);
        const existing = await tx.query('SELECT role FROM memberships WHERE room_id = $1 AND user_id = $2', [current.roomId, req.identity.user.id]);
        if (existing.rows.length) return;
        const count = await tx.query('SELECT count(*)::int AS total FROM memberships WHERE room_id = $1', [current.roomId]);
        if (count.rows[0].total >= 5) throw new ApiError(409, 'ROOM_FULL', 'This room already has five members.');
        await tx.query('INSERT INTO memberships(room_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [current.roomId, req.identity.user.id, current.role]);
      });
    });
    res.json({ data: await roomAccess(db, invite.roomId, req.identity.user.id) });
  });
  return router;
}
