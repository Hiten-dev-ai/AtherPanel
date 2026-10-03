# Panel architecture

[Project map](../PROJECT_MAP.md) · [Documentation index](../README.md) · [Frontend](frontend.md) · [Backend](backend.md)

Source ownership, service/build boundaries and registration order rechecked on 2026-10-03. VPS observations remain historical; see the [dated verification record](../changes/2026-09-22-panel-reliability.md) for live evidence. No live services were checked for this navigation review. [Flows](../project-map/flows.md) trace current boundaries.

## Services and request flow

```mermaid
flowchart TD
    Browser[Browser / React panel] --> Nginx[Nginx panel site]
    Nginx --> Gateway[Hono gateway - 127.0.0.1:5057]
    Gateway -->|HTML and assets| Bundle[ui/dist]
    Gateway -->|/api/* including streams| Express[Express operations - 127.0.0.1:5055]
    Vite[Vite development server] -->|/api proxy| Express
    Express --> Sessions[Accounts and persistent sessions]
    Express --> Existing[Existing Express route handlers]
    Express --> Native[Mounted Hono /api/v2 handlers]
    Existing --> Runtime[Minecraft files, RCON, systemd]
    Native --> Runtime
    Native --> Integrations[Software publishers, SMTP, Gemini]
```

- [ui/server/index.ts](../../athergrid-panel/ui/server/index.ts) starts the public gateway. [ui/server/app.ts](../../athergrid-panel/ui/server/app.ts) serves the built React app, exposes `/healthz`, and proxies all `/api/*` requests to the operations process.
- [server.js](../../athergrid-panel/server.js) is the operations process. It owns Express body parsing, sessions, authentication helpers, server selection, and the original APIs. It also serves the older `public/` UI on its own port.
- [ui/server/operations.cts](../../athergrid-panel/ui/server/operations.cts) runs **inside the Express process**, through `getRequestListener(router.fetch)`. It receives existing helpers and permissions through `register(app, d)`; it is not a third independent service.
- [ui/vite.config.ts](../../athergrid-panel/ui/vite.config.ts) sends development `/api` requests directly to port 5055, bypassing the public gateway.

## Build boundary

`ui/src/` builds into `ui/dist/`. `ui/server/*.ts` builds into ES-module `.js` files, while `ui/server/*.cts` builds into CommonJS `.cjs` files under `ui/dist-server/`.

Express loads `ui/dist-server/operations.cjs` and `session-store.cjs`. Rebuild the UI package after changing server TypeScript, even when running only the Express service. Editing generated `.cjs` files loses the change at the next build.

## Authentication and server selection

1. Login, logout, and status use the original `/api/auth/*` handlers in `server.js`.
2. [accounts.js](../../athergrid-panel/accounts.js) owns account records, password hashes, roles, preferences, and session-version checks. [session-store.cts](../../athergrid-panel/ui/server/session-store.cts) stores Express sessions on disk and applies remembered-session inactivity policy.
3. [src/api.ts](../../athergrid-panel/ui/src/api.ts) attaches `X-Server-Id` to ordinary API requests. Its `apiUrl()` adds `serverId` for URLs used by streams, images, and downloads.
4. `getServerContext()` selects by header, query, then session. It has a default-server fallback; `requireAuth()` and the v2 middleware reject invalid explicit server IDs on scoped routes before those operations run.
5. The gateway enforces its origin check on mutations and preserves cookies and streaming responses. New v2 routes use the existing account/session through the incoming Express request.

## Route registration order matters

The `require('./ui/dist-server/operations.cjs')` registration in `server.js` precedes the original API routes. In addition to mounting `/api/v2`, it:

- Routes older `POST /api/servers/create` and `POST /api/software/update` requests into the newer handlers.
- Rejects `POST /api/software/switch`: the current flow creates another server to choose a different engine.
- Observes successful existing mutations to track restart reasons and clear relevant caches.
- Registers the shared backup/mutation gate and the queued power handler before the older routes, and checks extension compatibility.
- Registers background full-backup/restore and extension-index routes before the generic safety middleware and original Express handlers. These jobs own their Tasks lifecycle beyond the immediate 202 response.

Consequently, finding an older implementation lower in `server.js` does not prove that handler receives requests. Check the adapter first for these route names.

## Stored data

The inspected panel uses JSON files and disk-backed sessions. The product brief's proposed database stack is not the persistence implementation here.

