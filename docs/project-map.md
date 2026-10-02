# Project map

[Documentation index](README.md)

Paths below are relative to the repository root. Dependency folders, Git internals, and most generated output are omitted.

```text
AtherPanel/
|-- docs/                              This navigation guide
|   |-- README.md                     Start here
|   |-- project-map.md                Directory and application ownership
|   |-- development.md                Commands, tests, deployment entry points
|   |-- reference-notes.md            Existing documents and roadmap context
|   |-- changes/                      Dated implementation and verification notes
|   `-- panel/
|       |-- architecture.md           Services, request flow, persistence
|       |-- frontend.md               Screens and shared UI
|       `-- backend.md                API and operation ownership
|-- athergrid-panel/                   Operations service and older panel
|   |-- server.js                     Express entry point and core APIs
|   |-- accounts.js                   Accounts, preferences, user administration
|   |-- hardware-logs.js              Resource allocation and archived logs
|   |-- config-fields.js              Generic plugin configuration fields
|   |-- file-copy.js                  File copy API
|   |-- namecom-dns.js                Name.com DNS provisioning
|   |-- package.json                  Operations dependencies and commands
|   |-- servers.json                  Managed-server registry
|   |-- athergrid-panel.service       Operations systemd unit
|   |-- auto-backup.sh                Per-server backup helper
|   |-- generate-icons.js             Older icon generator
|   |-- VERIFICATION.md               Historical verification record
|   |-- public/                       Older HTML/CSS/JavaScript panel
|   |-- scripts/                      Older deployments and icon tooling
|   |-- tests/                        Operations/client regression tests
|   `-- ui/                           Current React panel and Hono source
|       |-- package.json              UI/gateway dependencies and commands
|       |-- index.html                Vite HTML entry
|       |-- vite.config.ts            React build and development API proxy
|       |-- tsconfig*.json            Browser/server TypeScript configuration
|       |-- src/
|       |   |-- main.tsx              React mount and service-worker registration
|       |   |-- App.tsx               Auth, hash navigation, shell, server hub
|       |   |-- api.ts                Requests and resource hooks
|       |   |-- ui.tsx                Shared controls, dialogs, toast provider
|       |   |-- styles.css            Current panel styles
|       |   |-- PwaWelcome.tsx        Logged-in browser install page
|       |   |-- Notifications.tsx     Device push controls and power-job toasts
|       |   |-- NotificationCenter.tsx Bell, filtered inbox, read/clear actions
|       |   |-- scrollLock.ts         Shared nested overlay scroll lock
|       |   `-- pages/                Feature screens
|       |-- server/
|       |   |-- index.ts              Hono gateway process entry
|       |   |-- app.ts                Gateway/static serving/API proxy
|       |   |-- operations.cts        Hono routes mounted in Express
|       |   |-- creation.cts          New-server provisioning
|       |   |-- safety.cts            Verified backups and mutation serialization
|       |   |-- power.cts             Persistent power-job history and serial queue
|       |   |-- backups.cts           Full backup/restore background jobs
|       |   |-- java-runtime.cts      Compatible Java installation, pinning, readiness
|       |   |-- extension-index.cts   Streamed JAR identity and marketplace reconciliation
|       |   |-- server-import.cts     Binary/folder upload and stopped-server import
|       |   |-- file-search.cts       Recursive server-relative file/path search
|       |   |-- server-import-zip.cts Bounded ZIP validation and extraction
|       |   |-- tasks.cts            Shared persisted progress feed
|       |   |-- notifications.cts     Persistent account notification inbox
|       |   |-- releases.cts          Publisher resolution and JAR downloads
|       |   |-- issues.cts            Incidents, monitoring, Gemini diagnosis
|       |   |-- recovery.cts          SMTP and password recovery
|       |   `-- session-store.cts     Persistent Express sessions
|       |-- public/                   Current PWA assets and software icons
|       |-- tests/                    Gateway, adapter, session/update checks
|       |-- deploy.sh                 React release deployment
|       |-- patch_operations.py       Registers built modules in operations
|       `-- README.md                 UI implementation/deployment notes
|-- web/                              Separate public-website starter
|   |-- src/App.tsx                   Current starter content
|   |-- src/App.css                   Page styles
|   |-- src/index.css                 Global styles
|   |-- src/main.tsx                  React mount
|   |-- public/                       Website assets
|   `-- package.json                  Independent dev/build/lint commands
|-- documents/                        Earlier system-context document
|-- .reference-dealflow/               Separate reference application
|-- Development.md                    Product brief and proposed roadmap
|-- checklist.md                      Launch checklist
|-- AtherPanel_Implementation_2026-09-20.md
`-- AtherPanel_UI_Alignment_Audit_Pass_2.md
```

## Application boundaries

| Directory | Role | Open first |
| --- | --- | --- |
| [athergrid-panel/](../athergrid-panel/) | Express service with Minecraft filesystem, RCON, and operating-system integration | [server.js](../athergrid-panel/server.js) |
| [athergrid-panel/ui/](../athergrid-panel/ui/) | React panel, public Hono gateway, and newer operation modules | [src/App.tsx](../athergrid-panel/ui/src/App.tsx), [server/app.ts](../athergrid-panel/ui/server/app.ts) |
| [athergrid-panel/public/](../athergrid-panel/public/) | Older panel still served directly by Express | [index.html](../athergrid-panel/public/index.html) |
| [web/](../web/) | Independent website scaffold; no completed marketing experience in current source | [src/App.tsx](../web/src/App.tsx) |
| [.reference-dealflow/](../.reference-dealflow/) | Design/reference application, with its own source, dependencies, and instructions | Read only when the task needs the reference |

There is no root package manifest or root build command. The operations service, current panel, and website each have their own `package.json` and lockfile.

## Files outside normal source editing

| Path | Treatment |
| --- | --- |
| `**/node_modules/` | Installed dependencies; use the owning package manifest |
| `athergrid-panel/ui/dist/` | Generated browser bundle |
| `athergrid-panel/ui/dist-server/` | Generated gateway JavaScript and CommonJS operation modules |
| `athergrid-panel/ui/*.tar.gz` | Packaged deployment output |
| `athergrid-panel/ui/.artifacts/` | Saved visual-check images, not application assets |
| `athergrid-panel/.env`, `vapid.json` | Local/runtime configuration and keys; document names, not values |
| `athergrid-panel/data/` | Runtime accounts, sessions, integration settings, and incident state; created at runtime |
| `athergrid-panel/servers.json` | Runtime registry, including per-server connection details; not a generic example file |

Runtime Minecraft directories can live outside this checkout. Their locations come from the registry and configuration; see [architecture](panel/architecture.md#stored-data).
