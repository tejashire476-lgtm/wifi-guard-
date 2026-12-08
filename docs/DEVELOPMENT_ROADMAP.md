# Development Roadmap (12 Phases) — WiFi Guard

WiFi Guard is developed incrementally across 12 controlled phases. Each phase requires verification and explicit approval before advancing.

| Phase | Title | Primary Scope & Deliverables | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | **Project Foundation & Environment Setup** | Environment inspection, monorepo structure, `.gitignore`, `.env.example`, Git init, architecture & security docs, verification. | **Complete (Current)** |
| **Phase 2** | **Backend & Frontend Project Scaffolding** | Initialize Node/Express/TypeScript backend and React/Vite/Tailwind frontend packages, health check endpoint, lint/typecheck setup. | Pending Approval |
| **Phase 3** | **Supabase Database & RLS Implementation** | Create SQL migrations for the 9 core tables, foreign keys, indexes, RLS policies, and seed-free schema verification. | Pending |
| **Phase 4** | **Authentication & Audit Logging Core** | Supabase Auth integration, backend JWT verification middleware, user profile sync, and `security_logs` audit service. | Pending |
| **Phase 5** | **Authorized Router & Captive Portal Integration** | OpenWrt `ubus`/SSH read-only adapter, DHCP/ARP/traffic normalization, OpenNDS FAS consent onboarding endpoints. | Pending |
| **Phase 6** | **Android Companion App Foundation** | Configure Android SDK (`D:\Android\Sdk`), initialize Kotlin Gradle project, secure storage, and API/WS client skeleton. | Pending |
| **Phase 7** | **Consent Management & QR Device Pairing** | Signed short-lived QR generation on backend/frontend, CameraX QR scanning on Android, `consent_records` & `paired_devices` lifecycle. | Pending |
| **Phase 8** | **Real-Time Device Monitoring Dashboard** | WebSocket + Supabase Realtime live device table, IP/MAC/hostname views, session history, and network analytics charts. | Pending |
| **Phase 9** | **WebRTC Signaling & TURN Infrastructure** | Secure WSS signaling state machine, ephemeral TURN credential generation, ICE/SDP negotiation with authorization checks. | Pending |
| **Phase 10** | **Permission-Based Android Remote Screen Sharing** | Per-session approval UI, `MediaProjection` capture, persistent foreground notification with Stop control, dashboard viewer. | Pending |
| **Phase 11** | **Security Hardening & End-to-End Testing** | Threat review, RLS penetration tests, secret scanning, rate limiting, WebRTC/OpenNDS integration tests. | Pending |
| **Phase 12** | **Deployment Preparation & Production Readiness** | Production environment hardening, TLS/reverse proxy templates, backup/retention policies, final acceptance sign-off. | Pending |
