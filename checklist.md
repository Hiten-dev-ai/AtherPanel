# 🚀 Athergrid Project & Production Launch Checklist

This checklist tracks all required actions to launch **Athergrid** (`athergrid.dev`) with near-zero financial overhead, full legal liability shielding, and 100% autonomous maintenance.

---

## 🛡️ Phase 1: Legal Shielding & Risk Mitigation (P0 - Critical)
*Goal: Ensure zero personal/company liability for fatal emergencies, data corruption, or third-party outages.*

- [ ] **1.1 Terms of Service (ToS)**
  - [ ] Include explicit **"AS-IS" / "AS-AVAILABLE"** warranty disclaimer.
  - [ ] Mandate **0% SLA Guarantee** (best-effort service; no financial recourse for downtime).
  - [ ] Enforce **Strict Monetary Liability Cap** (maximum damages capped at the last 30 days of fees paid or $10.00, whichever is less).
  - [ ] Explicit **Data Loss Disclaimer** (automated backups legally defined as "convenience utilities"; users contractually obligated to maintain independent offsite backups).
  - [ ] Add **Indemnification Clause** (users indemnify Athergrid against third-party claims arising from their servers).
- [ ] **1.2 Mojang / Microsoft Commercial Compliance**
  - [ ] Prominently display: *"Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft."*
  - [ ] Enforce compliance with Mojang's Commercial Usage Guidelines (no monetization of pay-to-win game perks).
- [ ] **1.3 Acceptable Use Policy (AUP)**
  - [ ] Zero tolerance for cryptocurrency mining, botnet command-and-control, DDoS orchestration, or distributing malicious `.jar`/`.exe` payloads.
  - [ ] Right to immediately terminate without notice or refund upon abuse detection.
- [ ] **1.4 Privacy Policy & BYOK Protection**
  - [ ] Document minimal logging (only operational metrics).
  - [ ] Guarantee BYOK (Bring Your Own Key) API keys are encrypted at rest and never shared.

---

## 🌐 Phase 2: VPS Ingress & Domain Routing (P0 - Critical)
*Goal: Point `athergrid.dev` cleanly to the Athergrid web application with automated SSL, without impacting existing VPS services.*

- [ ] **2.1 Nginx Ingress Configuration**
  - [ ] Create `/etc/nginx/sites-available/athergrid.dev` configuration block.
  - [ ] Configure Port 80 redirection to HTTPS + Let's Encrypt ACME challenge webroot (`/var/www/letsencrypt`).
  - [ ] Route `athergrid.dev` directly to static production build (or reverse proxy to `127.0.0.1:3060` with 0 MB frontend RAM impact).
  - [ ] Symlink to `/etc/nginx/sites-enabled/athergrid.dev` and test via `sudo nginx -t`.
  - [ ] Reload Nginx (`sudo systemctl reload nginx`).
- [ ] **2.2 SSL Certificate Generation**
  - [ ] Issue Let's Encrypt SSL certificate using Certbot:
    ```bash
    sudo certbot certonly --webroot -w /var/www/letsencrypt -d athergrid.dev
    ```
  - [ ] Confirm certificate auto-renewal is covered by the existing active `certbot.timer`.
- [ ] **2.3 DNS & Cloudflare Verification**
  - [ ] Verify `athergrid.dev` A record points to `103.211.56.45`.
  - [ ] Enable Cloudflare Proxy (orange cloud) for free edge DDoS shielding, CDN caching, and SSL termination.

---

## 🖥️ Phase 3: Web Application & Showcase Landing Page (P1)
*Goal: Deliver a high-conversion, responsive web UI with interactive demos, mode comparison, and embedded legal docs.*

- [ ] **3.1 Hero & Value Proposition**
  - [ ] Modern dark-themed UI (obsidian, slate, cyan/emerald accents).
  - [ ] Headline: Next-Gen AI-Native Minecraft & Game Server Management.
  - [ ] Highlight the 4 major pain points solved: CGNAT/Port forwarding, Java crashes, 24/7 cloud bills, manual backups.
- [ ] **3.2 Interactive Architecture / 3 Modes Showcase**
  - [ ] **Mode 1 (Home PC)**: $0 compute, embedded Playit.gg tunnel (bypasses CGNAT), automated Cloudflare SRV.
  - [ ] **Mode 2 (Remote VPS)**: User's VPS, zero firewall/UFW setup.
  - [ ] **Mode 3 (AtherCloud)**: Serverless VPS, auto-sleep hibernation (0% idle cost), wake-on-connect Go proxy (<5MB RAM).
- [ ] **3.3 Interactive AI "Auto-Doctor" Simulator**
  - [ ] Interactive live simulation where users can paste a sample Java crash trace.
  - [ ] Real-time triage demonstration (finding broken plugin, fetching Modrinth fix, proposing 1-click safe rollback).
