# Understanding the database

Local mode uses PostgreSQL through PGlite. It runs inside Node and stores files under data/postgres. Setting DATABASE_URL selects a separate PostgreSQL server through pg. The schema and SQL queries are shared; only connection/transaction adapters differ.

## Tables and relationships

| Table | Stores | Main relationship or constraint |
|---|---|---|
| user | Account identity | Unique email |
| session | Session token and expiry | Belongs to user; unique token |
| account | Authentication provider credentials | Belongs to user; Better Auth manages password hashing |
| verification | Authentication verification records | Managed by Better Auth; email recovery flows are not configured |
| rooms | Name, owner, timestamps | Owner references user |
| memberships | Member role in a room | Unique room/user pair; one owner membership per room |
| documents | Filename, binary Yjs state, saved revision | Unique room_id; room creation inserts one document transactionally |
| invitations | Token hash, role, expiry, revocation | Belongs to room and creator |
| schema_migrations | Applied migration version | Initial version 1 recorded transactionally |

A user can belong to many rooms; a room can have many users. memberships is the table connecting that many-to-many relationship. The five-member limit is enforced inside a transaction that locks the room row.

## What makes room creation atomic?

In rooms.js, db.transaction runs three INSERTs: room, owner membership, and document. If an INSERT fails, PostgreSQL rolls everything back. Another request should never see a half-created room. Application logic keeps rooms.owner_id and the owner membership consistent; ownership transfer is not implemented.

## What gets saved while typing?

documents.state is bytea, a PostgreSQL binary column. It stores Y.encodeStateAsUpdate output. A plain text copy cannot preserve all Yjs synchronization information, so it is not the authoritative format. documents.revision advances with accepted document update events; it is not a human-readable edit history or named checkpoint.

The server stores the snapshot, revision, and saved timestamp in one transaction, and only then acknowledges saving. Remote presence and cursor movements are not written into this column. Deleting a room cascades to memberships, documents, and invitations; users and sessions remain.

## Migrations and local files

Read [001_initial.sql](../backend/migrations/001_initial.sql), then [database.js](../backend/src/database.js). Startup applies version 1 only when it is absent from schema_migrations. The current runner handles the initial migration explicitly; future migrations need new numbered files and runner support. Editing version 1 will not change an already initialized database.

Do not remove data/postgres to fix an ordinary connection error: that deletes your local data. Keep one backend process per PGlite directory. The companion data/auth-secret must remain private and stable across restarts. Both paths are excluded from Git.

## Exercise

Explain this query without executing it:

```sql
SELECT r.name, m.role
FROM rooms r
JOIN memberships m ON m.room_id = r.id
WHERE m.user_id = $1;
```

Which table provides the room name? Which provides the role? Why is the user ID a bound parameter instead of concatenated SQL text?
