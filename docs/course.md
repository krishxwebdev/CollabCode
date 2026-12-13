# Your CollabCode web development course

The full local application is available to explore. You do not need to understand every file at once. Take these phases in order and complete each exercise before moving on.

## Phase 1 — HTTP and Express

**Built:** the original health route and notes CRUD. **Use it:** run `npm run lesson:notes` on port 3002; follow the README examples using that port.

HTTP connects a client to a server through requests and responses. GET reads; POST creates; PUT replaces; PATCH changes selected fields; DELETE removes. Status codes explain the result: 200 success, 201 created, 400 invalid input, 401 sign-in required, 403 forbidden, 404 missing or inaccessible.

Read `backend/src/app.js`. `req` is the incoming request and `res` the response. Middleware runs before the handler. express.json parses JSON; validation checks its shape. Returning from an error branch prevents rejected requests from continuing.

**Exercise:** create two notes, update one, delete the other, and send a blank title. Explain why a rejected title does not change the collection.

Prerequisites: objects, arrays, functions, Map, JSON, imports/exports, promises, and async/await. Read `docs/lesson-01.md` alongside this exercise.

## Phase 2 — Persistent data and SQL

**Built:** PostgreSQL users, sessions, accounts, rooms, memberships, invitations, and documents. **Use it:** create a room, restart the backend, and reopen it.

Memory disappears when a process stops; a database stores data durably. Local mode uses PGlite, an embedded PostgreSQL engine that saves to disk. DATABASE_URL selects a regular PostgreSQL server. Credentials stay on the backend.

Read `backend/migrations/001_initial.sql` and `backend/src/database.js`. A primary key identifies a row. Foreign keys connect related rows. Unique constraints prevent duplicate memberships. ON DELETE CASCADE removes related rows when their parent room is deleted. Migrations reproduce the schema, and a recorded version avoids applying the initial migration twice.

SQL uses $1 and $2 placeholders with separately supplied values so user input cannot become SQL commands. Room creation is a transaction: the room, owner membership, and document either all commit or all roll back. Find its three INSERTs in `backend/src/rooms.js`.

**Exercise:** explain what could go wrong if creating a room only completed its first INSERT. Write a SQL SELECT on paper that finds a user's membership roles.

## Phase 3 — React, TypeScript, and fetch

**Built:** account forms, dashboard, room search/filters, invitation acceptance, and room layout. **Use it:** create two rooms and search for one.

React components describe what appears on screen. State changes cause updated rendering. Effects connect a component to external systems, such as fetching the selected room. TypeScript describes data shapes and catches many mismatches before execution.

Read `frontend/src/api.ts` and CreateRoom in `frontend/src/App.tsx`. The form collects a name; fetch sends POST JSON; Express authenticates, validates, and writes the room; React navigates to its returned ID. Loading and errors are visible states.

npm run build checks TypeScript and bundles with Vite. Express normally serves the frontend, API, and WebSockets from the same origin, simplifying cookies.

**Exercise:** open Developer Tools → Network, create a room, and identify the method, request body, status, and returned ID on /api/rooms.

## Phase 4 — Authentication and authorization

**Built:** Better Auth accounts and cookie sessions; invitations; owner/editor/viewer permissions. **Use it:** create another account in a separate browser profile and accept an invitation.

Authentication asks who you are. Authorization asks what you may do. Better Auth manages password hashing and sessions; we do not implement cryptography. A session cookie connects later requests to the signed-in account. Signing out invalidates that session.

Read `backend/src/auth.js` and `backend/src/product.js`. Better Auth's handler precedes the JSON parser because it needs the original request stream. Application routes retrieve the session before accessing room data.

Read roomAccess in `backend/src/rooms.js`. It checks membership with a SQL join. Hiding a button improves usability; server checks enforce permission. Inaccessible rooms return 404 without revealing another user's private room.

Invitation tokens are unpredictable and stored only as hashes. The actual token is shown once in a URL fragment, which is excluded from page requests and referrers. The recipient previews and accepts through POST bodies. Repeated acceptance preserves an existing role. Revoking an invitation prevents future acceptance; removing an existing member is a separate action.

**Exercise:** invite a viewer. Explain why a read-only browser setting would be insufficient without rejecting editing messages on the server.

## Phase 5 — The code editor

