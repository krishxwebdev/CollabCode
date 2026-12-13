# Troubleshooting

| What you see | What it means | What to do |
|---|---|---|
| Could not start backend: EADDRINUSE | Another process owns this port | Stop the server you previously started with Ctrl+C, or change both PORT and APP_ORIGIN |
| The old notes health response on port 3001 | The first learning server is still running | Stop its terminal before starting the full app, or use port 3003 as described in start-here.md |
| Cannot GET / | The server started before dist/index.html existed | Run npm run build, then restart the backend |
| Sign-in says the account cannot be found | Sign-in does not create an account | Use Create an account first; use the same local database on later starts |
| Initial startup is slow | PGlite is initializing and applying the schema | Wait for the CollabCode URL in the terminal before opening the app |
| WebSocket connection fails | The browser origin may differ from APP_ORIGIN, the session may have expired, or membership may be missing | Use the exact configured URL, sign in again, and check room access |
| Room not found | The room was deleted, the URL is wrong, or this account is not a member | Check the invitation and signed-in account; room IDs alone do not grant access |
| Invalid invitation | The token is malformed, expired, or revoked | Ask the owner to create a fresh invitation and explicitly accept it |
| Reconnecting / Unsaved changes | The server connection is unavailable | Keep the tab open and restore the connection; refreshing may lose pending edits |
| Save failed · retrying | The database write failed | Keep the tab open; check backend logs and storage availability; retries happen automatically |
| Changes disappear in the notes lesson | Notes are deliberately in process memory | Use the main rooms application to explore persistent data |
| A friend cannot open your localhost link on their laptop | Localhost always refers to the computer opening the link | Use two profiles on your computer for local practice; arrange hosting/network configuration for cross-device use |
| Browser test cannot find Chrome | Playwright uses an installed browser channel | Use installed Edge with PLAYWRIGHT_CHANNEL=msedge, or install/configure a supported test browser |
| Editing migration 001 changes nothing | Schema version 1 is already applied | Add a new migration and update the runner; do not delete your data just to reapply the original file |

## Safe local checks

For the default port:

```powershell
Invoke-RestMethod http://localhost:3001/api/health
```

Use port 3003 if that is your configured port. Expected service is collabcode. The health response reports the selected database engine; it is an availability endpoint, not a full ongoing database health probe.

Application data lives in data/postgres by default. The authentication secret is stored beside it under data/auth-secret unless supplied through BETTER_AUTH_SECRET. Preserve these when troubleshooting. Never paste passwords, cookies, full invitation links, or DATABASE_URL into public issue reports.
