package com.wifiguard.android.domain.models

enum class AppScreenRoute(val route: String, val label: String) {
    Splash("splash", "Splash"),
    Login("login", "Sign In"),
    Dashboard("dashboard", "Home"),
    DeviceInfo("device_info", "Device"),
    Battery("battery", "Battery"),
    Storage("storage", "Storage"),
    Network("network", "Network"),
    Permissions("permissions", "Permissions"),
    Settings("settings", "Account")
}

data class UserProfile(
    val id: String,
    val email: String?,
    val role: String,
    val permissions: List<String>,
    val tokenExpiresAtEpochSeconds: Long?
)

data class DeviceHardwareInfo(
    val manufacturer: String,
    val model: String,
    val androidVersion: String,
    val sdkVersion: Int,
    val appVersion: String
)

enum class ChargingStatus(val apiValue: String, val displayLabel: String) {
    CHARGING("charging", "Charging"),
    DISCHARGING("discharging", "Discharging"),
    FULL("full", "Full"),
    NOT_CHARGING("not_charging", "Not Charging"),
    UNKNOWN("unknown", "Unavailable");

    companion object {
        fun fromApi(value: String?): ChargingStatus =
            entries.firstOrNull { it.apiValue == value } ?: UNKNOWN
    }
}

data class BatteryInfo(
    val levelPercent: Int?,
    val chargingStatus: ChargingStatus,
    val healthLabel: String?,
    val updatedAtIso: String
)

data class StorageInfo(
    val totalBytes: Long?,
    val availableBytes: Long?,
    val usedBytes: Long?,
    val usagePercent: Double?,
    val updatedAtIso: String
)

enum class NetworkConnectivityStatus(val apiValue: String, val displayLabel: String) {
    CONNECTED("connected", "Connected"),
    DISCONNECTED("disconnected", "Disconnected"),
    UNKNOWN("unknown", "Unavailable");

    companion object {
        fun fromApi(value: String?): NetworkConnectivityStatus =
            entries.firstOrNull { it.apiValue == value } ?: UNKNOWN
    }
}

enum class NetworkConnectionType(val apiValue: String, val displayLabel: String) {
    WIFI("wifi", "Wi-Fi"),
    CELLULAR("cellular", "Mobile Data"),
    ETHERNET("ethernet", "Ethernet"),
    NONE("none", "None"),
    UNKNOWN("unknown", "Unavailable");

    companion object {
        fun fromApi(value: String?): NetworkConnectionType =
            entries.firstOrNull { it.apiValue == value } ?: UNKNOWN
    }
}

data class NetworkConnectivityInfo(
    val status: NetworkConnectivityStatus,
    val connectionType: NetworkConnectionType,
    val internetAvailable: Boolean,
    val updatedAtIso: String
)

data class DeviceTelemetrySnapshot(
    val hardware: DeviceHardwareInfo,
    val battery: BatteryInfo,
    val storage: StorageInfo,
    val network: NetworkConnectivityInfo,
    val capturedAtIso: String
)

data class MobileDeviceRegistration(
    val id: String,
    val userId: String,
    val registrationId: String,
    val manufacturer: String,
    val model: String,
    val androidVersion: String,
    val sdkVersion: Int?,
    val appVersion: String,
    val registrationStatus: String,
    val syncStatus: String,
    val lastSyncAt: String?,
    val registeredAt: String,
    val deregisteredAt: String?
)

data class RegistrationHistoryItem(
    val id: String,
    val registrationId: String,
    val eventType: String,
    val batteryLevel: Int?,
    val chargingStatus: String?,
    val networkStatus: String?,
    val connectionType: String?,
    val syncStatus: String?,
    val recordedAt: String
)

enum class SyncResultStatus(val label: String) {
    IDLE("Not synced yet"),
    SYNCING("Synchronizing..."),
    SUCCESS("Synced"),
    FAILED("Sync Failed")
}

data class SyncState(
    val status: SyncResultStatus,
    val lastSyncAtIso: String?,
    val lastError: String?,
    val backgroundSyncEnabled: Boolean
)

data class PermissionStateItem(
    val manifestPermission: String,
    val displayName: String,
    val purpose: String,
    val isGranted: Boolean,
    val isRuntimePermission: Boolean
)
