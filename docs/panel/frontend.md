# Frontend map

[Project map](../PROJECT_MAP.md) · [Documentation index](../README.md) · [Backend](backend.md)

The current panel lives in [athergrid-panel/ui/src/](../../athergrid-panel/ui/src/). File names in the following tables link to that source.

Ownership/imports, API consumers, entry points and representative state flows rechecked on 2026-10-03. Every frontend/configuration/asset file is accounted for in the [inventory](../project-map/inventory.md); exact hash routes are in the [entry-point catalog](../project-map/entry-points.md#frontend-hash-routes). This source review did not execute browser checks.

## Entry, navigation, and shared state

| File | Responsibility / useful symbols |
| --- | --- |
| [main.tsx](../../athergrid-panel/ui/src/main.tsx) | Mounts `App` inside `UIProvider`, imports styles, registers `/sw.js` |
| [App.tsx](../../athergrid-panel/ui/src/App.tsx) | `navigation`, `hash`, `applyPreferences`, `Login`, `ServerHub`, `PowerControls`; auth bootstrap, server selection, sidebar/mobile drawer, lazy page loading |
| [api.ts](../../athergrid-panel/ui/src/api.ts) | `api`, `mutate`, `apiUrl`, `selectServer`, `useResource`; session-expiry signal, per-server cache keys, read deduplication, polling, mutation invalidation |
| [types.ts](../../athergrid-panel/ui/src/types.ts) | Shared user, preference, server, file, extension, and operation data types |
| [metrics.tsx](../../athergrid-panel/ui/src/metrics.tsx) | `MetricsProvider`, `useMetrics`; shared `/api/v2/metrics` polling, sample history and job-aware `connection` |
| [serverState.ts](../../athergrid-panel/ui/src/serverState.ts) | `serverState`; queued/starting/stopping/restarting labels override intermediate process state across ribbon, hub, dashboard and console |
| [styles.css](../../athergrid-panel/ui/src/styles.css) | Current panel layout, themes, controls, page styles, responsive rules |

Routing uses URL hashes in `App.tsx`; there is no separate route configuration package. It splits the route into page and category. The `hash()` aliases preserve older links such as `#hardware` -> `#server-settings/hardware` and `#backups` -> `#worlds/backups`.

Current sidebar pages are Dashboard, Console, Server settings, Resources, Files, Players, Plugins / Mods, Worlds & backup, and Logs. Account settings are separate from server settings.

## Pages and feature ownership

| Screen or feature | Source | API families / related owner |
| --- | --- | --- |
| Login, server hub, selected server, start/stop/restart | [App.tsx](../../athergrid-panel/ui/src/App.tsx) | `/api/auth/*`, `/api/account`, `/api/servers*`, `/api/server/power` |
| Full-page `#create-server` | [pages/CreateServer.tsx](../../athergrid-panel/ui/src/pages/CreateServer.tsx) | `/api/v2/software/versions`, `/api/v2/servers/create`; backend `creation.cts` |
| Dashboard overview | [pages/Dashboard.tsx](../../athergrid-panel/ui/src/pages/Dashboard.tsx) | Shared metrics, worlds, and embedded `Issues` |
| Incidents, diagnosis, reported problems, online players | [pages/Issues.tsx](../../athergrid-panel/ui/src/pages/Issues.tsx) | `/api/v2/issues*`, `/api/v2/online-players`; embedded on the dashboard |
| Live console | [pages/Console.tsx](../../athergrid-panel/ui/src/pages/Console.tsx) | `/api/v2/console/{stream,tail,command}`; typed log/command/reply entries, immediate echo, multiline replies and SSE history reconciliation |
| Resource charts | [pages/Resources.tsx](../../athergrid-panel/ui/src/pages/Resources.tsx) | `useMetrics()` |
| File browser, recursive search, editor, file/folder uploads, ZIP import, copy/move | [pages/Files.tsx](../../athergrid-panel/ui/src/pages/Files.tsx) | `/api/files/*`, `/api/v2/files/search`, `/api/v2/files/upload*`, `/api/v2/server-import/*`; exports shared `useDirty` |
| Installed extensions, marketplace, project detail, plugin settings | [pages/Extensions.tsx](../../athergrid-panel/ui/src/pages/Extensions.tsx) | v2 marketplace/extension reads plus existing plugin, mod, Modrinth, and plugin-config APIs |
| Server settings category/detail flow | [pages/ServerSettings.tsx](../../athergrid-panel/ui/src/pages/ServerSettings.tsx) | Owns `Identity`, `SoftwareUpdates`; delegates other categories to `Management`/`Extensions` |
| Server name, icon, MOTD | `Identity` in [ServerSettings.tsx](../../athergrid-panel/ui/src/pages/ServerSettings.tsx) | `/api/v2/identity`, `/api/v2/icon` |
| Software update, changelog, progress, automatic Java status | `SoftwareUpdates` in [ServerSettings.tsx](../../athergrid-panel/ui/src/pages/ServerSettings.tsx) | `/api/v2/software`, `/api/v2/software/update`, `/api/v2/software/update-status`, `/api/v2/java` |
| Logs and downloads | `Logs` in [pages/Management.tsx](../../athergrid-panel/ui/src/pages/Management.tsx) | `/api/server/logs*`; backend `hardware-logs.js` |
| Players, whitelist, bans, inventory | `Players`, `Inventory` in [Management.tsx](../../athergrid-panel/ui/src/pages/Management.tsx) | `/api/players*`, `/api/v2/players/known` |
| Backups and worlds | `Backups`, `Worlds` in [Management.tsx](../../athergrid-panel/ui/src/pages/Management.tsx) | `/api/backups*`, `/api/worlds*`; create/restore uses background `backups.cts` jobs, combined under `#worlds` |
| CPU/RAM settings, ports, server properties | `Hardware`, `HardwareForm`, `Ports`, `Properties`, `PropertiesForm` in [Management.tsx](../../athergrid-panel/ui/src/pages/Management.tsx) | `/api/server/hardware`, `/api/ports*`, `/api/config`; starting RAM cannot exceed maximum RAM, and slider values show exact 256 MB steps |
| Account, password, preferences, theme, users, notifications | [pages/Settings.tsx](../../athergrid-panel/ui/src/pages/Settings.tsx) | `/api/account`, `/api/users*`, `/api/push/*` |
| SMTP setup and verification | [pages/EmailSettings.tsx](../../athergrid-panel/ui/src/pages/EmailSettings.tsx) | `/api/v2/email-settings*`; rendered by `Settings` |
| Gemini settings and verification | [pages/AISettings.tsx](../../athergrid-panel/ui/src/pages/AISettings.tsx) | `/api/v2/ai-settings*`; rendered by `Settings` |
| File and ZIP upload limits | [pages/UploadSettings.tsx](../../athergrid-panel/ui/src/pages/UploadSettings.tsx) | `/api/v2/upload-settings`; Admin-only category in `Settings` |
| Forgot/reset password | [pages/Recovery.tsx](../../athergrid-panel/ui/src/pages/Recovery.tsx) | `/api/v2/auth/{forgot-password,reset-password}` |

Server settings categories: `identity`, `properties`, `plugin-configs`, `software`, `hardware`, `ports`. Account settings categories: `profile`, `security`, `notifications`, `appearance`, `preferences`, `users`, `email`, `ai`, `uploads`.

## Reusable UI and support files

October 4 scoped Files/Extensions review: uploads open a native review dialog before any transfer, with destination, file list/size, replacement choice, progress, inline errors and retry of remaining files. Stop waits for the current file to finish. Confirmed deletions become one background job with phase/progress/error feedback and terminal reload; copy/move begins in the current browse folder. Installed-extension filtering includes marketplace title, descriptor name and filename. [Verification and deployment](../changes/2026-10-04-files-and-minekube.md) records the checks actually executed.

Files search covers every selected-server folder regardless of the browsed path. Results display their server-relative paths; edit/download/rename/copy/move/delete and selection use those paths, including duplicate filenames. Clearing search restores the browsed folder; opening a folder clears search. Search limits and unreadable folders are shown explicitly. Folder uploads preserve nested paths and include zero-byte files, with progress advancing for each completed file. See [Files regression checks](../changes/2026-10-02-files-search-and-upload.md).

| File | Use it for |
| --- | --- |
| [ui.tsx](../../athergrid-panel/ui/src/ui.tsx) | Shared buttons, cards, fields, toggles, tabs, menus, modals, loading/error states; `UIProvider` and `useUI` actions/toasts |
| [Select.tsx](../../athergrid-panel/ui/src/Select.tsx) | Radix-based selection control |
| [GlobalSearch.tsx](../../athergrid-panel/ui/src/GlobalSearch.tsx), [searchHistory.ts](../../athergrid-panel/ui/src/searchHistory.ts) | Global search UI and remembered/dismissed searches; backend `/api/v2/search` |
| [capabilities.ts](../../athergrid-panel/ui/src/capabilities.ts) | Plugin/mod support and compatible loaders for the selected engine |
| [Markdown.tsx](../../athergrid-panel/ui/src/Markdown.tsx), [MarkdownContent.tsx](../../athergrid-panel/ui/src/MarkdownContent.tsx) | Lazy-loaded Markdown rendering with sanitized HTML |
| [ThemeButton.tsx](../../athergrid-panel/ui/src/ThemeButton.tsx) | Theme control |
| [scrollLock.ts](../../athergrid-panel/ui/src/scrollLock.ts) | Reference-counted scroll locking shared by dialogs, menus, and selects; preserves layout width and scroll position |
| [PlayerFace.tsx](../../athergrid-panel/ui/src/PlayerFace.tsx) | Minecraft face image with initials fallback; used by player rows |
| [Notifications.tsx](../../athergrid-panel/ui/src/Notifications.tsx) | VAPID subscription/unsubscription in settings, subscription reattachment on login, power-job polling and completion/failure toasts |
| [NotificationCenter.tsx](../../athergrid-panel/ui/src/NotificationCenter.tsx) | Bell opens inbox drawer; alert filters plus a shared Tasks category with progress and terminal states |
| [PwaWelcome.tsx](../../athergrid-panel/ui/src/PwaWelcome.tsx), [pwa.ts](../../athergrid-panel/ui/src/pwa.ts) | Install-event capture, logged-in install page and standalone detection |
| [ServerAvatar.tsx](../../athergrid-panel/ui/src/ServerAvatar.tsx), [icon.ts](../../athergrid-panel/ui/src/icon.ts) | Server avatars and icon input processing |
| [SoftwareIcon.tsx](../../athergrid-panel/ui/src/SoftwareIcon.tsx) | Software branding; assets and attribution in [public/icons/software/](../../athergrid-panel/ui/public/icons/software/) |

## Relationships, contracts, and verification

`main.tsx` composes `UIProvider` and `App`. App owns auth, hash routing, selection, preferences, power and lazy pages, consuming shared API/metrics/search/notification/avatar/theme primitives. ServerSettings delegates categories to Management/Extensions; Settings composes SMTP/AI/upload/device controls; Dashboard embeds Issues. The screen table above identifies endpoint consumers.

`api.ts` owns scope/cache/deduplication/invalidation and `session-expired` across pages. Metrics and `serverState` share process/job labels across App/Dashboard/Resources/Console. `ui.tsx` and Select share `scrollLock.ts`, affecting dialogs/menus/selects. Files exports `useDirty` to settings/configuration forms. Inspect these consumers before changing shared behavior.

Accounts owns persisted preferences; the browser applies document attributes. Route/metrics/cache/install-dismissal state is local, while jobs/inbox/Tasks have backend persistence and different scopes. Files sends raw binary XHR rather than the ordinary JSON helper. `types.ts` describes client contracts without replacing backend validation.

Configured checks in `athergrid-panel/ui/`: `rtk npm run build`, `rtk npm test` after build, and `rtk proxy node tests/ui-interactions.mjs`. Browser checks use mock APIs, not real Linux/RCON operations. [Verification scopes](../development.md#verification-map) apply; no application checks ran for this documentation-only review.

## PWA and older UI

The React panel uses [ui/public/manifest.json](../../athergrid-panel/ui/public/manifest.json), [ui/public/sw.js](../../athergrid-panel/ui/public/sw.js), and [ui/public/icons/](../../athergrid-panel/ui/public/icons/). Its worker removes older `atherpanel-` caches and handles push; it does not cache the React HTML or API responses.

Each new browser page load presents the install page after login on mobile and desktop. Continuing is held in memory for that visit; installed standalone windows bypass it. Browser-supported install prompts are captured before auth finishes. Other browsers get installation instructions. Notification permission is requested only when the user presses Enable, and iOS requires opening the installed app. The desktop bell sits between server status and the icon-only theme button. On mobile, the status icon, bell, and a single power button share the ribbon; the power button opens start, stop, restart, and restart reasons in a dialog. Settings and the install page expose the device notification control on mobile.

`ui.tsx` displays small top-right action toasts for 2.5 seconds. `App.tsx` keys page entry by selected server and top-level page. Settings category changes keep the navigation mounted and animate only the keyed detail content. `styles.css` uses a 280ms eased page entrance, smoother control/sidebar transitions, and reduced-motion support. Marketplace/installed tiles use four columns on wide desktop screens and fewer at smaller breakpoints. File actions share the search/sort toolbar; extension actions share the category toolbar. Compact port entries form a single vertical stack on desktop and mobile, with each entry's name, number, status, and actions on one row when space allows. The mobile drawer is 278px wide at most.

Power controls immediately reflect the accepted job, then poll phase/status every two seconds while visible. Controls remain disabled during that server's pending action; completion refreshes metrics. The create-server form has its own route and aligned control grid. Plugin settings has no refresh button. Project details use a fixed header/footer, scrollable description and separate installation rail; the project icon and name share a row above the short description, while mobile places installation controls before the long description. The notification drawer is full-height at desktop's right edge and full-width on mobile; it slides and fades in with its backdrop. Its bell does not change device permissions; those controls remain in Settings.

`serverState.ts` distinguishes action-specific queued states from Starting, Stopping and Restarting. A running restart retains Restarting through shutdown and startup, even when metrics temporarily report offline. The ribbon, overview, server cards and desktop/mobile power controls share these labels. The console preserves existing output while paused during the transition and reconnects when online. Commands appear before their response; replies survive initial SSE history and log-level filters. Silent replies show an explicit no-text notice. Sending uses `api`, avoiding invalidation of unrelated resource caches. Auto-scroll follows viewport resizing; reading older history disables following. See [console/status verification](../changes/2026-09-30-console-and-status.md).

Installed-extension and backup lists poll every five seconds so background reconciliation/archive completion appears automatically. Extensions shows metadata sync activity while preserving local JAR names/versions; ambiguous or unpublished binaries may retain the fallback icon. Backup rows distinguish full server archives from legacy partial archives, and save/backup phases appear in the shared Tasks feed. Software settings shows the recommended, configured and installed Java majors; creation/start automatically selects the runtime. See [September 30 verification](../changes/2026-09-30-pixelplop-reliability.md).

The older UI is a separate asset set in [athergrid-panel/public/](../../athergrid-panel/public/). Its `index.html` loads CSS in this order: `style.css`, `design.css`, `workspace.css`, `refinement.css`; scripts load `app.js`, `workspace.js`, then `refinement.js`. Later files layer behavior and styling onto the original page. Its service worker has a separate asset-cache implementation.

For visual changes, first confirm which UI is being served. Current React work generally belongs in `ui/src/`; modifying the older `public/` styles will not change that build.
