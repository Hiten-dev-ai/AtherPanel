# AtherPanel project map

Stable source-navigation entry point. Resolve behavior here, then read the owning area, implementation, and immediate callers.

## Context and coverage

AtherPanel manages Minecraft provisioning, console/RCON, files, extensions, worlds, backups, power, accounts, and incidents. The current panel uses React 19/TypeScript/Vite, a Hono gateway, and Express operations. Persistence is JSON and disk-backed sessions. `web/` is an independent website starter.

Root: this repository (`.`); three independent npm packages, no root workspace manifest. Navigation baseline reviewed **2026-10-03** on `main`, base commit `464ba0dcf728545f61baf00d9519d0eb71bc0b56`, canonical GitHub repository `Hiten-dev-ai/AtherPanel` (confirmed with `gh`; origin updated from its former `Athergrid-Pannel` URL). Initial working tree was clean; this task changes documentation only. No repository/parent `AGENTS.md` was present. Session instructions require Project Map, `rtk`, and `gh` for repository management.

**Coverage:** all 178 first-party files are individually mapped: the 175-file navigation baseline plus the file-delete owner, its tests, and the October 4 change record. Hidden/ignored boundaries were checked at the baseline. Ownership, entry points, imports/registrations, command definitions, and representative flows were source-reviewed. This is navigation coverage, not an exhaustive correctness audit. Dependencies, generated output, runtime contents, binary internals, and the separate DealFlow reference implementation were not source-reviewed.

Incremental review **2026-10-04** covers Files, upload replacement, installed-extension identity, their immediate backend/Tasks consumers, and deployment/Minekube evidence. The baseline remains October 3; its documentation-only statement describes that earlier change. See [current fixes and verification](changes/2026-10-04-files-and-minekube.md).

Read this index, then [architecture](panel/architecture.md), the relevant area below, and [verification commands](development.md). [Reference notes](reference-notes.md) separate historical evidence and proposed features from current implementation.

## Behavior-to-owner lookup

Linked files resolve from this document. The [entry-point catalog](project-map/entry-points.md) lists all HTTP registrations, hash routes and background entry points, including intercepted older handlers.

