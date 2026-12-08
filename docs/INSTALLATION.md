# WiFi Guard — Installation Guide

## Prerequisites
- **Node.js** `>= 20` (tested on Node 22 LTS) and **npm**
- **Git**
- **Supabase Project:** Existing project `https://nmgkxsqbnguxxujsfbaz.supabase.co`
- **For Android Companion builds:** JDK 17 (`Temurin 17`), Android Studio with **Android SDK Platform 34** & Build-Tools `34.0.0`

## 1. Clone & Verify Repository
```powershell
git clone <your-repo-url>
cd wifi-guard
```

## 2. Database Setup (Supabase SQL Editor)
Execute migration and RLS policy scripts in ascending numeric order (`001` through `015`) in the Supabase SQL Editor:
1. `database/migrations/001_wifi_guard_schema.sql`
2. `database/policies/002_wifi_guard_rls.sql`
3. `database/migrations/003_phase5_router_integration.sql` & `004_phase5_router_rls.sql`
4. `database/migrations/005_phase6_captive_portal.sql` & `006_phase6_portal_rls.sql`
5. `database/migrations/007_phase7_device_monitoring.sql` & `008_phase7_monitoring_rls.sql`
6. `database/migrations/009_phase8_analytics_security_reports.sql` & `010_phase8_rls.sql`
7. `database/migrations/011_phase9_mobile_companion.sql` & `012_phase9_mobile_rls.sql`
8. `database/migrations/013_phase10_pairing_and_remote_support.sql` & `014_phase10_pairing_support_rls.sql`
9. `database/migrations/015_phase11_security_remediation_rls.sql`

## 3. Environment Configuration
1. **Backend:** Copy `backend/.env.example` to `backend/.env` and set `SUPABASE_SECRET_KEY`, `PORTAL_SESSION_SECRET`, and (when ready) `ROUTER_*` / `OPENNDS_*` / `WEBRTC_TURN_*` values.
2. **Frontend:** Copy `frontend/.env.example` to `frontend/.env.local` and set `VITE_SUPABASE_PUBLISHABLE_KEY`.

## 4. Install Dependencies & Start Locally
```powershell
# Backend
cd backend
npm ci
npm run build
npm start

# Frontend (new terminal)
cd ..\frontend
npm ci
npm run dev
```

Verify backend health locally via:
- `GET http://localhost:4000/health`
- `GET http://localhost:4000/api/health`
- Frontend dashboard: `http://localhost:5173`
