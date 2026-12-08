# Security Policy — WiFi Guard

## Supported Scope
WiFi Guard is strictly designed for **authorized router visibility**, **transparent guest portal consent**, and **device-owner-approved Android remote screen sharing**.

## Security Guarantees Enforced in Code
- **Authentication & RBAC:** Server-side Supabase JWT verification (`/api/auth/verify`, `/api/auth/me`), token revocation on logout, server-resolved roles (`admin`, `network_operator`, `viewer`), and PostgreSQL trigger protection preventing client-side role self-escalation (`015_phase11_security_remediation_rls.sql`).
- **Database Isolation:** Default-deny PostgreSQL Row Level Security across all tables (`002`–`014`).
- **Key Separation:** `SUPABASE_SECRET_KEY`, router credentials, `OPENNDS_FAS_KEY`, and `WEBRTC_TURN_SHARED_SECRET` are restricted to server-side runtime environments only.
- **Transport & Storage:** Strict CSP headers, `Cache-Control: no-store` on `/api`, HTTPS enforcement in Android (`cleartextTrafficPermitted="false"`), and Android Keystore AES-256-GCM session token encryption.
- **Consent & Media Boundaries:** Single-use SHA-256 hashed pairing QR tokens, room-scoped Socket.IO WebRTC ACLs, mandatory OS `MediaProjection` permission, and persistent active-sharing foreground notifications.

## Reporting a Vulnerability
Do not open public GitHub issues containing active exploits, private keys, or live credentials. Instead, report security findings privately to the project repository owner with:
- Affected component and exact reproduction steps in an isolated local/staging environment.
- Severity assessment (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, or `INFO`).
- Suggested remediation if available.

See [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) for current Phase 11 assessment findings and verified remediations.
