# Existing documents and roadmap context

[Project map](PROJECT_MAP.md) · [Documentation index](README.md)

The repository contains useful notes from different stages. `docs/PROJECT_MAP.md` is the stable source-navigation entry point, with inventory, entry points, flows and supporting boundaries under `docs/project-map/`. Authoritative panel/development docs and historical documents remain at their original paths.

## Document index

| Document | Best use | Boundary |
| --- | --- | --- |
| [athergrid-panel/ui/README.md](../athergrid-panel/ui/README.md) | React/Hono architecture, deployment packaging, follow-up features, recorded validation | Includes dated live observations and implementation history; re-check current code and live state as needed |
| [athergrid-panel/VERIFICATION.md](../athergrid-panel/VERIFICATION.md) | 2026-09-20 regression work and explicit verification limits | Historical test counts and checks, focused on the earlier panel |
| [AtherPanel_Implementation_2026-09-20.md](../AtherPanel_Implementation_2026-09-20.md) | Earlier UI/account/file-management changes and browser-pass notes | Describes an earlier implementation stage, including the older UI |
| [AtherPanel_UI_Alignment_Audit_Pass_2.md](../AtherPanel_UI_Alignment_Audit_Pass_2.md) | Prior visual audit, spacing/mobile issues, and design rationale | Observations and recommendations from that audit, not a current defect inventory |
| [documents/Athergrid_Complete_System_Context.md](../documents/Athergrid_Complete_System_Context.md) | Product background, original Express/plain-JavaScript architecture, Modrinth and DNS concepts | Its file map predates the React/Hono source and describes some intended state as completed |
| [Development.md](../Development.md) | Product vision, deployment modes, proposed stack, monetization, longer-term roadmap | A proposal; do not infer implementation from a feature listed here |
| [checklist.md](../checklist.md) | Launch planning across legal, ingress, website, automation, agent, and billing work | A planning checklist rather than proof of current implementation or test coverage |

## Current implementation versus proposed direction

| Topic | What the inspected source establishes |
| --- | --- |
| Panel stack | React + Vite + Hono gateway with Express operations; the proposed Next.js dashboard is not this panel's implementation |
| Persistent application state | JSON files and persistent Express sessions; the proposed database choices are not the panel's current store |
| AI | Gemini incident diagnosis exists in `ui/server/issues.cts`; this alone does not implement the wider autonomous repair roadmap |
| DNS | Name.com provisioning exists in `namecom-dns.js`; the earlier proposal also mentions Cloudflare |
| Website | `web/src/App.tsx` is a Vite starter, despite broader website descriptions in older documents |
| Server provisioning | Current creation/release handlers exist under `ui/server/`; earlier software-switch code remains but its route is blocked by the adapter |
| Go daemon, Playit orchestration, wake-on-connect cloud hosting, cloud-storage backups, billing | Roadmap subjects in the planning documents; no corresponding implementation was found in the mapped Athergrid application source |

## Design reference

[.reference-dealflow/](../.reference-dealflow/) contains a separate DealFlow application used as a design reference, as noted in the panel README. It has its own frontend, backend, package files, tests, and `AGENTS.md`. Its application and database code are not the Athergrid panel's runtime architecture. Read its local instructions before doing work inside it.

## Maintaining these notes

Keep historical evidence dated. When code changes, update the appropriate page in `docs/` rather than silently rewriting an old deployment or verification record. If a roadmap feature becomes implemented, replace its status here with the concrete owning files. Avoid carrying forward old claims of live success without new evidence.