**Built:** Monaco, JavaScript highlighting, local undo/redo, and viewer mode. **Use it:** type a function, paste, select, and press Ctrl+Z.

Monaco draws the interface and owns an editor text model. MonacoBinding connects that model to Yjs. We wait for the server's document before enabling editing, so an empty new editor cannot overwrite saved content.

Read `frontend/src/Editor.tsx`. Its effect creates the document, provider, model, editor, binding, and undo manager. Cleanup destroys them on departure. Y.UndoManager tracks local binding edits and excludes remote updates from your undo history. The editor and its worker are bundled locally and loaded only when opening a room.

**Exercise:** let a friend write one line and write a second yourself. Undo your local edit and check that your friend's line remains.

## Phase 6 — Live collaboration

**Built:** Yjs synchronization, WebSocket updates, participants, cursors, and selections. **Use it:** type in overlapping text from two accounts and compare the final documents.

WebSockets carry messages over a persistent connection. Yjs determines how concurrent edits merge. These are separate jobs; sending whole text strings does not solve overlapping edits.

Our custom compatible provider speaks the Yjs sync and awareness protocols. Each socket identifies its room and document. The server validates session, membership, document identity, and Origin before accepting it. It does not use an unrestricted stock collaboration server or bypass permission checks through browser cross-tab channels.

Read `frontend/src/provider.ts` and `backend/src/collaboration.js`. State vectors describe missing edits; updates reconcile them. Duplicate updates are safe. Awareness stores temporary presence outside permanent document state. The server supplies authenticated names and groups multiple tabs under one participant.

**Exercise:** open two tabs of your account plus a friend's tab. Edit from all three. Explain why cursor positions should not be permanent document data.

## Phase 7 — Saving, reconnecting, and revoking access

**Built:** durable Yjs snapshots, numbered save checkpoints, retry, offline reconnection, and live permission checks. **Use it:** disconnect an open tab, edit, reconnect, and observe status changes.

Synchronization means peers exchanged data. Persistence means the database write succeeded. Saved requires persistence acknowledgement. We store complete Yjs state in one path; there is no competing plain-text editing API.

A promise queue serializes each room's edits, persistence, permission changes, and deletion. Candidate documents check the merged text size before acceptance: 100 KB UTF-8 text, 2 MB shared state, 256 KB messages.

The client numbers checkpoints after sending updates. The server acknowledges only after durable persistence. Failed writes remain unsaved and retry. The client considers its latest local edits saved only after their checkpoint is acknowledged. This includes deletions, which a state vector alone cannot prove saved.

Open tabs retain local edits while disconnected. Reconnection merges pending edits if permission remains valid. Viewer writes are rejected. Role changes disconnect users and reload accepted state. Removal rejects queued offline edits. Signing out disconnects that session; a five-second sweep also checks expiry and lost access. Refreshing or closing an offline tab can lose pending changes.

**Exercise:** reduce a connected friend's role, then remove their access while offline. Explain why reconnection must check permission again.

## Phase 8 — Testing and release

**Built:** real HTTP/WebSocket integration tests, browser journeys, and persistent-database restoration checks. **Use it:** run npm test, npm run build, and npm run test:e2e.

Read `backend/test/product.test.js`. Temporary databases isolate tests. A simulated database write failure verifies truthful save status. Browser tests use separate user contexts and exercise the complete journey. See `docs/verification.md` for actual results and gaps.

Public deployment remains a separate release action. See `docs/deployment.md`: it requires HTTPS/WSS, durable storage, stable secrets, and one backend process. A public demo, demonstration video, and real user feedback are not claimed by this local build.

**Exercise:** pick a PRD acceptance criterion and find its exact test. If it lacks verification, label the gap and design a check.

## Official references

- [Express](https://expressjs.com/en/5x/starter/installing/)
- [Better Auth Express integration](https://better-auth.com/docs/integrations/express)
- [Better Auth database schema](https://better-auth.com/docs/concepts/database)
- [PGlite persistence](https://pglite.dev/docs/filesystems)
- [Yjs awareness](https://docs.yjs.dev/getting-started/adding-awareness)
- [Yjs protocol](https://github.com/yjs/y-protocols/blob/master/PROTOCOL.md)
- [React learning guide](https://react.dev/learn)
