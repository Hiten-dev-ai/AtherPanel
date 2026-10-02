# Pixelplop CoreProtect database copy — 2 October 2026

[Documentation index](../README.md) · [Backup ownership and recovery](../panel/backend.md#mutation-and-download-guarantees)

Copied the **12,609,576,960-byte** database from `/home/Hiten/database.db` into `/home/Hiten/servers/pixelplop/plugins/CoreProtect/database.db`. The home original was retained, following the user's final request to **copy** rather than move. Linux directory casing is `CoreProtect`. Its configuration already used SQLite (`use-mysql: false`); configuration and plugin JAR were unchanged.

The previously installed database was empty. Before replacement, the panel saved a complete immutable server snapshot through backup task `37048a6a-5e03-4566-9494-d65aa63f5882`; archive compression continued in the background. Stop/start used the panel power queue for `minecraft-pixelplop.service`. The staged independent copy was placed while Minecraft was stopped and assigned to the original file's owner/group, with read/write access for that service.

The old database is preserved at `/srv/apps/athergrid-panel-deploy-backups/coreprotect-20261002T081925Z/previous-CoreProtect/database.db`. Operational metadata is in that protected directory's `migration.json`. The incoming original remains at `/home/Hiten/database.db` as an independent copy of the pre-start data. Stop Minecraft before any subsequent replacement; a live SQLite database may have associated WAL/journal files.

Before the user requested copy only, source/copy checksums matched and the schema plus first records from the version, block and user tables were readable. A full SQLite integrity scan was limited after slow disk-bound execution; it did **not** finish. No additional database verification or plugin command tests were performed after the user's instruction. This records a file operation, not a claim that every history record or CoreProtect feature was tested.
