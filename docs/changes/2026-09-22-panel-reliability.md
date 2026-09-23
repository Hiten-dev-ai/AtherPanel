# Panel reliability and interface changes — September 22, 2026

[Documentation index](../README.md) · [Backend map](../panel/backend.md) · [Frontend map](../panel/frontend.md)

## Diagnosis and changes

| Request | Cause or behavior now |
| --- | --- |
| Creation incorrectly reports another server is being created | `serverCreate` was absent from the operation-lock registry, making acquisition fail every time. It is now declared; held operations retain their locks until completion. |
| Paper update times out | The previous downloader imposed 90 seconds on a whole transfer and restarted interrupted transfers from zero. The downloader now resumes valid partial transfers, retries four times, allows 15 minutes overall, detects 30 seconds without data, and validates size/JAR/checksums before replacement. The original screenshot alone did not establish the underlying network cause. |
| Queued start/stop/restart | The API immediately returns 202 and serializes jobs per server. Repeated adjacent actions reuse the pending job; alternating start/stop/start requests preserve their order. Actions wait for a safety snapshot and other mutations. Completion or failure produces a toast and push alert. |
| Files and extensions toolbars | File refresh/options share search/sort; extension options share category/search, with the redundant refresh removed. |
| Compact layout | Ports use smaller responsive cards. Extensions fit four per row on wide desktop screens, fewer on smaller screens. The mobile sidebar is at most 278px. |
| Popups shift the page | Dialogs, selects and menus share a nested scroll lock, hide background scrolling, preserve layout width and restore scroll position on close. |
| Player faces and animation | Player rows use Minecraft face images with initials fallback. Pages/tabs have a light 150ms entrance that honors reduced motion. |
| Toasts | Small rounded notifications appear top-right for 2.5 seconds. Power controls return after queuing, while the operation continues on the server. |
| PWA install screen | Logged-in browser visits show installation guidance on desktop and mobile; Continue applies to the current visit. Installed standalone windows and logged-out screens skip it. |
| Push controls | An icon-only bell sits between desktop status and theme. Theme is icon-only. Mobile uses the install/settings control to opt into system notifications. |
| Minecraft DNS | Provisioning creates a direct A record for the configured VPS IPv4 plus SRV. Conflicting aliases are backed up and replaced only at the requested names. Unrelated records are preserved. |

The later [panel refinement](2026-09-22-panel-refinement.md) supersedes routine power backups and the bell's original permission-toggle behavior. Risky mutations still require verified snapshots.

## Safety backups and recovery

The shared gate in [safety.cts](../../athergrid-panel/ui/server/safety.cts) covers file edits, uploads/moves/deletes, extension installs/updates/toggles/deletes, configuration, ports, world mutations, player actions, restore, hardware, domain, identity, server deletion, and console commands other than recognized read-only commands. Software and power jobs explicitly use the same gate. Manual backup creation also shares it. A backup failure blocks the requested mutation.

Snapshots are stored at `/srv/apps/athergrid-panel/data/safety-backups/<server-id>/<timestamp-id>/`, outside the server directory, so deleting a server does not delete its safety snapshot. `server.tar.gz` contains the game directory, excluding existing `backups/`, logs, and temporary update JARs to avoid recursive archive growth. `metadata.json` contains the registry entry and available systemd unit text. Directories use mode 700 and sensitive files use mode 600. Tar archives are read back before allowing the mutation.

For a running server, RCON `save-off` and `save-all flush` precede the snapshot; `save-on` runs even on failure. Minecraft world saving is paused, but third-party plugin databases may still write: these snapshots are not a transactional guarantee for every plugin. A stopped-server archive is the strongest recovery point. Failure to re-enable saving is surfaced as an error requiring attention.

Snapshots are retained rather than silently pruned; monitor disk usage and retain suitable recovery points before manually removing old ones. The ordinary Backups page and its world-backup format remain separate from these complete safety archives.

Recovery is an administrator operation: inspect metadata and archive contents, stop the affected Minecraft service, preserve the current directory, and extract into an empty staging directory. Validate ownership and the expected server path before replacing anything. Restore registry/service metadata only for the affected server after reviewing it against the current host. Reload systemd if the unit changes. Do not extract over a running game directory. DNS provider snapshots are kept separately in `data/dns-backups/` and should be reviewed before restoring exact provider records.

Power job history is persisted in `data/power-jobs.json`. If the panel restarts with queued/running jobs, they are marked failed with an instruction to check actual server status; they are not replayed blindly. A completed job confirms systemd accepted/completed the operation, while metrics remain the source for game availability.

## PWA and push behavior

The browser must grant notification permission through an explicit button press. On iPhone/iPad, install to the Home Screen and open the installed app first. Chromium uses `beforeinstallprompt` when available; other browsers get menu instructions. Browser installation UI is browser-controlled: [MDN installation guidance](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt), [PushManager subscription](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe).

