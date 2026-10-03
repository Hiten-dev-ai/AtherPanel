# Supporting areas

[Project map](../PROJECT_MAP.md) · [Inventory](inventory.md) · [Development](../development.md)

This map owns older UI/assets, website, configuration/tests/release/docs, and classified reference/output boundaries. Each file's specific role/consumer appears in the inventory; current frontend/backend maps remain authoritative.

## Older panel and assets

`athergrid-panel/server.js` serves `public/` through Express static middleware/HTML fallback. `public/index.html` loads `style.css`, `design.css`, `workspace.css`, `refinement.css`, then `app.js`, `workspace.js`, `refinement.js`. Original controller/fetch/server-scoping belongs to app; workspace adds hardware/log/file-copy/layout; refinement layers accounts/preferences/UI through workspace helpers.

The old client uses the same backend/intercepted routes as React, but has different scripts/styles. Load order matters. Old `public/sw.js` caches older assets; current `ui/public/sw.js` retires old caches and handles push without HTML/API caching.

Manifests/HTML, ServerAvatar/SoftwareIcon and extension rows consume icons. `scripts/build-icons.ps1` rasterizes Athergrid branding for old-panel PNGs; `generate-icons.js` is older solid-PNG tooling. Software branding provenance is `ui/public/icons/software/SOURCES.md`. Individual asset paths/consumers are mapped; PNG internals were not inspected.

Configured checks: operations `rtk npm run check` checks only server and old `public/app.js`; operations tests cover older client fixtures. Current assets use UI build/browser checks. None ran during this map review.

## Website package

`web/index.html` → `src/main.tsx` (StrictMode/global CSS) → `App.tsx` (App CSS, hero/React/Vite assets, public icon sprite). Current content is the Vite starter and local counter. Favicon belongs to HTML.

Independent `package.json` scripts: dev/build/lint/preview. Vite registers React; Tailwind-related manifest dependencies alone do not establish configured Tailwind (no plugin registration in inspected Vite config). TypeScript separates browser/tooling projects; `.oxlintrc.json` sets React/TypeScript lint rules.

No panel API client/business store, website release script, or automated website test suite is configured. Checks in `web/`: `rtk npm run build`, `rtk npm run lint`; not executed here.

## Configuration, tests, release, and docs

Three package manifests/locks own independent dependencies. Root/package ignores classify dependencies/output/artifacts/runtime data; `.gitattributes` enforces LF shell scripts. UI browser/server compiler definitions control separate outputs and module formats. Lockfiles are individually mapped configuration surfaces.

Operations `tests/*.test.js` tests original handlers/helpers/client. UI `tests/*.test.mjs` imports built modules, requiring a UI build and parent Express/session dependencies. [Verification guide](../development.md#verification-map) and inventory identify scopes. `ui/tests/ui-interactions.mjs` is a separate mock API/browser script with `CHROME_PATH`, `ARTIFACT_DIR`, `ATHERPANEL_FILES_ONLY`; `tests/live-smoke.cjs` uses live Linux service environment/authenticated endpoints. Neither runs under `npm test`. Fixtures do not prove host integration.

`ui/deploy.sh`, `patch_operations.py`, service unit, older deploy scripts and `auto-backup.sh` have different effects/consumers. Follow [release flow](flows.md#build-and-release) and [deployment guide](../development.md#deployment-source-map). Real operations need Linux systemd/files/RCON/firewall permissions; frontend development cannot verify them.

`docs/PROJECT_MAP.md` routes behavior; inventory/entry-points/flows/support supply complete navigation detail. `docs/project-map.md` preserves old links. Panel architecture/frontend/backend own service/state/page/API contracts; development owns commands/config/release; README is the human index; reference-notes separates plans/history; changes retains dated evidence. Root notes and package READMEs retain useful project context.

No root `AGENTS.md`, `.github/` automation, root npm workspace, AtherPanel SQL migration system or native agent implementation was found. Session instructions supply workflow rules. Planned agents/billing/databases are not current source. Update affected inventory/routes/relationships/flows/contracts/checks together; review only the claimed scope.

## Reference and generated boundaries

`.reference-dealflow/` is an ignored nested Git checkout of `Hiten-dev-ai/DealFlow360-Team-711`, with its own instructions, React/backend, SQL migrations, reporting, tests and deployment. Its README/boundary were inspected for design-reference classification; implementation/runtime guarantees were not audited. No panel runtime registration uses it. Read its `AGENTS.md` before work there; its PostgreSQL/session/PWA architecture does not describe AtherPanel.

Dependencies, Git internals, browser/server output, images/archives and runtime/credential families are bounded in [classified families](inventory.md#classified-families), with purpose, generator/origin and consumer. Ignore rules are discovery clues; new first-party source must not silently enter an exclusion. Classified internals were not inspected.
