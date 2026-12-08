# Security Requirements — WiFi Guard

## 1. Non-Negotiable Security & Ethical Rules

1. **No Unauthorized Device Access:** Access to device metadata or remote support is strictly limited to devices explicitly onboarded by their owner or connected to an administrator-owned network with disclosure.
2. **No Hidden Surveillance:** Background/stealth screen recording, hidden app icons, or silent telemetry collection are strictly prohibited.
3. **No Credential Theft:** WiFi Guard never inspects, logs, or stores third-party credentials, cookies, or decrypted application traffic.
4. **No Automatic Camera or Microphone Activation:** Camera is used strictly for user-initiated QR scanning; microphone/audio capture is off by default and requires explicit opt-in if ever added.
5. **No Android Permission Bypass:** Standard Android OS permission dialogs, `MediaProjection` prompts, and foreground service notifications must never be circumvented.
6. **No Exposing API Secrets in Frontend Code:** Only `VITE_*` public configuration (`VITE_API_BASE_URL`, `VITE_WS_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) may enter the Vite bundle.
7. **No Hardcoded Passwords or Keys:** All secrets, JWT signing keys, HMAC secrets, and SSH keys are injected exclusively via runtime environment variables.
8. **No Unauthorized Router Access:** Router telemetry adapters only target explicitly configured, administrator-owned OpenWrt/OpenNDS gateways.
9. **Per-Session Remote Authorization:** Existing QR pairing does **not** grant standing remote screen access; every remote session requires fresh, explicit user approval on the Android device.

## 2. Environment Variable Strategy

- `.env.example` documents all required variable names with **empty values** and clear separation between public frontend (`VITE_*`) and private backend variables.
- `.env` and `*.env.local` are excluded in `.gitignore` and must never be committed.
- **Strict Boundary:**
  - **Allowed in Frontend:** `VITE_API_BASE_URL`, `VITE_WS_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
  - **Backend Only:** `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `QR_PAIRING_HMAC_SECRET`, `ROUTER_*`, `OPENNDS_FAS_KEY`, `TURN_AUTH_SECRET`.

## 3. Authentication, Pairing & Transport Security

- **Transport:** HTTPS + WSS required for all non-local traffic; WebRTC media encrypted end-to-end via DTLS-SRTP.
- **QR Pairing Tokens:** Short-lived (e.g., 120–300 seconds TTL), single-use nonce, signed with HMAC-SHA256 (`QR_PAIRING_HMAC_SECRET`), bound to `network_id` and `operator_user_id`.
- **TURN Relay Credentials:** Time-limited REST API ephemeral credentials derived from `TURN_AUTH_SECRET` (RFC / coturn `use-auth-secret` pattern) issued only after session approval.
- **Database Access:** PostgreSQL RLS enabled on all tables; backend writes immutable audit entries to `security_logs` for every authentication, consent change, pairing, router poll error, and remote session transition.

## 4. Phase 1 Security Verification Checklist

- [x] `.gitignore` excludes `.env`, `*.key`, `*.pem`, `*.jks`, `*.keystore`, `google-services.json`, `service-account*.json`.
- [x] `.env.example` contains variable keys only, zero real secrets.
- [x] No secrets committed to Git history.
- [x] No unauthorized network discovery or router modification executed.
