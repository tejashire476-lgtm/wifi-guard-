# Technology Stack — WiFi Guard

## 1. Stack Selection & Rationale

| Layer | Technology | Purpose | Rationale |
| :--- | :--- | :--- | :--- |
| **Frontend** | React + TypeScript | Dashboard UI & state management | Strong component model, static type safety, wide ecosystem. |
| **Frontend Build** | Vite | Dev server & production bundler | Fast HMR, native ESM, clean `VITE_` env prefix isolation. |
| **Styling** | Tailwind CSS | Utility-first responsive UI | Rapid consistent UI construction without CSS bloat. |
| **Backend Runtime** | Node.js (v24.x verified) | API & WebSocket host runtime | Unified TypeScript across web/backend, non-blocking I/O for signaling & polling. |
| **Backend Framework** | Express + TypeScript | REST API, middleware, FAS endpoints | Mature middleware pipeline, predictable routing, easy security hardening. |
| **Database & Auth** | Supabase (PostgreSQL) | Persistent data, Auth, RLS | Managed Postgres with built-in Row-Level Security and JWT auth. |
| **Real-time** | WebSockets + Supabase Realtime | WebRTC signaling & live dashboard state | Low-latency bidirectional signaling (WSS) + reactive DB state sync. |
| **Android App** | Kotlin + Android Studio | Native companion application | First-class Android APIs for `MediaProjection`, foreground services, and security. |
| **Router Integration** | OpenWrt (`ubus` / SSH) | DHCP leases, ARP, traffic stats | Open-source, scriptable router OS with deterministic APIs; avoids proprietary hacks. |
| **Captive Portal** | OpenNDS | Pre-access consent & onboarding | Standard OpenWrt captive portal supporting secure FAS handshakes. |
| **Remote Support** | WebRTC + STUN / TURN | Peer-to-peer encrypted screen sharing | Built-in DTLS/SRTP encryption, NAT traversal via coturn/TURN relay. |

## 2. Verified Phase 1 Environment Baseline

The following versions were verified on the development host during Phase 1:

- **Operating System:** Windows (`Microsoft Windows NT 10.0.26300.0`)
- **Node.js:** `v24.19.0`
- **npm:** `11.17.0`
- **Git:** `2.55.0.windows.3`
- **Python:** `3.14.7`
- **Java JDK:** OpenJDK Temurin `17.0.20.1` (`JAVA_HOME` configured)
- **Android Studio:** Installed at `C:\Program Files\Android\Android Studio\bin\studio64.exe` (Android SDK / `adb` pending first-run setup)

## 3. Environment Constraints & Recommendations

- **Disk Space:** `C:\` currently has `7.21 GB` free while `D:\` has `235.93 GB` free. Android SDK platforms, system images, and Gradle caches should be placed on `D:\` to prevent exhausting `C:\`.
- **Android SDK:** Must be installed via Android Studio SDK Manager (recommended path: `D:\Android\Sdk`) with `ANDROID_HOME` and `platform-tools` (`adb`) configured before Phase 6+ Android development.
