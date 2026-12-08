# WiFi Guard — Production & Staging Deployment Guide

## 1. Hosting Architecture Choice
- **Frontend (`frontend/`):** Hosted on **Netlify** using [netlify.toml](../netlify.toml) and [frontend/public/_redirects](../frontend/public/_redirects) for React Router SPA fallback (`/* -> /index.html 200`) and strict HTTPS/CSP security headers.
- **Backend (`backend/`):** Hosted on a **persistent Node.js container or Render Web Service** ([render.yaml](../render.yaml), [backend/Dockerfile](../backend/Dockerfile)). Serverless functions (such as standard AWS Lambda or Netlify Functions) cannot maintain stateful Socket.IO WebRTC rooms or background router sync timers without an external pub/sub adapter, so persistent WebSocket-capable hosting is required.
- **Database & Auth:** **Supabase Cloud** (`https://nmgkxsqbnguxxujsfbaz.supabase.co`).

---

## 2. Environment Configurations
Three clean templates are provided (zero secrets committed):
- **Local Development:** `.env.example` + `frontend/.env.example`
- **Staging:** `.env.staging.example`
- **Production:** `.env.production.example`

Never commit `.env`, `.env.local`, `keystore.properties`, `*.jks`, or SSH private keys.

---

## 3. Deploying Backend (`Render` or `Docker`)

### Option A: Render (`render.yaml`)
1. Connect repository to Render and select Blueprint / Web Service (`rootDir: backend`).
2. Configure environment variables securely inside Render's secret UI:
   - `NODE_ENV=production`
   - `APP_PORT=4000`
   - `CORS_ALLOWED_ORIGIN=https://<your-netlify-site>.netlify.app`
   - `SUPABASE_URL=https://nmgkxsqbnguxxujsfbaz.supabase.co`
   - `SUPABASE_SECRET_KEY=<service-role-secret>`
   - `PORTAL_SESSION_SECRET=<32-byte random secret>`
   - `WEBRTC_STUN_URLS=stun:stun.l.google.com:19302`
   - `WEBRTC_TURN_URLS=<your-turn-server-url>` & `WEBRTC_TURN_SHARED_SECRET=<coturn-hmac-secret>`
3. Render monitors `GET /health` (`healthCheckPath: /health`) and automatically restarts unhealthy instances.

### Option B: Docker Container
```bash
cd backend
docker build -t wifi-guard-backend:latest .
docker run -d -p 4000:4000 --env-file .env --restart unless-stopped wifi-guard-backend:latest
```
Verify:
- `GET https://<backend-domain>/health` -> `200 OK`
- Confirm WebSocket upgrade succeeds on `wss://<backend-domain>/socket.io/?EIO=4&transport=websocket` cleanly behind your TLS reverse proxy (Nginx / Render / Railway).

---

## 4. Deploying Frontend (`GitHub Pages` CI/CD or `Netlify`)

### Option A: Automatic GitHub Pages Deployment (`.github/workflows/deploy.yml`)
Every push to `main` runs backend verification, builds `frontend/` with `VITE_BASE_PATH=/wifi-guard-/`, copies `index.html` to `404.html` for React Router SPA fallback, and publishes automatically to:
- `https://tejashire476-lgtm.github.io/wifi-guard-/`

Configure Repository **Variables** under **GitHub Repo -> Settings -> Secrets and variables -> Actions -> Variables**:
- `VITE_SUPABASE_PUBLISHABLE_KEY` (public publishable key only)
- `VITE_API_BASE_URL` = `https://<your-deployed-backend-domain>`
- `VITE_WS_URL` = `https://<your-deployed-backend-domain>`

*(GitHub Pages hosts static SPA files only — the Express + Socket.IO backend and Supabase database must run separately on Render/Docker and Supabase Cloud.)*

### Option B: Netlify (`netlify.toml`)
1. Configure Netlify base directory as `frontend`, build command `npm run build`, publish directory `dist` (preconfigured in `netlify.toml`).
2. Set public environment variables in Netlify Site Settings -> Environment Variables:
   - `VITE_SUPABASE_URL=https://nmgkxsqbnguxxujsfbaz.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-anon-key>`
   - `VITE_API_BASE_URL=https://<backend-domain>`
   - `VITE_WS_URL=https://<backend-domain>`
3. Verify deployed site headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`) and SPA navigation routes (`/devices`, `/analytics`, `/android-pairing`, `/remote-support`) after deployment.

---

## 5. Android Companion Release Signing & Build
1. Ensure **JDK 17** and **Android SDK Platform 34** + Build-Tools `34.0.0` are installed (`android/local.properties` -> `sdk.dir=...`).
2. Set production HTTPS values in `android/local.properties`:
   - `WIFI_GUARD_SUPABASE_URL=https://nmgkxsqbnguxxujsfbaz.supabase.co`
   - `WIFI_GUARD_SUPABASE_PUBLISHABLE_KEY=<publishable_key>`
   - `WIFI_GUARD_API_BASE_URL=https://<backend-domain>`
3. Generate a private release keystore (never commit `.jks` or `keystore.properties`):
   ```powershell
   keytool -genkey -v -keystore android\release-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias wifiguard-release
   ```
4. Copy `android/keystore.properties.example` to `android/keystore.properties` and enter your store/key passwords.
5. Build signed release APK cleanly:
   ```powershell
   cd android
   .\gradlew.bat assembleRelease
   ```
   Output: `android/app/build/outputs/apk/release/app-release.apk`. Notice release builds force `isDebuggable = false`, `isMinifyEnabled = true`, and `cleartextTrafficPermitted="false"`.

---

## 6. Router & OpenNDS Deployment Requirements
- **Supported Compatibility Criteria:** OpenWrt 22.03+ / 23.05+ routers supporting `uhttpd-mod-ubus` (`https`) or SSH key access (`BatchMode=yes` with pinned `known_hosts`), plus `opennds` package for captive portal FAS integration.
- **No Unapproved Firmware Changes:** Router firmware/firewall configuration must be applied manually by the authorized network administrator ([ROUTER_SETUP.md](ROUTER_SETUP.md), [OPENNDS_SETUP_AND_ROLLBACK.md](OPENNDS_SETUP_AND_ROLLBACK.md)).
- **Safe Test Setup Without Physical Hardware:** Use `ROUTER_INTEGRATION_MODE=local_os_discovery` or `standard_router` + `POST /api/router/dhcp-import`, and OpenNDS local preview (`GET /api/portal/status?initPreview=true`) for staging verification.

