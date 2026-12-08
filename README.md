# WiFi Guard

**Wi-Fi Device Monitoring & Authorized Android Remote Support Platform**

> **Project Status:** Phase 1 Complete (Foundation, Environment Inspection, Architecture & Security Baseline)  
> **Important:** Features documented in `docs/` are planned across a 12-phase incremental roadmap. Phase 1 establishes architecture, security policies, environment verification, and repository structure only.

---

## Overview

WiFi Guard is an authorized network visibility and consent-first Android remote support platform. It combines:

- **Authorized Router Visibility:** Integration with OpenWrt-compatible routers (and OpenNDS captive portals) to discover DHCP leases, local IPs, MAC addresses, hostnames, and aggregate network usage.
- **Consent Management:** Explicit user disclosure and cryptographically auditable consent records before monitoring or support sessions occur.
- **QR-Code Device Pairing:** Time-limited, signed pairing tokens linking an authorized Android companion app to a user/network account.
- **Permission-Based Remote Support:** WebRTC-based remote screen sharing requiring explicit, per-session Android `MediaProjection` and user consent.
- **Security Monitoring & Audit Trail:** Immutable security event logging backed by Supabase PostgreSQL with Row-Level Security (RLS).

## Security Principles

1. **No unauthorized device access** — Every pairing and remote support session requires explicit user authorization.
2. **No hidden surveillance** — Active monitoring and screen sharing require visible status indicators on the Android device.
3. **No automatic camera or microphone activation** — Audio/video inputs remain disabled unless explicitly requested and granted per session.
4. **No Android permission bypass** — Standard Android OS permission dialogs (`MediaProjection`, Camera for QR scan, Notifications) are strictly enforced.
5. **No secrets in frontend code** — Backend service keys, router credentials, and TURN secrets remain strictly server-side.
6. **No unauthorized router access** — Router integration only targets administrator-owned OpenWrt/OpenNDS infrastructure.

## Monorepo Structure

```text
wifi-guard/
├── frontend/       # React + TypeScript + Vite + Tailwind CSS dashboard (planned)
├── backend/        # Node.js + Express + TypeScript API, WebSocket & signaling server (planned)
├── android/        # Kotlin Android companion application (planned)
├── database/       # Supabase SQL migrations & RLS policies (planned)
├── docs/           # System architecture, security, network, DB & roadmap documentation
├── scripts/        # Development & verification helper scripts
├── tests/          # Automated unit, integration & phase verification tests
├── .env.example    # Environment variable template (no real secrets)
├── .gitignore      # Excludes secrets, build artifacts, caches & local configs
└── README.md       # Project entry point
```

## Documentation Index

- [Project Overview](docs/PROJECT_OVERVIEW.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Technology Stack](docs/TECHNOLOGY_STACK.md)
- [Database Plan](docs/DATABASE_PLAN.md)
- [Network Integration](docs/NETWORK_INTEGRATION.md)
- [Android Integration](docs/ANDROID_INTEGRATION.md)
- [Security Requirements](docs/SECURITY_REQUIREMENTS.md)
- [Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)

## Quick Start (Phase 1)

1. Review `.env.example` and **do not** create or commit real `.env` secrets until Phase 2+ setup.
2. Verify the Phase 1 workspace structure using `tests/verify-phase1.ps1`.
3. Follow [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md) for Phase 2 initialization upon approval.
