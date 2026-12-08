# WiFi Guard — End-to-End Testing & Verification Report

## Automated Test Suites (`backend/`)
Executed via `cd backend && npm test -- --forceExit`:
- `tests/backend.test.ts` — Health probes (`/health`, `/api/health`), auth verification/revocation, RBAC permissions, validation, rate limiting, audit redaction.
- `tests/router.test.ts` — OpenWrt SSH/ubus adapter mocks, DHCP lease parsing, stale state detection, Standard Router DHCP import.
- `tests/portal.test.ts` — OpenNDS FAS AES/HMAC verification, token replay denial, policy consent capture, disconnect termination.
- `tests/monitoring.test.ts` — Live monitoring overview, filtering, search, pagination, Socket.IO room authorization.
- `tests/analytics.test.ts` — Date-window analytics, honest unsupported traffic nulling, security event state transitions, PDFKit & CSV generation.
- `tests/mobile.test.ts` — Mobile registration approval gating, IMEI rejection, duplicate prevention (`409`), strict cross-user isolation (`403`), telemetry sync, deregistration.
- `tests/pairingAndSupport.test.ts` — QR token SHA-256 single-use checks, expiry (`410`), replay (`409`), cross-account `403`, revocation cascading into ended support sessions, Socket.IO `webrtc:join` room enforcement, ephemeral TURN HMAC credentials.
- `tests/securityAudit.test.ts` — Phase 11 regression checks (`FINDING-02` report IDOR fix `403`, `FINDING-04` SSRF metadata block, strict CSP & `Cache-Control: no-store` headers, admin audit report PDF/CSV/JSON exports).

## Production Builds & Live Probes
- Backend compilation (`tsc --noEmit && tsc`) and live Express `node dist/server.js` health/auth/CORS probes (`GET /health` -> `200`, `GET /api/health` -> `200`, unauthenticated `GET /api/monitoring/overview` -> `401`, disallowed CORS origin -> `403`).
- Frontend TypeScript check (`tsc --noEmit`) and production Vite bundle (`tsc -b && vite build`).

## Android Tests (`android/`)
Unit tests written in `android/app/src/test/java/com/wifiguard/android/`:
- `SecurityAndStorageTests.kt` (`validateHttpsUrl`, `SafeLogger.redact`, `StorageMonitor.calculateStorageMetrics`)
- `WiFiGuardRepositoryTests.kt` (MockWebServer Retrofit sign-in, verify, mobile register/sync/deregister)
- `PairingAndSupportTests.kt` (`QrPayloadParser`, `/api/pairing/*` & `/api/remote-support/*` approval/end contracts)

*Environment Limitation:* Gradle compilation (`./gradlew.bat testDebugUnitTest assembleRelease`) requires installing **Android SDK Platform 34** on the local host or CI runner.