| Location | Owner and purpose |
| --- | --- |
| `athergrid-panel/servers.json` | `server.js`: server registry, directories, service names, ports, software, connection details |
| `athergrid-panel/data/accounts.json` | `accounts.js`; recovery also updates this file |
| `athergrid-panel/data/sessions/`, `data/session.key` | `session-store.cts`: persistent sessions and generated signing secret when no configured secret is supplied |
| `athergrid-panel/data/restart-state.json` | `operations.cts`: changes awaiting a Minecraft restart |
| `athergrid-panel/data/power-jobs.json` | `power.cts`: queued/running actions and the latest 40 terminal jobs; interrupted jobs become failed after a panel restart |
| `athergrid-panel/data/notifications.json` | `notifications.cts`: latest 200 alerts, recipient account IDs, per-account read/dismiss state; independent of device push permission |
| `athergrid-panel/data/safety-backups/<server-id>/<timestamp-id>/` | `safety.cts`: immutable `server/` snapshot plus protected `metadata.json`; verified `server.tar.gz` fallback without rsync; outside the Minecraft directory |
| `athergrid-panel/data/java-unit-backups/` | `java-runtime.cts`: original unit before changing the per-server Java executable |
| `athergrid-panel/data/tasks.json` | `tasks.cts`: shared progress and terminal history; interrupted tasks fail after panel restart |
| `athergrid-panel/data/upload-settings.json`, `data/transfers/` | `server-import.cts`: persisted upload limits and staged binary/ZIP transfers; account/server-bound batch/token references are in memory |
| `athergrid-panel/data/dns-backups/` | `namecom-dns.js`: affected provider records before DNS reconciliation |
| `athergrid-panel/data/issues.json` | `issues.cts`: incidents, monitoring state, and diagnosis usage |
| `athergrid-panel/data/ai-settings.json`, `data/ai.key` | `issues.cts`: AI settings and encryption key |
| `athergrid-panel/data/smtp.json`, `data/smtp.key`, `data/reset-tokens.json` | `recovery.cts`: SMTP settings, encryption key, and hashed reset tokens |
| `athergrid-panel/vapid.json`, `subscriptions.json` | `server.js`: push keys and subscriptions |
| `<server-dir>/.athergrid_software.json`, `.athergrid_ports.json` | Per-server software and port state; older fallback files are panel-root `software.json` and `ports.json` |
| `<plugins-or-mods-dir>/.athergrid_installed.json` | `extension-index.cts`: JAR identity, verified hash matches, unverified name associations and icons; `server.js` remains a read adapter |
| `<server-dir>/server.properties`, `server-icon.png`, `plugins/`, `mods/`, world folders, `logs/`, `backups/` | Minecraft data read or changed through panel operations |

These are runtime locations and may not exist in a fresh checkout. Encrypted SMTP/AI settings depend on their corresponding key files. Credential values do not belong in this map.

Metrics history and request caches are in memory. The frontend retains up to 120 metric samples and normally polls every five seconds while visible. The incidents module starts its own background scan in the operations process; see `registerIssues()` for scheduling and diagnosis rules.

## External and host integration ownership

| Integration | Source |
| --- | --- |
| Minecraft service state, power, hardware limits, process metrics | `server.js`, `hardware-logs.js`, `operations.cts`, `power.cts`, `safety.cts` |
| RCON commands and player operations | `executeRcon()` in `server.js`; consumers in existing and v2 handlers |
| Modrinth search, metadata, installation and indexing | `server.js`, `operations.cts`, `extension-index.cts` |
| Full backup/restore and Java runtime selection/installation | `backups.cts`, `safety.cts`, `java-runtime.cts`, `creation.cts` |
| Paper/Folia, Purpur, Fabric, Vanilla releases | `releases.cts`, `creation.cts`, software handlers in `operations.cts` |
| Name.com DNS | `namecom-dns.js`, called by creation and the domain endpoint |
| SMTP password recovery | `recovery.cts` |
| Gemini incident diagnosis | `issues.cts` |
| Browser push | `server.js`, `Notifications.tsx`, `issues.cts`, `power.cts`, software jobs, and the current `ui/public/sw.js` |

Real server operations assume a Linux host with Minecraft services, filesystem access, and command permissions. A frontend development server alone does not provide these facilities.
