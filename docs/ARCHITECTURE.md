# WiFi Guard — System Architecture

## 1. High-Level Layers

WiFi Guard separates untrusted client interfaces from privileged infrastructure and database secrets across four isolated planes:

1. **Presentation Plane (`frontend/` & `android/`):**
   - **Web Dashboard:** React 19 SPA deployed cleanly via `netlify.toml` (HTTPS, strict CSP, SPA fallback `_redirects`). Holds only the Supabase project URL and public publishable key (`VITE_SUPABASE_PUBLISHABLE_KEY`).
   - **Android Companion:** Kotlin Jetpack Compose Material 3 app storing session JWTs solely in Android Keystore (`AES/GCM/NoPadding`) via `SecureTokenStore`, enforcing HTTPS (`cleartextTrafficPermitted="false"`), and gating screen capture behind OS `MediaProjection` + `ScreenShareForegroundService`.
2. **Control & Signaling Plane (`backend/`):**
   - Stateful Express 5 + Socket.IO Node.js service (`backend/Dockerfile` / `render.yaml`). Must run on a persistent container/VM rather than stateless serverless functions because WebSocket signaling rooms (`support:<id>`, `user:<id>`, `role:<role>`) and router polling intervals maintain live state.
   - Verifies Supabase JWTs server-side, resolves authoritative roles from `public.users`, enforces Zod `.strict()` validation, Helmet CSP, CORS allowlists, rate limiters, and generates ephemeral HMAC-SHA1 TURN tokens without revealing `WEBRTC_TURN_SHARED_SECRET`.
3. **Data & Policy Plane (`database/`):**
   - PostgreSQL 15+ on Supabase (`nmgkxsqbnguxxujsfbaz`) with default-deny Row Level Security (`002`–`014`) and `wg_prevent_self_role_escalation` trigger (`015`).
4. **Network Infrastructure Plane (`backend/src/router/` & `backend/src/portal/`):**
   - Adapters for `openwrt_ubus`, `openwrt_ssh` (command allowlist + `StrictHostKeyChecking=yes`), `standard_router` (manual DHCP import), `local_os_discovery` (`arp -a` / `ip -j neigh show`), plus OpenNDS FAS Level 1/2 verification.

## 2. Trust Boundaries

```mermaid
flowchart TB
  Browser["Browser (Untrusted Client Storage)"] -->|"HTTPS + Bearer JWT"| Backend["Express + Socket.IO Backend (Trusted Server Boundary)"]
  Phone["Android App (Keystore + MediaProjection)"] -->|"HTTPS + Bearer JWT + WebRTC"| Backend
  Guest["Captive Portal Guest"] -->|"Signed Short-Lived Portal Token Only"| Backend
  Backend -->|"Service Secret Key (Server Only)"| Supabase["Supabase Postgres + RLS"]
  Backend -->|"Allowlisted SSH / ubus / FAS Key"| Router["Authorized OpenWrt Router"]
```
