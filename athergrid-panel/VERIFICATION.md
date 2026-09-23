# Panel verification — 2026-09-20

Deployed to https://panel.athergrid.dev/ with a rollback archive under
`/srv/apps/athergrid-panel-deploy-backups/20260920-mobile-*.tgz`.

## Completed checks

- `npm run check`: server and client syntax.
- `npm test`: 13 regression tests. Tests execute extracted production handlers in isolated contexts and use temporary files, without modifying Minecraft data.
- Authenticated production read checks: session, server list, status, RAM, files, players, ports, worlds, software, plugins, mods, plugin configuration modules/files, properties, backups, and marketplace search.
- Invalid server selection returns 404 instead of targeting the default server.
- Unknown API endpoints return JSON 404 responses.

## Fixed failures

- Software status referenced an undefined `jvmFlags` variable in an asynchronous callback, crashing the service. It now returns computed flags and contains callback failures. Removed fabricated release history and bounded upstream lookup time.
- File moves overwrote destination files. Single and batch operations now reject collisions; batch validation occurs before moves start. Duplicate and overlapping selections are handled.
- Batch deletion reported success without checking HTTP results. It now reports completed count and failure, refreshes the list, and disables duplicate submission.
- Responses from an old server could update the new server's UI. Scoped JSON responses now reject stale server results; switching closes old editors and refreshes plugin settings.
- Session expiry now returns the user to login across API requests.
- File breadcrumbs now use DOM event handlers, handling names containing quotes safely.
- Toast timers no longer dismiss newer messages prematurely.

## Mobile and accessibility changes

Responsive card grids fit narrow screens; tables retain columns with horizontal scrolling.
Controls have larger touch targets. Dialogs use dynamic viewport height and safe-area
spacing. Creation forms stack on small screens. Dialogs have accessible names,
keyboard focus containment and return focus on close. The sidebar supports Escape,
and reduced-motion preferences are respected.

## Verification limits

No browser visual inspection was completed in this pass. Mobile widths, touch behavior,
screen reader behavior and complete end-to-end interactions still require browser/device
verification. Live destructive operations (restore, deletion, world reset, software switch,
power actions) were not exercised against the production Minecraft server. Passing API
reads and isolated regression tests do not establish that every feature is defect-free.

The prior whole-panel completion claim was broader than the available verification.
