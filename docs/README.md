# Athergrid project guide

Start with [docs/PROJECT_MAP.md](PROJECT_MAP.md), the stable source-navigation entry point. Navigation and file coverage reviewed **2026-10-03**; scope and verification limits are recorded there. Live evidence remains in dated notes. Current checkout: `AtherPanel`; older instructions use `Athergrid`.

## Read only what the task needs

| Need | Open |
| --- | --- |
| Find behavior, an application, or its immediate callers | [Project map](PROJECT_MAP.md) |
| Find every file, role, owner, and classification | [Complete inventory](project-map/inventory.md) |
| Trace startup, requests, jobs, data, and releases | [Cross-area flows](project-map/flows.md) |
| Find exact HTTP registrations and hash routes | [Entry-point catalog](project-map/entry-points.md) |
| Older UI, website, assets, tests, tooling, and reference boundaries | [Supporting areas](project-map/support.md) |
| Request flow, services and data | [Panel architecture](panel/architecture.md) |
| Change a page, layout, navigation, or shared control | [Frontend map](panel/frontend.md) |
| Change an API, server operation, or integration | [Backend map](panel/backend.md) |
| Install, build, test and deploy | [Development guide](development.md) |
| Older documents and roadmap | [Reference notes](reference-notes.md) |
| Backups, queued power, PWA/push, and September 22 fixes | [Reliability and interface changes](changes/2026-09-22-panel-reliability.md) |
| Power delays, full-page creation, stable settings, notification inbox | [Panel refinement](changes/2026-09-22-panel-refinement.md) |
| Compact ports, mobile power dialog, smoother motion, server deletion and address reuse | [September 23 follow-up](changes/2026-09-23-panel-ui.md) |
| Server ZIP replacement, folder uploads, upload limits and shared task activity | [Import and transfers](changes/2026-09-23-import-and-transfers.md) |
| Pixelplop startup, Java selection, slow saves, full backups and plugin metadata | [September 30 reliability fixes](changes/2026-09-30-pixelplop-reliability.md) |
| Console `/tps` results, command latency and Restarting status | [Console and status fixes](changes/2026-09-30-console-and-status.md) |
| CoreProtect database location and retained original | [October 2 database copy](changes/2026-10-02-coreprotect-database.md) |
| Search every server folder and upload empty files | [October 2 Files fixes](changes/2026-10-02-files-search-and-upload.md) |
| Slow bulk deletion, upload review/retry, Minekube recognition and tunnel | [October 4 Files and Minekube fixes](changes/2026-10-04-files-and-minekube.md) |

## Most useful starting files

| Task | Start here |
| --- | --- |
| Panel navigation, login, server picker, power controls | [ui/src/App.tsx](../athergrid-panel/ui/src/App.tsx) |
| Panel styling and responsive layout | [ui/src/styles.css](../athergrid-panel/ui/src/styles.css) |
| Find a particular panel screen | [ui/src/pages/](../athergrid-panel/ui/src/pages/) and the [page table](panel/frontend.md#pages-and-feature-ownership) |
| Fetching, selected-server scope, resource caching | [ui/src/api.ts](../athergrid-panel/ui/src/api.ts) |
| New API operations, console, metrics, software updates | [ui/server/operations.cts](../athergrid-panel/ui/server/operations.cts) |
| File, world, player, and extension mutations; backup listing/download | [server.js](../athergrid-panel/server.js) |
| Recursive file search and zero-byte uploads | [file-search.cts](../athergrid-panel/ui/server/file-search.cts), [server-import.cts](../athergrid-panel/ui/server/server-import.cts) |
| Account administration | [accounts.js](../athergrid-panel/accounts.js) |
| Safety backups and queued power actions | [safety.cts](../athergrid-panel/ui/server/safety.cts), [power.cts](../athergrid-panel/ui/server/power.cts) |
| Full backup/restore jobs, Java runtimes, installed-plugin reconciliation | [backups.cts](../athergrid-panel/ui/server/backups.cts), [java-runtime.cts](../athergrid-panel/ui/server/java-runtime.cts), [extension-index.cts](../athergrid-panel/ui/server/extension-index.cts) |
| PWA installation and device alerts | [PwaWelcome.tsx](../athergrid-panel/ui/src/PwaWelcome.tsx), [Notifications.tsx](../athergrid-panel/ui/src/Notifications.tsx) |
| Notification inbox and read/dismiss state | [NotificationCenter.tsx](../athergrid-panel/ui/src/NotificationCenter.tsx), [notifications.cts](../athergrid-panel/ui/server/notifications.cts) |
| Server ZIP import, binary uploads and task activity | [server-import.cts](../athergrid-panel/ui/server/server-import.cts), [server-import-zip.cts](../athergrid-panel/ui/server/server-import-zip.cts), [tasks.cts](../athergrid-panel/ui/server/tasks.cts) |
| Gateway, API proxy, static assets | [ui/server/app.ts](../athergrid-panel/ui/server/app.ts) |
| Marketing website work | [web/src/App.tsx](../web/src/App.tsx), currently a starter page |

## Facts that prevent wrong turns

- Current panel: `athergrid-panel/ui/` (React/Vite/Hono).
- `server.js` hosts existing Express APIs and mounted v2 handlers; check registration order.
- `public/` styles the older panel; `web/` is the separate website starter.
- `.reference-dealflow/` contains design references.
- Edit `ui/src/` and `ui/server/`; `dist/` and `dist-server/` are generated.
- Older root documents include plans and historical deployments; use current source for behavior.

## Keep this map useful

Resolve behavior through `PROJECT_MAP.md`, then inspect the owner, immediate callers/consumers, and affected contracts in current source. Update affected inventory rows, routes, relationships, flows, commands, and persistence paths with implementation changes. Classify generated/dependency/runtime families explicitly; keep secret values and runtime contents out of maps. Record the scope actually checked; keep live evidence in dated notes.
