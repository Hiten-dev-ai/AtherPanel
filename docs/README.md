# Athergrid project guide

Start here when working in this repository. This maps the source inspected and updated through **2026-09-23**, including work that may not yet be committed. Deployment evidence and limitations are recorded separately in the dated change notes.

## Read only what the task needs

| Need | Open |
| --- | --- |
| Find the right application or directory | [Project map](project-map.md) |
| Understand request flow, service boundaries, and stored data | [Panel architecture](panel/architecture.md) |
| Change a page, layout, navigation, or shared control | [Frontend map](panel/frontend.md) |
| Change an API, server operation, or integration | [Backend map](panel/backend.md) |
| Install, build, test, or locate deployment scripts | [Development guide](development.md) |
| Understand older documents and the product roadmap | [Reference notes](reference-notes.md) |
| Backups, queued power, PWA/push, and September 22 fixes | [Reliability and interface changes](changes/2026-09-22-panel-reliability.md) |
| Power delays, full-page creation, stable settings, notification inbox | [Panel refinement](changes/2026-09-22-panel-refinement.md) |
| Compact ports, mobile power dialog, smoother motion, server deletion and address reuse | [September 23 follow-up](changes/2026-09-23-panel-ui.md) |
| Server ZIP replacement, folder uploads, upload limits and shared task activity | [Import and transfers](changes/2026-09-23-import-and-transfers.md) |

## Most useful starting files

| Task | Start here |
| --- | --- |
| Panel navigation, login, server picker, power controls | [ui/src/App.tsx](../athergrid-panel/ui/src/App.tsx) |
| Panel styling and responsive layout | [ui/src/styles.css](../athergrid-panel/ui/src/styles.css) |
| Find a particular panel screen | [ui/src/pages/](../athergrid-panel/ui/src/pages/) and the [page table](panel/frontend.md#pages-and-feature-ownership) |
| Fetching, selected-server scope, resource caching | [ui/src/api.ts](../athergrid-panel/ui/src/api.ts) |
| New API operations, console, metrics, software updates | [ui/server/operations.cts](../athergrid-panel/ui/server/operations.cts) |
| Existing file, backup, world, player, and extension APIs | [server.js](../athergrid-panel/server.js) |
| Account administration | [accounts.js](../athergrid-panel/accounts.js) |
| Safety backups and queued power actions | [safety.cts](../athergrid-panel/ui/server/safety.cts), [power.cts](../athergrid-panel/ui/server/power.cts) |
| PWA installation and device alerts | [PwaWelcome.tsx](../athergrid-panel/ui/src/PwaWelcome.tsx), [Notifications.tsx](../athergrid-panel/ui/src/Notifications.tsx) |
| Notification inbox and read/dismiss state | [NotificationCenter.tsx](../athergrid-panel/ui/src/NotificationCenter.tsx), [notifications.cts](../athergrid-panel/ui/server/notifications.cts) |
| Server ZIP import, binary uploads and task activity | [server-import.cts](../athergrid-panel/ui/server/server-import.cts), [server-import-zip.cts](../athergrid-panel/ui/server/server-import-zip.cts), [tasks.cts](../athergrid-panel/ui/server/tasks.cts) |
| Gateway, API proxy, static assets | [ui/server/app.ts](../athergrid-panel/ui/server/app.ts) |
| Marketing website work | [web/src/App.tsx](../web/src/App.tsx), currently a starter page |

## Facts that prevent wrong turns

- The current panel source is `athergrid-panel/ui/`: React, TypeScript, Vite, and a Hono gateway.
- `athergrid-panel/server.js` remains the operations service. The React application calls both its existing `/api/...` routes and newer `/api/v2/...` routes mounted inside the same process.
- `athergrid-panel/public/` contains the older plain JavaScript panel. Its CSS and scripts do not style the React panel.
- `web/` is a separate React/Vite project intended for the public website. Its current `App.tsx` still renders the Vite starter.
- `.reference-dealflow/` is reference material for the panel design. Start in Athergrid's own source for application changes.
- Build output such as `ui/dist/` and `ui/dist-server/` is generated. Edit `ui/src/` and `ui/server/`, then build.
- Older root documents mix implemented features, past deployments, and future plans. Use the current source for behavior and [reference notes](reference-notes.md) for context.

## Keep this map useful

Read this index first, follow the relevant map, then inspect only the owning files. Search within those files by the function or route named in the guide before scanning the whole repository.

When an entry point, feature owner, API family, command, or persistence path changes, update its map in the same change. Prefer stable symbols and endpoint names to line numbers. Keep generated files, credential values, exhaustive dependency trees, and transient test results out of these guides.
