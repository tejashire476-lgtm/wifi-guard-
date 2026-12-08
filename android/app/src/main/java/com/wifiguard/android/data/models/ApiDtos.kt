package com.wifiguard.android.data.models

import com.google.gson.annotations.SerializedName

data class ApiEnvelope<T>(
    @SerializedName("success") val success: Boolean,
    @SerializedName("data") val data: T?,
    @SerializedName("error") val error: ApiErrorPayload?
)

data class ApiErrorPayload(
    @SerializedName("code") val code: String?,
    @SerializedName("message") val message: String?
)

data class HealthResponseData(
    @SerializedName("status") val status: String,
    @SerializedName("service") val service: String,
    @SerializedName("supabaseConfigured") val supabaseConfigured: Boolean
)

// Supabase Auth REST payloads (publishable key only — never secret/service-role key)
data class SupabasePasswordGrantRequest(
    @SerializedName("email") val email: String,
    @SerializedName("password") val password: String
)

data class SupabaseAuthResponse(
    @SerializedName("access_token") val accessToken: String?,
    @SerializedName("refresh_token") val refreshToken: String?,
    @SerializedName("expires_at") val expiresAt: Long?,
    @SerializedName("expires_in") val expiresIn: Long?,
    @SerializedName("token_type") val tokenType: String?
)

data class SupabaseRefreshRequest(
    @SerializedName("refresh_token") val refreshToken: String
)

// WiFi Guard Backend Auth payloads
data class AuthVerifyRequest(
    @SerializedName("accessToken") val accessToken: String? = null,
    @SerializedName("email") val email: String? = null
)

data class AuthUserDto(
    @SerializedName("id") val id: String,
    @SerializedName("email") val email: String?,
    @SerializedName("role") val role: String,
    @SerializedName("permissions") val permissions: List<String>?,
    @SerializedName("tokenExpiresAt") val tokenExpiresAt: Long?,
    @SerializedName("sessionId") val sessionId: String?
)

data class AuthVerifyData(
    @SerializedName("user") val user: AuthUserDto
)

// Phase 9 Mobile Companion Payloads
data class MobileTelemetryDto(
    @SerializedName("batteryLevel") val batteryLevel: Int?,
    @SerializedName("chargingStatus") val chargingStatus: String?,
    @SerializedName("batteryHealth") val batteryHealth: String?,
    @SerializedName("availableStorage") val availableStorage: Long?,
    @SerializedName("totalStorage") val totalStorage: Long?,
    @SerializedName("networkStatus") val networkStatus: String?,
    @SerializedName("connectionType") val connectionType: String?,
    @SerializedName("internetAvailable") val internetAvailable: Boolean?
)

data class RegisterMobileDeviceRequest(
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("manufacturer") val manufacturer: String,
    @SerializedName("model") val model: String,
    @SerializedName("androidVersion") val androidVersion: String,
    @SerializedName("sdkVersion") val sdkVersion: Int,
    @SerializedName("appVersion") val appVersion: String,
    @SerializedName("userApproved") val userApproved: Boolean,
    @SerializedName("telemetry") val telemetry: MobileTelemetryDto?
)

data class MobileStatusUpdateRequest(
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("androidVersion") val androidVersion: String? = null,
    @SerializedName("sdkVersion") val sdkVersion: Int? = null,
    @SerializedName("appVersion") val appVersion: String? = null,
    @SerializedName("batteryLevel") val batteryLevel: Int? = null,
    @SerializedName("chargingStatus") val chargingStatus: String? = null,
    @SerializedName("batteryHealth") val batteryHealth: String? = null,
    @SerializedName("availableStorage") val availableStorage: Long? = null,
    @SerializedName("totalStorage") val totalStorage: Long? = null,
    @SerializedName("networkStatus") val networkStatus: String? = null,
    @SerializedName("connectionType") val connectionType: String? = null,
    @SerializedName("internetAvailable") val internetAvailable: Boolean? = null
)

data class MobileSyncRequest(
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("androidVersion") val androidVersion: String? = null,
    @SerializedName("sdkVersion") val sdkVersion: Int? = null,
    @SerializedName("appVersion") val appVersion: String? = null,
    @SerializedName("syncTrigger") val syncTrigger: String = "manual",
    @SerializedName("batteryLevel") val batteryLevel: Int? = null,
    @SerializedName("chargingStatus") val chargingStatus: String? = null,
    @SerializedName("batteryHealth") val batteryHealth: String? = null,
    @SerializedName("availableStorage") val availableStorage: Long? = null,
    @SerializedName("totalStorage") val totalStorage: Long? = null,
    @SerializedName("networkStatus") val networkStatus: String? = null,
    @SerializedName("connectionType") val connectionType: String? = null,
    @SerializedName("internetAvailable") val internetAvailable: Boolean? = null
)

data class MobileDeviceDto(
    @SerializedName("id") val id: String,
    @SerializedName("userId") val userId: String,
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("manufacturer") val manufacturer: String,
    @SerializedName("model") val model: String,
    @SerializedName("androidVersion") val androidVersion: String,
    @SerializedName("sdkVersion") val sdkVersion: Int?,
    @SerializedName("appVersion") val appVersion: String,
    @SerializedName("registrationStatus") val registrationStatus: String,
    @SerializedName("batteryLevel") val batteryLevel: Int?,
    @SerializedName("chargingStatus") val chargingStatus: String?,
    @SerializedName("batteryHealth") val batteryHealth: String?,
    @SerializedName("availableStorage") val availableStorage: Long?,
    @SerializedName("totalStorage") val totalStorage: Long?,
    @SerializedName("usedStorage") val usedStorage: Long?,
    @SerializedName("storageUsagePercent") val storageUsagePercent: Double?,
    @SerializedName("networkStatus") val networkStatus: String?,
    @SerializedName("connectionType") val connectionType: String?,
    @SerializedName("internetAvailable") val internetAvailable: Boolean?,
    @SerializedName("syncStatus") val syncStatus: String,
    @SerializedName("lastSyncAt") val lastSyncAt: String?,
    @SerializedName("registeredAt") val registeredAt: String,
    @SerializedName("deregisteredAt") val deregisteredAt: String?
)

