# WiFi Guard — User & Operator Guide

## 1. Web Dashboard Roles
- **Admin:** Full access to router configuration, captive portal policy updates, security events, audit logs, Phase 11 audit exports (PDF/CSV/JSON), notifications, analytics, pairing, and remote support.
- **Network Operator:** Access to live device monitoring, router test/sync, network analytics, owner-scoped PDF/CSV operational reports, and own Android device pairing/support.
- **Viewer:** Read-only network status/overview visibility plus own registered Android device telemetry & pairing management.

## 2. Pairing an Android Companion Device (End-to-End)
1. Install and sign into the **WiFi Guard Android App** using your Supabase account.
2. On Android **Home**, tap **Authorize & Register** and approve explicit device metadata collection (Model, Android OS, Battery, Storage, Connectivity status only).
3. In the Web Dashboard under **Android Pairing** (`/android-pairing`), click **Generate Pairing QR**.
4. In the Android app **Pair** tab, tap **Scan Pairing QR Code** (or paste QR JSON payload in emulator mode), verify the requesting account email, and tap **Approve**.
5. To disconnect a device permanently, click **Revoke Pairing** on either the web dashboard or Android app.

## 3. Consent-Based Screen Sharing (Remote Support)
1. In the Web Dashboard under **Remote Support** (`/remote-support`), choose your actively paired device and click **Request Screen-Share Support**.
2. On Android, open the incoming request notification / **Review & Manage Session**, review the requester and scope (**Screen Share Only — Microphone & Camera Disabled**), and tap **Approve & Start Screen Sharing**.
3. Accept Android's system **MediaProjection** dialog. A persistent **"WiFi Guard Screen Sharing Active"** notification remains visible for the entire session.
4. Either side can terminate immediately via **Stop Sharing & Disconnect** (Android notification or screen) or **End Support Session** (Dashboard).

## 4. Guest Captive Portal Flow
Guests connecting to an OpenNDS-protected SSID are redirected to `/portal`, where they inspect privacy and usage policies, explicitly opt in, and may click **Disconnect Session** at any time. Captive portal consent never enables Android device monitoring or remote support.
