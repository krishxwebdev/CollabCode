# Deployment when you are ready

This project has not been published. Deployment requirements:

1. Use a host with a persistent Node.js process and WebSocket upgrade support; static hosting alone is insufficient.
2. Install Node.js 22+, run npm ci, then npm run build.
3. Set NODE_ENV=production, APP_ORIGIN to the exact HTTPS origin, PORT to the assigned port, and HOST=0.0.0.0 if required.
4. Set BETTER_AUTH_SECRET to a stable private random value of at least 32 characters.
5. Set DATABASE_URL to durable PostgreSQL, or DATA_DIR to a persistent PGlite volume with one owning process. Verify the host's TLS configuration rather than disabling certificate validation.
6. Run npm start. The initial migration applies at startup.
7. Terminate HTTPS at a reverse proxy or host, forwarding WebSocket upgrades and preserving Origin and Host.
8. Keep one backend replica: live documents are process-local.
9. Run the PRD scenarios against that host, especially reopening saved content after an actual backend restart.

The backend trusts only the direct socket IP for limits and overwrites x-real-ip for Better Auth. Behind a proxy, users may share the proxy's rate bucket. Configure a specific trusted proxy policy before wider use; do not enable blanket proxy trust.

Production sessions use secure cookies managed by Better Auth. Database URLs, auth secrets, and DATA_DIR stay private. Add backup/restore, monitoring, resource profiling, and email verification/password recovery before broader use. Hosting costs and limits must be researched when selecting a service.
