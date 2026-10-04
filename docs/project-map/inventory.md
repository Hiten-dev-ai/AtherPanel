# Complete file inventory

[Project map](../PROJECT_MAP.md) · [Flows](flows.md) · [Entry points](entry-points.md)

Baseline: **2026-10-03**, with 175 files (170 existing files and five new map documents). Current incremental inventory: **178** first-party files. Paths are repository-relative; rows link to actual files. Initial tracked/untracked inventory was clean. Hidden/ignored traversal was checked without entering dependencies, Git internals, output, artifacts or runtime stores. Lockfiles and editable asset/config sources remain individual entries. Binary roles are established through names, metadata and consumers; their internals were not source-reviewed.

## Repository and documentation

October 4 incremental coverage adds three files and updates affected owners/consumers: **178 files total**, with **139 HTTP registrations across 16 owner files**. The broader navigation baseline remains October 3.

28 files.

| Path | Classification | Role | Owning area | Key identifier / consumer |
| --- | --- | --- | --- | --- |
| [.gitattributes](../../.gitattributes) | configuration | Force LF for deployment shell scripts | [Support](support.md) | *.sh text eol=lf |
| [.gitignore](../../.gitignore) | configuration | Exclude dependencies/output/runtime secrets and the reference checkout | [Support](support.md) | docs inventory classification |
| [AtherPanel_Implementation_2026-09-20.md](../../AtherPanel_Implementation_2026-09-20.md) | documentation | Historical original-UI/account/file implementation and verification | [Support](support.md) | reference-notes.md; 2026-09-20 |
| [AtherPanel_UI_Alignment_Audit_Pass_2.md](../../AtherPanel_UI_Alignment_Audit_Pass_2.md) | documentation | Historical visual audit and design rationale | [Support](support.md) | reference-notes.md; earlier UI |
| [Development.md](../../Development.md) | documentation | Product vision, deployment modes, proposed stack and longer-term roadmap | [Support](support.md) | reference-notes.md; proposal |
| [checklist.md](../../checklist.md) | documentation | Launch planning and incomplete product/operations work | [Support](support.md) | reference-notes.md; planning |
| [docs/PROJECT_MAP.md](../../docs/PROJECT_MAP.md) | documentation | Stable behavior-to-owner index, architecture and coverage record | [Support](support.md) | all project tasks |
| [docs/README.md](../../docs/README.md) | documentation | Human documentation index and dated evidence links | [Support](support.md) | PROJECT_MAP.md |
| [docs/changes/2026-09-22-panel-refinement.md](../../docs/changes/2026-09-22-panel-refinement.md) | documentation | Dated creation/settings/power-delay/inbox refinements | [Support](support.md) | historical evidence |
| [docs/changes/2026-09-22-panel-reliability.md](../../docs/changes/2026-09-22-panel-reliability.md) | documentation | Dated backup/power/PWA/push and reliability implementation evidence | [Support](support.md) | historical evidence |
| [docs/changes/2026-09-23-import-and-transfers.md](../../docs/changes/2026-09-23-import-and-transfers.md) | documentation | Dated ZIP replacement, folder transfers, policy and Tasks contract | [Support](support.md) | historical evidence |
| [docs/changes/2026-09-23-panel-ui.md](../../docs/changes/2026-09-23-panel-ui.md) | documentation | Dated responsive controls, deletion and reusable addresses | [Support](support.md) | historical evidence |
| [docs/changes/2026-09-30-console-and-status.md](../../docs/changes/2026-09-30-console-and-status.md) | documentation | Dated console replies/TPS and Restarting-state fixes | [Support](support.md) | historical evidence |
| [docs/changes/2026-09-30-pixelplop-reliability.md](../../docs/changes/2026-09-30-pixelplop-reliability.md) | documentation | Dated Java/snapshot/full-backup/plugin reconciliation and recovery evidence | [Support](support.md) | historical evidence |
| [docs/changes/2026-10-02-coreprotect-database.md](../../docs/changes/2026-10-02-coreprotect-database.md) | documentation | Dated CoreProtect database relocation/copy and retained original | [Support](support.md) | historical evidence; runtime data |
| [docs/changes/2026-10-02-files-search-and-upload.md](../../docs/changes/2026-10-02-files-search-and-upload.md) | documentation | Dated recursive search and zero-byte upload verification | [Support](support.md) | historical evidence |
| [docs/changes/2026-10-04-files-and-minekube.md](../../docs/changes/2026-10-04-files-and-minekube.md) | documentation | Bulk deletion, upload review, Minekube identity/tunnel and deployment evidence | [Support](support.md) | October 4 scoped verification |
| [docs/development.md](../../docs/development.md) | documentation | Package commands, test scopes, configuration and release runbook | [Support](support.md) | all three package manifests |
| [docs/panel/architecture.md](../../docs/panel/architecture.md) | documentation | Service/build boundaries, selection/registration and stored data | [Support](support.md) | backend/frontend maps |
| [docs/panel/backend.md](../../docs/panel/backend.md) | documentation | Backend modules, endpoint families, mutation contracts and shared consumers | [Support](support.md) | server.js; ui/server |
| [docs/panel/frontend.md](../../docs/panel/frontend.md) | documentation | Screens, shared UI/state/API consumers and frontend constraints | [Support](support.md) | ui/src; ui/public |
| [docs/project-map.md](../../docs/project-map.md) | documentation | Compatibility page for the former map URL and section anchors | [Support](support.md) | PROJECT_MAP.md |
| [docs/project-map/entry-points.md](../../docs/project-map/entry-points.md) | documentation | Exact HTTP registrations, hash routes and background entry points | [Support](support.md) | backend and frontend maps |
| [docs/project-map/flows.md](../../docs/project-map/flows.md) | documentation | Source-traced startup/session/feature/job/release chains | [Support](support.md) | PROJECT_MAP.md |
| [docs/project-map/inventory.md](../../docs/project-map/inventory.md) | documentation | Individual file classification/role/owner and bounded excluded families | [Support](support.md) | PROJECT_MAP.md |
| [docs/project-map/support.md](../../docs/project-map/support.md) | documentation | Website/legacy/tooling/docs and reference/output ownership boundaries | [Support](support.md) | inventory.md |
| [docs/reference-notes.md](../../docs/reference-notes.md) | documentation | Separate current implementation from plans/historical/reference docs | [Support](support.md) | root notes and package READMEs |
| [documents/Athergrid_Complete_System_Context.md](../../documents/Athergrid_Complete_System_Context.md) | documentation | Earlier Express/Modrinth/DNS product and system background | [Support](support.md) | reference-notes.md; predates React |

