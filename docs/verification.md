# Verification and release status

## 4 October 2026 — runner and clipboard addition

Production build and TypeScript passed. All 21 backend test results passed. The expanded three-test browser suite passed in Chrome (38.9 seconds) and Edge (42.8 seconds), each using isolated test data.

New checks verify Ctrl+C/Ctrl+V, Copy/Paste buttons, separate paste undo/redo, viewer paste restrictions, JavaScript console output, runtime and syntax errors, a three-second infinite-loop timeout, successful execution after a timeout, absence of DOM/localStorage, rejected network access, and HTML/CSS preview with scripts disabled. The collaboration journey also checks that remote cursor-only movement leaves the local caret at line 1, column 1. This covers a specific regression scenario; it does not establish that every reported cursor issue is resolved.

The runner executes browser JavaScript only. Python/C++/Java, stdin/interactive input, Node modules, package installation, multi-file execution, and a full terminal are not included. Browser memory is not independently capped. Execution language/output are local to a tab. HTML preview disables JavaScript and external resources. Clipboard buttons depend on browser permission and HTTPS/localhost; keyboard fallback is shown if access is denied.

Screenshots: `test-results/javascript-runner.png` and `test-results/html-preview.png`. Windows sandbox process restrictions required elevated execution of the build and test commands. The earlier verification below is retained as historical context.

Recorded on **1 October 2026**, using Windows, Node.js 24.17.0, and local PGlite. These results describe the local implementation; they do not establish public-host reliability.

## Completed checks

| Check | Command / evidence | Result |
|---|---|---|
| Backend, SQL, and WebSocket integration | npm test | 21 test results passed in the latest backend run |
| TypeScript and production bundle | npm run build | Passed after the offline/online handling change |
| Chrome complete browser journey | npm run test:e2e | Passed: accounts, room creation, invitations, shared edits, cursors, local undo, offline reconnect, viewer downgrade, reload, guide, deletion |
| Chrome small-screen journey | Same browser suite, 390 × 844 viewport | Passed: layout without horizontal overflow, sign-up, and sign-out |
| Edge complete and small-screen journeys | PLAYWRIGHT_CHANNEL=msedge with npm run test:e2e | Both browser tests passed against a fresh test database |
| Dependency installation audit | npm install with DOMPurify override 3.4.16 | Reported zero known vulnerabilities at that installation |

The Node test runner counts the parent integration test along with its subtests, so “21 test results” is not a claim of 21 independent end-to-end scenarios. The five original notes tests are included.

Browser tests use separate accounts and contexts against a temporary server on port 3071. They store data in an isolated directory under .test-data and shut the test server down on completion. The main user database and its accounts are not used. Screenshots appear under test-results and are replaced by subsequent runs. Chrome finished with two passing tests in 44.2 seconds; Edge finished with two passing tests in 32.1 seconds (including test-server startup).

## PRD scenario evidence

| PRD scenario | Evidence and boundary |
|---|---|
| Create, invite, edit, leave, reopen | Browser journey covers invitation acceptance, collaborative changes, and reload with persisted content |
| Concurrent overlapping changes | Backend test repeatedly inserts/deletes from two independent Yjs clients and checks convergence |
| Disconnect, edit both sides, reconnect | Backend clients and Chrome browser journey verify pending edits converge |
| Unauthorized REST/subscriptions | Backend tests deny nonmembers, wrong document IDs, and disallowed WebSocket origins |
| Direct viewer updates | Backend tests send binary editing updates from a viewer and verify rejection |
| Live editor downgrade | Backend disconnects/rejects subsequent writes; browser verifies read-only editor after role change |
| Offline access revocation | Backend test removes membership while a peer is offline and rejects its reconnection |
| Persistence failure | Injected database failure emits save-failed, withholds the corresponding saved checkpoint, retries, and verifies stored Yjs state |
| Restoration after restart | Disk-backed database is closed/reopened and its saved snapshot/revision reconstructed; full deployed process restart remains a release check |
| Delete while connected | Backend checks disconnection and cascading deletion; browser checks the other participant's deleted-room message |

Other backend checks cover invitation expiry/revocation, repeated acceptance without role replacement, sign-out invalidation, duplicate updates, same-user multiple tabs, room validation, and oversized documents.

## Local performance measurement

Five simultaneous WebSocket clients, on the same Windows host over loopback, received twenty sequential one-character edits. The latest recorded backend run measured **33.6 ms p95** until all clients held matching text. Observation used 25 ms polling, so these measurements include polling delay. Each normal durable checkpoint in that test completed within two seconds.

This small test uses the in-memory PGlite fixture and has no injected network delay. It is not a benchmark of remote networks, disk-heavy workloads, five simultaneous human typists, or deployed PostgreSQL. The PRD's internet-latency target still needs a documented deployed measurement.

## Remaining release checks and limitations

- Verify the separate PostgreSQL service adapter, HTTPS/WSS, reverse proxy policy, and persistence across a real deployment restart.
- Check the five-member cap under simultaneous invitation acceptance and resource limits under sustained traffic; those limits are implemented but not exhaustively load-tested.
- Complete keyboard/screen-reader accessibility review. Browser checks are not an accessibility audit.
- Open-tab offline edits are supported; refreshing or closing a disconnected tab can lose unsaved data. An abrupt server crash can lose data that has not been acknowledged as saved.
- Keep one backend process; multi-replica coordination and multi-process PGlite access are unsupported.
- Shared state uses full snapshots, capped at 2 MB; long-lived editing sessions may reach that state limit even with text below 100 KB.
- Email verification and password recovery are not configured.
- Public deployment, a demonstration video, and real user feedback remain outstanding PRD deliverables.

## Reproduce locally

```powershell
npm ci
npm run build
npm test
npm run test:e2e
```

For installed Edge, set `$env:PLAYWRIGHT_CHANNEL = 'msedge'` before the browser command. Remove that environment variable to return to Chrome. See [troubleshooting](troubleshooting.md) for setup problems and [deployment](deployment.md) for release requirements.
