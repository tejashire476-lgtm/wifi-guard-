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
