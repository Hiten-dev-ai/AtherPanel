# Panel refinement — 2026-09-22

[Documentation index](../README.md) · [Earlier reliability work](2026-09-22-panel-reliability.md)

## Power queue

Production history showed the main server's start took about 70 seconds and its stop about 105 seconds. Snapshot completion timestamps fell immediately before each systemctl operation: creating and checking a full compressed game archive consumed almost all that time. The UI also showed only the request's brief loading state, then returned to an old status while the queued work continued.

[power.cts](../../athergrid-panel/ui/server/power.cts) now serializes graceful power actions without creating another full archive. Start on an already-running service and stop on an already-stopped service finish without redundant commands. Power still waits for any risky mutation holding the shared server gate. File/configuration changes, extension changes, software replacement, destructive operations and other guarded mutations still require a verified backup and fail closed if it fails.

[Notifications.tsx](../../athergrid-panel/ui/src/Notifications.tsx) immediately exposes accepted jobs, rejects stale polling updates, and refreshes them every two seconds while visible. [App.tsx](../../athergrid-panel/ui/src/App.tsx) shows Queued, Starting, Stopping or Restarting, disables repeat controls during pending work, and refreshes metrics on completion. Adjacent duplicate actions are deduplicated; alternating actions retain order. Existing success/error toasts remain small and last 2.5 seconds.

A completed power job confirms the service command completed. Minecraft startup, world loading and graceful world saving still take their normal time. The panel retains systemd's configured shutdown timeout and does not replace graceful shutdown with a forced kill.

## Interface changes

- **Create server:** `#create-server` is a full page with identity, software and appearance sections. Dedicated form columns align labels and 44px controls; mobile stacks them. Existing validation, software selection, icon upload, EULA and provisioning remain in place.
- **Settings:** account and server category navigation stay mounted. The short entrance animation applies to detail content only. Plugin settings no longer has a refresh button.
- **Plugin/mod details:** summary, description and installation controls have distinct areas. Desktop keeps the installation rail visible while the description scrolls. Mobile shows installation before the description. Header/footer remain accessible, with the shared nested overlay scroll lock.
- **Notifications:** the bell opens a right-side inbox inspired by the notification drawer in [DealFlow360](https://github.com/Hiten-dev-ai/DealFlow360-Team-711). It provides All alerts, Unread and Priority, date groups, read/clear actions and a settings link. On mobile it uses the full width. Opening it never requests permission or toggles push.

Impeccable guided the scoped layout refinement; the existing palette, typography and controls remain. The final mechanical scan found an existing Markdown blockquote border, a checkbox checkmark false positive, and an unrelated download-progress width transition; no new surface defect required a correction.

## Notification persistence

[notifications.cts](../../athergrid-panel/ui/server/notifications.cts) owns `data/notifications.json` and authenticated `GET/POST /api/v2/notifications`. `sendPushNotification` in the operations service records real alerts before attempting device push delivery. The latest 200 alerts are retained globally, with recipient account IDs and per-account read/dismiss state. One account cannot read or clear another account's inbox. Files are atomically replaced with mode 600.

Existing events are not retroactively imported. Device push settings remain in account settings, and previously granted subscriptions reattach after login. Inbox availability does not depend on push permission.

## Verification and recovery

- Production TypeScript/Vite/server build and operations syntax checks passed.
- Operations tests: 19 passing. Adapter tests: 15 passing, including persistent inbox isolation, power queue phases/order/deduplication and backup failure protection.
- Headless Edge checks passed on desktop and mobile: full-page form alignment, settings navigation DOM identity, plugin refresh removal, pending power controls, notification filtering/read-all without push toggling, nested dropdown stability, toolbar layout, PWA gates and toast expiry.
- Desktop dark/light creation, mobile creation, notification drawer and plugin details screenshots were visually reviewed. Local captures are in `athergrid-panel/ui/.artifacts/2026-09-22-refinement/`.
- Both registered Minecraft servers were stopped before deployment. Full game archives were created and verified under `/srv/apps/athergrid-panel-deploy-backups/safety-20260922-175025/`: `athergrid-main.tar.gz` and `pixelplop.tar.gz`.
- `panel-config.tar.gz` in that directory is the verified configuration backup, taken with the operations process briefly stopped. It excludes dependencies, the release symlink and previously generated safety archives. The earlier `panel.tar.gz` attempt reported live directory changes and is not the authoritative configuration recovery point.

Native OS push delivery and the user's Minecraft boot performance are not proven by the fixture tests.

## Deployment

Live release: `/srv/apps/athergrid-panel-ui/releases/20260922-180435/`. Immediate code/routing rollback copies: `/srv/apps/athergrid-panel-ui/backups/20260922-180435/`. Backend hashes were checked against the running release before replacement; the only new `server.js` change records outgoing alerts in the inbox. DNS, registry and runtime credentials were preserved.

Both panel services restarted successfully. Internal/public health checks passed. Authenticated production reads returned 200 for the inbox, power jobs, metrics and Paper version choices; an unauthenticated inbox read returned 401.

A safe production stop request against the already-stopped main service returned **202 in 12ms**, completed in **21ms**, and created no extra safety archive. The resulting real server-status alert appeared in the current account's inbox without leaking recipient metadata. This measures the queue's no-op overhead, not a running world's shutdown duration. Both Minecraft service PIDs remained 0.
