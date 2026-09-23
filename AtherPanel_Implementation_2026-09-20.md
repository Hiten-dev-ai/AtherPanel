# AtherPanel implementation — 20 September 2026

## Deployment

Published to https://panel.athergrid.dev/. The panel service restarted successfully; Minecraft was not restarted or upgraded. Existing accounts migrated into the persistent account store: **2 users, both active Admins**. Sign in again after the panel restart.

Server backup: `/srv/apps/athergrid-panel-backups/refinement-20260920-191055/panel.tar.gz`.

## Changes

| Area | Implementation |
|---|---|
| Navigation | Server selection remains the entry page. Desktop sidebar uses a narrow icon rail that expands over the content on hover or keyboard focus. Mobile keeps the hamburger drawer, without a bottom bar. Account settings sit at the bottom. |
| Shared layout | Compact page/card spacing, consistent search wording, smaller empty states, responsive headers and tables. Graphite/blue default palette with per-user dark/light/system themes, four accent choices and spacing preferences. |
| Top ribbon | Restart and a shared Start/Stop position. Removed duplicate hero power controls and the extra top online badge. |
| Console | Removed Streaming, Export and Clear controls. Reduced filter/input padding and reserved more height for output. Command picker and automatic reconnection remain. Added a personal line-wrap preference. |
| Files | Left-aligned names beside selection boxes; parent-folder Back button; Add menu; floating row menus; single/bulk copy and move. File names have full-name tooltips. Destination navigation handles quoted names and stale responses. Copy refuses overwrites, self/descendant destinations and symbolic links. |
| Plugins | Settings show supported modules with existing configuration files. Removed the large generic configuration-file grid and its unnecessary discovery request. Condensed marketplace cards, categories and segmented navigation. |
| Hardware | CPU threads and starting/maximum RAM use sliders with exact labels and visual allocation tracks. Limits come from the VPS capacity endpoint. Removed the low-starting-RAM shortcut. Changes still apply on the next server start. |
| Worlds | Core-world label now reads Default in muted grey. Wider card layout and consistent action space. |
| Software | Restored the changelog panel and connected it to actual Paper build commit notes. Empty notes are described as unavailable rather than implying that the server is outdated. |
| Players / Network | Grouped header actions into compact menus and reduced oversized empty-state spacing. Removed Connect-domain action. |
| Backups | Desktop metadata stays together; mobile metadata appears beneath the archive name. Download links include the selected server. Actions use event handlers rather than interpolated filenames. |
| Properties | Denser desktop grid; mobile boolean labels and switches stay on one row; category filters scroll horizontally. |
| Logs | Compact toolbar and retained archive downloads. Logs has a visible icon in the collapsed sidebar. |
| Accounts | Editable username, display name, email and password. Appearance and console/motion preferences. Searchable Admin user list with create/edit/disable/delete. Prevents disabling/deleting oneself and removing the last active Admin. Passwords are salted and hashed; account changes persist across restarts. |
| Dropdowns | Shared custom menus with keyboard navigation. Close on outside interaction, scrolling, resize or Escape. Existing form values and programmatic updates remain connected. |
| PWA | Updated the asset cache to include the new interface files. Existing application icons remain included. |

## Domain finding

`play.athergrid.dev` resolves through `athergrid.dev` to `103.212.136.146`. Its Minecraft SRV record targets `play.athergrid.dev:25566`.

The VPS still lacks Name.com API credentials. That prevents automatic DNS provisioning; it does not invalidate the existing DNS records. No Name.com records were changed in this deployment. DNS resolution alone does not establish that a remote player can join.

## Verification boundaries

- JavaScript syntax checks passed for the changed application and backend files.
- Deployment confirmed that the panel service is active and its authentication-status endpoint responds.
- Persistent account migration reported two active Admins.
- No automated feature tests or browser interaction tests were run for this implementation, as requested. Visual results, user CRUD, file transfers, hardware changes and game connectivity remain for the user's acceptance testing.
- The pass-two audit measurements describe the previous UI; they have not been remeasured after this implementation.

## Browser pass — 21 September 2026

The live panel was opened in the browser and reviewed page by page at the available desktop viewport. The visible fixes were confirmed on Server selection, Dashboard, Console, Files, Logs, Players, Plugin Settings, Ports, Software, Worlds, Hardware, Plugins and Account settings.

- The default first-paint accent is now green, and Hiten’s saved appearance is green/compact.
- Dashboard and server-selection status badges were removed where they added repetition; the server address and software remain visible.
- Sidebar expansion is hover-only on desktop, so keyboard navigation no longer leaves the drawer covering the page. Mobile uses the drawer without backdrop blur.
- Ports now clearly identifies the unused Bedrock allocation as `NOT LISTENING`.
- Software shows live Paper build notes, and Plugin Settings shows only existing supported module settings.
- The browser pass used the current live site after deployment. Mobile layout rules were reviewed in the stylesheet; the browser session itself remained at the available desktop viewport.

## Reference

Sidebar/profile approach adapted from the user's DealFlow360 reference. Paper changelog integration follows the [official downloads-service documentation](https://docs.papermc.io/misc/downloads-service/).
