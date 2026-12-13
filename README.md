# CollabCode

A private workspace where up to five people edit one JavaScript file together, with a phase-by-phase web development course.

The local application implements accounts, persistent rooms, invitations, roles, Monaco, Yjs collaboration, live presence, durable saving, and reconnection. Start with [the beginner walkthrough](docs/start-here.md), then follow [the course](docs/course.md). See [verification](docs/verification.md) for what has actually been tested.

## Run it

Use Node.js 22 or newer. In PowerShell:

```powershell
cd D:\Intern_Projects\CollabCode
npm ci
npm run build
npm start
```

Open **http://localhost:3001** to use the app. Create an account, create a room, and choose **Invite & manage**. Try an invitation in a separate browser profile or an Incognito/InPrivate window with a second account. Open http://localhost:3001/api/health to check the backend:

```json
{"status":"ok","service":"collabcode","database":"PGlite (embedded PostgreSQL)"}
```

`npm run dev` watches the backend; `npm start` serves the built application. Stop with Ctrl+C. Rooms, accounts, and Yjs snapshots persist in `data/postgres`; the locally generated session secret is in `data/auth-secret`. Both are excluded from Git. First startup may take several seconds. Preserve these files across restarts.

If port 3001 is occupied by the earlier notes server, stop its terminal first or change both PORT and APP_ORIGIN in `.env`. Use the exact hostname in APP_ORIGIN; authentication and WebSocket origin checks depend on it.

Run backend verification with `npm test` and browser verification with `npm run test:e2e`. Browser tests use installed Chrome and separate temporary databases. To use Edge: set `$env:PLAYWRIGHT_CHANNEL='msedge'` before running them. Screenshots are under `test-results/`.

## Try a complete request flow

The original learning API is preserved. Run `npm run lesson:notes` on port **3002**, then use these examples in a second terminal. These learning notes are in memory and disappear after restart; they are separate from the persistent application.

```powershell
# Create a note; PowerShell converts the object into JSON.
$noteBody = @{ title = 'My first backend'; content = 'I understand requests!' } | ConvertTo-Json
$createdNote = Invoke-RestMethod -Uri http://127.0.0.1:3002/api/notes -Method Post -ContentType 'application/json' -Body $noteBody
$createdNote.data

# List all notes and read this note by its ID.
Invoke-RestMethod -Uri http://127.0.0.1:3002/api/notes
$noteUrl = 'http://127.0.0.1:3002/api/notes/' + $createdNote.data.id
Invoke-RestMethod -Uri $noteUrl

# Replace both editable fields.
$replacementBody = @{ title = 'Updated note'; content = 'Now I can update data.' } | ConvertTo-Json
Invoke-RestMethod -Uri $noteUrl -Method Put -ContentType 'application/json' -Body $replacementBody

# Delete it; a successful deletion has no response body.
Invoke-RestMethod -Uri $noteUrl -Method Delete
```

| Method | Path | Meaning | Successful status |
|---|---|---|---|
| GET | /api/health | Check the backend | 200 |
| GET | /api/notes | List notes | 200 |
| POST | /api/notes | Create a note | 201 |
| GET | /api/notes/:noteId | Read one note | 200 |
| PUT | /api/notes/:noteId | Replace title and content | 200 |
| DELETE | /api/notes/:noteId | Delete one note | 204 |

POST and PUT require a JSON object with `title` (1–80 characters after trimming) and `content` (a string up to 10,000 characters; empty is allowed). Request bodies are limited to 16 KB. Extra fields are ignored. Invalid input returns 400, missing resources return 404, and oversized bodies return 413. Errors use `{ "error": { "code": "...", "message": "..." } }`.

## Read next

- [First backend lesson](docs/lesson-01.md)
- [Start here: beginner walkthrough](docs/start-here.md)
- [HTTP API reference](docs/api.md)
- [Database guide](docs/database.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Project milestones](docs/progress.md)
- [Phase-by-phase course](docs/course.md)
- [Architecture](docs/architecture.md)
- [Verification and limits](docs/verification.md)
- [Deployment instructions](docs/deployment.md)
- [Official Express installation guide](https://expressjs.com/en/5x/starter/installing/)

## Development and configuration

Copy `.env.example` to `.env` to change settings. Local mode uses PGlite, an embedded PostgreSQL engine with disk persistence and no separate installation. Set DATABASE_URL to use a regular PostgreSQL server; both modes apply `backend/migrations/001_initial.sql`. SQL is explicit for product tables; Drizzle supplies Better Auth's database adapter.

For frontend hot refresh, set APP_ORIGIN=http://localhost:5173, run the backend on 3001 with `npm run dev`, and run `npm run dev:frontend` in a second terminal. Open localhost:5173. Return APP_ORIGIN to localhost:3001 for the built application.

The application edits one shared file per room. The editor's **Run as** selector supports JavaScript execution and HTML/CSS preview. JavaScript runs from a captured copy in a disposable browser worker inside an opaque-origin sandboxed frame; it has no DOM, session storage, network access, Node.js modules, or package installation. Console output is limited to 64 KB and execution to three seconds; execution finishes when the top-level async function completes (await asynchronous work you want to include). HTML/CSS previews disable scripts and external resources. Execution mode and output are local to your tab, and switching modes does not convert or rename the shared `main.js` file. Multi-file creation, Python/C++/Java execution, chat, email verification/password recovery, and offline reload storage remain deferred.

Use Ctrl+C/Ctrl+V (Cmd on Mac), the editor context menu, or the **Copy** and **Paste** buttons. Copy uses selected text, or the current line when nothing is selected. Paste replaces the selection and participates in shared editing and undo. Viewers can copy but cannot paste. Clipboard buttons require HTTPS or localhost and browser permission; if permission is denied, use the keyboard shortcuts with the editor focused.

Closing or refreshing a disconnected tab can lose pending edits. Public deployment, a demo video, and real user feedback remain release tasks. Deployment requires HTTPS/WSS, durable storage, and one backend process; multiple replicas are unsupported.
