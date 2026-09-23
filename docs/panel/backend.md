# Backend map

[Documentation index](../README.md) · [Architecture](architecture.md) · [Frontend](frontend.md)

Use route strings and function names below as search anchors. The operations service mixes original Express routes with newer Hono handlers; [registration order](architecture.md#route-registration-order-matters) determines which implementation receives a request.

## Gateway and newer operation modules

All paths in this table are under `athergrid-panel/ui/server/`.

| File | Entry points and ownership |
| --- | --- |
| [index.ts](../../athergrid-panel/ui/server/index.ts) | Starts gateway on loopback; reads `PORT` and `OPERATIONS_URL` |
| [app.ts](../../athergrid-panel/ui/server/app.ts) | `createApp`; `/healthz`, `/api/*` proxy, origin checks, headers, static bundle, SPA fallback |
| [operations.cts](../../athergrid-panel/ui/server/operations.cts) | `register(app, d)`; Express/Hono bridge, v2 auth/scoping, metrics, console, identity, extensions, search, software, restart tracking |
| [creation.cts](../../athergrid-panel/ui/server/creation.cts) | `registerCreation`; software versions and dedicated server provisioning |
| [safety.cts](../../athergrid-panel/ui/server/safety.cts) | `createSafety`, `registerSafety`, `needsSafetyBackup`; per-server gates and verified archives before mutations |
| [power.cts](../../athergrid-panel/ui/server/power.cts) | `registerPower`; immediate 202 responses, per-server serial power queue, terminal job history and alerts |
| [notifications.cts](../../athergrid-panel/ui/server/notifications.cts) | `notificationStore`, `registerNotifications`; persisted alert inbox and per-account read/dismiss actions |
| [tasks.cts](../../athergrid-panel/ui/server/tasks.cts) | `createTaskStore`, `registerTaskFeed`; shared persisted task feed for backups, transfers, updates and power actions |
| [server-import.cts](../../athergrid-panel/ui/server/server-import.cts) | `registerServerImport`; streaming file/folder upload, upload policy, staged ZIP import and full directory swap |
| [server-import-zip.cts](../../athergrid-panel/ui/server/server-import-zip.cts) | `inspectServerZip`, `extractServerZip`; JAR identity check and bounded ZIP extraction |
| [releases.cts](../../athergrid-panel/ui/server/releases.cts) | `json`, `resolveRelease`, `downloadRelease`; publisher requests, download validation/checksums/retries |
| [issues.cts](../../athergrid-panel/ui/server/issues.cts) | `registerIssues`, `redact`, `classifyIncident`; monitoring, incident records, AI configuration and diagnosis |
| [recovery.cts](../../athergrid-panel/ui/server/recovery.cts) | `registerRecovery`; encrypted SMTP settings, connection verification, reset tokens and password recovery |
| [session-store.cts](../../athergrid-panel/ui/server/session-store.cts) | `persistentSecret`, `createStore`, `applySessionPolicy`; persistent Express sessions |

### V2 endpoint families

| Endpoint or family | Owner | Purpose |
| --- | --- | --- |
| `GET /api/v2/metrics` | `operations.cts` | Selected service metrics and restart reasons |
| `/api/v2/console/{tail,stream,command}` | `operations.cts` | Log history, SSE stream, RCON commands |
| `/api/v2/identity`, `/api/v2/icon` | `operations.cts` | Name, MOTD, icon reads/updates |
| `/api/v2/online-players`, `/api/v2/players/known` | `operations.cts` | Dashboard player list and known players |
| `/api/v2/marketplace`, `/api/v2/extensions` | `operations.cts` | Compatible marketplace results and installed-JAR metadata |
| `/api/v2/search` | `operations.cts` | Server-scoped search |
| `/api/v2/software`, `/api/v2/software/update-status`, `POST /api/v2/software/update` | `operations.cts` | Release availability, update jobs, progress |
| `GET /api/v2/software/versions`, `POST /api/v2/servers/create` | `creation.cts` | Creation choices and server provisioning |
| `GET /api/v2/power/jobs`, `POST /api/server/power` | `power.cts` | Job status/history and queued start, stop, restart; intercepts the older Express power handler |
| `GET/POST /api/v2/notifications` | `notifications.cts` | Current account's inbox; `read` or `dismiss`, optionally targeting one notification ID |
| `GET /api/v2/tasks` | `tasks.cts` | Shared task history for every signed-in panel user |
| `GET/PATCH /api/v2/upload-settings` | `server-import.cts` | Admin-only file/ZIP size policy |
| `/api/v2/files/upload`, `/api/v2/files/upload-batch/*` | `server-import.cts` | Binary streaming upload and one backup/task per folder or multi-file batch |
| `/api/v2/server-import/{upload,apply,status}` | `server-import.cts` | Stage ZIP, validate, back up and replace stopped server files |
| `/api/v2/issues`, `/api/v2/issues/:id`, `/api/v2/issues/:id/diagnose` | `issues.cts` | Reports, resolution/reopening, diagnosis |
| `/api/v2/ai-settings`, `/api/v2/ai-settings/verify` | `issues.cts` | AI configuration and verification |
| `/api/v2/email-settings`, `/api/v2/email-settings/verify` | `recovery.cts` | SMTP configuration and connection verification |
| `/api/v2/auth/forgot-password`, `/api/v2/auth/reset-password` | `recovery.cts` | Public recovery flow |

The active release resolver handles Paper, Purpur, Folia, Fabric, and Vanilla. Broader engine names in old catalog code or frontend capability detection do not imply that creation supports every listed engine.

## Original Express service

Most existing endpoints are in [athergrid-panel/server.js](../../athergrid-panel/server.js). Go directly to the named helper or route family instead of reading the entire file.

| Area | Search anchors / routes |
| --- | --- |
| Operation locking | `acquireLock`, `releaseLock` |
| Server registry and filesystem roots | `getServersRegistry`, `saveServersRegistry`, `getServerContext`, `getServerDir`, `getPluginsDir`, `getModsDir`, `getBackupDir` |
| Authentication and login rate limits | `requireAuth`, `checkLoginRateLimit`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/status` |
| Minecraft process, RCON, memory | `isMinecraftRunning`, `executeRcon`, `getMemoryAllocation`, `getServiceMemory`, `getServiceUnitDetails` |
| Status and power | `/api/server/status`, `/api/status`, `/api/server/power`, `/api/server/memory` |
| Server hub, selection and deletion | `/api/servers`, `/api/servers/switch`, `DELETE /api/servers/:id` |
| Original console routes | `/api/console/command`, `/api/console/stream`; React uses v2 console routes |
| Players and inventory | `/api/players`, `/api/players/action`, `/api/players/inventory`, `parseMinecraftInventory` |
| Files and path protection | `isBlockedPath`, `resolveSafePath`, `/api/files/{list,read,save,delete,create,move,download,upload}` |
| Backups | `/api/backups`, `/api/backups/create`, `/api/backups/restore`, `/api/backups/download/:name`, `DELETE /api/backups/:name` |
| Server properties | `/api/config`, `validateConfigUpdates` |
| Port records and listening status | `/api/ports`, `/api/ports/:port`, `getCustomPorts`, `saveCustomPorts`, `portIsListening` |
| Worlds | `/api/worlds`, `/api/worlds/set-active`, `/api/worlds/reset-dimension`, `/api/worlds/create` |
| Software state and older catalog | `getSoftwareState`, `saveSoftwareState`, `/api/software`, `/api/software/versions`, `/api/software/catalog` |
| Extension indexing | `computeFileSha1`, `loadInstalledIndex`, `saveInstalledIndex`, `syncDirectoryWithModrinth` |
| Plugin/mod operations | `/api/plugins*`, `/api/mods*`; upload, toggle, delete, URL install, index sync |
| Modrinth | `/api/modrinth/search`, `/api/modrinth/project/:id`, project versions, `/api/modrinth/install` |
| Curated plugin configuration | `/api/plugin-configs/modules`, `/api/plugin-configs/save`, `/api/plugin-configs/files`, `/api/plugin-configs/file` |
| Push notifications | `sendPushNotification`, `/api/push/key`, `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test`; subscriptions belong to active account IDs |
| Domain provisioning | `/api/server/domain`, delegated to `namecom-dns.js` |

The older creation/update/power implementations remain in this file, but their original routes are intercepted by `operations.cts` and `power.cts`. Software switching is rejected by that adapter. `POST /api/server/memory` returns 410 and directs callers to hardware settings.

## Mutation and download guarantees

`registerSafety` runs before API mutations. File edits, extension changes, configuration, ports, world changes, player actions, restore, domain changes, identity edits, server deletion, and non-read-only console commands require a verified snapshot. Hardware allocation edits only change the systemd unit: `hardware-logs.js` saves its original contents for rollback and skips the expensive world archive. Power and software jobs acquire the same per-server gate explicitly. Manual backups share the gate. A failed snapshot prevents the requested mutation. See [backup contents and recovery](../changes/2026-09-22-panel-reliability.md#safety-backups-and-recovery).

Routine graceful start/stop/restart holds the gate but does not archive the server. Already-satisfied start/stop requests complete without a redundant systemctl command. The queue reports waiting/starting/stopping/restarting phases; command failure is preserved in job history. Software replacement and other risky mutations still require their verified snapshots. See [power delay diagnosis](../changes/2026-09-22-panel-refinement.md#power-queue).

The React Files page now uploads raw binary to `/api/v2/files/upload`; this retains the safety backup gate. Multi-file and folder uploads create one verified backup before the batch and preserve browser-provided folder paths within the selected server directory. The legacy base64 `/api/files/upload` remains for older clients. ZIP import requires a matching installed `server.jar` SHA-256, `server.properties`, and a stopped server. It creates a verified archive, extracts into a sibling staging directory, then renames the whole active server directory out of the way and installs the new directory. It preserves panel-owned `.athergrid_*` files, EULA, and managed port/RCON settings. The old full directory remains under `.atherpanel-preimport-*` beside the server root. See [the import contract and recovery path](../changes/2026-09-23-import-and-transfers.md).

`sendPushNotification` records the same real event through `notificationStore` before attempting device delivery. The inbox retains the latest 200 events globally with their active recipient account IDs. Read/clear changes affect only the requesting account. Existing push history is not backfilled. Inbox actions never subscribe/unsubscribe a device.

The creation lock is declared in `server.js` alongside software/backup locks; held locks no longer expire while work is still running. `creation.cts` releases its lock in `finally`. Software downloads use a 15-minute overall limit, a 30-second stalled-read timeout, up to four attempts, and validated HTTP Range resumption. Size, JAR signature, and publisher checksum checks must pass before replacement; the existing JAR remains available if downloading fails.

`namecom-dns.js` creates a direct IPv4 A record and a Minecraft SRV record. It snapshots affected records before replacing conflicting CNAMEs at those exact names, and preserves unrelated records. `PUBLIC_SERVER_IP` selects the VPS address. An SRV target must have address records and must not be an alias: [RFC 2782](https://datatracker.ietf.org/doc/html/rfc2782). Deleting any managed server, including the original `athergrid-main`, snapshots and removes its exact A/SRV records before the registry and files are removed; DNS failure stops deletion. The original server's directory and `minecraft` unit are checked against fixed expected paths. `servers.json` may validly contain `[]` after the final deletion. Creation archives an unregistered directory left by an older deletion under `<SERVERS_DIR>/.deleted-servers/` so the address can be reused. See the [September 23 lifecycle note](../changes/2026-09-23-panel-ui.md#delete-and-reuse-a-server-address).

## Extracted Express modules

These are registered near the end of `server.js`, before its `/api` JSON 404 and older-UI fallback.

| File | API / responsibility |
| --- | --- |
| [accounts.js](../../athergrid-panel/accounts.js) | `createAccounts`, `register`, `authenticate`, `current`; `/api/account`, `/api/users`, `/api/users/:id` |
| [hardware-logs.js](../../athergrid-panel/hardware-logs.js) | `registerHardwareAndLogs`; `/api/server/hardware`, `/api/server/logs`, `/api/server/logs/read` |
| [config-fields.js](../../athergrid-panel/config-fields.js) | `registerConfigFields`; GET/POST `/api/plugin-configs/fields` for generic editable configuration fields |
| [file-copy.js](../../athergrid-panel/file-copy.js) | POST `/api/files/copy`; destination validation and guarded copy |
| [namecom-dns.js](../../athergrid-panel/namecom-dns.js) | `provisionNamecomDns`; shared DNS helper rather than a standalone router |

For changes spanning existing and v2 APIs, check restart tracking and cache invalidation in `operations.cts` as well as the endpoint owner. For filesystem operations, follow the selected server and `resolveSafePath` usage through the handler. Test locations are mapped in the [development guide](../development.md#verification-map).
