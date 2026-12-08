# Changelog — WiFi Guard

All completed development phases are tracked chronologically below based strictly on repository commits.

## [1.0.0-release-prep] - Phase 12 (2026-12-08)
- Added unauthenticated root `GET /health` endpoint in Express for container and cloud health probes.
- Added production deployment configs: `netlify.toml`, `frontend/public/_redirects`, `backend/Dockerfile`, `render.yaml`.
- Added `.env.staging.example`, `.env.production.example`, `frontend/.env.example`, synchronized root `.env.example`, and `android/keystore.properties.example`.
- Added Android adaptive vector launcher icon (`ic_launcher`) and release signing configuration support.
- Polished frontend responsive mobile navigation accessibility (`Escape` key handler, ARIA expanded states, overflow fixes, release footer copy).
- Added comprehensive repository & technical documentation (`README.md`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/*`).

## Phase 11 (2026-12-08) — `7909a68`
- Conducted dependency audits (`npm audit`), static scans, RLS inspection, and active security tests (`tests/securityAudit.test.ts`).
- Remediated self-role privilege escalation risk (`015_phase11_security_remediation_rls.sql`), cross-operator report IDOR, missing CSP/`Cache-Control: no-store` headers, and router adapter SSRF/redirect risks.
- Added Security Audit Findings dashboard and PDF/CSV/JSON export endpoints (`GET /api/security/audit-report*`).

## Phase 10 (2026-12-08) — `b9450df`
- Implemented single-use QR pairing (`POST /api/pairing/sessions*`, `013`/`014` migrations), ephemeral TURN HMAC credentials, authenticated Socket.IO WebRTC signaling, React remote screen viewer, and Android CameraX/ML Kit + `MediaProjection` foreground sharing.

## Phase 9 (2026-12-08) — `0a862e9`
- Created Kotlin Jetpack Compose Material 3 Android Companion App (9 screens, Android Keystore AES-256-GCM token storage, WorkManager sync, battery/storage/network monitors) and `/api/mobile/*` APIs (`011`/`012` migrations).

## Phase 8 (2026-12-08) — `78db5d3`
- Implemented analytics date windows, security event investigation workflow, Socket.IO role notifications, and PDFKit/CSV reports (`009`/`010` migrations).

## Phases 1–7 (2026-12-08)
- Established monorepo (`78721ef`), cybersecurity React dashboard (`c04bd6c`), Supabase schema (`001`–`002`), Express API & Socket.IO (`d6c51d5`), OpenWrt/Standard/Local router adapters (`fbe2b78`), OpenNDS captive portal (`da0f838`), and live monitoring dashboard (`79365d9`).
