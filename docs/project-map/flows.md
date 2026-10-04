# Cross-area flows

[Project map](../PROJECT_MAP.md) · [Entry points](entry-points.md) · [Inventory](inventory.md) · [Architecture](../panel/architecture.md)

Paths are repository-relative. These are source-traced ownership chains; checks are configured, not executed application results.

## Startup and request dispatch

1. `athergrid-panel/ui/package.json` builds browser types/Vite to `dist/`, and `tsconfig.server.json` compiles `.ts` gateway to `.js`, `.cts` operations to `.cjs` under `dist-server/`.
2. `athergrid-panel/server.js` loads dotenv/accounts/registry helpers; installs parsers, persistent sessions/policy and older static assets; requires built `operations.cjs` before original API routes.
3. `ui/server/operations.cts` `register(app, d)` creates Tasks/safety; registers Tasks, asynchronous backups, generic safety and notifications; composes Hono auth/scoping, recovery/creation/features/issues, transfers, power, interception, then `/api/v2` bridge. Extracted Express modules register later before API JSON 404/HTML fallback.
4. `ui/server/index.ts` starts `app.ts` `createApp`. Gateway checks mutation origin, proxies cookies/bodies/scope/SSE to Express and serves built React assets. Unreachable upstream becomes JSON 502.
5. `ui/src/main.tsx` mounts `UIProvider`/`App` and registers the current worker. `App.hash` chooses lazy pages. Vite development proxies `/api` straight to Express.

Check registration order before editing legacy power, backup create/restore, creation, software update/switch or index-sync handlers: newer modules intercept them. Checks: UI `gateway.test.mjs`, `operations.test.mjs`.

## Login and selected server

1. `ui/src/App.tsx` `Login/loadAccount` calls `api.ts` `api` for original auth routes and `/api/account`.
2. `server.js` rate limits login, calls `accounts.js` `authenticate`, regenerates the session and sets account/session version. `session-store.cts` `createStore/applySessionPolicy` persists sessions and remembered-session policy; `accounts.current` checks active status/version.
3. App server selection calls `selectServer`; ordinary requests carry `X-Server-Id`, while `apiUrl` attaches query `serverId` for streams/images/downloads.
4. `server.js` `getServerContext` chooses header, query, then session, with default/first-server fallback. `requireAuth` and v2 middleware reject invalid explicit IDs on scoped routes; global routes have different scope rules.
5. Non-auth 401 dispatches `session-expired`; App clears user/server and returns to login. `useResource` scopes caches/deduplicated reads; `mutate` invalidates caches.

Checks: UI followup/operations/gateway tests and operations `client-requests.test.js`. Shared API changes affect all pages.

## Console and RCON

1. `pages/Console.tsx` consumes shared metrics/server state, `apiUrl` SSE `/api/v2/console/stream`, and `api` tail/command. Transitions pause/reconnect the stream.
2. `operations.cts` validates/normalizes commands; `safety.cts` `needsSafetyBackup` distinguishes read queries from mutations.
3. Injected `server.js` `executeRcon` executes on the selected server. Exact silent `tps` may try `spigot:tps` on the same connection; other silent commands are not repeated.
4. V2 returns raw multiline `response`, `hasOutput`, or a no-text `notice`; the page reconciles replies with SSE history/filters.

Checks: UI `console.test.mjs`, operations `rcon.test.js`. Preserve explicit failures and snapshot classification for unknown commands.

## Files, uploads, and ZIP import

1. `pages/Files.tsx` browses original `/api/files/list`; global selected-root search uses operations `/api/v2/files/search` → `file-search.cts` `searchFiles`. Results carry server-relative paths, limits and unreadable-folder counts; symlinks are skipped.
2. Result actions retain those paths through shared API helpers to `server.js` file handlers or `file-copy.js`. Tasks middleware attaches progress; generic safety acquires a per-server FIFO gate/checkpoint before guarded mutations. `resolveSafePath/isBlockedPath` constrain access; file save uses temporary write/rename. Successful tracked mutations update caches/restart reasons.
   Deletion is intercepted by `file-delete.cts` before generic safety: validate all paths, return 202 with a Task, wait for the shared gate, revalidate, create one snapshot, collapse parent/child selections, and remove asynchronously. Files polls the accepted task and reloads the current folder at completion/failure. A 202 response does not indicate completion.
3. Files streams binary XHR to Express handlers registered by `server-import.cts`. `pages/UploadSettings.tsx` edits admin policy in `data/upload-settings.json`; bytes stage in `data/transfers/`. Single uploads snapshot under the gate; batch start snapshots once, binds account/server/file count, then writes files under the gate. Zero-byte ordinary files count toward progress; finish verifies count, abort/failure updates Tasks.
   Selection first opens a review dialog with the captured destination, list/size, and explicit replacement choice. `overwrite=0` refuses collisions under the gate; `overwrite=1` permits replacement. Users can stop after the current file or retry remaining files without resending confirmed completions. Copy/move destination starts at the browsed folder.
4. ZIP upload calls `server-import-zip.cts` `inspectServerZip`: bounded/path-safe entries, properties and installed `server.jar` identity. ZIP must be non-empty. Tokens/batches are in memory and bound to account/server.
5. Apply requires stopped server/locks, checks state/space, snapshots, extracts to a sibling stage with `extractServerZip`, preserves reserved identity/EULA and enforces managed game/RCON properties. Rename old root to `.atherpanel-preimport-*`, swap stage, attempt rollback on rename failure, then clear caches/mark restart/finish Task. Old root is retained.