VAPID keys remain in the existing service configuration or `vapid.json`. Subscriptions are associated with an active account; logging out detaches the device from that account. Old ownerless subscriptions are registered again when that user opens the notification control. Expired push endpoints are removed on 404/410. Alerts cover power success/failure, software update outcomes, incidents/update notices, and existing backup events. The worker opens/focuses only same-origin panel destinations. It does not cache authenticated API responses.

Player faces use [MCHeads](https://mc-heads.net/) by player name, with lazy loading and an initials fallback if the image fails. The skin provider receives the requested name and normal image-request network information.

Minecraft SRV targets must have address records and must not be CNAME aliases: [RFC 2782](https://datatracker.ietf.org/doc/html/rfc2782). Paper release resolution uses the publisher's [downloads service](https://docs.papermc.io/misc/downloads-service/) and supplied download/checksum metadata.

## Verification

- Operations suite: 19 tests passing, including creation locking, DNS migration, subscription ownership/expiry, server scoping and file protections.
- UI/server suite: 14 tests passing, including interrupted/resumed downloads, checksum failures, preserved old JAR, backup failure blocking changes, and queued power ordering.
- TypeScript and production build passed.
- Headless Edge interaction checks passed at mobile and desktop sizes: nested dropdown positioning, scroll lock, four-column tiles, compact ports, player face elements, toolbar placement, toast expiry, login/install/standalone gates and navigation. Screenshots are under `athergrid-panel/ui/.artifacts/2026-09-22/`.
- Real OS push delivery and the native install acceptance flow require user interaction on the target device; these were not claimed as tested by fixture/browser checks.

## VPS verification and recovery points

Before deployment, `athergrid-main` (Survival Main) at `/home/Hiten/minecraft-server` was already stopped with systemd state `failed`, exit status 143 and PID 0. No game start/restart was needed for the panel changes.

A complete stopped-server archive and panel runtime/configuration backup were created and verified at `/srv/apps/athergrid-panel-deploy-backups/safety-20260922-142043/`. This deployment backup includes the game's existing backups and logs as well. Keep this directory protected: it contains runtime configuration and credentials.

The release was deployed to `/srv/apps/athergrid-panel-ui/releases/20260922-142946/`. Panel code/routing rollback copies are at `/srv/apps/athergrid-panel-ui/backups/20260922-142946/`. The deployment verified the previous backend hashes before replacing the two reviewed modules, and passed internal/public health checks. Both panel services restarted; Minecraft's PID stayed 0.

The final follow-up release is `/srv/apps/athergrid-panel-ui/releases/20260922-144123/`, with its immediate rollback copies at `/srv/apps/athergrid-panel-ui/backups/20260922-144123/`. It includes empty DNS-delete response handling and preserves alternating queued power actions. Production reads for software, power jobs, VAPID key and metrics passed again. The game remained in its pre-existing stopped/failed state with PID 0.

Authenticated production reads passed for metrics, extensions, ports, power jobs, and the VAPID key. Invalid server IDs returned 404. Two safe creation attempts using the existing server ID returned the correct existing-address error, proving that the creation lock can be acquired and released; no extra game server was provisioned for testing.

The real Paper 26.2 update returned 202 in 21ms, completed its download and automatic safety snapshot, and installed build **128** from **126**. The on-disk JAR's SHA-256 matches the publisher's build-128 checksum. Software status now reports build 128 with no newer update. Its pre-update recovery snapshot is `/srv/apps/athergrid-panel/data/safety-backups/athergrid-main/2026-09-22T14-30-58-591Z-fcd8e18a/`. Minecraft remained stopped; a user start is needed to run the updated JAR.

### DNS migration

Live DNS inspection initially found `play.athergrid.dev` was a CNAME to `athergrid.dev`. The operations service lacked Name.com credentials; the user supplied them and they were verified against the provider before saving to the protected VPS configuration. No credential values are stored in this repository. The previous configuration was backed up before editing.

The migration now has a direct **A `play.athergrid.dev` → `103.212.136.146`**, with **SRV `_minecraft._tcp.play.athergrid.dev` → `play.athergrid.dev:25566`** and no CNAME at that name. Provider read-back verified both records. Name.com's successful DELETE response had an empty body; the helper now accepts that response and the migration regression test covers it. A pre-domain game snapshot is at `/srv/apps/athergrid-panel/data/safety-backups/athergrid-main/2026-09-22T14-37-55-489Z-a41dd86b/`, and provider rollback records are in `data/dns-backups/`.

All four authoritative Name.com nameservers independently verified the A record, the SRV port/target, and absence of the old CNAME. The VPS configuration has mode 600. Credentials were used only in the protected VPS configuration and were not written into the local project.

Future provisioning uses `NAMECOM_USERNAME`, `NAMECOM_API_TOKEN`, `NAMECOM_DOMAIN`, and `PUBLIC_SERVER_IP` from `/srv/apps/athergrid-panel/.env`. Restart the operations service after configuration changes. The helper backs up affected provider records before replacing aliases. Check authoritative DNS when verifying changes because recursive resolvers may retain old answers until TTL expiry.
