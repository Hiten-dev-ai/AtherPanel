# Files search and empty uploads — October 2, 2026

[Documentation index](../README.md) · [Frontend](../panel/frontend.md) · [Backend](../panel/backend.md)

## Behavior and owners

The Files page previously filtered only the loaded directory. [Files.tsx](../../athergrid-panel/ui/src/pages/Files.tsx) now calls `GET /api/v2/files/search?q=…`, registered in [operations.cts](../../athergrid-panel/ui/server/operations.cts). [file-search.cts](../../athergrid-panel/ui/server/file-search.cts) searches names and relative paths throughout the selected server root without reading file contents or following symlinks. Search is case-insensitive and debounced by 250ms.

Results show full server-relative paths. Selection, editing, downloads, renaming, copy/move and deletion use those paths so duplicate names in different folders remain distinct. Renaming keeps the original parent. Clearing search restores the current browse folder; opening a folder navigates to it and clears search. Traversal is bounded to 500 results, 100,000 entries and ten seconds, with an explicit partial-result notice; unreadable directories are reported separately.

The shared upload receiver in [server-import.cts](../../athergrid-panel/ui/server/server-import.cts) previously rejected any zero-byte upload. Ordinary file uploads now permit zero bytes, including nested folder-batch members and replacement files. ZIP imports still reject empty bodies. Existing snapshots, upload limits, protected-path checks, atomic replacement and batch completion remain in force. Browser progress advances after every file, including empty files.

## Verification

- Build: browser/server TypeScript and Vite passed.
- Isolated tests: 25 original-service tests and 29 gateway/adapter tests passed. [files.test.mjs](../../athergrid-panel/ui/tests/files.test.mjs) sends real HTTP through the Hono gateway for empty replacement and a mixed empty/non-empty nested batch, checks snapshots and cleanup, and rejects empty ZIPs/protected paths. Search fixtures check nested duplicate names, case/path matching, symlink exclusion and explicit limits. Adapter checks reject anonymous searches, unknown server IDs and oversized queries.
- Headless Edge fixtures at 390px, 1366px and 1720px passed recursive result rendering, duplicate-path edit/download/rename, a real browser FileList/XHR empty-file folder upload, and browse restoration. Existing console, power, settings, marketplace, creation and notification checks also passed without runtime errors. Desktop/mobile search screenshots were visually inspected; paths remain visible and the mobile viewport has no horizontal overflow. Screenshots are local QA artifacts outside the repository.

## Live deployment

The full browser script passed once; later reruns intermittently failed its existing console viewport/autoscroll assertions. The focused `ATHERPANEL_FILES_ONLY=1` mode isolates these file regressions; console behavior was not changed by this work. Browser cleanup explicitly closes the owned profile through CDP.

UI release: `/srv/apps/athergrid-panel-ui/releases/20261002-091235`. Code/routing rollback: `/srv/apps/athergrid-panel-ui/backups/20261002-091235`. Protected panel runtime/configuration backup: `/srv/apps/athergrid-panel-deploy-backups/files-20261002T091235Z/panel-runtime.tar.gz`; existing server recovery snapshots remain available.

Public health passed and public HTML matched the deployed release. Authenticated searches across Pixelplop returned `plugins/CoreProtect/database.db` and `server.properties`, with no truncation or unreadable folders (approximately 5.7s and 1.8s respectively). Anonymous search returned 401 and an unknown server returned 404. The deployed search and gateway/upload regression tests also passed on the VPS using isolated temporary files and a fixture safety adapter; they did not upload into the live Minecraft root.

Only panel services were restarted. Pixelplop's PID stayed 0 and its existing stopped/failed systemd state was unchanged. No Minecraft start, stop or restart was requested; the user will start it manually.