data class MobileDeviceSingleData(
    @SerializedName("device") val device: MobileDeviceDto
)

data class MobileDeviceOverviewData(
    @SerializedName("device") val device: MobileDeviceDto?,
    @SerializedName("devices") val devices: List<MobileDeviceDto>
)

data class MobileSyncResponseData(
    @SerializedName("device") val device: MobileDeviceDto,
    @SerializedName("syncedAt") val syncedAt: String,
    @SerializedName("syncStatus") val syncStatus: String
)

data class MobileHistoryEntryDto(
    @SerializedName("id") val id: String,
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("eventType") val eventType: String,
    @SerializedName("batteryLevel") val batteryLevel: Int?,
    @SerializedName("chargingStatus") val chargingStatus: String?,
    @SerializedName("networkStatus") val networkStatus: String?,
    @SerializedName("connectionType") val connectionType: String?,
    @SerializedName("syncStatus") val syncStatus: String?,
    @SerializedName("recordedAt") val recordedAt: String
)

data class MobileHistoryData(
    @SerializedName("history") val history: List<MobileHistoryEntryDto>,
    @SerializedName("total") val total: Int
)

// Phase 10 Pairing & Remote Support DTOs
data class PairingSessionDto(
    @SerializedName("id") val id: String,
    @SerializedName("userId") val userId: String,
    @SerializedName("requestedByEmail") val requestedByEmail: String?,
    @SerializedName("targetRegistrationId") val targetRegistrationId: String?,
    @SerializedName("pairedDeviceId") val pairedDeviceId: String?,
    @SerializedName("status") val status: String,
    @SerializedName("deviceLabel") val deviceLabel: String?,
    @SerializedName("expiresAt") val expiresAt: String,
    @SerializedName("approvedAt") val approvedAt: String?,
    @SerializedName("rejectedAt") val rejectedAt: String?,
    @SerializedName("revokedAt") val revokedAt: String?
)

data class PairedDeviceDto(
    @SerializedName("id") val id: String,
    @SerializedName("ownerUserId") val ownerUserId: String,
    @SerializedName("pairingSessionId") val pairingSessionId: String,
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("deviceLabel") val deviceLabel: String,
    @SerializedName("manufacturer") val manufacturer: String,
    @SerializedName("model") val model: String,
    @SerializedName("androidVersion") val androidVersion: String?,
    @SerializedName("pairingStatus") val pairingStatus: String,
    @SerializedName("pairedAt") val pairedAt: String,
    @SerializedName("revokedAt") val revokedAt: String?
)

data class PairingSingleSessionData(
    @SerializedName("session") val session: PairingSessionDto
)

data class PairingOverviewData(
    @SerializedName("sessions") val sessions: List<PairingSessionDto>,
    @SerializedName("pairedDevices") val pairedDevices: List<PairedDeviceDto>
)

data class PairingApproveRequest(
    @SerializedName("pairingToken") val pairingToken: String,
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("deviceLabel") val deviceLabel: String? = null,
    @SerializedName("userApproved") val userApproved: Boolean = true
)

data class PairingRejectRequest(
    @SerializedName("pairingToken") val pairingToken: String,
    @SerializedName("reason") val reason: String? = null
)

data class PairingActionResultData(
    @SerializedName("session") val session: PairingSessionDto,
    @SerializedName("pairedDevice") val pairedDevice: PairedDeviceDto?
)

data class IceServerDto(
    @SerializedName("urls") val urls: List<String>,
    @SerializedName("username") val username: String?,
    @SerializedName("credential") val credential: String?
)

data class RemoteSupportSessionDto(
    @SerializedName("id") val id: String,
    @SerializedName("userId") val userId: String,
    @SerializedName("pairingSessionId") val pairingSessionId: String,
    @SerializedName("pairedDeviceId") val pairedDeviceId: String,
    @SerializedName("registrationId") val registrationId: String,
    @SerializedName("deviceLabel") val deviceLabel: String,
    @SerializedName("status") val status: String,
    @SerializedName("credentialExpiresAt") val credentialExpiresAt: String,
    @SerializedName("screenShareOnly") val screenShareOnly: Boolean,
    @SerializedName("mediaProjectionGranted") val mediaProjectionGranted: Boolean,
    @SerializedName("requestedAt") val requestedAt: String,
    @SerializedName("approvedAt") val approvedAt: String?,
    @SerializedName("startedAt") val startedAt: String?,
    @SerializedName("endedAt") val endedAt: String?,
    @SerializedName("endReason") val endReason: String?
)

data class RemoteSupportListData(
    @SerializedName("sessions") val sessions: List<RemoteSupportSessionDto>
)

data class RemoteSupportApproveRequest(
    @SerializedName("userApproved") val userApproved: Boolean,
    @SerializedName("mediaProjectionGranted") val mediaProjectionGranted: Boolean = false,
    @SerializedName("registrationId") val registrationId: String? = null
)

data class RemoteSupportReasonRequest(
    @SerializedName("reason") val reason: String? = null
)

data class RemoteSupportActionData(
    @SerializedName("session") val session: RemoteSupportSessionDto,
    @SerializedName("sessionCredential") val sessionCredential: String? = null,
    @SerializedName("iceServers") val iceServers: List<IceServerDto>? = null,
    @SerializedName("turnConfigured") val turnConfigured: Boolean? = null
)
