# Backend map

[Project map](../PROJECT_MAP.md) · [Documentation index](../README.md) · [Architecture](architecture.md) · [Frontend](frontend.md)

Use route strings and function names below as search anchors. The operations service mixes original Express routes with newer Hono handlers; [registration order](architecture.md#route-registration-order-matters) determines which implementation receives a request.

Ownership, imports/registrations, shared-helper consumers and representative safety/job flows rechecked on 2026-10-03. The [complete entry-point catalog](../project-map/entry-points.md) distinguishes owners from intercepted handlers; the [inventory](../project-map/inventory.md) accounts for each file. Source review does not establish live runtime correctness.

## Gateway and newer operation modules

October 4 owner: [file-delete.cts](../../athergrid-panel/ui/server/file-delete.cts) `registerFileDelete`, called from operations before generic safety and the retained original delete handler. [file-delete.test.mjs](../../athergrid-panel/ui/tests/file-delete.test.mjs) verifies acceptance, shared backup/gate ownership, invalid selections and failures.

All paths in this table are under `athergrid-panel/ui/server/`.

| File | Entry points and ownership |
| --- | --- |
| [index.ts](../../athergrid-panel/ui/server/index.ts) | Starts gateway on loopback; reads `PORT` and `OPERATIONS_URL` |
| [app.ts](../../athergrid-panel/ui/server/app.ts) | `createApp`; `/healthz`, `/api/*` proxy, origin checks, headers, static bundle, SPA fallback |
| [operations.cts](../../athergrid-panel/ui/server/operations.cts) | `register(app, d)`; Express/Hono bridge, v2 auth/scoping, metrics, console, identity, extensions, search, software, restart tracking |
| [creation.cts](../../athergrid-panel/ui/server/creation.cts) | `registerCreation`; software versions and dedicated server provisioning |
| [safety.cts](../../athergrid-panel/ui/server/safety.cts) | `createSafety`, `lock`, `checkpoint`, `registerSafety`, `needsSafetyBackup`; FIFO gate and complete immutable snapshots before mutations |
| [power.cts](../../athergrid-panel/ui/server/power.cts) | `registerPower`; immediate 202 responses, per-server serial power queue, terminal job history and alerts |
| [backups.cts](../../athergrid-panel/ui/server/backups.cts) | `registerBackups`, `validateBackupEntries`; full backup/restore jobs, archive validation and stopped-root swap |
| [java-runtime.cts](../../athergrid-panel/ui/server/java-runtime.cts) | `recommendedJava`, `ensureJava`, `preparePower`, `waitForReady`; compatible Java installation, unit pinning, managed port/RCON repair and startup readiness |
| [extension-index.cts](../../athergrid-panel/ui/server/extension-index.cts) | `readDescriptor`, `needsIndex`, `syncInstalledIndex`; bounded JAR reads, streamed hashes and marketplace reconciliation |
| [notifications.cts](../../athergrid-panel/ui/server/notifications.cts) | `notificationStore`, `registerNotifications`; persisted alert inbox and per-account read/dismiss actions |
| [tasks.cts](../../athergrid-panel/ui/server/tasks.cts) | `createTaskStore`, `registerTaskFeed`; shared persisted task feed for backups, transfers, updates and power actions |
| [server-import.cts](../../athergrid-panel/ui/server/server-import.cts) | `registerServerImport`; streaming file/folder upload, upload policy, staged ZIP import and full directory swap |
| [file-search.cts](../../athergrid-panel/ui/server/file-search.cts) | `searchFiles`; asynchronous recursive name/path search, server-relative results and explicit traversal limits |
| [server-import-zip.cts](../../athergrid-panel/ui/server/server-import-zip.cts) | `inspectServerZip`, `extractServerZip`; JAR identity check and bounded ZIP extraction |
| [releases.cts](../../athergrid-panel/ui/server/releases.cts) | `json`, `resolveRelease`, `downloadRelease`; publisher requests, download validation/checksums/retries |
| [issues.cts](../../athergrid-panel/ui/server/issues.cts) | `registerIssues`, `redact`, `classifyIncident`; monitoring, incident records, AI configuration and diagnosis |
| [recovery.cts](../../athergrid-panel/ui/server/recovery.cts) | `registerRecovery`; encrypted SMTP settings, connection verification, reset tokens and password recovery |
| [session-store.cts](../../athergrid-panel/ui/server/session-store.cts) | `persistentSecret`, `createStore`, `applySessionPolicy`; persistent Express sessions |

### V2 endpoint families

| Endpoint or family | Owner | Purpose |
| --- | --- | --- |
| `GET /api/v2/metrics` | `operations.cts` | Selected service metrics and restart reasons |
| `/api/v2/console/{tail,stream,command}` | `operations.cts`, `server.js` `executeRcon` | Log history/SSE and validated RCON commands; raw multiline `response`, `hasOutput`, explicit `notice` for empty replies |
| `/api/v2/identity`, `/api/v2/icon` | `operations.cts` | Name, MOTD, icon reads/updates |
| `/api/v2/online-players`, `/api/v2/players/known` | `operations.cts` | Dashboard player list and known players |
| `/api/v2/marketplace`, `/api/v2/extensions` | `operations.cts` | Compatible marketplace results and installed-JAR metadata |
| `POST /api/{plugins,mods}/sync-index` | `operations.cts`, `extension-index.cts` | Immediate 202; reconcile installed files in the background |
| `/api/v2/search` | `operations.cts` | Global player, extension and setting search |
| `GET /api/v2/files/search?q=…` | `operations.cts`, `file-search.cts` | Search all selected-server folders by name/path; never follows symlinks or reads file contents |
| `/api/v2/software`, `/api/v2/software/update-status`, `POST /api/v2/software/update` | `operations.cts` | Release availability, update jobs, progress |
| `GET /api/v2/software/versions`, `POST /api/v2/servers/create` | `creation.cts` | Creation choices and server provisioning |
| `GET /api/v2/power/jobs`, `POST /api/server/power` | `power.cts` | Job status/history and queued start, stop, restart; intercepts the older Express power handler |
| `GET /api/v2/java` | `java-runtime.cts`, registered in `operations.cts` | Recommended, installed and configured Java majors |
| `POST /api/backups/{create,restore}` | `backups.cts` | Immediate 202 and task progress; intercepts the original Express handlers |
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
| Backup reads/deletion | `/api/backups`, `/api/backups/download/:name`, `DELETE /api/backups/:name`; create/restore are intercepted by `backups.cts` |
| Server properties | `/api/config`, `validateConfigUpdates` |
| Port records and listening status | `/api/ports`, `/api/ports/:port`, `getCustomPorts`, `saveCustomPorts`, `portIsListening` |
| Worlds | `/api/worlds`, `/api/worlds/set-active`, `/api/worlds/reset-dimension`, `/api/worlds/create` |
| Software state and older catalog | `getSoftwareState`, `saveSoftwareState`, `/api/software`, `/api/software/versions`, `/api/software/catalog` |
| Extension index adapters | `loadInstalledIndex`, `saveInstalledIndex`; `syncDirectoryWithModrinth` delegates to `extension-index.cts` |
| Plugin/mod operations | `/api/plugins*`, `/api/mods*`; upload, toggle, delete, URL install, index sync |
| Modrinth | `/api/modrinth/search`, `/api/modrinth/project/:id`, project versions, `/api/modrinth/install` |
| Curated plugin configuration | `/api/plugin-configs/modules`, `/api/plugin-configs/save`, `/api/plugin-configs/files`, `/api/plugin-configs/file` |
| Push notifications | `sendPushNotification`, `/api/push/key`, `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test`; subscriptions belong to active account IDs |
| Domain provisioning | `/api/server/domain`, delegated to `namecom-dns.js` |

The older creation/update/power implementations remain in this file, but their original routes are intercepted by `operations.cts` and `power.cts`. Software switching is rejected by that adapter. `POST /api/server/memory` returns 410 and directs callers to hardware settings.

## Mutation and download guarantees

`POST /api/files/delete` accepts `{ paths: string[] }` (1–500) or legacy `{ path }` and returns HTTP 202 with a persisted task. The job validates the full selection before acceptance, checks it again after the shared gate and snapshot, takes one complete safety backup, removes overlapping descendants/duplicates, then uses asynchronous recursive removal. The root and `server.jar` are protected. Failed backups delete nothing; later failures report partial completion. Files polls Tasks and reloads its current folder only at terminal state. Safety copying can still take time; selection size no longer multiplies that cost.

Uploads with `overwrite=0` reject an existing destination under the shared gate with HTTP 409; `overwrite=1` allows the usual backed-up atomic replacement. Older clients omitting the flag retain the established behavior. The destination is revalidated before publishing staged bytes. See [October 4 source and live evidence](../changes/2026-10-04-files-and-minekube.md).

File search scans the entire selected root asynchronously, matches case-insensitive relative paths, and skips symlinks. It returns at most 500 matches, visits at most 100,000 entries and spends at most ten seconds traversing; `truncated`/`limit` report incomplete searches, and `skippedDirectories` reports unreadable folders. The Files page debounces input by 250ms, shows full paths, and uses them for every result action. Ordinary binary uploads accept zero-byte files, including batch members; ZIP imports still require a non-empty archive. See [October 2 verification](../changes/2026-10-02-files-search-and-upload.md).

Console commands normalize a leading slash and reject CR/LF/NUL or more than 1,000 characters before execution. Read-only list/TPS/version/plugin/help queries (including supported vanilla namespaces), whitelist/ban lists, seed, time queries and one-argument gamerule reads skip safety copying. Mutating and unknown plugin commands retain snapshots. If exact `tps` returns no RCON text, `executeRcon` tries `spigot:tps` on the same connection and accepts only a TPS response; other silent commands are not repeated. Empty v2 replies are no longer replaced with fabricated command output. See [console evidence](../changes/2026-09-30-console-and-status.md).

`registerSafety` guards risky API mutations. File edits, extension changes, configuration, ports, worlds, player actions, domain changes, identity edits, deletion, and non-read-only console commands require a complete snapshot. Hardware allocation edits back up their systemd unit in `hardware-logs.js`. Power, software, and backup jobs explicitly share the FIFO gate. `backups.cts` is registered before the generic safety middleware to own its asynchronous lifecycle. A failed snapshot blocks the mutation.

On hosts with `rsync`, safety copies the full root to `data/safety-backups/<id>/<timestamp-id>/server/`, excluding nested `backups/`, `logs/`, and software-update temporary files. Unchanged files link to a previous complete snapshot, never to live files. Protected `metadata.json` records completeness, server registry details and the service unit. Hosts without rsync retain the verified tar fallback. No compression runs inside a normal save. `/api/files/save` uses a temporary file and atomic rename; request-bound saves expose waiting/copying/saving phases in Tasks. Manual full backups release the gate after the immutable copy, compress and verify in the background, then rename the final archive. Full restore validates paths/types and swaps a staged root while stopped; legacy partial archives retain unarchived files. See [current recovery details](../changes/2026-09-30-pixelplop-reliability.md#snapshots-and-backup-recovery).

Routine graceful power actions hold the gate without a whole-server archive. Already-satisfied requests skip redundant systemctl commands. Before startup, `preparePower` installs/selects the compatible Java runtime and backs up the original unit before pinning its executable, preserving heap/CPU flags. Managed game/RCON repairs require a full snapshot. Start/restart completes only when RCON responds; an exited/restarted process or three-minute readiness deadline produces a failed job. Tasks report runtime installation and Minecraft loading phases. See [runtime and live evidence](../changes/2026-09-30-pixelplop-reliability.md).

Installed-extension reads return local descriptor data immediately and trigger background indexing when JAR identity or index coverage changes. The descriptor remains `name`; `modrinth.title` preserves the indexed marketplace title, so Minekube Connect can display/search by that title while retaining its internal name `connect`. Hashes stream without buffering entire JARs; bounded publisher requests reconcile verified versions/icons. Unique exact name matches may supply a project/icon while remaining explicitly unverified; ambiguous or unpublished plugins stay custom. Changed files are rehashed and removed files pruned. The React view polls completion; both legacy and v2 consumers use the same persisted index.

The React Files page uploads raw binary to `/api/v2/files/upload` under the safety gate. Multi-file and folder uploads create one complete snapshot before the batch and preserve browser-provided paths within the selected directory. The legacy base64 `/api/files/upload` remains for older clients. ZIP import requires a matching installed `server.jar` SHA-256, `server.properties`, and a stopped server. It snapshots the current root, extracts into a sibling stage, then swaps the whole directory. It preserves panel-owned `.athergrid_*` files and EULA, and enforces the managed game port, RCON port/password and enabled RCON even if the imported properties disabled it. The old full directory remains under `.atherpanel-preimport-*` beside the server root. See [the import contract and recovery path](../changes/2026-09-23-import-and-transfers.md).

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

## Shared relationships and verification

`server.js` composes Express sessions/auth, registry/roots/RCON/software, legacy APIs and extracted modules, passing helpers to operations `register(app, d)` before old API registrations. Gateway `index.ts` calls `app.ts` `createApp` in a separate process; mounted operation modules execute inside Express.

Operations creates one safety service/Task store for request-bound mutations and asynchronous backup/power/software/transfers. Java runtime is shared by creation/power and backup managed properties; releases by creation/software; extension index by original/v2 readers. These consumers define shared-fix verification scope. [Flows](../project-map/flows.md) trace boundaries.

Backend owns account/session/job/task/inbox/restart JSON, encrypted SMTP/AI settings, upload policy/staging, registry and external game files; see [stored data](architecture.md#stored-data). Job acceptance (202) differs from completion/readiness. Auth/scoping and registration order must be preserved.

Configured checks: operations `rtk npm run check`/`rtk npm test`; UI `rtk npm run build` then `rtk npm test`. See [specific scopes](../development.md#verification-map). Host integration needs Linux services/permissions/files/RCON/provider settings. No build/tests/live smoke/deployment ran for this map review.
