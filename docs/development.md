# Development and verification

[Project map](PROJECT_MAP.md) · [Documentation index](README.md)

Package scripts, compiler/proxy configurations and verification entry points rechecked on 2026-10-03. Commands are configured checks, not newly executed results. Dated build/test/deployment evidence is in the [change notes](README.md#read-only-what-the-task-needs), including [Pixelplop reliability verification](changes/2026-09-30-pixelplop-reliability.md). Session instructions require `rtk`; prefer native wrappers when available.

## Packages and setup order

There is no root npm workspace. Run each command in the directory shown.

| Working directory | Initial installation | Commands |
| --- | --- | --- |
| `athergrid-panel/` | `rtk npm ci` | `rtk npm run check`, `rtk npm test`, `rtk npm start` |
| `athergrid-panel/ui/` | `rtk npm ci` | `rtk npm run build`, `rtk npm test`, `rtk npm run dev`, `rtk npm start` |
| `web/` | `rtk npm ci` | `rtk npm run build`, `rtk npm run lint`, `rtk npm run dev`, `rtk npm run preview` |

For panel development:

1. Install dependencies in both `athergrid-panel/` and `athergrid-panel/ui/`. Adapter tests import Express/session packages from the parent package.
2. Build `athergrid-panel/ui/`. Its build runs browser TypeScript checking, Vite bundling, and server TypeScript compilation.
3. Run the relevant isolated checks below.
4. For an interactive panel, run the Express operations service on a configured host, then the UI's Vite server. Vite proxies `/api` to `127.0.0.1:5055`.
5. To serve the built panel through the gateway, use `rtk npm start` in `ui/`; the default gateway port is 5057 and Express must also be available.

The Express process requires built `ui/dist-server/` modules at startup. Actual Minecraft operations use Linux facilities such as systemd, `/proc`, RCON, firewall commands, and server directories. The standalone website does not require that backend.

Reliable incremental safety snapshots require `rsync` on the Linux host; absence falls back to slower verified tar archives. Automatic Java installation uses Debian/Ubuntu `apt-get`, `openjdk-<major>-jre-headless` packages and panel sudo permissions. It reports a missing/unavailable runtime rather than silently starting on an incompatible Java version. Keep deployment shell scripts as LF; `.gitattributes` enforces this for `.sh` files.

## Verification map

| Check | What it covers | Command and directory |
| --- | --- | --- |
| Original server/client syntax | `server.js` and older `public/app.js` only | `rtk npm run check` in `athergrid-panel/` |
| Existing regression suite | File moves/path validation, server scope, software status failures, ports/memory, older client requests | `rtk npm test` in `athergrid-panel/` |
| Current panel build | Browser types, browser bundle, server compilation | `rtk npm run build` in `athergrid-panel/ui/` |
| Current gateway/adapter suite | The `*.test.mjs` files below; uses built output | `rtk npm test` in `athergrid-panel/ui/`, after build |
| Browser interaction script | Mock API/static server plus headless browser; optional screenshots | `rtk proxy node tests/ui-interactions.mjs` in `athergrid-panel/ui/`, after build |
| Website checks | TypeScript/Vite build and Oxlint | `rtk npm run build` and `rtk npm run lint` in `web/` |

Useful test files:

- [ui/tests/file-delete.test.mjs](../athergrid-panel/ui/tests/file-delete.test.mjs): immediate HTTP 202 during a pending backup, one snapshot for bulk/overlapping selections, invalid input/auth/server rejection, backup failure and revalidation after queueing.

- [ui/tests/files.test.mjs](../athergrid-panel/ui/tests/files.test.mjs): recursive search, duplicate filenames, empty files, symlink containment, explicit search limits, and real HTTP empty/mixed folder uploads with backup and ZIP rejection checks.
- [ui/tests/server-import.test.mjs](../athergrid-panel/ui/tests/server-import.test.mjs): bounded ZIP inspection, unsafe paths/entries and matching server-JAR import validation.

- [tests/operations.test.js](../athergrid-panel/tests/operations.test.js): extracted original handlers, temporary files, and VM fixtures.
- [tests/file-save.test.js](../athergrid-panel/tests/file-save.test.js): atomic save, size limits and preserving the original file on failed rename.
- [tests/rcon.test.js](../athergrid-panel/tests/rcon.test.js): empty TPS fallback on one connection, unchanged real/silent replies and RCON error cleanup.
- [tests/client-requests.test.js](../athergrid-panel/tests/client-requests.test.js): selected-server scoping, third-party requests, expired sessions, and older tab behavior.
- [ui/tests/gateway.test.mjs](../athergrid-panel/ui/tests/gateway.test.mjs): proxy payloads/cookies/server scope, origin rejection, errors, SSE, and built static assets.
- [ui/tests/operations.test.mjs](../athergrid-panel/ui/tests/operations.test.mjs): Express/Hono adaptation, authentication, parsed JSON, identity, stopped-console restrictions, SMTP encryption.
- [ui/tests/console.test.mjs](../athergrid-panel/ui/tests/console.test.mjs): multiline/no-text replies, invalid input, RCON errors and read-query/mutation snapshot classification.
- [ui/tests/followup.test.mjs](../athergrid-panel/ui/tests/followup.test.mjs): incident redaction/classification, session persistence, inactivity expiry.
- [ui/tests/software-update.test.mjs](../athergrid-panel/ui/tests/software-update.test.mjs): interrupted download retry, concurrent start protection, checksums, preserving the existing JAR on failure.
- [ui/tests/download-resume.test.mjs](../athergrid-panel/ui/tests/download-resume.test.mjs): interrupted transfer resumed with HTTP Range and full-file checksum validation.
- [ui/tests/safety-power.test.mjs](../athergrid-panel/ui/tests/safety-power.test.mjs): archive contents, backup failure blocking mutations, save-on cleanup, immediate queued responses, ordering and deduplication.
- [ui/tests/reliability.test.mjs](../athergrid-panel/ui/tests/reliability.test.mjs): FIFO ownership, immutable before-images, complete backup/restore, compression outside the gate, Java selection/install/pinning, index reconciliation and truthful startup failure.
- [ui/tests/notifications.test.mjs](../athergrid-panel/ui/tests/notifications.test.mjs): persistent inbox, account isolation, safe destinations, read/dismiss actions and authentication.
- [tests/dns.test.js](../athergrid-panel/tests/dns.test.js), [tests/push.test.js](../athergrid-panel/tests/push.test.js): direct A/SRV provisioning, safe alias migration, subscription ownership and expired endpoint removal.
- [tests/creation-orphans.test.mjs](../athergrid-panel/ui/tests/creation-orphans.test.mjs): preserves a previously deleted server directory outside its reusable address; `tests/dns.test.js` also covers exact A/SRV cleanup and deletion failure behavior.
- [ui/tests/ui-interactions.mjs](../athergrid-panel/ui/tests/ui-interactions.mjs): standalone browser script, outside `npm test`; recursive file search, duplicate-path actions and empty-file folder XHR; console replies/SSE/filters, restart completion, plus layout/navigation checks. Accepts `CHROME_PATH` and `ARTIFACT_DIR` (outside the repository), with a Windows Edge default. Brings its tab forward for visible-page polling and checks runtime errors.
- [tests/live-smoke.cjs](../athergrid-panel/tests/live-smoke.cjs): production-host smoke script using the service environment and authenticated reads. It is outside the default test suite and is not a local fixture test.

For a documentation-only change, check local links and source/command accuracy. Build and application tests are relevant when application behavior changes; historical passing checks do not establish the current live state.

For the focused Files browser flow, set `ATHERPANEL_FILES_ONLY=1` before running `ui/tests/ui-interactions.mjs`; it stops after nested search/actions and mixed empty-file folder uploads. The runner closes its own browser through CDP and ends fixture streams before removing its temporary profile.

## Configuration lookup

This is a name/location index. Obtain actual values from the appropriate environment or runtime settings, rather than copying them into documentation.

| Configuration | Where consumed |
| --- | --- |
| Operations `PORT` (default 5055), `MC_DIR`, `SERVERS_DIR` | `athergrid-panel/server.js`; `SERVERS_DIR` also in `ui/server/creation.cts` |
| `RCON_HOST`, `RCON_PORT`, `RCON_PASSWORD` | `server.js`; server registry can supply per-server connection details |
| `SESSION_SECRET`, `USER_HITEN_PASS`, `USER_PLOPERDUNG_PASS` | `server.js` session setup and initial account migration/seeding |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `server.js` push setup |
| `NAMECOM_USERNAME`, `NAMECOM_API_TOKEN` / `NAMECOM_TOKEN`, `NAMECOM_DOMAIN`, `PUBLIC_SERVER_IP` | `namecom-dns.js` |
| Gateway `PORT` (default 5057), `OPERATIONS_URL` (default loopback 5055) | `ui/server/index.ts` and `app.ts` |
| SMTP and Gemini settings | Panel settings APIs; persisted under operations `data/`, not configured by a frontend `.env` |

## Deployment source map

The release process targets the Linux VPS. Consult the actual script before a deployment; the following identifies ownership and effects.

| File | Purpose |
| --- | --- |
| [ui/README.md](../athergrid-panel/ui/README.md) | Build, archive, transfer, and deployment command sequence |
| [ui/deploy.sh](../athergrid-panel/ui/deploy.sh) | Unpacks a release, installs runtime dependencies, switches symlinks, patches operations, writes/restarts the gateway unit, changes Nginx upstream, performs health checks and rollback |
| [ui/patch_operations.py](../athergrid-panel/ui/patch_operations.py) | Idempotent registration of the built Hono adapter plus persistent-session/account-preference patches in the existing operations deployment |
| [athergrid-panel.service](../athergrid-panel/athergrid-panel.service) | Existing operations service at `/srv/apps/athergrid-panel`; reads its `.env` |
| [scripts/deploy-workspace.sh](../athergrid-panel/scripts/deploy-workspace.sh), [scripts/deploy-refinement.sh](../athergrid-panel/scripts/deploy-refinement.sh) | Earlier operations/older-UI deployment scripts |
| [auto-backup.sh](../athergrid-panel/auto-backup.sh) | Full-root archive helper with explicit exclusions, verification, atomic final filename and seven-day retention; manual panel backups use `backups.cts` |
| [scripts/build-icons.ps1](../athergrid-panel/scripts/build-icons.ps1), [generate-icons.js](../athergrid-panel/generate-icons.js) | Icon-generation tooling |

The React deployment script uses `/srv/apps/athergrid-panel-ui/releases/`, `backups/`, and `current`; links `/srv/apps/athergrid-panel/ui` to the current release; and writes `athergrid-panel-ui.service`. It restarts both panel services and checks the original `minecraft.service` PID. Also verify the selected server's actual service/PID for other managed servers. Nginx is pointed at 5057. Normally it patches the existing operations registration. An optional archive `backend/` payload can contain reviewed `server.js`, `namecom-dns.js` and `auto-backup.sh` replacements plus `expected.sha256` for the existing deployed files. The script checks those hashes and includes these files in rollback copies. Public health and HTML bundle checks retry briefly after reload; rollback reports the failing line. Other root modules are not deployed automatically.

Back up server data and panel runtime/configuration before a risky deployment. Automatic operation snapshots live outside game directories; see [safety and recovery](changes/2026-09-22-panel-reliability.md#safety-backups-and-recovery). Keep runtime keys, passwords, sessions, and full archives out of source control.

## Targeted searching

Use the file and symbol tables before a repository-wide search. Example when ripgrep is available:

```powershell
rtk rg -n 'SoftwareUpdates|/api/v2/software' athergrid-panel/ui/src/pages/ServerSettings.tsx athergrid-panel/ui/server/operations.cts
```

The 2026-10-03 session found ripgrep in Codex's bundled `bin` directory, while direct `rtk rg` initially could not resolve it. Add the resolved executable directory to the child process PATH when needed; native `rtk rg` then works. PowerShell `Select-String`/`Get-ChildItem` through `rtk proxy powershell` remain fallbacks for unsupported operations. Scope searches to mapped owners. Coverage audits also inspect hidden/ignored boundaries for first-party source and classify excluded families explicitly.
