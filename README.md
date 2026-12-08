# WiFi Guard

**Network Visibility. Device Security. User-Controlled Protection.**

WiFi Guard is an authorized Wi-Fi device monitoring, OpenNDS captive portal consent, analytics, and device-owner-controlled Android companion & remote support platform.

---

## Problem Statement

Home and organizational Wi-Fi administrators often lack clear, real-time visibility into connected devices, DHCP leases, guest portal policy acceptance, and security events without relying on intrusive or opaque monitoring tools. Meanwhile, remote assistance for mobile devices frequently compromises user privacy unless explicit consent, short-lived cryptographic pairing, and OS-level screen-capture safeguards are strictly enforced.

## Solution Overview

WiFi Guard provides an end-to-end **consent-first**, **least-privilege** architecture integrating:
- **Authorized Router Visibility:** OpenWrt (`ubus` HTTPS RPC & allowlisted host-key-verified SSH), Standard Router manual DHCP lease import, and Local OS ARP discovery without fabricating telemetry.
- **OpenNDS Captive Portal Consent:** AES/HMAC-verified FAS onboarding, versioned privacy/usage policies, explicit consent tracking, and clean guest disconnect (strictly isolated from remote device access).
- **Live Monitoring, Analytics & Reporting:** Authenticated Socket.IO real-time updates, connection history, security event investigation (`OPEN` → `INVESTIGATING` → `RESOLVED`), role-scoped alerts, and PDF/CSV/JSON exports.
- **Android Companion & Consent Remote Support:** Kotlin Jetpack Compose Android app with Android Keystore AES-256-GCM token protection, WorkManager telemetry sync, single-use SHA-256 hashed QR device pairing, and WebRTC screen sharing gated strictly by per-session approval + Android OS `MediaProjection` consent + persistent active notification.

---

## Core Features

- **Role-Based Access Control (RBAC):** Server-enforced `admin`, `network_operator`, and `viewer` permissions across REST and Socket.IO endpoints.
- **Real-Time Network Monitoring:** Device discovery, IP changes, connection timeline, and stale-state indicators when routers are disconnected.
- **Security Audit & Incident Queue:** Automated detection rules (`INFO`–`CRITICAL`), investigation notes, Phase 11 audit dashboard, and PDF/CSV/JSON report exports.
- **Single-Use QR Pairing:** 256-bit random tokens hashed via SHA-256, 3-minute default TTL, cross-account isolation, and instant revocation cascading into active WebRTC sessions.
- **WebRTC Screen Sharing:** Authenticated Socket.IO signaling rooms, optional ephemeral HMAC-SHA1 TURN credentials, screen video only (microphone & camera disabled), and instant Stop/End controls.

---

## Technology Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend Web Dashboard** | React 19, TypeScript, Vite 6, Tailwind CSS 4, React Router 7, Recharts, Lucide React, Socket.IO Client, `qrcode`, Supabase JS |
| **Backend API & Signaling** | Node.js 22, Express 5, TypeScript, Socket.IO 4, Zod, Helmet, CORS, `express-rate-limit`, PDFKit, `@supabase/supabase-js` |
| **Database & Auth** | Supabase Auth + PostgreSQL with Row Level Security (Migrations `001`–`015`) |
| **Android Companion App** | Kotlin 2.0, Jetpack Compose Material 3, MVVM, Retrofit 2, OkHttp 4, Jetpack DataStore, Android Keystore (AES-256-GCM), WorkManager, CameraX + ML Kit Barcode, Socket.IO Client, WebRTC Android SDK |
| **Router Integration** | OpenWrt `ubus` JSON-RPC / host-key-verified SSH, OpenNDS FAS Level 1/2, Standard Router DHCP import |

---

## Architecture Diagram

```mermaid
flowchart LR
  Web["React Cybersecurity Dashboard (Netlify)"]
  Android["Kotlin Android Companion (MediaProjection + Keystore)"]
  Backend["Express REST & Socket.IO Server (Docker / Render)"]
  Supa["Supabase Cloud (Auth + Postgres RLS)"]
  Router["Authorized OpenWrt / OpenNDS Router"]

  Web -->|"HTTPS REST + WSS"| Backend
  Web -->|"Publishable Key Auth (HTTPS)"| Supa
  Android -->|"HTTPS REST + WSS + WebRTC"| Backend
  Android -->|"Publishable Key Auth (HTTPS)"| Supa
  Backend -->|"SUPABASE_SECRET_KEY"| Supa
  Backend -->|"ubus HTTPS / Strict SSH / FAS"| Router
```

