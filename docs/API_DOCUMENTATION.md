# WiFi Guard — Complete API Reference

Base URL: `https://<backend-host>` (all authenticated routes require `Authorization: Bearer <supabase_jwt>`). Responses follow `{ success: true, data }` or `{ success: false, error: { code, message } }`.

## Health & Authentication
- `GET /health` *(Public)* — Unauthenticated root load-balancer probe (`status`, `service`, `environment`, `supabaseConfigured`, `uptimeSeconds`, `timestamp`). No secrets exposed.
- `GET /api/health` *(Public)* — API health + `routerIntegration` & `routerConnectionStatus`.
- `POST /api/auth/verify` — Verifies Bearer/body JWT via Supabase and returns server-resolved role & permissions.
- `GET /api/auth/me` *(Auth)* — Returns verified active user profile.
- `POST /api/auth/logout` *(Auth)* — Revokes token hash server-side and audits termination.
- `PATCH /api/users/role` *(Admin, `users:manage`)* — Updates a user role cleanly.

## Devices, Monitoring & Router Integration
- `GET /api/devices`, `GET /api/devices/:id`, `GET /api/devices/:id/history` *(Auth, `devices:read`/`devices:history`)*
- `GET /api/monitoring/overview`, `/monitoring/devices`, `/monitoring/devices/:id`, `/monitoring/devices/:id/history`, `/monitoring/status`, `/monitoring/statistics` *(Auth)*
- `GET /api/router/status`, `/router/capabilities`, `/router/configuration`, `/router/dhcp-leases`, `/router/devices` *(Auth)*
- `PATCH /api/router/configuration` *(Admin, `network:manage`)* — Updates router integration mode/IP cleanly.
- `POST /api/router/test-connection`, `/router/dhcp-import`, `/router/sync` *(Auth)*

## Captive Portal (OpenNDS FAS)
- `GET /api/portal/status` — Verifies FAS query or preview token and returns policy version.
- `GET /api/portal/policies` *(Public)* / `PUT /api/portal/policies` *(Admin)*
- `POST /api/portal/consent` — Records explicit guest consent (requires portal token + checkboxes).
- `GET /api/portal/session` / `POST /api/portal/disconnect` — Guest session status & termination.
- `GET /api/portal/consent-history` *(Admin)* — Filterable consent audit table.

## Analytics, Security Events, Notifications & Reports
- `GET /api/analytics/overview`, `/analytics/traffic`, `/analytics/devices`, `/analytics/connections` *(Auth)*
- `GET /api/security/events`, `/security/events/:id`, `PATCH /api/security/events/:id/status` *(Admin)*
- `GET /api/security/audit-report`, `GET /api/security/audit-report/export?format=pdf|csv|json` *(Admin)*
- `GET /api/notifications`, `PATCH /api/notifications/:id/read` *(Auth, role-scoped)*
- `POST /api/reports/generate`, `GET /api/reports`, `GET /api/reports/:id/download` *(Admin / Operator, owner-scoped for non-admins)*

## Android Companion, Pairing & Remote Support
- `POST /api/mobile/register`, `GET /api/mobile/device`, `GET /api/mobile/device/status`, `PATCH /api/mobile/device/status`, `POST /api/mobile/device/sync`, `DELETE /api/mobile/device/registration`, `GET /api/mobile/device/history` *(Auth, strict device owner isolation)*
- `POST /api/pairing/sessions`, `GET /api/pairing/devices`, `GET /api/pairing/sessions/:id`, `POST /api/pairing/sessions/:id/approve`, `POST /api/pairing/sessions/:id/reject`, `POST /api/pairing/sessions/:id/revoke` *(Auth, owner-bound)*
- `POST /api/remote-support/sessions`, `GET /api/remote-support/sessions`, `GET /api/remote-support/sessions/:id`, `POST /api/remote-support/sessions/:id/approve`, `POST /api/remote-support/sessions/:id/reject`, `POST /api/remote-support/sessions/:id/end`, `GET /api/remote-support/audit-events` *(Auth, paired-owner consent enforced)*

## Socket.IO Events (`/`)
- Handshake validates JWT in `handshake.auth.token` or `Authorization: Bearer ...`.
- Emits server-scoped events: `connection:status`, `device:discovered`, `device:online`, `device:offline`, `device:updated`, `device:removed`, `monitoring:status`, `network:status`, `security:alert`, `notification:new`, `pairing:status`, `support:request`, `support:state`.
- WebRTC signaling events (require authorized `webrtc:join` room membership): `webrtc:join`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`, `webrtc:leave`, `webrtc:error`.
