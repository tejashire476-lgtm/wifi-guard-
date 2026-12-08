# WiFi Guard – Phase 9: Android Companion Application

## 1. Architecture Overview

The Kotlin Android Companion app under `android/` follows clean **MVVM + Repository + Domain UseCases** layering with Jetpack Compose Material 3:

- `app/src/main/java/com/wifiguard/android/data/`
  - `api/`: `WiFiGuardApiService`, `SupabaseAuthApiService`, `ApiClientFactory` (HTTPS enforcement interceptor, Bearer token injection, credential-redacting HTTP logger).
  - `models/`: Gson/Retrofit DTOs (`ApiDtos.kt`).
  - `local/`: `SecureTokenStore` (AES-256-GCM encrypted token persistence backed by Android Keystore) and `PreferencesDataStore` (DataStore for non-secret settings and sync status only).
  - `repository/`: `AuthRepository`, `MobileDeviceRepository`, `DeviceTelemetryRepository`.
- `app/src/main/java/com/wifiguard/android/domain/`
  - `models/`: `DomainModels.kt`
  - `usecases/`: `UseCases.kt`
- `app/src/main/java/com/wifiguard/android/security/`
  - `AndroidKeystoreCipher.kt`: AES-256-GCM encryption/decryption using keys generated inside `AndroidKeyStore`.
  - `SafeLogger.kt`: Redacts Bearer tokens, JWTs, passwords, and API keys before `android.util.Log`.
  - `SecurityValidators.kt`: Strictly enforces `https://` URLs and validates email & registration ID formats.
- `app/src/main/java/com/wifiguard/android/monitoring/`
  - `DeviceInfoProvider.kt`: Reads `Build.MANUFACTURER`, `Build.MODEL`, `Build.VERSION.RELEASE`, `Build.VERSION.SDK_INT`, and app `PackageInfo.versionName`.
  - `BatteryMonitor.kt`: On-demand `BatteryManager` sticky broadcast inspection (`level`, `chargingStatus`, optional `health`). Does not run continuous foreground/wakelock services.
  - `StorageMonitor.kt`: Official `StatFs` volume checks on `Environment.getDataDirectory()` only. Never touches private app files.
  - `NetworkStatusMonitor.kt`: `ConnectivityManager.NetworkCallback` transport & internet validation status only.
  - `PermissionManager.kt`: Transparent permission rationale & status tracking (`INTERNET`, `ACCESS_NETWORK_STATE`, runtime `POST_NOTIFICATIONS` on Android 13+).
- `app/src/main/java/com/wifiguard/android/workers/`
  - `DeviceSyncWorker.kt`: Controlled `CoroutineWorker` via `WorkManager` requiring `NetworkType.CONNECTED` + `requiresBatteryNotLow = true`, with `BackoffPolicy.EXPONENTIAL`.
- `app/src/main/java/com/wifiguard/android/ui/`
  - `theme/`, `components/`, `navigation/WiFiGuardNavHost.kt`, `WiFiGuardViewModel.kt`, and 9 Material 3 Compose screens (`Splash`, `Login`, `HomeDashboard`, `DeviceInfo`, `BatteryMonitoring`, `StorageMonitoring`, `NetworkStatus`, `Permissions`, `AccountSettings`).

## 2. Backend & Supabase Integration

### Database Migrations (`database/`)
- `database/migrations/011_phase9_mobile_companion.sql`: Creates `public.registered_mobile_devices` and append-only `public.mobile_device_history`.
- `database/policies/012_phase9_mobile_rls.sql`: Enables strict Row Level Security scoping users to their own `user_id = auth.uid()` records and allowing server-side `admin` read access only.

Apply both SQL files in your Supabase SQL Editor (`nmgkxsqbnguxxujsfbaz`).

### Backend REST APIs (`backend/src/routes/apiRouter.ts`)
- `POST /api/mobile/register` — Registers device with explicit `userApproved: true` and duplicate active registration prevention (`409 Conflict`).
- `GET /api/mobile/device` — Returns authenticated user's active registration and device list (cross-user access blocked with `403`).
- `GET /api/mobile/device/status` — Returns latest verified telemetry for owned device.
- `PATCH /api/mobile/device/status` — Updates battery, storage, and network status with ownership verification.
- `POST /api/mobile/device/sync` — Synchronizes telemetry, updates `lastSyncAt`, and logs audit + history entries.
- `DELETE /api/mobile/device/registration` — Deregisters the device while preserving audit history.
- `GET /api/mobile/device/history` — Returns ownership-scoped registration & sync history.

## 3. Permissions & Privacy Guarantees

Declared permissions in `AndroidManifest.xml`:
- `android.permission.INTERNET`
- `android.permission.ACCESS_NETWORK_STATE`
- `android.permission.POST_NOTIFICATIONS` (optional Android 13+ runtime permission requested with explicit rationale)

Explicitly excluded: `READ_PHONE_STATE` (IMEI), `ACCESS_FINE_LOCATION`, `READ_CONTACTS`, `READ_SMS`, `READ_CALL_LOG`, background location, and packet capture.

## 4. Build & Installation Instructions

### Prerequisites
1. **Android Studio** with **Android SDK Platform 34** (`compileSdk = 34`, `targetSdk = 34`, `minSdk = 26`) and Android SDK Build-Tools `34.0.0` installed.
2. **JDK 17** (`JAVA_HOME`).
3. Copy `android/local.properties.example` to `android/local.properties` and set:
   - `sdk.dir=C:\\Users\\<you>\\AppData\\Local\\Android\\Sdk`
   - `WIFI_GUARD_SUPABASE_URL=https://nmgkxsqbnguxxujsfbaz.supabase.co`
   - `WIFI_GUARD_SUPABASE_PUBLISHABLE_KEY=<your_publishable_key>`
   - `WIFI_GUARD_API_BASE_URL=<https_backend_url>`

### Running Unit Tests & Building APK
```powershell
cd android
.\gradlew.bat testDebugUnitTest
.\gradlew.bat assembleDebug
```
The debug APK is generated at:
`android/app/build/outputs/apk/debug/app-debug.apk`

Install onto a connected emulator or USB-debugging Android device:
```powershell
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