---

## Screenshots

No fabricated screenshots are committed in this repository. Once running locally or deployed with Supabase credentials and backend connectivity, screenshots can be captured from:
- Overview, Connected Devices, Network Management, Captive Portal, Network Analytics, Security Logs & Audit Dashboard, Android Pairing, and Remote Support views.
- Android Companion Screens (`Splash`, `Login`, `Home Dashboard`, `Device Info`, `Battery`, `Storage`, `Network`, `Permissions`, `QR Scanner`, `Paired Devices`, `Active Support Session`).

---

## Installation & Environment Setup

See detailed step-by-step instructions in [docs/INSTALLATION.md](docs/INSTALLATION.md):

1. **Apply Database Schema (`database/`):** Execute `database/migrations/001`–`015` and `database/policies/002`–`014` sequentially in the Supabase SQL Editor (`nmgkxsqbnguxxujsfbaz`).
2. **Configure Templates:**
   - Copy [.env.example](.env.example) values to `backend/.env` (server-side secrets only).
   - Copy [frontend/.env.example](frontend/.env.example) to `frontend/.env.local` (public non-secret `VITE_*` variables only).
   - Copy [android/local.properties.example](android/local.properties.example) to `android/local.properties` (Android SDK path & HTTPS URLs).
3. **Install & Run:**
   - Backend: `cd backend && npm ci && npm run build && npm start`
   - Frontend: `cd frontend && npm ci && npm run dev`

---

## Deployment, Android & Router Guides

- **Hosting & Env Configs:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) (`netlify.toml`, `backend/Dockerfile`, `render.yaml`, `.env.staging.example`, `.env.production.example`)
- **Android Build & Release Signing:** [docs/ANDROID_COMPANION_APP.md](docs/ANDROID_COMPANION_APP.md) (`android/keystore.properties.example`)
- **OpenWrt & OpenNDS Setup & Rollback:** [docs/ROUTER_SETUP.md](docs/ROUTER_SETUP.md), [docs/OPENNDS_SETUP_AND_ROLLBACK.md](docs/OPENNDS_SETUP_AND_ROLLBACK.md)
- **Full Documentation Index:**
  - [Architecture](docs/ARCHITECTURE.md) · [API Reference](docs/API_DOCUMENTATION.md) · [Database Schema](docs/DATABASE_SCHEMA.md)
  - [User Guide](docs/USER_GUIDE.md) · [Testing Report](docs/TESTING.md) · [Security Audit](docs/SECURITY_AUDIT.md) · [Security Policy](SECURITY.md)

---

## Security Considerations

- Zero Supabase `service_role` keys, router passwords, or TURN shared secrets in browser bundles or Android APKs.
- Server-side JWT validation + RBAC (`auth.ts`) and Postgres `BEFORE UPDATE` trigger blocking client role self-escalation (`015_phase11_security_remediation_rls.sql`).
- Strict Helmet CSP, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on `/api`, SSRF metadata IP protection on router adapters, and AES-256-GCM Keystore token encryption on Android.

---

## Known Limitations

- **Android SDK Missing Locally:** Android SDK 34 (`sdk.dir`) must be installed locally or in CI to compile APKs (`assembleRelease`/`assembleDebug`) and run Gradle instrumentation/unit suites.
- **Hardware-Dependent Features:** Live router telemetry and OpenNDS captive portal redirection require an authorized OpenWrt/OpenNDS router.
- **TURN Relay Configuration:** Peer-to-peer WebRTC screen sharing uses STUN by default until `WEBRTC_TURN_URLS` and `WEBRTC_TURN_SHARED_SECRET` are configured for strict symmetric NATs.
- **Open `npm audit` Advisories:** `zod` (`<4.6.6`) and `socket.io-client` (`ws`) advisories remain open pending scheduled semver-major upgrades (mitigated by 100 KB payload limits and native browser WebSockets).

---

## Future Improvements

1. Configure coturn TURN relay with TLS (`turns:`) for reliable cellular/enterprise NAT traversal.
2. Execute major dependency upgrades (`zod@4.x`) and integrate Semgrep, Gitleaks, OWASP ZAP, and MobSF into automated CI workflows.
3. Build Android release APK in CI/Android Studio with Android SDK 34 and verify full live MediaProjection sessions across physical hardware.
4. Expand multi-router fleet grouping and historical traffic counters on OpenWrt routers with SNMP/nlbwmon support.

---

## Contributors

Maintained by the local project repository owner and contributors configured in repository history (`git log`). See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE).
