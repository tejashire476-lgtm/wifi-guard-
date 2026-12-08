# Project Overview — WiFi Guard

## 1. Mission & Vision

**WiFi Guard** is an authorized **Wi-Fi Device Monitoring & Consent-First Android Remote Support Platform**. It enables network administrators and support operators—with explicit, verifiable user consent—to gain visibility into devices connected to an authorized wireless network, manage onboarding via a captive portal, pair trusted Android devices via signed QR codes, and conduct permission-based remote screen sharing support sessions.

## 2. Core Capabilities (Planned Across 12 Phases)

| Capability | Description | Authorization Model |
| :--- | :--- | :--- |
| **Wi-Fi Device Monitoring** | Discover connected clients, connection timestamps, and active sessions via an authorized router. | Administrator-owned router credentials only. |
| **Local IP & Identity Detection** | Resolve local IPv4/IPv6 addresses, MAC addresses, and hostnames from DHCP leases and ARP/neighbor tables. | Authorized OpenWrt router telemetry only. |
| **Network Analytics** | Aggregate per-network and per-device bandwidth/usage statistics over time. | Scoped to authorized network owner. |
| **Captive Portal Integration** | Present network terms, disclosure notices, and onboarding flows via OpenNDS before granting network access. | Explicit user acknowledgement & consent capture. |
| **User Consent Management** | Versioned consent records persisted in PostgreSQL with timestamps, scope, and revocation support. | Opt-in, revocable at any time by the user. |
| **Cloud Persistence (Supabase)** | Managed PostgreSQL database with Row-Level Security (RLS) and Realtime event broadcasting. | Authenticated JWT & strict RLS policies. |
| **Android Companion App** | Native Kotlin app for QR pairing, consent review, session approval, and support session controls. | Standard Android OS runtime & MediaProjection permissions. |
| **QR-Code Device Pairing** | Time-limited, HMAC-signed pairing payloads linking an Android device to an authorized network workspace. | User scans QR intentionally and confirms pairing. |
| **Remote Screen Sharing** | Real-time WebRTC screen sharing (with optional TURN relay) for live troubleshooting. | Per-session explicit approval & OS screen-capture dialog. |
| **Security & Audit Logging** | Tamper-evident audit logs for logins, consent changes, pairing, router queries, and remote sessions. | Immutable append-only audit trail. |

## 3. Non-Goals & Prohibited Uses

WiFi Guard is strictly engineered for **authorized administration and consented remote support**. It explicitly prohibits and prevents:

- Unauthorized scanning or exploitation of third-party routers or networks.
- Covert surveillance, silent screen capture, or hidden background telemetry.
- Automatic activation of device cameras or microphones.
- Bypassing Android OS permission prompts or accessibility restrictions.
- Harvesting credentials or intercepting encrypted user payloads.

## 4. Target Personas

1. **Network / Support Administrator:** Owns or manages an OpenWrt-compatible router, monitors connected devices on the dashboard, initiates pairing QR codes, and provides remote support when requested.
2. **End User / Supported Device Owner:** Connects to the Wi-Fi network, reviews and accepts/declines terms in the captive portal or companion app, pairs their Android device via QR code, and explicitly approves or terminates any remote screen-sharing session.

## 5. Phase 1 Scope Boundary

Phase 1 delivers **only** the foundational workspace structure, environment assessment, security baseline, and architectural documentation. No production database tables, backend endpoints, frontend UI components, Android code, or router modifications are implemented in Phase 1.
