# Files and Minekube fixes — October 4, 2026

[Project map](../PROJECT_MAP.md) · [Frontend](../panel/frontend.md) · [Backend](../panel/backend.md)

## Bulk deletion

The Files page previously sent one blocking request per selected path. Each request copied a full safety snapshot; deleting ten selected items could copy the server ten times. Directory removal also used synchronous filesystem calls.

[file-delete.cts](../../athergrid-panel/ui/server/file-delete.cts) now intercepts `POST /api/files/delete` before generic safety and the original handler. It accepts 1–500 paths (or the old single `path`), validates the whole selection, and returns HTTP 202 with a persisted Task. The job owns the shared gate until completion, revalidates queued paths, makes one complete safety snapshot, collapses duplicates/selected descendants, and uses asynchronous removal. Root and `server.jar` deletion are refused. Snapshot failure preserves all selected items; later failures report any partial completion.

[Files.tsx](../../athergrid-panel/ui/src/pages/Files.tsx) shows waiting/backup/removal phases and completion/error details, disables another deletion while its job runs, and reloads the currently browsed folder at terminal state. Tasks also appear in the notification center. Snapshot duration still depends on server size and changed data; bulk selection no longer multiplies that cost.

## Uploads and navigation

Choosing files or a folder opens a review window before sending bytes. It shows the captured destination, file names, total size, completion count and explicit replacement choice. Existing destinations are protected by default through `overwrite=0`; the backend checks collisions under the safety gate and returns HTTP 409. Enabling replacement sends `overwrite=1` and retains the backed-up staged replacement. Clients omitting the flag retain the previous API behavior.

Progress distinguishes preparing the backup, sending/saving each file and finalizing. Errors stay in the window. Stop finishes the current file and keeps completed files; retry sends only the remaining files. Folder structure and empty files are preserved. Copy/move now starts in the currently browsed folder rather than the initial hash path.

## Minekube identity and tunnel

Pixelplop already had `connect-spigot.jar` version 0.15.16 and a verified index entry for Minekube Connect (`PuSyuNRf`). The JAR descriptor calls the plugin `connect`. The API replaced the marketplace title with that name, making a search for “Minekube” return no installed result. `operations.cts` now keeps the marketplace title in `modrinth.title`; installed filtering searches that title, the descriptor name and the filename. The local descriptor/version/project identity remain available.

On `ssh athergrid`, Pixelplop uses `/home/Hiten/servers/pixelplop` and `minecraft-pixelplop.service`. Its existing endpoint is `spicy-marsha`; Java clients can use **`spicy-marsha.play.minekube.net`** on the default port 25565. The endpoint and token were retained. Token contents are not documentation or repository data.

Set `settings.connection-throttle: -1` in `bukkit.yml`, following [Minekube's Paper/Spigot guidance](https://github.com/minekube/connect-java#working-setups). The prior file is retained at `/srv/apps/athergrid-panel/data/manual-config-backups/20261004-062249-minekube/bukkit.yml`. Pixelplop had zero online players before its restart. After restart the service was active, Connect logged its public address and “Started watching for new player sessions”, and a Minecraft STATUS request through the public tunnel returned Paper 1.19.2, zero players and maximum ten.

`enforce-secure-profile=false` was already configured. Existing AuthMe/FastLogin and offline-mode policy were preserved. For endpoint/configuration ownership see [the official connector guide](https://connect.minekube.com/guide/connectors/plugin). STATUS proves tunnel routing, not a full authenticated client join; Java login and Bedrock gameplay were not exercised.

## Verification

- Production build and both TypeScript checks passed.
- Operations suite: 25/25 passed. UI/server suite: 32/32 passed.
- Focused Chromium browser checks passed for nested search, distinct duplicate paths, editor/download/rename, upload review before transmission, empty folder files, collision error/replacement retry, one bulk-delete request/task completion, and Minekube installed-name search. Mobile and desktop upload layouts were visually inspected; no runtime errors were recorded.
- The design detector reported only three pre-existing declarations outside the changed UI styles; no new flagged declarations were introduced.
- A subsequent broader browser run passed the changed Files/Extensions flows, then stopped at the unchanged Console auto-scroll assertion (`!input.checked` after a synthetic click). It recorded no runtime exceptions. The complete broader script is therefore not a passed check; console scrolling was not changed in this patch.

## Deployment and live checks

Deployed with the existing `ui/deploy.sh` to `/srv/apps/athergrid-panel-ui/releases/20261004-063007`. The prior release and configuration/backend copies are retained by the deployment system; rollback backup: `/srv/apps/athergrid-panel-ui/backups/20261004-063007`. Nginx syntax, public health and served React bundle checks passed. Both panel services and Pixelplop were active after deployment. Pixelplop's PID remained **201180** through the panel release; the separate earlier restart applied the Minekube setting.

Authenticated public API checks as Hiten against Pixelplop passed installed Minekube identity, folder listing, text read/save, copy, rename/move, download, zero-byte upload and HTTP 409 protection against accidental overwrite. The live delete request selected three disposable targets and returned HTTP 202 in **16 ms**; its task progressed through the safety backup to complete, removed all three targets and retained its backup. Only the disposable active fixture directory was cleaned up. No existing game files were test targets.

The public Minekube STATUS request succeeded again after panel deployment. Deployed `operations.cts`, `file-delete.cts` and `server-import.cts` SHA-256 hashes matched the local sources. Navigation reconciliation passed **178** inventory paths, **756** local links and **58** anchors across **21** docs; the catalog adds one interceptor to the prior baseline (**139** registrations, **16** owner files). Generated build output, runtime snapshots and token values remain excluded from Git.
