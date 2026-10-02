# AtherPanel UI

React and TypeScript frontend, served by Hono on Node.js. Sidebar geometry and the settings category/detail flow follow [DealFlow360](https://github.com/Hiten-dev-ai/DealFlow360-Team-711). The layout uses a compact desktop rail and a mobile navigation drawer.

The Hono gateway listens on 127.0.0.1:5057. Existing server operations remain in the established service on 5055. New Hono operations are mounted inside that service so they retain its Minecraft file and systemd permissions. Native routes implement console streaming/commands, service metrics, installed-JAR metadata, search, software updates, server creation, identity, SMTP configuration and password recovery.

## Development

```sh
npm ci
npm run build
npm run dev
```

Vite proxies API requests to the existing operations service. Production uses `npm start`. Metrics are sampled every five seconds while visible; TPS queries are cached for ten seconds. Resource history holds ten minutes in memory. Disk capacity and network traffic explicitly refer to the VPS; CPU, memory and disk I/O refer to the selected Minecraft service. Engines without a TPS command display an unavailable value.

All selection controls use accessible Radix popovers, including within native modal dialogs. Marketplace descriptions support Markdown and sanitized HTML. Only published versions matching the selected Minecraft version and loader appear in the install selector. Installed extensions come from physical JAR metadata, independently of marketplace indexing.

## Deployment

Build locally, then package the following paths:

```sh
tar -czf atherpanel-react-release.tar.gz dist dist-server package.json package-lock.json src server tests index.html vite.config.ts tsconfig.json tsconfig.server.json public deploy.sh patch_operations.py README.md
scp atherpanel-react-release.tar.gz athergrid:/tmp/atherpanel-react-release.tar.gz
scp deploy.sh athergrid:/tmp/atherpanel-react-deploy.sh
ssh athergrid sudo bash /tmp/atherpanel-react-deploy.sh
```

Releases and rollback copies are stored under `/srv/apps/athergrid-panel-ui/`. Normally the deployment patches the adapter registration in the existing backend. An optional `backend/` payload installs only the reviewed files present there (`server.js`, `namecom-dns.js`, `auto-backup.sh`), guarded by hashes of the current deployed files in `backend/expected.sha256`. Both panel services restart; Minecraft is not restarted. Deploy automatically rolls back routing and backend code on a failed health check. Back up game data and panel runtime/configuration before risky deployment changes. Use LF shell scripts and separately verify the selected managed service PID when it is not `minecraft.service`.

SMTP is configured by an Admin under **Settings → Email delivery**. Credentials are encrypted at rest using the separately stored `data/smtp.key`. Retain that key together with `data/smtp.json` in protected backups. Users must save an email address in their profile. Reset links expire after 15 minutes, are stored only as hashes, and invalidate previous sessions when used. The connection verification button does not send email.

New servers use the chosen engine and version, without substituting another server's JAR. Creation downloads and validates software before provisioning a dedicated systemd service. Icon/MOTD are included at creation and editable under **Server settings → Identity**. DNS failures are reported explicitly. A created server remains stopped until the user starts it.

Creation/start automatically installs and pins the recommended Java runtime, preserving each server's hardware flags. Software settings displays installed/selected Java majors. Full safety snapshots use rsync with immutable previous-snapshot links; manual full backups compress after releasing the operation gate. Installed plugin/mod metadata reconciles in the background. See the [September 30 reliability record](../../docs/changes/2026-09-30-pixelplop-reliability.md) for recovery and live timings.

## Earlier verification (September 21)

TypeScript and production build passed. One small adapter check covers authentication, parsed JSON through Express/Hono, stopped-server command rejection, identity persistence, and SMTP password encryption without delivering email. Earlier gateway checks cover sessions, proxy payloads, cross-origin writes, SSE forwarding and static assets. Broad interaction tests and real server creation/update/restore/password emails are left to the owner to avoid altering the live Minecraft server.

Paper downloads use the publisher's [current downloads service](https://docs.papermc.io/misc/downloads-service/); Fabric loader resolution uses [Fabric Meta](https://meta.fabricmc.net/).

Live verification on 21 September 2026: public API responses succeeded for metrics, extensions, software and search; TPS reported 20, BetterBeacons was found among 22 installed plugins, and Paper build 126 was available with 20 changelog entries. The public SSE endpoint delivered its first output in 23 ms and retained `no-cache, no-transform`. Minecraft's PID was unchanged during deployment. Full visual verification of the final follow-up was unavailable because the desktop browser tool failed to initialize its runtime assets.


## Dashboard issues and Gemini

The dashboard lists active incidents, reported problems, software updates, and online players. The monitor checks systemd state, recent server errors and crash reports every 20 seconds; software availability is checked every 30 minutes. Expected panel stop/restart actions are distinguished from crashes. Incidents can be resolved/reopened. Only new crashes trigger automatic AI; routine errors and reported issues are diagnosed on request.

Settings > AI diagnosis configures an encrypted Gemini API key, model, automatic crash diagnosis, and an app-side daily cap (default 10). The default is Gemini 3.1 Flash-Lite, whose standard API currently supports a free tier according to [Google's pricing](https://ai.google.dev/gemini-api/docs/pricing). The app sends a bounded, redacted incident excerpt to Google, caches the diagnosis, deduplicates crashes, pauses after rate limits, and never switches to a paid fallback. Provider quota and billing settings remain controlled by the owner in Google AI Studio.

Settings > Preferences sets remembered-session inactivity in days; 0 disables the panel inactivity deadline. Persistent server-side sessions survive panel restarts. Browser cookies renew on use (browsers may still evict cookies or cap their lifespan). Logging out and password changes continue to invalidate access.

This follow-up removes duplicate tab headings and file results in global search, retains the mobile server-settings back button, adds theme/settings ribbon controls, uses switch-style selection controls, enlarges the file editor, and limits extension type controls to what the installed engine supports. Incompatible marketplace results can be shown but cannot be installed through the compatibility-checked selector. The Markdown renderer loads separately from the plugins page. Resource requests reuse brief cached results; metrics no longer wait for an RCON TPS response.

Validation: production build and three focused checks passed, covering incident redaction/classification, persistent sessions and inactivity expiry, and the Hono adapter. The desktop browser runtime remained unavailable; no broad visual test or live Minecraft restart was performed.

## Reliability and interface update (September 22)

The current source includes verified safety snapshots before risky operations, queued power actions, resumed software downloads, direct A/SRV provisioning with alias migration backups, compact toolbars/cards, player faces, stable overlay scroll locking, short action toasts, and a logged-in PWA install screen. Device alerts use VAPID, explicit browser permission, active-account subscription ownership and the service worker. See the repository [documentation index](../../docs/README.md) and [dated change record](../../docs/changes/2026-09-22-panel-reliability.md) for file ownership, backup recovery, current validation and deployment evidence. Earlier paragraphs above describe historical releases.