| Behavior / search terms | Owner / searchable symbol | Immediate caller or consumer | Detail / configured check |
| --- | --- | --- | --- |
| Login, sessions, account preferences | [accounts.js](../athergrid-panel/accounts.js) `createAccounts/current/authenticate/register`; [session-store.cts](../athergrid-panel/ui/server/session-store.cts) `createStore/applySessionPolicy` | `server.js` auth/session setup; `ui/src/App.tsx` `loadAccount`; `pages/Settings.tsx` | [Session flow](project-map/flows.md#login-and-selected-server); UI `followup.test.mjs`, `operations.test.mjs` |
| Navigation, server hub, selection, layout | [App.tsx](../athergrid-panel/ui/src/App.tsx) `navigation/hash/ServerHub`; [styles.css](../athergrid-panel/ui/src/styles.css) | `src/main.tsx`; lazy pages; `api.ts` `selectServer` | [Frontend](panel/frontend.md); UI build, `ui-interactions.mjs` |
| Fetch, cache, server scope, metrics polling | [api.ts](../athergrid-panel/ui/src/api.ts) `api/apiUrl/mutate/useResource`; [metrics.tsx](../athergrid-panel/ui/src/metrics.tsx) `MetricsProvider` | App, feature pages, Notifications | [Frontend relationships](panel/frontend.md#relationships-contracts-and-verification); gateway/adapter tests |
| Start/stop/restart, queued jobs, Restarting | [power.cts](../athergrid-panel/ui/server/power.cts) `registerPower`; [serverState.ts](../athergrid-panel/ui/src/serverState.ts) `serverState` | `operations.cts`; App `PowerControls`; Notifications `usePowerNotifications`; metrics/dashboard/console | [Power flow](project-map/flows.md#power-and-startup-readiness); `safety-power.test.mjs`, `reliability.test.mjs` |
| Console, SSE, TPS replies, commands | [operations.cts](../athergrid-panel/ui/server/operations.cts) `/api/v2/console/*`; [server.js](../athergrid-panel/server.js) `executeRcon` | `pages/Console.tsx`; safety `needsSafetyBackup` | [Console flow](project-map/flows.md#console-and-rcon); `console.test.mjs`, operations `rcon.test.js` |
| File browser/search/save/copy/move | [file-search.cts](../athergrid-panel/ui/server/file-search.cts) `searchFiles`; `server.js` `resolveSafePath`, `/api/files/*`; [file-copy.js](../athergrid-panel/file-copy.js) | operations search route; `pages/Files.tsx`; safety/Tasks middleware | [File flow](project-map/flows.md#files-uploads-and-zip-import); `files.test.mjs`, operations `file-save.test.js`/`operations.test.js` |
| Slow delete, bulk selection, background deletion | [file-delete.cts](../athergrid-panel/ui/server/file-delete.cts) `registerFileDelete` | operations before generic safety; Files confirmation/progress; shared safety/Tasks | [Delete and upload fixes](changes/2026-10-04-files-and-minekube.md); `file-delete.test.mjs`, Files browser flow |
| Binary/folder upload, empty files, ZIP import, upload policy | [server-import.cts](../athergrid-panel/ui/server/server-import.cts) `registerServerImport`; [server-import-zip.cts](../athergrid-panel/ui/server/server-import-zip.cts) `inspectServerZip/extractServerZip` | operations; Files; `pages/UploadSettings.tsx`; Tasks drawer | [Transfer flow](project-map/flows.md#files-uploads-and-zip-import); `files.test.mjs`, `server-import.test.mjs` |
| Safe mutations, immutable snapshots, serialization | [safety.cts](../athergrid-panel/ui/server/safety.cts) `createSafety/registerSafety/needsSafetyBackup` | operations; power/backup/software/transfer jobs; guarded Express routes | [Backend constraints](panel/backend.md#mutation-and-download-guarantees); `safety-power.test.mjs`, `reliability.test.mjs` |
| Full backup/restore, worlds | [backups.cts](../athergrid-panel/ui/server/backups.cts) `registerBackups/validateBackupEntries`; server world/backup-read routes | operations; `pages/Management.tsx` `Backups/Worlds` | [Backup flow](project-map/flows.md#backups-and-restore); reliability/safety tests |
| Create server, reusable address, versions | [creation.cts](../athergrid-panel/ui/server/creation.cts) `registerCreation/archiveOrphanServerDir`; [releases.cts](../athergrid-panel/ui/server/releases.cts) `resolveRelease/downloadRelease` | operations; `pages/CreateServer.tsx`; Java/DNS helpers | [Creation flow](project-map/flows.md#creation-software-java-and-dns); `creation-orphans.test.mjs`, software tests |
| Software update, Java compatibility/readiness | operations `/api/v2/software/*`; [java-runtime.cts](../athergrid-panel/ui/server/java-runtime.cts) `ensureJava/preparePower/waitForReady` | `pages/ServerSettings.tsx` `SoftwareUpdates`; creation/power/backup modules | [Software flow](project-map/flows.md#creation-software-java-and-dns); `software-update.test.mjs`, `download-resume.test.mjs`, reliability tests |
| Plugins/mods, marketplace, installed index, plugin forms | [extension-index.cts](../athergrid-panel/ui/server/extension-index.cts) `readDescriptor/syncInstalledIndex`; operations marketplace; server mutations; [config-fields.js](../athergrid-panel/config-fields.js) `registerConfigFields` | `pages/Extensions.tsx`; server `syncDirectoryWithModrinth`; ServerSettings | [Index flow](project-map/flows.md#extensions-incidents-and-recovery); reliability/operations tests |
| Hardware, ports, properties, logs, players | [hardware-logs.js](../athergrid-panel/hardware-logs.js) `registerHardwareAndLogs`; server `/api/ports*`, `/api/config`, `/api/players*` | Management; ServerSettings; Dashboard | [Backend](panel/backend.md#original-express-service); operations suite, UI interactions |
| Delete server, Name.com A/SRV | server `DELETE /api/servers/:id`; [namecom-dns.js](../athergrid-panel/namecom-dns.js) `provisionNamecomDns/removeNamecomDns` | App server hub; creation; `/api/server/domain` | [Lifecycle](project-map/flows.md#creation-software-java-and-dns); operations `dns.test.js` |
| Incidents, monitoring, Gemini | [issues.cts](../athergrid-panel/ui/server/issues.cts) `registerIssues/redact/classifyIncident` | operations; `pages/Issues.tsx` in Dashboard; AISettings in Settings | [Background flow](project-map/flows.md#extensions-incidents-and-recovery); `followup.test.mjs` |
| SMTP, forgot/reset password | [recovery.cts](../athergrid-panel/ui/server/recovery.cts) `registerRecovery` | operations; EmailSettings/Recovery; account store | [Recovery flow](project-map/flows.md#extensions-incidents-and-recovery); `operations.test.mjs` |
| Tasks, inbox, push, PWA install | [tasks.cts](../athergrid-panel/ui/server/tasks.cts) `createTaskStore/registerTaskFeed`; [notifications.cts](../athergrid-panel/ui/server/notifications.cts) `notificationStore/registerNotifications`; server `sendPushNotification` | jobs; NotificationCenter/Notifications/PwaWelcome; `ui/public/sw.js` | [Alerts flow](project-map/flows.md#tasks-alerts-and-pwa); notification/push tests |
| Shared controls/dialogs/selects/scroll lock | [ui.tsx](../athergrid-panel/ui/src/ui.tsx) `UIProvider/useUI`; [Select.tsx](../athergrid-panel/ui/src/Select.tsx); [scrollLock.ts](../athergrid-panel/ui/src/scrollLock.ts) `lockPageScroll` | App and feature/settings pages | [Frontend](panel/frontend.md); UI build/interactions |
| Gateway, API proxy, static assets | [app.ts](../athergrid-panel/ui/server/app.ts) `createApp`; [index.ts](../athergrid-panel/ui/server/index.ts) | Nginx; gateway startup; operations loopback | [Startup](project-map/flows.md#startup-and-request-dispatch); `gateway.test.mjs` |
| Older UI, website, assets, build/release | `athergrid-panel/public/`; `web/src/App.tsx`; `ui/deploy.sh`/`patch_operations.py` | Express static middleware; website `main.tsx`; Linux release | [Support areas](project-map/support.md); [development](development.md) |

## Architecture and area index

Browser → Nginx → Hono gateway → Express session/scoping → mounted Hono or original Express handler → Minecraft files/RCON/systemd or external integration → JSON/SSE/task result. Vite development sends `/api` directly to Express. Newer operation modules execute inside Express, not another service.

| Area | Roots / entry points | Detail | Main relationships |
| --- | --- | --- | --- |
| Current React panel | `athergrid-panel/ui/src/`, `ui/public/`, `ui/index.html` | [Frontend](panel/frontend.md) | Shared API/metrics/UI feed pages; worker/manifest/assets serve PWA |
| Gateway and operations | `athergrid-panel/ui/server/`, `athergrid-panel/server.js`, root helpers | [Backend](panel/backend.md), [architecture](panel/architecture.md) | Gateway proxies; Express owns sessions/host helpers; adapter composes safety/jobs/features |
| Older panel | `athergrid-panel/public/` | [Support](project-map/support.md#older-panel-and-assets) | Express serves layered scripts/styles; same backend |
| Website | `web/` | [Support](project-map/support.md#website-package) | Independent starter/build/lint; no panel API integration |
| Configuration, tests, scripts, docs | Three package manifests/locks; `athergrid-panel/scripts/`, both test roots, `docs/`, root notes | [Support](project-map/support.md#configuration-tests-release-and-docs), [development](development.md) | UI build supplies required Express modules; Linux scripts manage release/services |
| Reference checkout | `.reference-dealflow/` | [Boundary](project-map/support.md#reference-and-generated-boundaries) | Ignored nested Git checkout of DealFlow; design reference, no panel runtime registration |

File-level coverage: [inventory](project-map/inventory.md). Actual boundary chains: [flows](project-map/flows.md). Exact registration names: [entry points](project-map/entry-points.md).

## Runtime and operational context

- [Startup](project-map/flows.md#startup-and-request-dispatch): build `athergrid-panel/ui/` before Express, which requires built `operations.cjs`/`session-store.cjs`. Operations defaults to loopback 5055; gateway to 5057.
- [Configuration](development.md#configuration-lookup): operations loads dotenv from its working directory; systemd supplies its environment file. Registry supplies per-server fields. Selection uses header, query, then session; SMTP/AI/upload policy are runtime JSON.
- [Storage](panel/architecture.md#stored-data): operations owns registry, `data/`, push state and external game directories. No AtherPanel SQL migrations exist; reference migrations belong to DealFlow.
- [Commands/prerequisites](development.md#packages-and-setup-order): packages install independently. UI build checks browser types, bundles Vite, and compiles NodeNext `.cts` to `.cjs`/`.ts` to `.js`; adapter tests consume built output. Real operations require Linux services/permissions.
- [Deployment](development.md#deployment-source-map): `ui/deploy.sh` and `patch_operations.py` own release switching, registration, health checks, and rollback. Documented deployment commands are not authorization to execute them.

## Coverage and verification

The inventory covers tracked/relevant non-ignored untracked files, dotfiles, assets, tests, configuration, docs, and scripts. Ignored-area enumeration found dependencies/output/artifacts and the reference checkout, not extra AtherPanel source. Runtime contents were not read. No inaccessible AtherPanel source or cyclic links were encountered.

Reviewed: package/config definitions, source entry points, area ownership anchors, immediate callers/consumers, HTTP registration/order, representative startup/session/console/file/power/backup/creation/index/alert/release chains, and test definitions. Binary assets were checked by path/consumer, not decoded.

October 3 baseline checks: 175 inventory rows reconciled in both directions; 734 local links and 59 anchors across 20 docs; 138 route registrations reconciled across 15 source files; 57 source-symbol anchors checked across 21 files; Markdown whitespace and `rtk git diff --check` passed. That documentation-only review did not run application tests or deployment.

October 4 incremental checks: 178 inventory rows reconciled, local documentation links/anchors checked, delete registration/owner added, production build and 57 automated tests passed. Files/Extensions browser checks and authenticated live file actions passed; the broader console browser smoke stopped at its auto-scroll assertion. The panel was deployed through `ssh athergrid`; [dated evidence and limits](changes/2026-10-04-files-and-minekube.md) record release, backup, tunnel and live results.

Maintain inventory rows, behavior destinations, registrations, relationships, contracts, flows and affected checks with source changes. Re-check mapped owners/consumers before editing. Record the area actually reviewed; do not refresh the full-baseline date after a narrow change. Classify excluded families explicitly and keep secrets/runtime contents out of maps.
