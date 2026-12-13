# Lesson 1: your first backend

## What are we building eventually?

You sign in, create a room, invite a friend, and both edit one code file. You see each other's cursors and reopen the saved code later. That is the MVP: the smallest useful first release. Multiple files, chat, and running submitted code belong to later releases.

The **frontend** is the browser interface: buttons, dashboard, and editor. The **backend** is a program running outside the browser that receives requests and checks rules. An **API** is the set of requests that program understands. A **database** stores data beyond a restart.

**Authentication** answers “Who are you?” **Authorization** answers “May you do this?” Signing in identifies you; checking whether you own a room decides whether you may delete it.

**Monaco** is the code editor component. **WebSockets** keep a connection open so the server can send live changes without waiting for another request. **Yjs** manages shared document state so simultaneous edits can merge. Transport carries edits; synchronization determines how edits fit together.

Eventually, Create Room flows from browser to HTTP API, then through authentication, input validation, and database writes. A **transaction** creates the room, owner membership, and initial document together: either all succeed or none do. The backend returns the result, and the frontend opens the room.

A live code edit takes a different path: Monaco changes local Yjs state, a WebSocket carries the update, the backend checks access, and other authorized participants receive it. Durable storage keeps the shared state. “Saved” will mean the backend confirmed persistence, not merely that another browser received the edit.

An **acceptance criterion** is a specific check proving a feature works, such as “a viewer's direct editing request is rejected.” **Persistence** means keeping data after the running process stops. **Permissions** define which actions each role can perform.

## Today's smaller version

We start with notes to practice HTTP before adding database and collaboration complexity. CRUD means Create, Read, Update, Delete. The same ideas will later support room management.

This is the preserved starter exercise. Run `npm run lesson:notes`, then read `backend/src/learning-server.js` and `backend/src/app.js`:

1. `learning-server.js` starts listening on port 3002. A port lets your computer direct a request to the right program.
2. `app.js` registers routes. Each route matches an HTTP method and URL path.
3. `express.json()` turns a JSON request body into a JavaScript value on `req.body`.
4. Middleware validates input before the route stores it.
5. The route returns JSON and an HTTP status code.

For `POST /api/notes`, the client sends a title and content. `validateNote` checks them, the handler creates an ID with Node's built-in `randomUUID`, and a `Map` stores the note. `res.status(201).json(...)` sends “created” and the new note back. Returning from an error branch prevents the handler from continuing after rejecting input.

`req` means request: incoming path, headers, and body. `res` means response: outgoing status and data. `next()` asks Express to continue to the next matching middleware or handler.

The Map is memory inside this process. It is useful for learning, but restarting destroys it. The main application demonstrates PostgreSQL persistence for rooms and shared documents; this exercise deliberately retains the simple Map.

## Files and dependencies

- `package.json`: project details, commands, and dependencies. `type: module` enables JavaScript `import` and `export`.
- `package-lock.json`: records the exact dependency versions for reproducible installation with `npm ci`.
- `backend/src/app.js`: routes, validation, in-memory data, and JSON error responses.
- `backend/src/learning-server.js`: starts this exercise's HTTP listener. Keeping this separate lets tests start independent apps on free ports.
- `backend/test/app.test.js`: sends real HTTP requests to temporary servers and checks behavior.
- `.gitignore`: excludes dependency folders and secrets from future Git commits.

Express is the only external dependency used by this small exercise. The complete application uses additional packages explained in the course. Node provides UUID generation, the test runner, and `fetch`.

## Prerequisites to practice alongside this lesson

Learn objects, arrays, functions, `Map`, imports/exports, and JSON first. Then practice promises and `async`/`await`: tests use them to wait for HTTP responses. You can learn these while inspecting this small API; you do not need to master the entire stack first.

## Your exercise

Run the PowerShell examples in the README. Create two notes, update one, and delete the other. Then send a title containing only spaces and observe the error. Restart the server and list notes again.

Answer these three questions in your own words:

1. Why does creating a note use POST, while listing notes uses GET?
2. Why must validation happen on the backend even when a frontend checks input?
3. Why do notes disappear after restarting, and what will a database change?

Next checkpoint: PostgreSQL persistence and basic SQL, after you understand this request flow.
