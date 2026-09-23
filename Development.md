# 🚀 Project Brief: Athergrid (AtherPanel)
### Next-Gen AI-Native Minecraft & Game Server Management Platform

---

## 📌 Executive Summary
**AtherPanel** is a next-generation, cross-platform game server management system designed for both non-technical gamers and power users. It eliminates the biggest barriers in self-hosting: **CGNAT/port-forwarding, complex Java crashes, expensive 24/7 hosting bills, and manual backups**.

It offers a **hybrid architecture** (Local PC, Remote VPS, and On-Demand Serverless Cloud) with an **autonomous AI Auto-Doctor** (powered by DeepSeek / Gemini) that automatically diagnoses crashes, resolves plugin conflicts, and manages cloud backups.

---

## 🏗️ System Architecture & 3 Deployment Modes

```mermaid
flowchart TD
    UI["🖥️ AtherPanel Web / Desktop UI<br/>(Next.js + Tailwind + Shadcn UI + Xterm.js)"]
    
    subgraph Mode1 ["Mode 1: Home PC (Windows / Mac)"]
        PC["💻 Home PC Agent<br/>• Uses local CPU & RAM for $0 compute<br/>• Embedded Playit.gg tunnel (Bypasses CGNAT)<br/>• Automated Cloudflare SRV (dragoncraft.athergrid.dev)"]
    end

    subgraph Mode2 ["Mode 2: Remote VPS (Linux / Ubuntu)"]
        VPS["🌐 User VPS Agent (e.g. athergrid)<br/>• Zero UFW / firewall port setup needed<br/>• Unified Playit.gg tunnel & DDoS shield<br/>• Direct or Subdomain routing"]
    end

    subgraph Mode3 ["Mode 3: AtherCloud (Managed 24/7 Cloud)"]
        Cloud["☁️ On-Demand Serverless VPS<br/>• Instant Cloud VPS Provisioned via API<br/>• 💤 Auto-Sleep / Hibernation (0% idle cost)<br/>• ⚡ Instant Wake-on-Connect Proxy (<5MB RAM)<br/>• Pay-As-You-Play ($0.025 / active hour)"]
    end

    UI <--> Mode1
    UI <--> Mode2
    UI <--> Mode3
```

---

## 🌟 Key Features & Technical Specifications

### 1. 🤖 Autonomous AI "Auto-Doctor" (DeepSeek-V3 / Gemini 2.0 Flash)
* **Real-time Crash Triage**: Intercepts Java stack traces on boot or crash, identifies the broken plugin/setting, downloads the correct jar from Modrinth, or quarantines the issue safely.
* **Auto-Update & Safe Rollback**: Creates snapshots before updating Paper or plugins. If the server fails to boot, it rolls back automatically with zero data loss.
* **Natural Language Config Editor**: Users can type plain English (e.g. *"enable vein mining for ores and make nights harder"*) and the AI edits the exact config YAMLs.
* **Ultra-Low Cost Inference**: DeepSeek-V3 costs ~$0.14 per 1,000,000 tokens (~$0.00028 per diagnostic run), making AI operating costs virtually $0.

### 2. 🌐 Zero-Maintenance Tunneling & Smart Networking (Powered by Playit.gg)
* **Bypasses CGNAT & Firewalls**: Embeds the headless open-source Playit.gg binary (~5MB) inside the agent. Works behind strict home Wi-Fi and mobile hotspots.
* **Branded Custom Subdomains**: Uses the **Cloudflare DNS API** to create automated DNS SRV records (e.g. `_minecraft._tcp.dragoncraft.athergrid.dev` -> tunnel target).
* **Portless Joining**: Friends connect directly via `dragoncraft.athergrid.dev` without typing ugly port numbers (`:38419`).
* **Zero Relay Server Overhead**: Playit.gg handles 100% of global Anycast routing, bandwidth, and DDoS mitigation across 20+ data centers worldwide.

