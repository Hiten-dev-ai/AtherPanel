# 🚀 Athergrid (AtherPanel): Complete System Architecture & Implementation Context

## 📌 1. Executive Summary & Vision
**Athergrid** is an AI-native game server management platform engineered to solve the four fundamental friction points of self-hosting Minecraft and game servers:
1. **CGNAT & Port-Forwarding Barrier**: Non-technical gamers struggle with router configurations, carrier-grade NATs, and exposing raw home IPs/ports. Athergrid eliminates this via embedded tunneling and automated DNS SRV records.
2. **Crash & Incompatible Build Diagnostics**: Deciphering multi-page Java stack traces, incompatible plugin builds, and broken YAML configurations is handled via automated triage, Modrinth integration, and safe rollbacks.
3. **High 24/7 Cloud Hosting Costs**: Traditional cloud servers run idle for 80% of the day, racking up expensive compute bills. Athergrid implements automated hibernation and instant wake-on-connect proxying.
4. **World & Chunk Corruption Risk**: Accidental software downgrades or unvalidated binary installations can destroy worlds. Athergrid implements downgrade warning safeguards, mandatory acknowledgment barriers, and automated pre-modification safety snapshots.

---

## 🏗️ 2. Architectural Blueprint & 3 Deployment Modes

```mermaid
flowchart TD
    UI["🖥️ AtherPanel Client Interface<br/>(Vanilla JS SPA + Obsidian Dark Theme + WebSockets)"]

    subgraph Mode1 ["Mode 1: Home PC Agent (Windows / Mac)"]
        PC["💻 Local Agent<br/>• $0 compute using local CPU & RAM<br/>• Embedded Playit.gg tunnel (Bypasses CGNAT)<br/>• Automated Cloudflare/Name.com SRV"]
    end

    subgraph Mode2 ["Mode 2: Remote VPS (Linux / Ubuntu) — Current Production"]
        VPS["🌐 Remote User VPS (e.g. 103.212.136.146)<br/>• Node/Express Engine (:5055)<br/>• Systemd Process Supervision (minecraft.service)<br/>• Automated Name.com A & SRV records<br/>• Multi-Server Virtual Filesystem Guard"]
    end

    subgraph Mode3 ["Mode 3: AtherCloud (Managed Serverless)"]
        Cloud["☁️ On-Demand Cloud VPS<br/>• Auto-Sleep Inactivity Timer (0% idle cost)<br/>• Lightweight Wake-on-Connect Proxy (<5MB RAM)<br/>• Pay-As-You-Play Compute Model"]
    end

    UI <--> Mode1
    UI <--> Mode2
    UI <--> Mode3
```

---

## 🌟 3. Detailed Component Deep-Dives

