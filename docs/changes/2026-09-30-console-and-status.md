# PixelplopSMP console and power status — 30 September 2026

[Documentation index](../README.md) · [Frontend owners](../panel/frontend.md) · [Backend owners](../panel/backend.md) · [Checks](../development.md#verification-map)

## Diagnosis and active owners

PixelplopSMP is registry ID `pixelplop`, Paper 1.19.2, unit `minecraft-pixelplop.service`. Direct RCON returned no text for unqualified `tps`, including a raw packet probe; `spigot:tps` returned the real tick rates promptly. The probe establishes a difference in command behavior, rather than identifying which plugin owns the unqualified command. Native RCON was fast; blank output was replaced with “Command accepted.” by the API/client. Initial SSE history could erase a reply received first, and log-level filters hid replies without an INFO/WARN prefix.

| Change | Source / contract |
| --- | --- |
| Actual TPS results | [server.js](../../athergrid-panel/server.js) `executeRcon`: when exact `tps` returns no text, try `spigot:tps` on the same RCON connection; accept only TPS output. Preserve real replies and do not repeat other silent commands. |
| Truthful command response | [operations.cts](../../athergrid-panel/ui/server/operations.cts): preserve multiline `response`, expose `hasOutput`, explain empty replies through `notice`. Reject CR/LF/NUL and commands longer than 1,000 characters. The older console route also rejects invalid input before execution. |
| Query latency and protection | [safety.cts](../../athergrid-panel/ui/server/safety.cts) `needsSafetyBackup`: slash/namespace-aware read queries skip snapshots; mutations and unknown plugin commands retain full before-images. |
| Visible command/result history | [Console.tsx](../../athergrid-panel/ui/src/pages/Console.tsx): immediate command echo and sending state, typed entries, preserved replies during SSE history/reconnection, log-level filtering only for logs, inline errors and restored failed input. Console POST uses `api` rather than clearing unrelated caches. |
| Console scrolling | `Console.tsx`: follow new output and viewport resizing while auto-scroll is enabled; scrolling to older history disables following until enabled again. |
| Power transition labels | [serverState.ts](../../athergrid-panel/ui/src/serverState.ts), [metrics.tsx](../../athergrid-panel/ui/src/metrics.tsx), [App.tsx](../../athergrid-panel/ui/src/App.tsx), [Dashboard.tsx](../../athergrid-panel/ui/src/pages/Dashboard.tsx): share action-specific queued, Starting, Stopping and Restarting states across ribbon, overview, server cards and desktop/mobile power controls. A pending restart takes precedence over temporarily offline metrics through shutdown/startup. |

The console retains its output but pauses command entry/streaming during pending power actions, reconnecting when online. Terminal jobs return the status display to the measured state. Existing two-second visible-page power polling and five-second metric polling remain the source of updates; there is no independent restart timer.

## Verification

Source/build: production TypeScript/browser/server build and original backend/client syntax checks passed. **25 operations tests and 27 UI/server tests passed**. Added regression coverage exercises the TPS fallback, same-connection cleanup, unchanged replies, multiline/no-text API responses, invalid input and snapshot classification.

Isolated browser fixtures: the existing headless Edge/CDP script passed at 390, 1366 and 1720px, with no uncaught exceptions or console errors. It checks immediate echo, response-before-initial-SSE ordering, multiline replies, live updates, filters, silent replies, failed input restoration, scrolling/resizing and manual history reading. A simulated restart covers console pausing, ribbon/power/overview/server-card labels on desktop/mobile and completion returning to Online. Existing navigation/layout/PWA/notification checks also passed. The browser plugin was unavailable; the repository's existing browser script was used. These restart checks did not restart live Minecraft.

Live public API and browser, after deployment:

- `/tps`: **HTTP 200**, **34ms**, `TPS from last 1m, 5m, 15m: 20.0, 20.0, 20.0`.
- `list`, `version` and `plugins` returned actual output; cached `version` retained all three lines and the plugin list reported **58** loaded plugins. An initial version check may return its asynchronous “Checking version” message.
- SSE returned history and heartbeat in **1,537ms**, with `no-cache, no-transform`; newline-separated read input was rejected with **400**.
- Authenticated live Edge rendered the TPS reply at both 1720px and 390px with no runtime errors or horizontal overflow. The browser command request took **91ms**; its result appeared within **114ms**. Auto-scroll remained at the latest output after resizing.
- The dashboard metric sampler reported **20 TPS** after its asynchronous cache warmed. Its first request can still return `null` during that background sample.

These are individual observations, not latency guarantees or measurements of a cold Minecraft start. Mutating console commands were not executed for this check.

## Deployment and recovery

Current release: `/srv/apps/athergrid-panel-ui/releases/20260930-154809`. Code/routing rollback: `/srv/apps/athergrid-panel-ui/backups/20260930-154809`. Protected panel runtime/configuration backup: `/srv/apps/athergrid-panel-deploy-backups/console-20260930T154809Z/panel-runtime.tar.gz`. Full game recovery archives from the [earlier repair](2026-09-30-pixelplop-reliability.md#snapshots-and-backup-recovery) remain available.

The backend changes were compared with the deployed source and guarded by its SHA-256 before replacement in release `20260930-153825`; the final release adds the console resize fix. Both panel services and public health/bundle checks passed. Pixelplop's Java PID **1308435** remained active and unchanged through deployment and final checks. No game files, unit or Java configuration were changed in this follow-up.

An earlier deployment rolled back after a transient public check failure. [deploy.sh](../../athergrid-panel/ui/deploy.sh) now retries both public health and the HTML bundle check, retains the successfully checked response and reports the failing line on rollback. It continues to back up and restore code/routing on failure.
