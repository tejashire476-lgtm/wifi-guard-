# Android Companion App Integration — WiFi Guard

## 1. Purpose & Responsibility

The **WiFi Guard Android Companion App** (Kotlin, Android Studio) runs on supported Android devices to provide:
1. **Explicit QR-Code Pairing:** Links the device to a specific authorized WiFi Guard workspace/user.
2. **Consent Management UI:** Displays clear plain-language disclosures of what monitoring or remote support entails, allowing one-tap revocation at any time.
3. **Consent-Gated Remote Support:** Receives support requests from an authorized operator and starts a **screen-share-only** WebRTC stream only after explicit per-session user approval.

## 2. Planned Module Architecture (`android/`)

- `ui/` — Jetpack Compose (or Material 3) screens: Pairing Scanner, Consent Center, Support Request Modal, Active Session Banner.
- `pairing/` — CameraX + ML Kit QR scanner, HMAC/expiry payload validation, secure key storage using `EncryptedSharedPreferences` / Android Keystore.
- `network/` — Retrofit/OkHttp REST client & OkHttp WebSocket signaling client (TLS-only in production).
- `consent/` — Local consent state cache synchronized with backend `consent_records`.
- `webrtc/` — WebRTC `PeerConnectionFactory`, `ScreenCapturerAndroid` (`MediaProjection`), signaling handler.
- `service/` — Foreground service (`FOREGROUND_SERVICE_MEDIA_PROJECTION`) displaying a persistent, non-dismissible notification whenever screen sharing is active.

## 3. Strict Android Security & Privacy Rules

| Rule | Enforcement Mechanism |
| :--- | :--- |
| **No Permission Bypass** | All runtime permissions (`CAMERA` for QR scan only, `POST_NOTIFICATIONS`) use standard Android `ActivityResultContracts.RequestPermission`. |
| **Explicit Screen Share Consent** | Every remote support session triggers both an in-app approval dialog and Android's mandatory `MediaProjectionManager.createScreenCaptureIntent()` system prompt. |
| **No Auto-Start / Background Surveillance** | `MediaProjection` tokens are ephemeral per session and never persisted or silently reused. |
| **No Automatic Camera or Microphone** | Audio capture (`RECORD_AUDIO`) and camera streaming tracks are disabled by default; camera is opened only during active user-initiated QR scanning. |
| **Visible Active Indicator** | A persistent foreground notification with a prominent **"Stop Sharing"** action button remains visible for the entire remote session. |
| **No Hardcoded Secrets** | The Android APK contains zero backend secrets, database keys, or static TURN passwords. It authenticates using device-scoped pairing credentials and fetches ephemeral TURN credentials per approved session. |

## 4. Environment Prerequisites (Checked in Phase 1)

- **JDK:** OpenJDK 17 (`17.0.20.1`) — **Installed**
- **Android Studio:** Installed at `C:\Program Files\Android\Android Studio\bin\studio64.exe`
- **Android SDK & `adb`:** **Not yet installed** — must be configured via Android Studio SDK Manager on `D:\Android\Sdk` (due to low free space on `C:\`) prior to Phase 6.
