# PixelplopSMP reliability — 30 September 2026

[Documentation index](../README.md) · [Backend owners](../panel/backend.md) · [Verification commands](../development.md)

## Diagnoses and fixes

The affected server is registry ID `pixelplop`, root `/home/Hiten/servers/pixelplop`, unit `minecraft-pixelplop.service`, Paper **1.19.2**, game port **25567**.

| Problem | Observed cause | Active owner / resulting behavior |
| --- | --- | --- |
| Startup crash | Java 25 SIGSEGV in Spark 1.10.34's native async-profiler, seen in systemd journal | [java-runtime.cts](../../athergrid-panel/ui/server/java-runtime.cts): installed/pinned Java 17; queued startup checks actual RCON readiness and process survival |
| Slow/failed saves and long power waits | Every risky save compressed the full root while holding the gate; waiters could race for ownership | [safety.cts](../../athergrid-panel/ui/server/safety.cts): FIFO ownership and complete immutable incremental snapshots; [server.js](../../athergrid-panel/server.js) `/api/files/save`: atomic temporary write/rename |
| Broken panel connection after import | Imported properties disabled RCON and retained incompatible managed port/password settings | [server-import.cts](../../athergrid-panel/ui/server/server-import.cts), `managedProperties` in `java-runtime.cts`: preserve ordinary properties but enforce the registry's game/RCON connection |
| Incomplete backups | The old helper selected only named world/configuration directories and swallowed tar failures | [backups.cts](../../athergrid-panel/ui/server/backups.cts), [auto-backup.sh](../../athergrid-panel/auto-backup.sh): full-root archives, verify before publishing, report failures |
| Imported plugins lacked marketplace icons/association | 58 JARs on disk but an empty index; reads never reconciled imports | [extension-index.cts](../../athergrid-panel/ui/server/extension-index.cts), [operations.cts](../../athergrid-panel/ui/server/operations.cts): streamed hashes, bounded descriptor/network reads, background reconciliation, changed/deleted-file detection |

Paper recommends Java 17 for Minecraft 1.17–1.19, Java 21 for 1.20–1.21.11 and Java 25 for 26.1+. The implementation follows the publisher's [runtime table](https://docs.papermc.io/paper/getting-started/), also covering earlier versions. Creation/start reuses an installed compatible runtime or installs its `openjdk-<major>-jre-headless` package. It pins that server's executable, retains heap/CPU flags, and backs up the original unit. It does not change the system default Java. Older packages unavailable in the VPS repository produce a clear failure; arbitrary snapshot labels are not guessed.

## Snapshots and backup recovery

Before live repair, the complete stopped root was archived and verified at:

```text
/srv/apps/athergrid-panel-deploy-backups/pixelplop-repair-20260930T133132Z/
  pixelplop-before-repair.tar.gz
  minecraft-pixelplop.service
  servers.json
  panel-runtime.tar.gz
```

This protected directory also contains the original service/registry and panel runtime/configuration backup. The initial root archive is 3,863,492,650 bytes. Keep backups and their secret-bearing metadata outside source control.

Current operation snapshots live under `data/safety-backups/<id>/<timestamp-id>/` in the operations deployment. A complete `server/` copy shares unchanged inodes only with a previous complete snapshot. It never links to mutable live files. Changed files are replaced in the new copy, so previous before-images remain intact. `metadata.json` records `complete: true`, format, reason, server details and original service text. World saves are paused/flushed and resumed around copying. Without rsync, the verified `server.tar.gz` fallback remains available. Safety snapshots currently have no automatic retention policy; immutable shared files reduce duplication but changes still consume space.

Manual backup returns **202** immediately and reports copying, compressing, verifying and completion in Tasks. Compression runs outside the server gate. `server_backup_*.tar.gz` includes the JAR, properties, plugin/mod files and configuration, player lists, panel-owned server metadata and every custom world. Nested `backups/`, `logs/` and `.atherpanel-update-*` temporary files are excluded. Archives become visible only after tar verification and atomic publication. The standalone helper uses the same contents/exclusions and retains its seven-day archive pruning policy.

Restore requires a stopped server, validates archive paths/types, snapshots the current root and stages extraction beside it. Full archives replace the complete root; the previous root stays at `<root>.pre-restore-<task-id>`, and existing backup archives are preserved. Legacy `world_backup_*` partial archives preserve unarchived files. Restore enforces managed game/RCON properties and leaves the server stopped. Symlinks/special files and unsafe paths are refused by automatic restore.

For a directory safety snapshot, export its isolated `server/` copy to a full archive while preserving the metadata separately:

```sh
# From the workstation through SSH; substitute verified paths and a new filename.
rtk proxy ssh athergrid "tar -I 'gzip -1' -cf /safe/path/server_backup_recovery.tar.gz -C /safe/snapshot/server ."
rtk proxy ssh athergrid tar -tzf /safe/path/server_backup_recovery.tar.gz
```

Place the verified archive in the selected server's backup directory, then use the stopped-server restore flow. Unit/registry recovery remains a separate administrative step using protected metadata. Do not overwrite a running server or the active registry indiscriminately.

## Verification and live deployment

The current checkout is `D:\Projects\AtherPanel`; the old `D:\Projects\Athergrid` path was stale. Affected documentation/source routes were checked against this tree.

- Production build and backend syntax checks passed.
- Operations tests: **22 passed**. Gateway/adapter/server tests: **25 passed**, including real temporary full archive/restore, failed atomic writes, FIFO gates, Java install deduplication/pinning, changed/deleted plugin reconciliation and failed startup reporting.
- Browser interaction verification passed with mocked APIs. It covers server creation alignment, stable settings sidebars, notification inbox/tasks, responsive toolbar/cards, scroll locking, player faces, toasts and PWA gates. It is separate from live server verification.
- Pixelplop reached `Done (42.966s)!` on Java 17. RCON `list` responded, systemd remained active with **zero restarts**. The existing 58 plugins and custom worlds were retained. Some old-plugin warnings remain; this repair does not claim every imported plugin is compatible.
- Pre-deployment Linux snapshot seeding: first full copy **66.3s**, incremental verification **8.1s**. Unchanged files shared between snapshots, with live inodes isolated.
- Public authenticated panel checks: same-content `server.properties` save **1,596ms**, reread identical; save during backup compression **1,540ms**. Backup queued in **15ms**. Already-running start accepted in **9ms**, verified ready in **535ms**, without restarting Minecraft. These measurements do not imply a cold Minecraft boot takes half a second.
- Installed list returned **58 JARs**, with **27 marketplace associations/icons**. Verified hash matches and explicitly unverified exact-name matches are distinguished. Unpublished/ambiguous plugins may retain generic icons.
- Full live backup completed and its listing was independently checked for `server.jar`, `server.properties`, `ops.json`, `whitelist.json`, `bukkit.yml`, `plugins/`, `config/`, `SMP2/`, `Monza/` and `world_hub/`. Archive: `/home/Hiten/servers/pixelplop/backups/server_backup_2026-09-30T14-38-22-340Z_784adaf2.tar.gz`, **2,283,330,856 bytes**, total **201.5s** in the background. A live restore was not performed; restore was tested in isolated directories.

Deployment: `/srv/apps/athergrid-panel-ui/releases/20260930-143746`; code/routing rollback copies: `/srv/apps/athergrid-panel-ui/backups/20260930-143746`. Backend payload hashes matched before replacement. Both panel services/public health passed; Pixelplop's Java PID **1302432** was unchanged across deployment and smoke checks. The first release attempt rolled back after a transient public health failure; reload health checks now retry briefly. LF shell endings are enforced by `.gitattributes`.