Checks: UI files/server-import tests, operations file-save/operations tests, focused Files browser flow in [development](../development.md#verification-map). ZIP import replaces the whole root; snapshot failure blocks mutations.

## Power and startup readiness

1. App `PowerControls` posts `/api/server/power` → `power.cts` `registerPower`, ahead of legacy handler. Persist accepted job/Create Task, deduplicate matching pending action, return 202.
2. Per-server promise chain waits for shared safety gate and checks registry membership. Routine graceful power actions do not archive the whole root.
3. Through operations-injected callbacks, `java-runtime.cts` `preparePower` selects/installs compatible Java, pins executable with unit backup, and repairs managed properties with the required checkpoint. Linux systemctl performs stop/start/restart; `waitForReady` requires RCON for start/restart or fails on process exit/deadline.
4. Persist terminal power/Task state, release gate, emit alerts. `Notifications.tsx` `usePowerNotifications` polls; metrics/`serverState.ts` keeps queued/Starting/Stopping/Restarting consistent for App/Dashboard/Resources/Console.

Checks: UI safety-power/reliability tests and interactions. HTTP 202 means accepted, not ready.

## Backups and restore

1. Management `Backups` calls original URLs → `backups.cts` `registerBackups`, registered before generic safety/legacy routes; it owns 202 and asynchronous Tasks.
2. Wait for safety gate; `checkpoint` snapshots outside game root with rsync against a previous immutable snapshot or verified tar fallback. Live world saves pause/flush and are re-enabled in cleanup.
3. Create releases gate after copying, compresses outside it, verifies archive and atomically publishes in server backups.
4. Restore requires stopped server; `validateBackupEntries` rejects unsafe paths/links/special files. Stage extraction; full archive replaces root, legacy partial archive preserves unarchived files. Preserve managed properties/backups and retain previous root or roll back swap failure.
5. Callback clears caches/marks restart; Task/alert report result. Listing/download/delete remain original Express. `auto-backup.sh` is a separate full-root archive helper with verification/exclusions/retention.

Checks: UI reliability/safety-power tests. See [recovery guidance](../changes/2026-09-30-pixelplop-reliability.md#snapshots-and-backup-recovery).

## Creation, software, Java, and DNS

1. CreateServer versions/create endpoints → operations → `creation.cts` `registerCreation`. Old creation URL rewrites to v2. Validate/lock, `releases.cts` `resolveRelease/downloadRelease`, `java-runtime.cts` `ensureJava`, `archiveOrphanServerDir`, game/service/registry/DNS helpers.
2. ServerSettings `SoftwareUpdates` → operations software/update-status/Java endpoints. Update jobs validate downloads before replacement and share locking/safety/Tasks; releases owns retries, Range continuation, JAR/checksum verification.
3. `namecom-dns.js` provisions direct A/SRV records and exact-name cleanup. `server.js` deletion removes DNS before registry/files; DNS failure stops deletion. Creation archives orphan game directories so a deleted address can be reused.

Creation supports actual release-resolver engines, not every name in capability detection. Adapter rejects engine switching. Checks: UI creation-orphans/software-update/download-resume/reliability tests; operations DNS tests.

## Extensions, incidents, and recovery

1. Extensions uses `capabilities.ts`, v2 marketplace/index reads and existing plugin/mod/Modrinth/config APIs; ServerSettings consumes its config screen.
2. Operations returns local descriptors and schedules index reconciliation. `server.js` `syncDirectoryWithModrinth` delegates to the same `extension-index.cts` `syncInstalledIndex`/`readDescriptor`: bounded metadata, streamed hashes, persisted `.athergrid_installed.json`. Verified hashes differ from unverified name associations; ambiguous binaries stay custom.
3. Express mutations/config preserve guards/safety; adapter tracks selected successful changes; `config-fields.js` adds revision-checked forms. Frontend polls completion.
4. Operations calls `issues.cts` `registerIssues`, starting background scans/redaction/diagnosis/config/usage persistence. Dashboard embeds Issues; Settings embeds AISettings.
5. `recovery.cts` owns encrypted SMTP, hashed reset tokens, account-password updates/session-version invalidation; EmailSettings/Recovery consume these routes.

Checks: UI reliability/followup/operations tests and operations suite. Shared index changes affect legacy and v2 consumers.

## Tasks, alerts, and PWA

1. Operations creates one `tasks.cts` `createTaskStore`, registers feed/request middleware and passes it to jobs/safety. `data/tasks.json` retains progress/history; interrupted tasks fail on startup.
2. Real events call server `sendPushNotification`, which records recipient inbox entries through `notifications.cts` `notificationStore` before device delivery. Read/dismiss is per account; Tasks is shared among signed-in users.
3. NotificationCenter polls inbox/Tasks. Notifications separately manages device subscription/reattachment/power toasts. `ui/public/sw.js` handles push/click and retires old caches without API/HTML caching.
4. PwaWelcome/`pwa.ts` owns install prompts and per-visit continuation; standalone mode bypasses welcome. Transfer cleanup/indexing/issue scans run within operations.

Checks: UI notifications/followup tests, operations push tests. Inbox actions do not subscribe a device.

## Build and release

1. Use package-specific [commands](../development.md); build UI/server modules before adapter tests or Express startup.
2. `ui/README.md` describes packaging; `ui/deploy.sh` extracts Linux release, installs runtime dependencies, switches current/adapter symlinks and runs `patch_operations.py` for Express registration/session patches.
3. Script manages gateway unit/Nginx, restarts panel services, checks health/bundle/original Minecraft PID; optional reviewed backend payload requires expected hashes. Rollback restores previous links/config/backend copies.
4. Older workspace/refinement scripts are separate historical paths. See [deployment ownership](../development.md#deployment-source-map) for limits/prerequisites. No deployment or live smoke ran for this map review.