## Operations service and older client

40 files.

| Path | Classification | Role | Owning area | Key identifier / consumer |
| --- | --- | --- | --- | --- |
| [athergrid-panel/.gitignore](../../athergrid-panel/.gitignore) | configuration | Operations-local dependencies/environment/push-secret ignore rules | [Support](support.md) | operations package |
| [athergrid-panel/VERIFICATION.md](../../athergrid-panel/VERIFICATION.md) | documentation | Earlier server/client verification and explicit limits | [Support](support.md) | 2026-09-20 historical record |
| [athergrid-panel/accounts.js](../../athergrid-panel/accounts.js) | source | Accounts, scrypt passwords, session versions, preferences and user routes | [Backend](../panel/backend.md) | createAccounts; server.js; Settings |
| [athergrid-panel/athergrid-panel.service](../../athergrid-panel/athergrid-panel.service) | automation | Linux operations working directory/environment/start/restart unit | [Support](support.md) | server.js; deployment |
| [athergrid-panel/auto-backup.sh](../../athergrid-panel/auto-backup.sh) | automation | Full-root verified atomic archive helper with exclusions/retention | [Support](support.md) | server game backup directory |
| [athergrid-panel/config-fields.js](../../athergrid-panel/config-fields.js) | source | Revision-checked plugin YAML/JSON/properties form fields and saves | [Backend](../panel/backend.md) | registerConfigFields; server.js; Extensions |
| [athergrid-panel/file-copy.js](../../athergrid-panel/file-copy.js) | source | Collision/link-safe selected-root copy route | [Backend](../panel/backend.md) | POST /api/files/copy; server.js; Files |
| [athergrid-panel/generate-icons.js](../../athergrid-panel/generate-icons.js) | automation | Older solid PNG generator | [Support](support.md) | public/icons/icon-192.png; icon-512.png |
| [athergrid-panel/hardware-logs.js](../../athergrid-panel/hardware-logs.js) | source | Host-aware CPU/RAM allocation/unit rollback and archived log reads | [Backend](../panel/backend.md) | registerHardwareAndLogs; server.js; Management |
| [athergrid-panel/namecom-dns.js](../../athergrid-panel/namecom-dns.js) | source | Exact A/SRV reconciliation/removal with DNS record backups | [Backend](../panel/backend.md) | provisionNamecomDns; removeNamecomDns; creation/server |
| [athergrid-panel/package-lock.json](../../athergrid-panel/package-lock.json) | configuration | Pinned operations dependency graph | [Support](support.md) | package.json; npm ci |
| [athergrid-panel/package.json](../../athergrid-panel/package.json) | configuration | Express/session/RCON/push dependencies; start/check/test scripts | [Support](support.md) | server.js; tests/*.test.js |
| [athergrid-panel/public/app.js](../../athergrid-panel/public/app.js) | source | Original browser controller, selected-server requests and operations | [Support](support.md) | index.html; client-requests.test.js |
| [athergrid-panel/public/design.css](../../athergrid-panel/public/design.css) | source | Older-panel design overrides over base styles | [Support](support.md) | public/index.html |
| [athergrid-panel/public/icons/athergrid-180.png](../../athergrid-panel/public/icons/athergrid-180.png) | binary asset | 180px iOS branding raster | [Support](support.md) | index.html apple-touch-icon; build-icons.ps1 |
| [athergrid-panel/public/icons/athergrid-192.png](../../athergrid-panel/public/icons/athergrid-192.png) | binary asset | 192px branding raster | [Support](support.md) | manifest.json; old/new avatar defaults |
| [athergrid-panel/public/icons/athergrid-512.png](../../athergrid-panel/public/icons/athergrid-512.png) | binary asset | 512px installed-PWA branding raster | [Support](support.md) | manifest.json |
| [athergrid-panel/public/icons/athergrid.svg](../../athergrid-panel/public/icons/athergrid.svg) | source asset | Editable Athergrid mark/favicon source | [Support](support.md) | index.html; build-icons.ps1 |
| [athergrid-panel/public/icons/icon-192.png](../../athergrid-panel/public/icons/icon-192.png) | binary asset | Older 192px solid-PNG icon output | [Support](support.md) | generate-icons.js; legacy asset |
| [athergrid-panel/public/icons/icon-512.png](../../athergrid-panel/public/icons/icon-512.png) | binary asset | Older 512px solid-PNG icon output | [Support](support.md) | generate-icons.js; legacy asset |
| [athergrid-panel/public/icons/marketplace-fallback.svg](../../athergrid-panel/public/icons/marketplace-fallback.svg) | source asset | Extension marketplace/custom-project fallback mark | [Support](support.md) | older extension controller |
| [athergrid-panel/public/index.html](../../athergrid-panel/public/index.html) | source | Older panel DOM and ordered script/style/manifest/icon entry | [Support](support.md) | server.js static/fallback; app/workspace/refinement |
| [athergrid-panel/public/manifest.json](../../athergrid-panel/public/manifest.json) | configuration | Older PWA launch/theme/icon metadata | [Support](support.md) | public/index.html; installed old panel |
| [athergrid-panel/public/refinement.css](../../athergrid-panel/public/refinement.css) | source | Final older-panel account/layout refinement styles | [Support](support.md) | public/index.html; refinement.js |
| [athergrid-panel/public/refinement.js](../../athergrid-panel/public/refinement.js) | source | Layered account/preferences/users and UI refinements | [Support](support.md) | workspaceApi; index.html |
| [athergrid-panel/public/style.css](../../athergrid-panel/public/style.css) | source | Base older-panel style layer | [Support](support.md) | public/index.html |
| [athergrid-panel/public/sw.js](../../athergrid-panel/public/sw.js) | source | Older asset-cache/push service worker | [Support](support.md) | public/app.js; cached old HTML/scripts/styles |
| [athergrid-panel/public/workspace.css](../../athergrid-panel/public/workspace.css) | source | Older workspace/navigation/feature layout styles | [Support](support.md) | public/index.html; workspace.js |
| [athergrid-panel/public/workspace.js](../../athergrid-panel/public/workspace.js) | source | Layered workspace/hardware/log/file-copy UI and helpers | [Support](support.md) | workspaceApi; index.html; refinement.js |
| [athergrid-panel/scripts/build-icons.ps1](../../athergrid-panel/scripts/build-icons.ps1) | automation | Rasterize Athergrid mark at PWA/iOS sizes | [Support](support.md) | public/icons/athergrid-{180,192,512}.png |
| [athergrid-panel/scripts/deploy-refinement.sh](../../athergrid-panel/scripts/deploy-refinement.sh) | automation | Older operations/refinement deployment with health/rollback checks | [Support](support.md) | operations service; public/refinement.* |
| [athergrid-panel/scripts/deploy-workspace.sh](../../athergrid-panel/scripts/deploy-workspace.sh) | automation | Older workspace/hardware/log deployment and unit/DNS setup | [Support](support.md) | operations service; public/workspace.* |
| [athergrid-panel/server.js](../../athergrid-panel/server.js) | source | Express composition/auth/registry/RCON/files/worlds/extensions/ports/push and host APIs | [Backend](../panel/backend.md) | getServerContext; resolveSafePath; executeRcon; operations.cjs |
| [athergrid-panel/tests/client-requests.test.js](../../athergrid-panel/tests/client-requests.test.js) | test | Older-client request scope, stale response and session/navigation fixtures | [Support](support.md) | public/app.js; node:test |
| [athergrid-panel/tests/dns.test.js](../../athergrid-panel/tests/dns.test.js) | test | Direct A/SRV migration/removal and deletion failure fixtures | [Support](support.md) | namecom-dns.js; server.js |
| [athergrid-panel/tests/file-save.test.js](../../athergrid-panel/tests/file-save.test.js) | test | Atomic save and failed-rename original/temp-file preservation | [Support](support.md) | server.js file-save handler |
| [athergrid-panel/tests/live-smoke.cjs](../../athergrid-panel/tests/live-smoke.cjs) | test | Explicit Linux production authenticated-read smoke script | [Support](support.md) | live service environment; outside npm test |
| [athergrid-panel/tests/operations.test.js](../../athergrid-panel/tests/operations.test.js) | test | Original handler fixtures for moves/paths/scope/software/ports/memory | [Support](support.md) | server.js; node:test |
| [athergrid-panel/tests/push.test.js](../../athergrid-panel/tests/push.test.js) | test | Active subscription ownership and expired endpoint cleanup | [Support](support.md) | server.js push helpers |
| [athergrid-panel/tests/rcon.test.js](../../athergrid-panel/tests/rcon.test.js) | test | TPS fallback/silent reply preservation and RCON error cleanup | [Support](support.md) | server.js executeRcon |

## Current panel, gateway, operations and checks

91 files.

| Path | Classification | Role | Owning area | Key identifier / consumer |
| --- | --- | --- | --- | --- |
| [athergrid-panel/ui/.gitignore](../../athergrid-panel/ui/.gitignore) | configuration | UI-local dependencies/build/archive ignore rules | [Support](support.md) | UI package |
| [athergrid-panel/ui/README.md](../../athergrid-panel/ui/README.md) | documentation | Current panel implementation/deployment packaging and dated evidence | [Support](support.md) | development.md |
| [athergrid-panel/ui/deploy.sh](../../athergrid-panel/ui/deploy.sh) | automation | Linux release/dependencies/symlinks/units/Nginx/hash checks and rollback | [Support](support.md) | patch_operations.py; built release |
| [athergrid-panel/ui/index.html](../../athergrid-panel/ui/index.html) | source | React mount, manifest/favicon and browser module entry | [Support](support.md) | src/main.tsx |
| [athergrid-panel/ui/package-lock.json](../../athergrid-panel/ui/package-lock.json) | configuration | Pinned UI/gateway/operation dependency graph | [Support](support.md) | package.json; npm ci |
| [athergrid-panel/ui/package.json](../../athergrid-panel/ui/package.json) | configuration | React/Hono dependencies; browser/server build/dev/start/test scripts | [Support](support.md) | src/main.tsx; server/index.ts; tests/*.test.mjs |
| [athergrid-panel/ui/patch_operations.py](../../athergrid-panel/ui/patch_operations.py) | automation | Idempotently patch deployed Express adapter/session/preference registration | [Support](support.md) | server.js; dist-server/operations.cjs |
| [athergrid-panel/ui/public/icons/athergrid-180.png](../../athergrid-panel/ui/public/icons/athergrid-180.png) | binary asset | 180px iOS branding raster | [Frontend](../panel/frontend.md) | index.html apple-touch-icon; build-icons.ps1 |
| [athergrid-panel/ui/public/icons/athergrid-192.png](../../athergrid-panel/ui/public/icons/athergrid-192.png) | binary asset | 192px current PWA/server-avatar branding raster | [Frontend](../panel/frontend.md) | manifest.json; ServerAvatar.tsx |
| [athergrid-panel/ui/public/icons/athergrid-512.png](../../athergrid-panel/ui/public/icons/athergrid-512.png) | binary asset | 512px installed-PWA branding raster | [Frontend](../panel/frontend.md) | manifest.json |
| [athergrid-panel/ui/public/icons/athergrid.svg](../../athergrid-panel/ui/public/icons/athergrid.svg) | source asset | Current editable branding/favicon source | [Frontend](../panel/frontend.md) | ui/index.html |
| [athergrid-panel/ui/public/icons/marketplace-fallback.svg](../../athergrid-panel/ui/public/icons/marketplace-fallback.svg) | source asset | Current extension/project fallback mark | [Frontend](../panel/frontend.md) | Extensions; server/operations metadata |
| [athergrid-panel/ui/public/icons/software/SOURCES.md](../../athergrid-panel/ui/public/icons/software/SOURCES.md) | documentation | Paper/Folia branding attribution and provenance | [Frontend](../panel/frontend.md) | SoftwareIcon assets |
| [athergrid-panel/ui/public/icons/software/folia.svg](../../athergrid-panel/ui/public/icons/software/folia.svg) | source asset | Folia engine branding vector | [Frontend](../panel/frontend.md) | SoftwareIcon; App/ServerSettings; SOURCES.md |
| [athergrid-panel/ui/public/icons/software/paper.svg](../../athergrid-panel/ui/public/icons/software/paper.svg) | source asset | Paper engine branding vector | [Frontend](../panel/frontend.md) | SoftwareIcon; App/ServerSettings; SOURCES.md |
| [athergrid-panel/ui/public/manifest.json](../../athergrid-panel/ui/public/manifest.json) | configuration | Current PWA launch/display/theme/icon metadata | [Frontend](../panel/frontend.md) | ui/index.html; PwaWelcome |
| [athergrid-panel/ui/public/sw.js](../../athergrid-panel/ui/public/sw.js) | source | Retire old asset caches and handle push/click without API/HTML caching | [Frontend](../panel/frontend.md) | src/main.tsx; Notifications |
| [athergrid-panel/ui/server/app.ts](../../athergrid-panel/ui/server/app.ts) | source | Public health/static/SPA serving, mutation-origin checks, streaming API proxy | [Backend](../panel/backend.md) | createApp; index.ts; gateway tests |
| [athergrid-panel/ui/server/backups.cts](../../athergrid-panel/ui/server/backups.cts) | source | Asynchronous full backup/restore jobs, archive validation and staged root swap | [Backend](../panel/backend.md) | registerBackups; validateBackupEntries; operations; Management |
| [athergrid-panel/ui/server/creation.cts](../../athergrid-panel/ui/server/creation.cts) | source | Software version choices and dedicated server provisioning/orphan archiving | [Backend](../panel/backend.md) | registerCreation; archiveOrphanServerDir; operations; CreateServer |
| [athergrid-panel/ui/server/extension-index.cts](../../athergrid-panel/ui/server/extension-index.cts) | source | Bounded JAR descriptor reads, streamed identity hashes and marketplace index | [Backend](../panel/backend.md) | readDescriptor; needsIndex; syncInstalledIndex; server/operations |
| [athergrid-panel/ui/server/file-search.cts](../../athergrid-panel/ui/server/file-search.cts) | source | Bounded async selected-root relative-name/path search without symlink traversal | [Backend](../panel/backend.md) | searchFiles; operations; Files |
| [athergrid-panel/ui/server/file-delete.cts](../../athergrid-panel/ui/server/file-delete.cts) | source | Asynchronous bulk deletion with one snapshot, gate ownership and revalidation | [Backend](../panel/backend.md) | registerFileDelete; operations; Files; Tasks |
| [athergrid-panel/ui/server/index.ts](../../athergrid-panel/ui/server/index.ts) | source | Start and stop loopback gateway; read PORT/OPERATIONS_URL | [Backend](../panel/backend.md) | serve; createApp; app.ts |
| [athergrid-panel/ui/server/issues.cts](../../athergrid-panel/ui/server/issues.cts) | source | Incident scan/store, redaction/classification, Gemini settings and diagnosis | [Backend](../panel/backend.md) | registerIssues; redact; classifyIncident; operations; Issues/AISettings |
| [athergrid-panel/ui/server/java-runtime.cts](../../athergrid-panel/ui/server/java-runtime.cts) | source | Java discovery/install/pinning, managed properties and RCON startup readiness | [Backend](../panel/backend.md) | ensureJava; preparePower; waitForReady; creation/power/backups |
| [athergrid-panel/ui/server/notifications.cts](../../athergrid-panel/ui/server/notifications.cts) | source | Recipient-scoped persistent inbox with per-account read/dismiss state | [Backend](../panel/backend.md) | notificationStore; registerNotifications; server; NotificationCenter |
| [athergrid-panel/ui/server/operations.cts](../../athergrid-panel/ui/server/operations.cts) | source | Compose Express/Hono bridge, scoped v2 APIs, shared services/cache/restart tracking | [Backend](../panel/backend.md) | register(app,d); server.js; feature pages |
| [athergrid-panel/ui/server/power.cts](../../athergrid-panel/ui/server/power.cts) | source | Persisted per-server serial power queue, readiness/task/alert lifecycle | [Backend](../panel/backend.md) | registerPower; operations; PowerControls/Notifications |
| [athergrid-panel/ui/server/recovery.cts](../../athergrid-panel/ui/server/recovery.cts) | source | Encrypted SMTP settings/verification, hashed reset tokens and password recovery | [Backend](../panel/backend.md) | registerRecovery; operations; Recovery/EmailSettings; accounts.json |
| [athergrid-panel/ui/server/releases.cts](../../athergrid-panel/ui/server/releases.cts) | source | Publisher resolution and validated retried/resumed JAR downloads | [Backend](../panel/backend.md) | resolveRelease; downloadRelease; creation/operations |
| [athergrid-panel/ui/server/safety.cts](../../athergrid-panel/ui/server/safety.cts) | source | Shared per-server FIFO gates, complete checkpoints and guarded mutations | [Backend](../panel/backend.md) | createSafety; registerSafety; needsSafetyBackup; operations/jobs |
| [athergrid-panel/ui/server/server-import-zip.cts](../../athergrid-panel/ui/server/server-import-zip.cts) | source | Bounded ZIP/path/type/JAR identity checks and extraction | [Backend](../panel/backend.md) | inspectServerZip; extractServerZip; server-import |
| [athergrid-panel/ui/server/server-import.cts](../../athergrid-panel/ui/server/server-import.cts) | source | Binary/batch/ZIP staging and stopped-root replacement; upload policy | [Backend](../panel/backend.md) | registerServerImport; operations; Files/UploadSettings |
| [athergrid-panel/ui/server/session-store.cts](../../athergrid-panel/ui/server/session-store.cts) | source | Disk-backed Express sessions, signing-secret persistence and inactivity policy | [Backend](../panel/backend.md) | persistentSecret; createStore; applySessionPolicy; server.js |
| [athergrid-panel/ui/server/tasks.cts](../../athergrid-panel/ui/server/tasks.cts) | source | Persisted shared job/progress feed and request-bound task middleware | [Backend](../panel/backend.md) | createTaskStore; registerTaskFeed; operations/jobs; NotificationCenter |
| [athergrid-panel/ui/src/App.tsx](../../athergrid-panel/ui/src/App.tsx) | source | Auth/bootstrap/preferences/hash navigation/server hub and power shell | [Frontend](../panel/frontend.md) | navigation; hash; Login; ServerHub; PowerControls |
| [athergrid-panel/ui/src/GlobalSearch.tsx](../../athergrid-panel/ui/src/GlobalSearch.tsx) | source | Global search dialog and navigation through v2 search | [Frontend](../panel/frontend.md) | GlobalSearch; App; /api/v2/search |
| [athergrid-panel/ui/src/Markdown.tsx](../../athergrid-panel/ui/src/Markdown.tsx) | source | Lazy-load project-description Markdown renderer | [Frontend](../panel/frontend.md) | Markdown; Extensions; MarkdownContent |
| [athergrid-panel/ui/src/MarkdownContent.tsx](../../athergrid-panel/ui/src/MarkdownContent.tsx) | source | GFM/raw Markdown rendering with HTML sanitization | [Frontend](../panel/frontend.md) | rehypeSanitize; Markdown |
| [athergrid-panel/ui/src/NotificationCenter.tsx](../../athergrid-panel/ui/src/NotificationCenter.tsx) | source | Filtered inbox/Tasks drawer with per-account read/dismiss actions | [Frontend](../panel/frontend.md) | NotificationCenter; App; /api/v2/notifications; /api/v2/tasks |
| [athergrid-panel/ui/src/Notifications.tsx](../../athergrid-panel/ui/src/Notifications.tsx) | source | Device subscription/reattachment and power-job polling/toasts | [Frontend](../panel/frontend.md) | Notifications; detachPush; usePowerNotifications; App/Settings/PwaWelcome |
| [athergrid-panel/ui/src/PlayerFace.tsx](../../athergrid-panel/ui/src/PlayerFace.tsx) | source | Minecraft player face image and initials fallback | [Frontend](../panel/frontend.md) | PlayerFace; Management players |
| [athergrid-panel/ui/src/PwaWelcome.tsx](../../athergrid-panel/ui/src/PwaWelcome.tsx) | source | Logged-in per-visit install/continue page and device alerts | [Frontend](../panel/frontend.md) | PwaWelcome; App; pwa; Notifications |
| [athergrid-panel/ui/src/Select.tsx](../../athergrid-panel/ui/src/Select.tsx) | source | Radix select adapter with overlay scroll-lock behavior | [Frontend](../panel/frontend.md) | Select; ui.tsx and feature pages |
| [athergrid-panel/ui/src/ServerAvatar.tsx](../../athergrid-panel/ui/src/ServerAvatar.tsx) | source | Server icon image/default/failure rendering | [Frontend](../panel/frontend.md) | defaultServerIcon; App/CreateServer/ServerSettings |
| [athergrid-panel/ui/src/SoftwareIcon.tsx](../../athergrid-panel/ui/src/SoftwareIcon.tsx) | source | Engine branding and fallback rendering | [Frontend](../panel/frontend.md) | SoftwareIcon; App/ServerSettings; public/icons/software |
| [athergrid-panel/ui/src/ThemeButton.tsx](../../athergrid-panel/ui/src/ThemeButton.tsx) | source | Preference-aware theme switch control | [Frontend](../panel/frontend.md) | ThemeButton; App; account preferences |
| [athergrid-panel/ui/src/api.ts](../../athergrid-panel/ui/src/api.ts) | source | Selected-server JSON/URL transport, resource cache/polling and mutation invalidation | [Frontend](../panel/frontend.md) | api; apiUrl; selectServer; mutate; useResource; all pages |
| [athergrid-panel/ui/src/capabilities.ts](../../athergrid-panel/ui/src/capabilities.ts) | source | Engine plugin/mod and loader capability detection | [Frontend](../panel/frontend.md) | capabilities; Extensions |
| [athergrid-panel/ui/src/icon.ts](../../athergrid-panel/ui/src/icon.ts) | source | Read/prepare uploaded server icon | [Frontend](../panel/frontend.md) | readIcon; CreateServer/ServerSettings; api.base64 |
| [athergrid-panel/ui/src/main.tsx](../../athergrid-panel/ui/src/main.tsx) | source | Mount App/UIProvider, import global styles and register current worker | [Frontend](../panel/frontend.md) | App; UIProvider; /sw.js |
| [athergrid-panel/ui/src/metrics.tsx](../../athergrid-panel/ui/src/metrics.tsx) | source | Shared selected-server metric polling/history and job-aware connection state | [Frontend](../panel/frontend.md) | MetricsProvider; useMetrics; App/Dashboard/Resources/Console |
| [athergrid-panel/ui/src/pages/AISettings.tsx](../../athergrid-panel/ui/src/pages/AISettings.tsx) | source | Gemini configuration and verify form | [Frontend](../panel/frontend.md) | AISettings; Settings; /api/v2/ai-settings |
| [athergrid-panel/ui/src/pages/Console.tsx](../../athergrid-panel/ui/src/pages/Console.tsx) | source | SSE/tail/command console with reply reconciliation/filter/follow behavior | [Frontend](../panel/frontend.md) | Console; App; /api/v2/console/*; metrics |
| [athergrid-panel/ui/src/pages/CreateServer.tsx](../../athergrid-panel/ui/src/pages/CreateServer.tsx) | source | Full-page provisioning form, version choices and icon input | [Frontend](../panel/frontend.md) | CreateServer; App; /api/v2/servers/create |
| [athergrid-panel/ui/src/pages/Dashboard.tsx](../../athergrid-panel/ui/src/pages/Dashboard.tsx) | source | Selected-server overview/world info, metrics and embedded incidents | [Frontend](../panel/frontend.md) | Dashboard; App; Issues; useMetrics |
| [athergrid-panel/ui/src/pages/EmailSettings.tsx](../../athergrid-panel/ui/src/pages/EmailSettings.tsx) | source | SMTP configuration/connection verification and dirty-form guard | [Frontend](../panel/frontend.md) | EmailSettings; Settings; /api/v2/email-settings |
| [athergrid-panel/ui/src/pages/Extensions.tsx](../../athergrid-panel/ui/src/pages/Extensions.tsx) | source | Installed/marketplace/project detail and plugin configuration screens | [Frontend](../panel/frontend.md) | Extensions; App/ServerSettings; capabilities; Modrinth APIs |
| [athergrid-panel/ui/src/pages/Files.tsx](../../athergrid-panel/ui/src/pages/Files.tsx) | source | File browsing/search/actions/editor, binary/folder transfers and ZIP import | [Frontend](../panel/frontend.md) | Files; App; useDirty; sendFile; /api/files/* |
| [athergrid-panel/ui/src/pages/Issues.tsx](../../athergrid-panel/ui/src/pages/Issues.tsx) | source | Incident reports/resolution/diagnosis and online player view | [Frontend](../panel/frontend.md) | Issues; Dashboard; /api/v2/issues; /api/v2/online-players |
| [athergrid-panel/ui/src/pages/Management.tsx](../../athergrid-panel/ui/src/pages/Management.tsx) | source | Shared players/inventory/worlds/backups/hardware/ports/properties/log screens | [Frontend](../panel/frontend.md) | Management; App/ServerSettings; Hardware/Ports/Properties/Backups/Worlds/Players/Logs |
| [athergrid-panel/ui/src/pages/Recovery.tsx](../../athergrid-panel/ui/src/pages/Recovery.tsx) | source | Forgot/reset-password public form | [Frontend](../panel/frontend.md) | Recovery; App; /api/v2/auth/* |
| [athergrid-panel/ui/src/pages/Resources.tsx](../../athergrid-panel/ui/src/pages/Resources.tsx) | source | Shared metric history charts | [Frontend](../panel/frontend.md) | Resources; App; useMetrics |
| [athergrid-panel/ui/src/pages/ServerSettings.tsx](../../athergrid-panel/ui/src/pages/ServerSettings.tsx) | source | Category shell, identity/icon/MOTD and software/Java update screens | [Frontend](../panel/frontend.md) | ServerSettings; App; Identity; SoftwareUpdates; Management/Extensions |
| [athergrid-panel/ui/src/pages/Settings.tsx](../../athergrid-panel/ui/src/pages/Settings.tsx) | source | Account/preferences/password/users and nested environment/device settings | [Frontend](../panel/frontend.md) | Settings; App; EmailSettings/AISettings/UploadSettings/Notifications |
| [athergrid-panel/ui/src/pages/UploadSettings.tsx](../../athergrid-panel/ui/src/pages/UploadSettings.tsx) | source | Admin binary/ZIP upload policy form | [Frontend](../panel/frontend.md) | UploadSettings; Settings; /api/v2/upload-settings |
| [athergrid-panel/ui/src/pwa.ts](../../athergrid-panel/ui/src/pwa.ts) | source | Capture install event, standalone detection and install action | [Frontend](../panel/frontend.md) | isStandalone; canInstall; installApp; App/PwaWelcome |
| [athergrid-panel/ui/src/scrollLock.ts](../../athergrid-panel/ui/src/scrollLock.ts) | source | Reference-counted overlay scroll/width/position preservation | [Frontend](../panel/frontend.md) | lockPageScroll; ui.tsx; Select.tsx |
| [athergrid-panel/ui/src/searchHistory.ts](../../athergrid-panel/ui/src/searchHistory.ts) | source | Coordinate remembered/dismissed search and navigation close callbacks | [Frontend](../panel/frontend.md) | openSearchHistory; dismissSearchHistory; App/GlobalSearch |
| [athergrid-panel/ui/src/serverState.ts](../../athergrid-panel/ui/src/serverState.ts) | source | Unified queued/starting/stopping/restarting labels from power/process state | [Frontend](../panel/frontend.md) | serverState; App/metrics; Dashboard/Console |
| [athergrid-panel/ui/src/styles.css](../../athergrid-panel/ui/src/styles.css) | source | Current panel theme/layout/page/control/animation/responsive CSS | [Frontend](../panel/frontend.md) | main.tsx; App; feature components |
| [athergrid-panel/ui/src/types.ts](../../athergrid-panel/ui/src/types.ts) | source | Frontend account/server/file/hardware/extension/operation contract types | [Frontend](../panel/frontend.md) | feature pages; App; API responses |
| [athergrid-panel/ui/src/ui.tsx](../../athergrid-panel/ui/src/ui.tsx) | source | Shared controls/forms/dialog/menu/toast provider and actions | [Frontend](../panel/frontend.md) | UIProvider; useUI; pages; Select; scrollLock |
| [athergrid-panel/ui/tests/console.test.mjs](../../athergrid-panel/ui/tests/console.test.mjs) | test | v2 multiline/no-text command replies/input/error/snapshot classification | [Support](support.md) | operations.cjs; safety.cjs |
| [athergrid-panel/ui/tests/file-delete.test.mjs](../../athergrid-panel/ui/tests/file-delete.test.mjs) | test | Immediate acceptance, shared backup, parent deduplication, invalid paths, backup failure and queue revalidation | [Support](support.md) | file-delete.cjs; safety gate; Tasks |
| [athergrid-panel/ui/tests/creation-orphans.test.mjs](../../athergrid-panel/ui/tests/creation-orphans.test.mjs) | test | Preserve orphan deleted root outside reusable server address | [Support](support.md) | creation.cjs archiveOrphanServerDir |
| [athergrid-panel/ui/tests/download-resume.test.mjs](../../athergrid-panel/ui/tests/download-resume.test.mjs) | test | Range-resume interrupted JAR download and full checksum verification | [Support](support.md) | releases.cjs downloadRelease |
| [athergrid-panel/ui/tests/files.test.mjs](../../athergrid-panel/ui/tests/files.test.mjs) | test | Recursive/path-safe search and HTTP empty/mixed upload/batch/snapshot checks | [Support](support.md) | file-search.cjs; server-import.cjs; tasks.cjs |
| [athergrid-panel/ui/tests/followup.test.mjs](../../athergrid-panel/ui/tests/followup.test.mjs) | test | Incident redaction/classification and session persistence/inactivity | [Support](support.md) | issues.cjs; session-store.cjs |
| [athergrid-panel/ui/tests/gateway.test.mjs](../../athergrid-panel/ui/tests/gateway.test.mjs) | test | Proxy method/body/cookies/scope/origin/SSE/errors and built static checks | [Support](support.md) | app.js createApp |
| [athergrid-panel/ui/tests/notifications.test.mjs](../../athergrid-panel/ui/tests/notifications.test.mjs) | test | Inbox persistence, recipient isolation, read/dismiss/destination/auth checks | [Support](support.md) | notifications.cjs |
| [athergrid-panel/ui/tests/operations.test.mjs](../../athergrid-panel/ui/tests/operations.test.mjs) | test | Express/Hono auth/body/identity/stopped-console/SMTP adapter fixture | [Support](support.md) | operations.cjs; Express |
| [athergrid-panel/ui/tests/reliability.test.mjs](../../athergrid-panel/ui/tests/reliability.test.mjs) | test | FIFO/immutable snapshot/full backup/restore/Java/index/readiness fixtures | [Support](support.md) | safety/backups/java-runtime/extension-index/power |
| [athergrid-panel/ui/tests/safety-power.test.mjs](../../athergrid-panel/ui/tests/safety-power.test.mjs) | test | Snapshot failure/save-on cleanup and accepted serial power-job fixtures | [Support](support.md) | safety.cjs; power.cjs |
| [athergrid-panel/ui/tests/server-import.test.mjs](../../athergrid-panel/ui/tests/server-import.test.mjs) | test | Bounded ZIP entry/path/type and matching server-JAR inspection fixtures | [Support](support.md) | server-import-zip.cjs |
| [athergrid-panel/ui/tests/software-update.test.mjs](../../athergrid-panel/ui/tests/software-update.test.mjs) | test | Retry/checksum/start-conflict/retain-old-JAR update fixtures | [Support](support.md) | operations.cjs; releases.cjs |
| [athergrid-panel/ui/tests/ui-interactions.mjs](../../athergrid-panel/ui/tests/ui-interactions.mjs) | test | Explicit mock API/browser layout/navigation/console/restart/Files flows | [Support](support.md) | built dist; CHROME_PATH/ARTIFACT_DIR; outside npm test |
| [athergrid-panel/ui/tsconfig.json](../../athergrid-panel/ui/tsconfig.json) | configuration | Strict browser TypeScript and Vite typing scope | [Support](support.md) | src/; vite.config.ts |
| [athergrid-panel/ui/tsconfig.server.json](../../athergrid-panel/ui/tsconfig.server.json) | configuration | NodeNext server compilation/root/output definition | [Support](support.md) | server/; dist-server/ |
| [athergrid-panel/ui/vite.config.ts](../../athergrid-panel/ui/vite.config.ts) | configuration | React/Vite build and direct operations API dev proxy | [Support](support.md) | /api; 127.0.0.1:5055 |

## Independent website

19 files.

| Path | Classification | Role | Owning area | Key identifier / consumer |
| --- | --- | --- | --- | --- |
| [web/.gitignore](../../web/.gitignore) | configuration | Website output/local/dependency ignore definitions | [Support](support.md) | web package |
| [web/.oxlintrc.json](../../web/.oxlintrc.json) | configuration | Oxlint React/TypeScript rule configuration | [Support](support.md) | package.json lint |
| [web/README.md](../../web/README.md) | documentation | Vite starter and tooling setup notes | [Support](support.md) | web package |
| [web/index.html](../../web/index.html) | source | Website mount/favicon/module entry | [Support](support.md) | src/main.tsx; public/favicon.svg |
| [web/package-lock.json](../../web/package-lock.json) | configuration | Pinned independent website dependency graph | [Support](support.md) | package.json; npm ci |
| [web/package.json](../../web/package.json) | configuration | Website React/tooling dependencies and dev/build/lint/preview scripts | [Support](support.md) | vite.config.ts; tsconfig; oxlint |
| [web/public/favicon.svg](../../web/public/favicon.svg) | source asset | Website tab/favicon source | [Support](support.md) | index.html |
| [web/public/icons.svg](../../web/public/icons.svg) | source asset | Documentation/social/GitHub icon sprite | [Support](support.md) | src/App.tsx use href fragments |
| [web/src/App.css](../../web/src/App.css) | source | Starter page/hero/counter styling | [Support](support.md) | src/App.tsx |
| [web/src/App.tsx](../../web/src/App.tsx) | source | Vite starter content/local counter and example asset links | [Support](support.md) | src/main.tsx |
| [web/src/assets/hero.png](../../web/src/assets/hero.png) | binary asset | Starter hero raster | [Support](support.md) | src/App.tsx |
| [web/src/assets/react.svg](../../web/src/assets/react.svg) | source asset | React example branding source | [Support](support.md) | src/App.tsx |
| [web/src/assets/vite.svg](../../web/src/assets/vite.svg) | source asset | Vite example branding source | [Support](support.md) | src/App.tsx |
| [web/src/index.css](../../web/src/index.css) | source | Website global starter styles | [Support](support.md) | src/main.tsx |
| [web/src/main.tsx](../../web/src/main.tsx) | source | StrictMode React mount and global CSS entry | [Support](support.md) | index.html; App |
| [web/tsconfig.app.json](../../web/tsconfig.app.json) | configuration | Strict browser source typing and incremental metadata location | [Support](support.md) | src/; tsc -b |
| [web/tsconfig.json](../../web/tsconfig.json) | configuration | Project references for browser/tooling TypeScript | [Support](support.md) | tsconfig.app.json; tsconfig.node.json |
| [web/tsconfig.node.json](../../web/tsconfig.node.json) | configuration | Strict website Vite/tooling TypeScript scope | [Support](support.md) | vite.config.ts; tsc -b |
| [web/vite.config.ts](../../web/vite.config.ts) | configuration | Independent website Vite React plugin configuration | [Support](support.md) | package.json dev/build/preview |

## Classified families

These bounded families are accounted for by role, not individually source-reviewed. Presence refers to this checkout; runtime locations may only exist on the deployed host. New first-party source must receive its own row, even if ignored.

| Membership / boundary | Classification and presence | Purpose / origin | Owning area / consumer |
| --- | --- | --- | --- |
| `.git/` | Git metadata; present | Main checkout history/index/objects; not application source | Repository tooling |
| `.reference-dealflow/` excluding its `.git/` | Separate ignored reference Git checkout; 75 files outside Git metadata | `Hiten-dev-ai/DealFlow360-Team-711`; README/boundary checked, implementation not audited; its own `AGENTS.md` applies | [Reference boundary](support.md#reference-and-generated-boundaries); design only |
| `.reference-dealflow/.git/` | Nested Git metadata; present | Independent reference history; not AtherPanel source | Reference checkout |
| `athergrid-panel/node_modules/`, `athergrid-panel/ui/node_modules/`, `web/node_modules/` | Installed dependencies; first two present, website directory absent | Owning manifest/lock and npm install/ci; internal vendored code not inspected | [Support](support.md); each npm package |
| `athergrid-panel/ui/dist/` | Generated browser build; present | UI Vite build; no editable source here | Gateway static serving; `ui/src/`/`ui/public/` sources |
| `athergrid-panel/ui/dist-server/` | Generated `.js`/`.cjs`; present | UI server TypeScript compilation | Gateway and Express adapter/session imports |
| `web/dist/` | Generated website bundle; absent | Website build | Website preview/deployment |
| `.artifacts/`, `athergrid-panel/ui/.artifacts/` | Check screenshots/logs/helper artifacts; root directory present | Manual/browser/map checks; not product assets | Development tooling |
| Root/package `*.tar.gz`, `*.zip` deployment/archive artifacts | Generated/transfer output; none found in first-party source scope | Release packaging or server transfer; not scripts/config/source | [Deployment](../development.md#deployment-source-map), server import |
| `athergrid-panel/data/` | Runtime JSON, sessions, keys, snapshots, transfers; absent locally | Created by accounts/operations/sessions/jobs/recovery/issues/import/DNS | [Stored data](../panel/architecture.md#stored-data); no contents read |
| `athergrid-panel/.env`, `.env.*` except `.env.example`; `vapid.json`; `servers.json` | Runtime configuration/credentials/registry; absent locally | Host provisioning and server.js; registry has connection details | Operations; map names/roles only; a future `.env.example` needs an individual row |
| `athergrid-panel/subscriptions.json`, `software.json`, `ports.json` if created | Runtime push state and older fallback game metadata; absent locally | server.js push/software/port helpers | Operations; not source/config examples |
| External managed game roots: reserved `.athergrid_*`, JARs, properties, plugins/mods, worlds, logs, backups; sibling import/restore/orphan directories | Runtime server data outside this checkout | Registry/config determines locations; game/panel jobs write files | server.js and operation modules; [storage](../panel/architecture.md#stored-data) |

No extra ignored AtherPanel source, root automation directory, inaccessible source area, or cyclic link was found. Reference/dependency/runtime/binary internals remain outside the source review. For maintenance, compare `rtk git ls-files --cached --others --exclude-standard` with individual rows in both directions, then inspect newly ignored/hidden families and relative links. Do not silently widen a family to absorb first-party code.