- [ ] **3.4 Interactive Pricing & ROI Calculator**
  - [ ] Free Community (BYOK - $0.00).
  - [ ] Software SaaS ($2.99/mo).
  - [ ] AtherCloud Managed ($2.99/mo + $0.025/active hr).
- [ ] **3.5 Complete Legal Pages**
  - [ ] Dedicated `/terms` page (Terms of Service).
  - [ ] Dedicated `/privacy` page (Privacy Policy).
  - [ ] Dedicated `/aup` page (Acceptable Use Policy).
  - [ ] Dedicated `/sla` page (Emergency Outage & Best-Effort Service Policy).

---

## ⚙️ Phase 4: Autonomous Operations & Self-Healing (P1)
*Goal: Ensure the system runs permanently without requiring manual SSH intervention or midnight fixes.*

- [ ] **4.1 Process Supervision & Healthchecks**
  - [ ] Healthcheck endpoint (`/api/health`) returning operational JSON status.
  - [ ] Docker container auto-restart policy: `restart: unless-stopped`.
  - [ ] Memory limit ceiling (e.g. `mem_limit: 1024m`) to prevent any container from starving existing services.
- [ ] **4.2 Disk Space Protection (Log Rotation)**
  - [ ] Configure Docker log limits (`max-size: 50m`, `max-file: 3`) in `/etc/docker/daemon.json` so container logs never fill the VPS SSD.
- [ ] **4.3 Automated Offsite Backups**
  - [ ] Create nightly backup cron script:
    - Snapshots web data/configurations.
    - Syncs directly to the mounted 5TB Google Drive (`/mnt/gdrive/athergrid_backups/`).
    - Prunes snapshots older than 30 days.
- [ ] **4.4 Silent External Monitoring & Alerts**
  - [ ] Set up free external uptime monitor (e.g., BetterStack / Uptime Kuma) pinging `https://athergrid.dev/api/health` every 60 seconds.
  - [ ] Connect webhook notifications to a private Discord or Telegram channel for instant emergency alerts.
- [ ] **4.5 Edge Fallback / Maintenance Page**
  - [ ] Set up Cloudflare "Always Online" or custom Edge Worker / Error Page for 502/504 errors so users never see an ugly raw server error during VPS reboots.

---

## 🤖 Phase 5: Core Agent Daemon & AI Engine (P2 - Backend Development)
*Goal: Build the portable Go agent and AI diagnosis pipelines.*

- [ ] **5.1 Go Core Agent (`core-agent`)**
  - [ ] Lightweight cross-platform daemon (Windows `.exe`, Linux `amd64/arm64`, macOS).
  - [ ] Process supervisor: manages Java / Paper process with stdin/stdout streaming over WebSockets.
  - [ ] Embedded headless Playit.gg tunnel binary wrapper.
  - [ ] Inactivity auto-sleep timer (kills Java process after X minutes with 0 connected players).
  - [ ] Ultra-lightweight Wake-on-Connect TCP proxy (<5MB RAM) listening on port 25566 to auto-boot server on player ping.
- [ ] **5.2 AI Auto-Doctor Engine (`ai-engine`)**
  - [ ] DeepSeek-V3 and Gemini Flash API connectors with BYOK support.
  - [ ] Java stack trace parser and error extractor.
  - [ ] Modrinth API client for automated plugin version compatibility checking.
  - [ ] Pre-change differential snapshot & auto-rollback engine.
  - [ ] Natural language YAML configuration modifier.

---

## 💳 Phase 6: Monetization & Billing (P3)
*Goal: Turn on subscription revenue with automated customer management.*

- [ ] **6.1 Stripe Integration**
  - [ ] Stripe Checkout for $2.99/mo Software SaaS subscription.
  - [ ] Stripe Customer Portal for self-service subscription management and cancellations.
  - [ ] Webhook listener for automated provisioning and license key activation.
- [ ] **6.2 Cloudflare DNS API Automation**
  - [ ] Automated generation of SRV and CNAME records on `*.athergrid.dev` when user registers a server name.

---

## 📊 Summary Progress Tracker
| Category | Total Items | Completed | In Progress | Status |
| :--- | :---: | :---: | :---: | :---: |
| **1. Legal & Risk Shielding** | 10 | 0 | 0 | 🟡 Pending |
| **2. VPS Ingress & Routing** | 8 | 0 | 0 | 🟡 Pending |
| **3. Webpage & Showcase** | 12 | 0 | 1 | 🔵 In Progress |
| **4. Autonomous Operations** | 8 | 0 | 0 | 🟡 Pending |
| **5. Core Agent & AI Engine** | 9 | 0 | 0 | ⚪ Backlog |
| **6. Monetization & Billing** | 4 | 0 | 0 | ⚪ Backlog |
