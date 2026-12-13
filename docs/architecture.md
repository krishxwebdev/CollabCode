# Architecture

## Browser execution and clipboard

The editor offers a local JavaScript/HTML execution-mode selector; the shared document is still `main.js`. Run captures a copy, so subsequent collaborative edits do not change that run. Results remain local to the requesting tab.

`/runner/frame` serves a dedicated sandbox policy (`sandbox allow-scripts`, no same-origin permission, `default-src 'none'`, `connect-src 'none'`, blob workers only). Its trusted bootstrap starts a disposable worker; user JavaScript has neither DOM access nor the app's session origin. Output is capped at 64 KB/1,000 messages and the worker is terminated on completion, errors, or a three-second timeout. The parent accepts runner messages only from its own frame. Browser memory is not independently capped; this runner is for small browser JavaScript exercises, without Node modules, external services, or DOM code. HTML/CSS uses a separate sandboxed preview with scripts, forms, and external resources disabled.

Monaco's clipboard/context-menu contributions are explicitly imported. Textarea input supports native shortcuts. Clipboard buttons use the browser Clipboard API, with a visible keyboard fallback when permission or secure-context requirements fail. Paste rechecks read-only permission after the clipboard prompt and creates a distinct Yjs undo boundary.

```text
Browser React ── HTTP fetch ──> Express ── authorization ──> PostgreSQL
Browser Monaco <── MonacoBinding ──> Yjs
                                     │
                    authenticated WebSocket: sync + awareness
                                     │
                 One Node process: room queue → validated Y.Doc
                                     │
                 durable snapshot → save acknowledgement
                                     │
                         PostgreSQL documents.state
```

Better Auth uses Drizzle for account/session tables. Product routes use parameterized SQL. The database adapter supports disk-backed PGlite locally and pg Pool for DATABASE_URL; both apply the same SQL migration.

One backend process owns each connected room's Y.Doc. A saved room leaves the cache after its last socket disconnects, regardless of whether its document contains text. Unsaved documents remain while persistence retries. Awareness is ephemeral and is never persisted. There is no plain-text PATCH editing API.

REST changes and WebSocket messages share room queues. Every message rechecks membership and session. Viewer writes are rejected before application. Role changes disconnect affected clients; removals deny reconnecting edits; deletions close all room sockets.

Invitation tokens use random bytes, hash storage, POST bodies, and URL fragments. Application logs exclude credentials, tokens, and private documents.

Limits: five memberships, fifteen sockets per room, one hundred sockets per process, 300 messages per ten seconds per socket, 100 queued messages per socket, 256 KB incoming messages, and 2 MB outbound buffering before slow-client disconnection. Product API requests are limited to 240/minute per peer IP. Better Auth has additional limits: ten sign-ups/sign-ins per minute per peer IP and thirty other requests per path. Text is limited to 100 KB UTF-8 and shared state to 2 MB after candidate merging.

Multiple backend replicas are unsupported: independent live caches could persist conflicting snapshots. PGlite directories also require one owning process. A regular PostgreSQL connection is supported but must be verified in the deployment environment.
