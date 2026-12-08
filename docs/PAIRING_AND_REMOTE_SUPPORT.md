# WiFi Guard – Phase 10: Secure Device Pairing & Consent-Based Remote Support

## 1. System Overview

Phase 10 connects the WiFi Guard React Dashboard and Kotlin Android Companion App with **single-use cryptographic QR pairing** and **consent-based WebRTC screen sharing (`MediaProjection`)**:

- **Zero Covert Access:** Pairing requires matching authenticated ownership + explicit Android device-owner confirmation; Remote Support requires explicit per-session Android owner tap approval plus the official Android OS `MediaProjection` permission dialog. Microphone and camera capture during support sessions remain disabled (`screen_share_only = true`).
- **Short-Lived Credentials:** Pairing QR payloads use 256-bit cryptographic random nonces (`randomBytes(32)`) stored exclusively as SHA-256 hashes, single-use, and time-limited. Remote support sessions issue per-session signaling credentials and ephemeral HMAC-SHA1 TURN tokens without exposing permanent TURN secrets.

## 2. Database Migrations & RLS (`database/`)

- [013_phase10_pairing_and_remote_support.sql](file:///c:/Users/tejas/New%20folder%20(5)/wifi-guard/database/migrations/013_phase10_pairing_and_remote_support.sql)
  - Links `public.paired_devices` to `public.registered_mobile_devices`.
  - Creates `public.device_pairing_sessions` (`PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`, `REVOKED`), `public.remote_support_sessions` (`REQUESTED`, `APPROVED`, `REJECTED`, `ACTIVE`, `ENDED`, `EXPIRED`), and immutable `public.remote_support_audit_events`.
- [014_phase10_pairing_support_rls.sql](file:///c:/Users/tejas/New%20folder%20(5)/wifi-guard/database/policies/014_phase10_pairing_support_rls.sql)
  - Applies strict `auth.uid() = user_id` ownership RLS across all Phase 10 tables.

Run migrations `013` and `014` in the Supabase SQL Editor for project `nmgkxsqbnguxxujsfbaz`.

## 3. Backend APIs & Authenticated Socket.IO Signaling

### Pairing Endpoints (`/api/pairing/*`)
- `POST /api/pairing/sessions` — Create single-use expiring pairing session (`qrPayload` + metadata).
- `GET /api/pairing/devices` — List owned pairing sessions & paired devices.
- `GET /api/pairing/sessions/:id` — Inspect session status & auto-transition expired `PENDING` sessions.
- `POST /api/pairing/sessions/:id/approve` — Consume single-use token, bind owned mobile device, emit `pairing:status`.
- `POST /api/pairing/sessions/:id/reject` — Reject pending request & record audit event.
- `POST /api/pairing/sessions/:id/revoke` — Revoke pairing, mark `paired_devices.pairing_status = 'revoked'`, and terminate any active remote support sessions.

### Remote Support Endpoints (`/api/remote-support/*`)
- `POST /api/remote-support/sessions` — Request support session for an active paired device; emits `support:request`.
- `GET /api/remote-support/sessions` & `GET /api/remote-support/sessions/:id` — Fetch owned sessions & short-lived ICE server config.
- `GET /api/remote-support/audit-events` — List pairing & support security audit trail.
- `POST /api/remote-support/sessions/:id/approve` — Requires `userApproved: true` (+ `mediaProjectionGranted`), activates session, emits `support:state`.
- `POST /api/remote-support/sessions/:id/reject` — Rejects request and invalidates signaling credentials.
- `POST /api/remote-support/sessions/:id/end` — Terminates active session, invalidates credentials, notifies room peers.

### Authenticated Socket.IO WebRTC Events
- Handshake validates JWT via `tokenVerifier`.
- `webrtc:join` validates `authorizeSignalingAccess(userId, sessionId, sessionCredential)` before joining room `support:<sessionId>`.
- `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate` are rejected if socket is outside room or session is no longer `APPROVED`/`ACTIVE`.

## 4. Deployment Configuration Requirements

Configure in server-only `backend/.env` (never expose in frontend/Android):
```env
WEBRTC_STUN_URLS=stun:stun.l.google.com:19302
WEBRTC_TURN_URLS=turn:turn.yourdomain.com:3478?transport=udp
WEBRTC_TURN_SHARED_SECRET=<coturn-use-auth-secret-hmac-key>
WEBRTC_TURN_TTL_SECONDS=600
```
Without `WEBRTC_TURN_URLS` + `WEBRTC_TURN_SHARED_SECRET`, the system falls back honestly to STUN (`turnConfigured: false`), which may fail across strict symmetric NATs/cellular networks without a TURN relay.

## 5. End-to-End Testing Instructions

1. Apply database migrations `001`–`014` in Supabase (`nmgkxsqbnguxxujsfbaz`).
2. Start backend (`cd backend && npm run build && npm start`) and frontend (`cd frontend && npm run dev`).
3. Sign into both the **Web Dashboard** and **Android Companion App** with the same Supabase user account over HTTPS (`https://...` in production).
4. In the Android app, authorize & register the device (`Home` -> `Authorize & Register`).
5. On the Dashboard **Android Pairing** page (`/android-pairing`), click **Generate Pairing QR**.
6. In the Android app (`Pair` tab -> **Scan Pairing QR Code**), scan the QR (or paste the JSON payload on an emulator), inspect the requester/device details, and tap **Approve**.
7. On the Dashboard **Remote Support** page (`/remote-support`), select the active paired device and click **Request Screen-Share Support**.
8. In the Android app (`Pair` tab -> **Review & Manage Session**), tap **Approve & Start Screen Sharing** and accept the system **MediaProjection** dialog. Verify the persistent **SCREEN SHARING ACTIVE** notification & indicator appear and the live screen stream renders in the dashboard viewer.
9. Test **Stop Sharing & Disconnect**, **End Support Session**, and **Revoke Pairing** to confirm immediate stream teardown and credential invalidation.
