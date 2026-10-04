# Entry-point catalog

[Project map](../PROJECT_MAP.md) · [Backend](../panel/backend.md) · [Frontend](../panel/frontend.md) · [Flows](flows.md)

Source registration catalog reviewed **2026-10-03**: **138 registration entries** across 15 files, including duplicate/intercepted handlers and gateway wildcard routes. These are not 138 unique API endpoints. Methods/paths are expanded from actual literal registrations, the status-route array, backup action loop, and plugin/mod sync loop. `ALL` denotes Hono's `app.all`. Query/body contracts, authentication/scoping and middleware constraints remain in the owning implementation and backend map. Application requests/tests were not executed here.

## Dispatch and registration

October 4 incremental update: **139 registration entries across 16 owner files**. The additional registration intercepts the existing delete URL; unique endpoint count does not increase. Tests/live evidence are in [the dated change record](../changes/2026-10-04-files-and-minekube.md).

`registerFileDelete` registers alongside backup jobs before generic safety middleware. It owns its gate/checkpoint and asynchronous lifecycle after HTTP 202. Generic safety must not wrap this response or release the job's gate.

`server.js` first installs parsers/session policy/static assets, then calls built `operations.cjs` before original API routes. `operations.cts` mounts task/safety/job routes on Express and a Hono router through `getRequestListener`; v2 auth/scoping runs inside that router. Backups register before generic safety middleware. Power/transfer handlers and legacy rewrite/block routes precede the final `/api/v2` bridge. Account/hardware/config/copy modules register near the end of `server.js`, before `/api` JSON 404 and older HTML fallback.

