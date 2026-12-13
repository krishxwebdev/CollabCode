# HTTP API reference

Default base: `http://localhost:3001/api`. This reference describes implemented product routes; the in-memory notes lesson runs separately on port 3002.

## Authentication and response format

Better Auth owns `/auth/*`. The UI uses POST `/auth/sign-up/email` with name/email/password, POST `/auth/sign-in/email` with email/password, and POST `/auth/sign-out` with an empty JSON object. Successful authentication sets an HttpOnly session cookie. Send that cookie on later requests; the frontend uses same-origin fetch. These library routes have their own response/error shapes.

All product routes except GET `/health` require a valid session. Product success responses use `{ "data": ... }`; health returns its object directly. Successful deletion returns 204 with no body. Errors use `{ "error": { "code": "...", "message": "..." } }`.

## Routes

| Method and path | Input | Access | Result |
|---|---|---|---|
| GET /health | None | Public | 200: service/database engine |
| GET /me | None | Signed in | 200: id, name, email |
| GET /rooms | None | Signed in | 200: accessible rooms, roles, saved timestamps, member counts |
| POST /rooms | `{ "name": "DSA practice" }` | Signed in | 201: room metadata |
| GET /rooms/:roomId | None | Member | 200: room metadata/document identity |
| PATCH /rooms/:roomId | `{ "name": "New name" }` | Owner | 200: updated room |
| DELETE /rooms/:roomId | None | Owner | 204: room and related rows deleted |
| GET /rooms/:roomId/members | None | Member | 200: member IDs, names, roles |
| PATCH /rooms/:roomId/members/:userId | `{ "role": "viewer" }` | Owner | 200: role; affected live clients disconnected |
| DELETE /rooms/:roomId/members/:userId | None | Owner | 204: member removed and disconnected |
| GET /rooms/:roomId/invitations | None | Owner | 200: invitations without raw tokens |
| POST /rooms/:roomId/invitations | `{ "role": "editor" }` | Owner | 201: invitation with token shown once |
| DELETE /rooms/:roomId/invitations/:inviteId | None | Owner | 204: invitation revoked |
| POST /invitations/preview | `{ "token": "..." }` | Signed in | 200: room name, offered role, expiry |
| POST /invitations/accept | `{ "token": "..." }` | Signed in | 200: joined room with effective role |

Room names have 1–80 characters after trimming. Roles supplied by clients are editor or viewer; invitations cannot grant ownership and owners cannot be removed/downgraded. The room has at most five distinct members. Reaccepting an invitation keeps an existing member's role. Invitations expire seven days after creation.

Missing membership returns ROOM_NOT_FOUND (404). A member attempting owner-only actions receives OWNER_REQUIRED (403). Invalid roles/names/invitations return 400. A full room returns ROOM_FULL (409). JSON bodies after the authentication handler are limited to 16 KB (413). Rate limiting returns 429. See [architecture](architecture.md) for limits.

## Example: create a room from the browser

While signed in, Developer Tools Console can run:

```javascript
const response = await fetch('/api/rooms', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  credentials: 'same-origin',
  body: JSON.stringify({ name: 'DSA practice' }),
});
console.log(response.status, await response.json());
```

This creates a real room in your local database. Expect 201, a role of owner, filename main.js, and generated room/document IDs. The browser sends your session cookie; do not copy it into source files or logs.

## Live protocol

The WebSocket endpoint is `/collaboration/:roomId/:documentId`. The server requires the configured Origin, valid session, matching document ID, and membership. Binary messages use Yjs sync (type 0) and awareness (type 1). JSON messages carry readiness, save state, permission changes, and deletion notifications.

Clients send `{ "type": "checkpoint", "sequence": N }` after updates. Saved responses acknowledge that sequence only after persistence succeeds. This is implemented by the provider, not a REST document PATCH endpoint. See [architecture](architecture.md) and [course phase 7](course.md#phase-7--saving-reconnecting-and-revoking-access).