### 3. 💤 Smart Hibernation & Wake-on-Connect (Pay-As-You-Play)
* **Auto-Sleep**: Shuts down the heavy Java process after X minutes of 0 connected players (reducing cloud compute costs by 75–80%).
* **Lightweight Go Wake-Proxy (<5MB RAM)**: Listens on port 25566. When a player clicks "Join" in the Minecraft multiplayer menu, the proxy buffers the packet, boots the server in 6–8s, and transfers the player in smoothly.

### 4. ☁️ Automated Cloud Backups (Google Drive & MEGA)
* Integrated Rclone engine / OAuth direct cloud sync.
* Automated daily/weekly backups with 1-click restore.

---

## 💰 Business & Monetization Architecture

| Customer Track | Price to User | What They Get | Cost to Us | Profit Margin |
| :--- | :---: | :--- | :---: | :---: |
| **1. Free Community (BYOK)** | **$0.00** | Full manual wizard + Bring Your Own API Key | **$0.00** | Community Growth |
| **2. Software SaaS (PC / VPS)** | **$2.99 / mo** | Autonomous AI Auto-Doctor + Cloud Backups + Custom Subdomain (`name.athergrid.dev`) + Playit Tunnel | **~$0.02 / mo** (DeepSeek API) | **~99% Pure Profit** 🚀 |
| **3. AtherCloud (Managed)** | **$2.99 / mo** base + **$0.025 / active hr** + **$0.50** storage | 24/7 Serverless Cloud Hosting + Everything in Track 2 + Auto-Sleep | Billed dynamically via Hetzner/DigitalOcean API | **85%–90% Net Profit** 🚀 |

---

## 🛠️ Recommended Tech Stack

| Component | Technology | Rationale |
| :--- | :--- | :--- |
| **Ather Agent (Daemon)** | **Go (Golang)** | Single portable binary for Windows (`.exe`), Linux (`amd64/arm64`), and macOS. Ultra-low RAM (<15MB). |
| **AI Triage Engine** | **DeepSeek-V3 / Gemini 2.0 Flash** | $0.14 per 1M tokens. Fraction of a cent per diagnostic. |
| **Networking & Tunnels** | **Playit.gg Headless CLI** | Zero maintenance, multi-protocol TCP + UDP (Voice Chat), global Anycast DDoS mitigation. |
| **DNS Automation** | **Cloudflare DNS API** | Free unlimited subdomains & SRV records. |
| **Web Dashboard** | **Next.js 15 + React 19 + Tailwind + Shadcn UI** | Clean dark-mode UI, responsive, modern component ecosystem. |
| **Web Terminal** | **Xterm.js + WebSockets** | Real-time ANSI colored terminal with interactive stdin/stdout. |
| **Database & Auth** | **SQLite / Supabase / Prisma** | Lightweight, zero-maintenance. |

---

## 📋 Step-by-Step Implementation Roadmap

1. **Phase 1: `core-agent` (Go)**
   * Cross-platform process runner (spawns Paper/Java, monitors CPU/RAM, streams logs over WebSocket).
   * Playit.gg headless client wrapper.
   * Auto-sleep inactivity timer and lightweight wake-on-connect TCP proxy.
2. **Phase 2: `ai-engine` (Python / TypeScript)**
   * DeepSeek-V3 & Gemini API client.
   * Crash log parser + Modrinth API compatibility checker.
   * YAML configuration modifier.
3. **Phase 3: `web-ui` (Next.js + Shadcn UI)**
   * Sequential Onboarding Wizard: Choose platform (PC, VPS, Cloud) -> Choose mode (Manual Free vs. Agentic Paid).
   * Live Management Dashboard: Server Controls, Xterm.js Live Console, 1-Click Plugin Store, Cloud Backup Manager, Player List.
4. **Phase 4: Cloudflare & Stripe Billing Integration**
   * Automated DNS SRV creation on `*.athergrid.dev`.
   * Stripe Customer Portal for $2.99/mo subscription and metered usage billing.
