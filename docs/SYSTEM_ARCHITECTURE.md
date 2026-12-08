# System Architecture — WiFi Guard

## 1. High-Level Architecture

WiFi Guard follows a modular monorepo architecture separating the **Admin Web Dashboard**, **Backend Control & Signaling Server**, **Supabase Cloud Data Layer**, **Authorized Router/Captive Portal Infrastructure**, and **Android Companion Application**.

```mermaid
flowchart TB
    subgraph ClientLayer["Client & Edge Layer"]
        WebUI["Admin Web Dashboard<br/>(React + TypeScript + Vite + Tailwind)"]
        AndroidApp["Android Companion App<br/>(Kotlin + MediaProjection + WebRTC)"]
    end

    subgraph NetworkLayer["Authorized Network Infrastructure"]
        Router["OpenWrt-Compatible Router<br/>(DHCP Leases, ARP, Traffic Stats)"]
        Portal["OpenNDS Captive Portal<br/>(FAS Onboarding & Consent Gate)"]
    end

    subgraph BackendLayer["Backend Control Plane (Node.js + Express + TypeScript)"]
        API["REST API & Auth Middleware<br/>(JWT Validation, Consent Enforcement)"]
        WS["WebSocket & WebRTC Signaling Server<br/>(Session Negotiation, Live Status)"]
        RouterAdapter["Router Telemetry Adapter<br/>(SSH / ubus Polling)"]
    end

    subgraph MediaRelay["Media Traversal"]
        STUN["STUN / TURN Relay Server<br/>(Ephemeral HMAC Credentials)"]
    end

    subgraph DataLayer["Supabase Cloud Platform"]
        Auth["Supabase Auth"]
        PG["PostgreSQL + Row-Level Security<br/>(9 Core Tables & Audit Logs)"]
        Realtime["Supabase Realtime<br/>(Live DB Subscriptions)"]
    end

    WebUI -->|HTTPS REST + WSS| API
    WebUI -->|Signaling & Live Events| WS
    WebUI -->|Realtime Subscriptions| Realtime
    WebUI <-->|WebRTC Media Stream| STUN

    AndroidApp -->|HTTPS Pairing & Consent| API
    AndroidApp -->|WSS Signaling| WS
    AndroidApp <-->|Authorized Screen Stream| STUN

    Portal -->|Signed FAS Verification| API
    RouterAdapter -->|Authorized SSH / ubus| Router
    API --> RouterAdapter
    API --> Auth
    API -->|Service Role / Scoped Queries| PG
    WS --> PG
    PG --> Realtime
```

## 2. Component Responsibilities

### 2.1 Frontend (`frontend/`)
- **Technology:** React, TypeScript, Vite, Tailwind CSS.
- **Responsibilities:**
  - Authenticate administrators via Supabase Auth.
  - Display connected Wi-Fi devices, local IPs, MAC addresses, hostnames, and usage analytics.
  - Generate time-limited QR codes for Android device pairing.
  - Initiate and view authorized WebRTC remote screen-sharing sessions.
  - Render security audit logs and consent status dashboards.
- **Boundary:** Never embeds service-role keys, router credentials, or TURN shared secrets.

### 2.2 Backend (`backend/`)
- **Technology:** Node.js, Express, TypeScript, WebSockets (`ws`).
- **Responsibilities:**
  - Validate user JWTs, device tokens, and consent preconditions before any privileged operation.
  - Interface with authorized OpenWrt routers via `ubus` over HTTPS or SSH (`RouterAdapter`).
  - Handle OpenNDS Forward Authentication Service (FAS) captive portal callbacks.
  - Generate and verify HMAC-signed QR pairing tokens.
  - Operate the WebSocket signaling channel for WebRTC SDP/ICE exchange and generate short-lived TURN credentials.
  - Write structured security events to `security_logs`.

### 2.3 Database (`database/`)
- **Technology:** Supabase (PostgreSQL + Auth + Realtime).
- **Responsibilities:**
  - Store normalized records for users, networks, devices, sessions, consent, pairings, remote sessions, usage metrics, and audit logs.
  - Enforce tenant and user data isolation via PostgreSQL Row-Level Security (RLS).
  - Broadcast state changes (e.g., device online/offline, session request status) via Supabase Realtime.

### 2.4 Android Companion App (`android/`)
- **Technology:** Kotlin, Android SDK, CameraX/ML Kit (QR scanning), WebRTC Android SDK.
- **Responsibilities:**
  - Scan pairing QR codes only when initiated by the user.
  - Present clear consent disclosures and sync acceptance/revocation with the backend.
  - Receive incoming remote-support session requests and require explicit user tap-to-approve.
  - Trigger Android's native `MediaProjection` permission dialog for screen sharing and display a mandatory foreground service notification during active sessions.

### 2.5 Network Infrastructure (External Hardware)
- **Technology:** OpenWrt router firmware + OpenNDS captive portal.
- **Responsibilities:**
  - Expose read-only lease, neighbor, and interface statistics to the authorized backend adapter.
  - Enforce captive portal redirection for unauthenticated/unconsented guest clients when configured.

## 3. Core Data Flows

1. **Authorized Device Discovery:**
   `RouterAdapter` periodically polls the authorized OpenWrt router -> normalizes lease/ARP/traffic data -> updates `devices`, `device_sessions`, and `network_usage` -> frontend receives updates via WebSocket/Supabase Realtime.
2. **QR Pairing Flow:**
   Admin requests pairing token -> backend generates short-lived HMAC-signed payload -> frontend renders QR -> user scans QR in Android app -> user confirms pairing -> backend verifies signature, stores `paired_devices` record, and logs to `security_logs`.
3. **Consent-Gated Remote Support Flow:**
   Admin requests remote support -> backend verifies active pairing + valid consent -> backend sends request to Android via WSS -> Android user explicitly approves + grants OS `MediaProjection` -> WebRTC SDP/ICE exchanged via WSS using ephemeral TURN creds -> screen stream starts with visible Android indicator -> session ends and `remote_sessions` + `security_logs` are finalized.