Gateway `app.ts` proxies `/api/*`, serves built assets and resolves extensionless paths to SPA HTML. Its `/healthz` is separate from operations. Vite development bypasses gateway through its API proxy. Look up actual callers in the [frontend screen/API table](../panel/frontend.md#pages-and-feature-ownership) and [flows](flows.md); consumers are current pages, older public scripts, gateway, or background helpers as documented there.

## athergrid-panel/server.js

Owner: [Express composition root](../../athergrid-panel/server.js). Immediate caller/consumers: Operations startup; gateway/current and older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| POST | `/api/auth/login` | Owned here |
| POST | `/api/auth/logout` | Owned here |
| GET | `/api/auth/status` | Owned here |
| GET | `/api/push/key` | Owned here |
| POST | `/api/push/subscribe` | Owned here |
| POST | `/api/push/unsubscribe` | Owned here |
| POST | `/api/push/test` | Owned here |
| GET | `/api/server/status` | Owned here |
| GET | `/api/status` | Owned here |
| POST | `/api/server/power` | Earlier module intercepts this older handler; see dispatch above |
| GET | `/api/servers` | Owned here |
| POST | `/api/servers/switch` | Owned here |
| POST | `/api/servers/create` | Earlier module intercepts this older handler; see dispatch above |
| DELETE | `/api/servers/:id` | Owned here |
| POST | `/api/console/command` | Owned here |
| GET | `/api/console/stream` | Owned here |
| GET | `/api/players/inventory` | Owned here |
| GET | `/api/players` | Owned here |
| POST | `/api/players/action` | Owned here |
| GET | `/api/files/list` | Owned here |
| GET | `/api/files/read` | Owned here |
| POST | `/api/files/save` | Owned here |
| POST | `/api/files/delete` | Intercepted by file-delete.cts; old synchronous handler retained |
| POST | `/api/files/create` | Owned here |
| POST | `/api/files/move` | Owned here |
| GET | `/api/files/download` | Owned here |
| POST | `/api/files/upload` | Owned here |
| GET | `/api/backups` | Owned here |
| POST | `/api/backups/create` | Earlier module intercepts this older handler; see dispatch above |
| POST | `/api/backups/restore` | Earlier module intercepts this older handler; see dispatch above |
| GET | `/api/backups/download/:name` | Owned here |
| DELETE | `/api/backups/:name` | Owned here |
| GET | `/api/config` | Owned here |
| POST | `/api/config` | Owned here |
| GET | `/api/ports` | Owned here |
| POST | `/api/ports` | Owned here |
| DELETE | `/api/ports/:port` | Owned here |
| GET | `/api/worlds` | Owned here |
| POST | `/api/worlds/set-active` | Owned here |
| POST | `/api/worlds/reset-dimension` | Owned here |
| POST | `/api/worlds/create` | Owned here |
| GET | `/api/server/memory` | Owned here |
| POST | `/api/server/memory` | Deprecated (410); use hardware settings |
| GET | `/api/software` | Owned here |
| GET | `/api/software/versions` | Owned here |
| GET | `/api/software/catalog` | Owned here |
| POST | `/api/software/switch` | Earlier module intercepts this older handler; see dispatch above |
| POST | `/api/software/update` | Earlier module intercepts this older handler; see dispatch above |
| GET | `/api/plugins` | Owned here |
| POST | `/api/plugins/sync-index` | Earlier module intercepts this older handler; see dispatch above |
| POST | `/api/plugins/upload` | Owned here |
| POST | `/api/plugins/toggle` | Owned here |
| DELETE | `/api/plugins/:filename` | Owned here |
| POST | `/api/plugins/install-url` | Owned here |
| GET | `/api/modrinth/search` | Owned here |
| GET | `/api/modrinth/project/:id` | Owned here |
| GET | `/api/modrinth/project/:id/versions` | Owned here |
| POST | `/api/modrinth/install` | Owned here |
| GET | `/api/mods` | Owned here |
| POST | `/api/mods/sync-index` | Earlier module intercepts this older handler; see dispatch above |
| POST | `/api/mods/upload` | Owned here |
| POST | `/api/mods/toggle` | Owned here |
| DELETE | `/api/mods/:filename` | Owned here |
| POST | `/api/mods/install-url` | Owned here |
| GET | `/api/plugin-configs/modules` | Owned here |
| POST | `/api/plugin-configs/save` | Owned here |
| GET | `/api/plugin-configs/files` | Owned here |
| GET | `/api/plugin-configs/file` | Owned here |
| POST | `/api/plugin-configs/file` | Owned here |
| POST | `/api/server/domain` | Owned here |

## athergrid-panel/accounts.js

Owner: [createAccounts.register](../../athergrid-panel/accounts.js). Immediate caller/consumers: `athergrid-panel/server.js` registration; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/account` | Owned here |
| PATCH | `/api/account` | Owned here |
| GET | `/api/users` | Owned here |
| POST | `/api/users` | Owned here |
| PATCH | `/api/users/:id` | Owned here |
| DELETE | `/api/users/:id` | Owned here |

## athergrid-panel/hardware-logs.js

Owner: [registerHardwareAndLogs](../../athergrid-panel/hardware-logs.js). Immediate caller/consumers: `athergrid-panel/server.js` registration; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/server/hardware` | Owned here |
| POST | `/api/server/hardware` | Owned here |
| GET | `/api/server/logs` | Owned here |
| GET | `/api/server/logs/read` | Owned here |

## athergrid-panel/config-fields.js

Owner: [registerConfigFields](../../athergrid-panel/config-fields.js). Immediate caller/consumers: `athergrid-panel/server.js` registration; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/plugin-configs/fields` | Owned here |
| POST | `/api/plugin-configs/fields` | Owned here |

## athergrid-panel/ui/server/file-delete.cts

Owner: [registerFileDelete](../../athergrid-panel/ui/server/file-delete.cts). Immediate registration: operations before generic safety. Consumer: Files confirmation and task polling.

| Method | Path | Contract |
| --- | --- | --- |
| POST | `/api/files/delete` | `{ paths: string[] }` (1–500) or legacy `{ path }`; HTTP 202 and persisted `task`; one snapshot before async removal |

## athergrid-panel/file-copy.js

Owner: [module.exports registration](../../athergrid-panel/file-copy.js). Immediate caller/consumers: `athergrid-panel/server.js` registration; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| POST | `/api/files/copy` | Owned here |

## athergrid-panel/ui/server/app.ts

Owner: [createApp](../../athergrid-panel/ui/server/app.ts). Immediate caller/consumers: `ui/server/index.ts`; Nginx/browser.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/healthz` | Owned here |
| ALL | `/api/*` | Gateway proxy; operation owner below |
| GET | `*` | Gateway extensionless SPA fallback |

## athergrid-panel/ui/server/backups.cts

Owner: [registerBackups](../../athergrid-panel/ui/server/backups.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| POST | `/api/backups/create` | Intercepts original Express handler; accepted job returns 202 |
| POST | `/api/backups/restore` | Intercepts original Express handler; accepted job returns 202 |

## athergrid-panel/ui/server/creation.cts

Owner: [registerCreation](../../athergrid-panel/ui/server/creation.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/software/versions` | Owned here |
| POST | `/api/v2/servers/create` | Owned here |

## athergrid-panel/ui/server/issues.cts

Owner: [registerIssues](../../athergrid-panel/ui/server/issues.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/ai-settings` | Owned here |
| PATCH | `/api/v2/ai-settings` | Owned here |
| POST | `/api/v2/ai-settings/verify` | Owned here |
| GET | `/api/v2/issues` | Owned here |
| POST | `/api/v2/issues` | Owned here |
| POST | `/api/v2/issues/:id/diagnose` | Owned here |
| PATCH | `/api/v2/issues/:id` | Owned here |

## athergrid-panel/ui/server/notifications.cts

Owner: [registerNotifications](../../athergrid-panel/ui/server/notifications.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/notifications` | Owned here |
| POST | `/api/v2/notifications` | Owned here |

## athergrid-panel/ui/server/operations.cts

Owner: [register](../../athergrid-panel/ui/server/operations.cts). Immediate caller/consumers: `athergrid-panel/server.js` built adapter registration; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/files/search` | Owned here |
| GET | `/api/v2/java` | Owned here |
| GET | `/api/v2/metrics` | Owned here |
| GET | `/api/v2/console/tail` | Owned here |
| GET | `/api/v2/console/stream` | Owned here |
| POST | `/api/v2/console/command` | Owned here |
| GET | `/api/v2/identity` | Owned here |
| GET | `/api/v2/icon` | Owned here |
| PATCH | `/api/v2/identity` | Owned here |
| GET | `/api/v2/online-players` | Owned here |
| GET | `/api/v2/marketplace` | Owned here |
| POST | `/api/plugins/sync-index` | Plugin/mod loop expanded; asynchronous reconciliation |
| POST | `/api/mods/sync-index` | Plugin/mod loop expanded; asynchronous reconciliation |
| GET | `/api/v2/extensions` | Owned here |
| GET | `/api/v2/players/known` | Owned here |
| GET | `/api/v2/search` | Owned here |
| GET | `/api/v2/software` | Owned here |
| GET | `/api/v2/software/update-status` | Owned here |
| POST | `/api/v2/software/update` | Owned here |
| POST | `/api/software/switch` | Rejects engine switching (403) |
| POST | `/api/servers/create` | Rewrites to POST /api/v2/servers/create |
| POST | `/api/software/update` | Rewrites to POST /api/v2/software/update |

## athergrid-panel/ui/server/power.cts

Owner: [registerPower](../../athergrid-panel/ui/server/power.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/power/jobs` | Owned here |
| POST | `/api/server/power` | Intercepts original Express handler; accepted job returns 202 |

## athergrid-panel/ui/server/recovery.cts

Owner: [registerRecovery](../../athergrid-panel/ui/server/recovery.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/email-settings` | Owned here |
| PATCH | `/api/v2/email-settings` | Owned here |
| POST | `/api/v2/email-settings/verify` | Owned here |
| POST | `/api/v2/auth/forgot-password` | Owned here |
| POST | `/api/v2/auth/reset-password` | Owned here |

## athergrid-panel/ui/server/server-import.cts

Owner: [registerServerImport](../../athergrid-panel/ui/server/server-import.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/upload-settings` | Owned here |
| PATCH | `/api/v2/upload-settings` | Owned here |
| POST | `/api/v2/files/upload-batch/start` | Owned here |
| POST | `/api/v2/files/upload-batch/finish` | Owned here |
| POST | `/api/v2/files/upload-batch/abort` | Owned here |
| POST | `/api/v2/files/upload` | Owned here |
| POST | `/api/v2/server-import/upload` | Owned here |
| POST | `/api/v2/server-import/apply` | Owned here |
| GET | `/api/v2/server-import/status` | Owned here |

## athergrid-panel/ui/server/tasks.cts

Owner: [registerTaskFeed](../../athergrid-panel/ui/server/tasks.cts). Immediate caller/consumers: `ui/server/operations.cts` composition; current/older clients.

| Method | Registered path | Dispatch note |
| --- | --- | --- |
| GET | `/api/v2/tasks` | Owned here |

## Frontend hash routes

Owner: `athergrid-panel/ui/src/App.tsx` `hash/navigation`; entry `src/main.tsx`. Categories come from ServerSettings, Settings and Management. Hashes are browser navigation, not backend HTTP routes.

| Hash / category | Component consumer |
| --- | --- |
| Empty hash, `#servers` | App `ServerHub` (default route); Login when unauthenticated |
| `#create-server` | pages/CreateServer |
| `#forgot-password`, `#reset-password` | pages/Recovery; reset token query belongs to reset flow |
| `#dashboard` | pages/Dashboard with embedded Issues |
| `#console` | pages/Console |
| `#server-settings/{identity,properties,plugin-configs,software,hardware,ports}` | pages/ServerSettings; Identity/SoftwareUpdates or delegated Management/Extensions |
| `#resources` | pages/Resources |
| `#files` | pages/Files |
| `#players` | pages/Management Players/Inventory |
| `#plugins` | pages/Extensions; plugin/mod tabs depend on capabilities |
| `#worlds`, `#worlds/backups` | pages/Management Worlds/Backups |
| `#logs` | pages/Management Logs |
| `#settings/{profile,security,notifications,appearance,preferences,users,email,ai,uploads}` | pages/Settings with account/device/settings children |
| Legacy `#software`, `#properties`, `#hardware`, `#ports`, `#plugin-configs` | App `hash` rewrites to corresponding server-settings category |
| Legacy `#backups` | App `hash` rewrites to `#worlds/backups` |

## Background, event, and command entry points

| Trigger | Owner / symbol | Immediate caller / consumer |
| --- | --- | --- |
| Accepted power/backup/software/import request | power/backups/operations/server-import modules; task/job lifecycle | operations composition; NotificationCenter/Notifications polling |
| Incident startup/timer scan | `ui/server/issues.cts` `registerIssues` | operations register; Issues/AISettings and backend alerts |
| Installed index needs refresh or sync request | `ui/server/extension-index.cts` `needsIndex/syncInstalledIndex` | operations and server.js reads; Extensions polling |
| Transfer expiration cleanup | `ui/server/server-import.cts` cleanup | registerServerImport; transient batches/stage tokens |
| Real backend notification | `server.js` `sendPushNotification`; notifications `notificationStore` | jobs/incidents; NotificationCenter and current worker |
| Browser `push`/`notificationclick` | `ui/public/sw.js` | Web Push event; existing/new panel window |
| `beforeinstallprompt`, `pwa-install-ready`, `appinstalled`; standalone detection | `ui/src/pwa.ts` `isStandalone/canInstall/installApp`; main.tsx worker registration | App/PwaWelcome; browser install lifecycle |
| `hashchange`, `session-expired`, `visibilitychange` | App hash/auth listeners; `api.ts` resource visibility listener | Navigation/auth state and visible-page polling |
| Package build/dev/start/test/lint/preview | Three `package.json` files; UI compiler/Vite definitions | [Exact working directories and commands](../development.md#packages-and-setup-order) |
| Explicit browser/live smoke | UI `tests/ui-interactions.mjs`; operations `tests/live-smoke.cjs` | [Configured scope](../development.md#verification-map); outside npm test |
| Linux release/icon/archive helpers | UI deploy/patch scripts; operations scripts/service/auto-backup/generate-icons | [Deployment source map](../development.md#deployment-source-map); [support map](support.md) |

No AtherPanel IPC/native registration, schema migration CLI, or repository CI workflow was found. The nested reference has its own unrelated commands/schemas; those are classified separately.