### 3.1. Multi-Server Hub & Server Provisioning
- **Configuration Store**: All server definitions are tracked in [`servers.json`](file:///d:/Projects/Athergrid/athergrid-panel/servers.json).
- **Topbar Context Switcher (`#server-switcher-select`)**:
  - Dynamically switches the active server context across the entire single-page application without reloading.
  - Automatically re-scopes Dashboard metrics, Terminal WebSockets, File Manager roots, Plugins/Mods directories, Backups, and Server Properties.
- **Server Creation Wizard (`#create-server-modal`)**:
  - Allows instant provisioning of new server instances.
  - Configures engine software (Paper, Purpur, Fabric, NeoForge, Arclight), Minecraft version, friendly display name, and domain.
  - Automatically provisions directory trees and allocates non-conflicting game and RCON ports.

---

### 3.2. Automated Background Name.com DNS Orchestration
- **Zero UI Exposure**: Manual credentials inputs (`namecom-username`, `namecom-api-token`) were completely removed from the frontend wizard.
- **Backend Orchestration**: The provisioning handler consumes `NAMECOM_USERNAME` and `NAMECOM_API_TOKEN` directly from the server's `.env`.
- **Dual Record Automation**:
  - **`A` Record**: Points `subdomain.athergrid.dev` to the VPS public IP.
  - **`SRV` Record**: Provisions `_minecraft._tcp.subdomain.athergrid.dev` pointing to the allocated game port.
  - **Portless Joining**: Players can connect cleanly via `subdomain.athergrid.dev` without typing raw ports (e.g. `:25566`).
- **Unified Domain Input**: Cleanly merges the subdomain text input with the `.athergrid.dev` domain addon in the UI.

---

### 3.3. Virtual File Manager, Security Guard & Batch Move Engine
- **Filesystem Security Guard**:
  - Strict path traversal protection: All requested paths are normalized and verified to ensure they do not escape `/home/Hiten/minecraft-server/`.
  - Disallows symlink escapes, parent directory traversal (`../`), or unauthorized root filesystem reads.
- **Binary Integrity Verification**:
  - All `.jar` uploads and downloads are inspected at the binary level ([`isValidJarBuffer()`](file:///d:/Projects/Athergrid/athergrid-panel/server.js#L85-L89)) to verify the valid Java ZIP/JAR archive header (`PK\x03\x04`) and minimum size threshold before placement into `/plugins` or `/mods`.
- **Floating Batch Action Bar (`#fm-batch-bar`)**:
  - Fixed floating pill positioned at `bottom: 2rem; left: 50%; transform: translateX(-50%)` with `backdrop-filter: blur(16px)` and rounded pill borders.
  - Automatically appears when 2 or more files/folders are selected with multi-select checkboxes.
  - Provides 1-click batch actions: Batch Move, Batch Delete, and Deselect.
- **Interactive Move Modal (`#move-modal`)**:
  - Interactive destination directory picker with live folder tree traversal and breadcrumb navigation.
  - Safely relocates single files or batch selections across directory trees.

---

### 3.4. Live Player Management & Visual Inventory Inspector
- **RCON & Query Integration**: Live connection to the Minecraft server via RCON (`:25575`), querying active player counts, ping, and status.
- **Player Inventory Inspector Modal (`#player-inv-modal`)**:
  - **Symmetrical Vitals Bar**: Structured using a 3-column CSS grid with `white-space: nowrap`:
    - `HEALTH`: 10 hearts (`❤️❤️❤️❤️❤️❤️❤️❤️❤️❤️`) + numeric `20 / 20`.
    - `HUNGER`: 10 drumsticks (`🍗🍗🍗🍗🍗🍗🍗🍗🍗🍗`) + numeric `20 / 20`.
    - `EXPERIENCE`: Monospace `LVL X` chip.
  - **Minecraft Storage Grid Layout**:
    - **Equipment Column**: 5 slots for Helmet, Chestplate, Leggings, Boots, and Off-Hand shield/totem.
    - **Main Storage**: 3×9 slot grid (27 slots) with item icon, hover tooltips, and quantity badges.
    - **Hotbar**: 1×9 slot grid with active selected slot highlighting.

---

### 3.5. Server Software Engine & Downgrade Safeguard System
- **Engine State Inspector**: Reads active software engine (Paper, Purpur, Fabric, NeoForge, Spigot, Arclight), current game version, and build numbers.
- **In-Place Upgrades**: Direct API connection to PaperMC build pipelines for 1-click updates with changelog previews.
- **Software Downgrade Safeguards (`#downgrade-warning-modal`)**:
  - Downgrading Minecraft from newer versions (e.g. 1.21.4) to older versions (e.g. 1.20.4) causes fatal chunk and entity corruption.
  - The system detects downgrades, blocks direct execution, and presents a critical warning modal.
  - Enforces explicit user risk acknowledgment via an interactive checkbox.
  - **Automated Safety Snapshot**: Automatically triggers a full backup snapshot in `/backups/` before any downgrade is performed.

---

### 3.6. Modrinth Extensions Ecosystem (Plugins & Mods)
- **Modrinth v2 Direct Proxy**:
  - Proxies search queries (`/api/modrinth/search`) with a custom `User-Agent: AthergridPanel/2.0 (contact@athergrid.dev)` to respect Modrinth API guidelines.
- **Strict Version Compatibility for Mods**:
  - Minecraft mods are strictly version-dependent and not backwards compatible.
  - The Mods Marketplace enforces a locked `[ MC 1.21.4 Only ]` version pill (`game_versions: [srv.version]`), preventing incompatible mod installations.
  - Server-side validation rejects mod installations if no build matches the exact Minecraft version and loader (Fabric / NeoForge).
- **Flexible Plugin Browsing**:
  - Bukkit/Paper plugins feature a toggle switch ("Current Version Only" vs "All Versions") to support plugins with broader API compatibility.

---

### 3.7. Plugin Details Modal & Version History Picker
- **Dedicated Project Details Modal (`#modrinth-detail-modal`)**:
  - Clicking any plugin card or its "Details & Versions" button opens an in-depth modal populated live from Modrinth.
  - Features official project icon, title, author, installed status badge, stats bar (downloads, followers, license, Modrinth URL), short summary, interactive screenshot gallery carousel, and server-rendered markdown documentation.
- **Version History Tab**:
  - Lists all available project builds with release type chips (`Release` green, `Beta` blue, `Alpha` orange), game version tags, loader tags, and file sizes.
  - Expandable changelog accordions (`.version-changelog-drawer`) showing full release notes.
  - **1-Click Specific Build Installation**: Lets administrators install any specific beta or historical release directly to `/plugins/`.
- **Quick Card Install**:
  - The "Install Plugin" button on the marketplace cards remains independently functional with `event.stopPropagation()` to immediately download and install the latest compatible release.

---

### 3.8. Cryptographic Hash Verification Engine & Persistent Index
- **The Problem It Replaced**:
  - Earlier heuristic string-token matching produced false negatives for plugins whose Modrinth slugs did not match their JAR filenames (e.g. `simple-voice-chat` downloads as `voicechat-bukkit-2.6.21.jar` and creates `voicechat/`; `veinminer-enchantments` downloads as `veinminer-enchant-2.11.2.jar`).
- **Cryptographic Hash Engine**:
  - Backend computes the SHA-1 checksum for every `.jar` binary on disk via [`computeFileSha1()`](file:///d:/Projects/Athergrid/athergrid-panel/server.js#L2678-L2686).
  - Batch queries Modrinth `POST https://api.modrinth.com/v2/version_files` with `{ hashes: [...], algorithm: "sha1" }` in chunks of 50.
  - Queries Modrinth `GET https://api.modrinth.com/v2/projects?ids=[...]` to resolve friendly project names, slugs, and icon URLs.
  - **Live Production Scan Results**:
    - **20 of 22 `.jar` binaries** in `/home/Hiten/minecraft-server/plugins/` matched Modrinth by exact hash: *Simple Voice Chat* (`9eGKb6K1`), *VeinMiner* (`OhduvhIc`), *Veinminer Enchantment* (`4sP0LXxp`), *CoreProtect* (`Lu3KuzdV`), *LuckPerms* (`Vebnzrzj`), *GSit* (`GOHbQGyX`), *EssentialsX*, *ChunkLoader*, etc.
    - **2 unlisted binaries** (`BedrockArmorstands-1.2.jar` and `SuperVanish-6.2.21.jar`) were confirmed custom/SpigotMC builds and cleanly indexed as `source: "custom"`.
- **Multi-Key Index File (`.athergrid_installed.json`)**:
  - Located in `/plugins/.athergrid_installed.json` and `/mods/.athergrid_installed.json`.
  - Provides $O(1)$ fast lookups:
    - `items[projectId]`: Instant project ID lookup for marketplace cards.
    - `bySlug[slug]`: Instant slug lookup.
    - `byFilename[filename]`: Instant lookup by `.jar` filename for installed tables.
  - Automatically maintained on file load, uploads, 1-click installs, `.disabled` toggles, and deletions.
- **UI Enhancements**:
  - **"Sync with Modrinth" Button**: Added `#btn-sync-plugins-index` and `#btn-sync-mods-index` beside the search inputs to trigger an on-demand re-scan with live spinning animation and toast notification.
  - **Installed Plugins Table**: Displays verified icons, friendly titles (*Simple Voice Chat*), green `✓ Modrinth` badges, version chips (`vbukkit-2.6.21`), and a direct **"Details"** button.
  - **Marketplace Cards**: Displays exact installed versions: `✓ Installed (v2.12.1)`, `✓ Installed (vbukkit-2.6.21)`.

---

### 3.9. Security, Mutex Locks & Layout Alignments
- **Timing-Safe Authentication**: Login authentication uses crypto timing-safe comparison to prevent timing attacks.
- **Brute-Force Rate Limiting**: In-memory IP tracking with automatic lockouts after 5 consecutive failed attempts.
- **Concurrency Mutex Locks**: [`acquireLock()` / `releaseLock()`](file:///d:/Projects/Athergrid/athergrid-panel/server.js#L41-L73) prevents concurrent execution of mutually exclusive operations (backups, restores, software switches, and dimension resets).
- **Sidebar Indicator Containment**: Inset `.nav-btn.active::before` with `right: 6px; border-radius: 4px;` and added `overflow-x: hidden;` to `.sidebar-menu` to prevent the cyan active indicator from bleeding into the main panel.
- **Single-Row Search Bar**: Updated `.modrinth-search-header-row` with `flex-wrap: nowrap; gap: 0.75rem;` so the search box and the version compatibility toggle slider stay on a single line on desktop without wrapping.
- **Ports Tab Sanitization**: Internal/sensitive ports (such as internal RCON) are hidden from standard view.

---

## 📂 4. Core Codebase Navigation Map

| File Path | Description | Key Responsibilities |
| :--- | :--- | :--- |
| [`athergrid-panel/server.js`](file:///d:/Projects/Athergrid/athergrid-panel/server.js) | Core Backend Server (~150 KB, ~3,800 lines) | Express API, auth sessions, process runner (`minecraft.service`), RCON, Modrinth proxy, cryptographic hash engine, persistent index manager, Name.com DNS client, virtual filesystem security guard. |
| [`athergrid-panel/public/app.js`](file:///d:/Projects/Athergrid/athergrid-panel/public/app.js) | Frontend SPA Controller (~215 KB, ~5,400 lines) | Dynamic multi-server routing, Xterm.js terminal integration, file manager UI, Modrinth store search, project details modal, version history picker, player inventory visualizer, index synchronization. |
| [`athergrid-panel/public/index.html`](file:///d:/Projects/Athergrid/athergrid-panel/public/index.html) | Semantic UI Structure (~164 KB, ~3,000 lines) | Complete dashboard layout, sidebar navigation, modals (`#create-server-modal`, `#move-modal`, `#player-inv-modal`, `#downgrade-warning-modal`, `#modrinth-detail-modal`), SVG icons. |
| [`athergrid-panel/public/style.css`](file:///d:/Projects/Athergrid/athergrid-panel/public/style.css) | Obsidian Dark Theme (~111 KB, ~5,300 lines) | Custom dark theme, CSS grid layouts, floating batch bar, Minecraft inventory slot styles, animations, responsive media queries. |
| [`athergrid-panel/servers.json`](file:///d:/Projects/Athergrid/athergrid-panel/servers.json) | Server Registry | Definitions and configuration of managed Minecraft server instances. |
| [`athergrid-panel/athergrid-panel.service`](file:///d:/Projects/Athergrid/athergrid-panel/athergrid-panel.service) | Systemd Service Unit | Production systemd unit running on Ubuntu VPS. |
| [`web/`](file:///d:/Projects/Athergrid/web) | Marketing & Landing Web App | Vite + React + TypeScript landing page showcasing Athergrid features, pricing, and documentation. |

---

## 🚦 5. Production Deployment Status

- **Production Host**: Ubuntu VPS `103.212.136.146` (User: `Hiten`).
- **Live URL**: `https://panel.athergrid.dev`
- **Systemd Daemon**: `athergrid-panel.service` (Active and running on internal port `5055` behind Nginx SSL reverse proxy).
- **Active Server Instance**: `Survival Main` (Paper 1.21.4, port `25566`, domain `play.athergrid.dev`).
- **Git Commit**: `58445c1` (`feat(marketplace): authoritative Modrinth hash verification engine, persistent index, and sync integration`).
- **Index State**: `/home/Hiten/minecraft-server/plugins/.athergrid_installed.json` populated with 20 cryptographically verified Modrinth projects and 2 custom plugins.
