# Network Analytics, Security Events & Reporting — WiFi Guard (Phase 8)

## 1. Analytics & Traffic Integrity
- **Overview (`GET /api/analytics/overview`):** Calculates total discovered, online, offline, and unknown devices, new discoveries, observed connections, router sync health, and security event counts strictly from stored backend records across `24h`, `7d`, `30d`, or validated `custom` date ranges.
- **Traffic (`GET /api/analytics/traffic`):** Displays Rx/Tx traffic only when the configured router exposes verified traffic-accounting data (`capabilities.trafficStats === true`). When unsupported, it returns `trafficSupported: false` and `null` values instead of estimating or fabricating bandwidth numbers.
- **Device Sessions (`GET /api/analytics/devices`):** Computes `measurableSessionDurationSeconds` solely from closed `online` -> `offline` transitions, never from DHCP lease expiry times.

## 2. Security Event Monitoring & Investigation Workflow
- **Documented Rules:** `RULE_INVALID_AUTH_REQUEST`, `RULE_REPEATED_INVALID_AUTH`, `RULE_UNAUTHORIZED_ROLE_ACCESS`, `RULE_UNEXPECTED_ROUTER_DISCONNECT`, `RULE_UNUSUAL_DEVICE_DISCOVERY`, `RULE_PORTAL_FAS_REPLAY`, `RULE_PORTAL_FAILED_AUTH_REPEATED`.
- **Severities:** `INFO`, `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.
- **Fact vs. Assessment Separation:** Every event stores factual `description` alongside a separate `assessment` note and never marks a device malicious solely from an IP or MAC address.
- **Investigation Workflow:** Admins transition events across `OPEN` -> `INVESTIGATING` -> `RESOLVED` -> `IGNORED` via `PATCH /api/security/events/:id/status`, recording every transition into append-only `security_event_history` and `security_logs`.

## 3. Notifications & PDF/CSV Reports
- **Notifications (`GET /api/notifications`, `PATCH /api/notifications/:id/read`):** Role-scoped alerts with deduplication windows and Socket.IO `notification:new` delivery.
- **Reports (`POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/:id/download`):** Generates standards-compliant PDF (`pdfkit`) and formula-safe CSV exports for `network_overview`, `device_activity`, `security_events` (Admin only), and `captive_portal` (Admin only) with explicit reporting metadata and unavailable-data indicators.

## 4. Supabase Migrations (Phase 8)
Run in Supabase SQL Editor (`nmgkxsqbnguxxujsfbaz`):
1. `database/migrations/009_phase8_analytics_security_reports.sql`
2. `database/policies/010_phase8_rls.sql`
