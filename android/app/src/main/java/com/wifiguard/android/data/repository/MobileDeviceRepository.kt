package com.wifiguard.android.data.repository

import com.wifiguard.android.data.api.ApiClientFactory
import com.wifiguard.android.data.api.WiFiGuardApiService
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.models.MobileDeviceDto
import com.wifiguard.android.data.models.MobileHistoryEntryDto
import com.wifiguard.android.data.models.MobileStatusUpdateRequest
import com.wifiguard.android.data.models.MobileSyncRequest
import com.wifiguard.android.data.models.MobileTelemetryDto
import com.wifiguard.android.data.models.RegisterMobileDeviceRequest
import com.wifiguard.android.domain.models.DeviceTelemetrySnapshot
import com.wifiguard.android.domain.models.MobileDeviceRegistration
import com.wifiguard.android.domain.models.NetworkConnectivityStatus
import com.wifiguard.android.domain.models.RegistrationHistoryItem

sealed class RepoOutcome<out T> {
    data class Success<T>(val value: T) : RepoOutcome<T>()
    data class Unauthorized(val message: String) : RepoOutcome<Nothing>()
    data class Forbidden(val message: String) : RepoOutcome<Nothing>()
    data class Conflict(val message: String) : RepoOutcome<Nothing>()
    data class Failure(val message: String, val isTransient: Boolean = true) : RepoOutcome<Nothing>()
}

class MobileDeviceRepository(
    private val tokenStore: SecureTokenStore,
    private val preferencesDataStore: PreferencesDataStore,
    private val enforceHttps: Boolean = true,
    private val customBackendApi: WiFiGuardApiService? = null
) {

    private suspend fun api(): WiFiGuardApiService {
        val prefs = preferencesDataStore.getSnapshot()
        return customBackendApi ?: ApiClientFactory.createWiFiGuardApi(
            baseUrl = prefs.apiBaseUrl,
            tokenStore = tokenStore,
            enforceHttps = enforceHttps
        )
    }

    suspend fun registerDevice(
        snapshot: DeviceTelemetrySnapshot,
        userApproved: Boolean
    ): RepoOutcome<MobileDeviceRegistration> {
        if (!userApproved) {
            return RepoOutcome.Failure(
                "Explicit user approval is required before device registration.",
                isTransient = false
            )
        }

        val registrationId = preferencesDataStore.getOrCreateStableRegistrationId()
        return try {
            val response = api().registerDevice(
                RegisterMobileDeviceRequest(
                    registrationId = registrationId,
                    manufacturer = snapshot.hardware.manufacturer,
                    model = snapshot.hardware.model,
                    androidVersion = snapshot.hardware.androidVersion,
                    sdkVersion = snapshot.hardware.sdkVersion,
                    appVersion = snapshot.hardware.appVersion,
                    userApproved = true,
                    telemetry = MobileTelemetryDto(
                        batteryLevel = snapshot.battery.levelPercent,
                        chargingStatus = snapshot.battery.chargingStatus.apiValue,
                        batteryHealth = snapshot.battery.healthLabel,
                        availableStorage = snapshot.storage.availableBytes,
                        totalStorage = snapshot.storage.totalBytes,
                        networkStatus = snapshot.network.status.apiValue,
                        connectionType = snapshot.network.connectionType.apiValue,
                        internetAvailable = snapshot.network.internetAvailable
                    )
                )
            )
            when (response.code()) {
                401 -> RepoOutcome.Unauthorized("Session expired. Sign in again.")
                403 -> RepoOutcome.Forbidden(parseErr(response, "Access denied for registration."))
                409 -> RepoOutcome.Conflict(parseErr(response, "This device is already registered."))
                else -> {
                    val dto = response.body()?.data?.device
                    if (response.isSuccessful && dto != null) {
                        preferencesDataStore.saveRegistrationState(dto.registrationId, true)
                        dto.lastSyncAt?.let {
                            preferencesDataStore.saveSyncResult("SUCCESS", it, null)
                        }
                        RepoOutcome.Success(dto.toDomain())
                    } else {
                        RepoOutcome.Failure(
                            parseErr(response, "Registration failed (HTTP ${response.code()})."),
                            isTransient = response.code() >= 500
                        )
                    }
                }
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Network error during registration.", isTransient = true)
        }
    }

    suspend fun fetchRegisteredDevice(): RepoOutcome<MobileDeviceRegistration?> {
        val regId = preferencesDataStore.getSnapshot().registrationId
        return try {
            val response = api().getDevice(registrationId = regId)
            when (response.code()) {
                401 -> RepoOutcome.Unauthorized("Session expired. Sign in again.")
                403 -> RepoOutcome.Forbidden(parseErr(response, "Access denied to registered device."))
                404 -> {
                    if (regId != null) {
                        preferencesDataStore.saveRegistrationState(regId, false)
                    }
                    RepoOutcome.Success(null)
                }
                else -> {
                    if (response.isSuccessful && response.body()?.success == true) {
                        val dto = response.body()?.data?.device
                        if (dto != null) {
                            preferencesDataStore.saveRegistrationState(
                                dto.registrationId,
                                dto.registrationStatus == "active"
                            )
                            dto.lastSyncAt?.let {
                                preferencesDataStore.saveSyncResult(dto.syncStatus.uppercase(), it, null)
                            }
                            RepoOutcome.Success(dto.toDomain())
                        } else {
                            RepoOutcome.Success(null)
                        }
                    } else {
                        RepoOutcome.Failure(parseErr(response, "Failed to load registration."))
                    }
                }
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Network error retrieving device registration.")
        }
    }

    suspend fun syncDevice(
        snapshot: DeviceTelemetrySnapshot,
        trigger: String = "manual"
    ): RepoOutcome<MobileDeviceRegistration> {
        val prefs = preferencesDataStore.getSnapshot()
        val regId = prefs.registrationId
        if (regId.isNullOrBlank() || !prefs.registeredActive) {
            return RepoOutcome.Failure(
                "Register this device before synchronizing telemetry.",
                isTransient = false
            )
        }

        if (snapshot.network.status == NetworkConnectivityStatus.DISCONNECTED) {
            preferencesDataStore.saveSyncResult(
                status = "FAILED",
                lastSyncAtIso = prefs.lastSyncAtIso,
                errorMessage = "Device is offline; sync skipped."
            )
            return RepoOutcome.Failure(
                "Device has no active network connection. Sync will retry when connected.",
                isTransient = true
            )
        }

        return try {
            val response = api().syncDevice(
                MobileSyncRequest(
                    registrationId = regId,
                    androidVersion = snapshot.hardware.androidVersion,
                    sdkVersion = snapshot.hardware.sdkVersion,
                    appVersion = snapshot.hardware.appVersion,
                    syncTrigger = trigger,
                    batteryLevel = snapshot.battery.levelPercent,
                    chargingStatus = snapshot.battery.chargingStatus.apiValue,
                    batteryHealth = snapshot.battery.healthLabel,
                    availableStorage = snapshot.storage.availableBytes,
                    totalStorage = snapshot.storage.totalBytes,
                    networkStatus = snapshot.network.status.apiValue,
                    connectionType = snapshot.network.connectionType.apiValue,
                    internetAvailable = snapshot.network.internetAvailable
                )
            )
            when (response.code()) {
                401 -> {
                    preferencesDataStore.saveSyncResult("FAILED", prefs.lastSyncAtIso, "Session expired")
                    RepoOutcome.Unauthorized("Session expired. Sign in again.")
                }
                403 -> {
                    val msg = parseErr(response, "Ownership check failed.")
                    preferencesDataStore.saveSyncResult("FAILED", prefs.lastSyncAtIso, msg)
                    RepoOutcome.Forbidden(msg)
                }
                409 -> {
                    val msg = parseErr(response, "Device is deregistered.")
                    preferencesDataStore.saveRegistrationState(regId, false)
                    preferencesDataStore.saveSyncResult("FAILED", prefs.lastSyncAtIso, msg)
                    RepoOutcome.Conflict(msg)
                }
                else -> {
                    val data = response.body()?.data
                    if (response.isSuccessful && data != null) {
                        preferencesDataStore.saveSyncResult("SUCCESS", data.syncedAt, null)
                        RepoOutcome.Success(data.device.toDomain())
                    } else {
                        val msg = parseErr(response, "Sync failed (HTTP ${response.code()}).")
                        preferencesDataStore.saveSyncResult("FAILED", prefs.lastSyncAtIso, msg)
                        RepoOutcome.Failure(msg, isTransient = response.code() >= 500)
                    }
                }
            }
        } catch (err: Exception) {
            val msg = err.message ?: "Sync failed due to network error."
            preferencesDataStore.saveSyncResult("FAILED", prefs.lastSyncAtIso, msg)
            RepoOutcome.Failure(msg, isTransient = true)
        }
    }

    suspend fun updateStatus(snapshot: DeviceTelemetrySnapshot): RepoOutcome<MobileDeviceRegistration> {
        val prefs = preferencesDataStore.getSnapshot()
        val regId = prefs.registrationId
            ?: return RepoOutcome.Failure("No registration ID present.", isTransient = false)

        return try {
            val response = api().updateDeviceStatus(
                MobileStatusUpdateRequest(
                    registrationId = regId,
                    androidVersion = snapshot.hardware.androidVersion,
                    sdkVersion = snapshot.hardware.sdkVersion,
                    appVersion = snapshot.hardware.appVersion,
                    batteryLevel = snapshot.battery.levelPercent,
                    chargingStatus = snapshot.battery.chargingStatus.apiValue,
                    batteryHealth = snapshot.battery.healthLabel,
                    availableStorage = snapshot.storage.availableBytes,
                    totalStorage = snapshot.storage.totalBytes,
                    networkStatus = snapshot.network.status.apiValue,
                    connectionType = snapshot.network.connectionType.apiValue,
                    internetAvailable = snapshot.network.internetAvailable
                )
            )
            when (response.code()) {
                401 -> RepoOutcome.Unauthorized("Session expired.")
                403 -> RepoOutcome.Forbidden(parseErr(response, "Ownership verification failed."))
                else -> {
                    val dto = response.body()?.data?.device
                    if (response.isSuccessful && dto != null) {
                        RepoOutcome.Success(dto.toDomain())
                    } else {
                        RepoOutcome.Failure(parseErr(response, "Status update failed."))
                    }
                }
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Failed to update device status.")
        }
    }

    suspend fun deregisterDevice(): RepoOutcome<MobileDeviceRegistration> {
        val regId = preferencesDataStore.getSnapshot().registrationId
            ?: return RepoOutcome.Failure("No active device registration found.", isTransient = false)

        return try {
            val response = api().deregisterDevice(registrationId = regId)
            when (response.code()) {
                401 -> RepoOutcome.Unauthorized("Session expired.")
                403 -> RepoOutcome.Forbidden(parseErr(response, "Ownership denied."))
                409 -> {
                    preferencesDataStore.saveRegistrationState(regId, false)
                    RepoOutcome.Conflict(parseErr(response, "Device already deregistered."))
                }
                else -> {
                    val dto = response.body()?.data?.device
                    if (response.isSuccessful && dto != null) {
                        preferencesDataStore.saveRegistrationState(dto.registrationId, false)
                        RepoOutcome.Success(dto.toDomain())
                    } else {
                        RepoOutcome.Failure(parseErr(response, "Failed to deregister device."))
                    }
                }
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Network error during deregistration.")
        }
    }

    suspend fun fetchHistory(): RepoOutcome<List<RegistrationHistoryItem>> {
        val regId = preferencesDataStore.getSnapshot().registrationId
        return try {
            val response = api().getDeviceHistory(registrationId = regId)
            when (response.code()) {
                401 -> RepoOutcome.Unauthorized("Session expired.")
                403 -> RepoOutcome.Forbidden(parseErr(response, "Access denied to device history."))
                else -> {
                    val items = response.body()?.data?.history?.map { it.toDomain() }
                    if (response.isSuccessful && items != null) {
                        RepoOutcome.Success(items)
                    } else {
                        RepoOutcome.Failure(parseErr(response, "Could not fetch registration history."))
                    }
                }
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Network error loading history.")
        }
    }

    private fun parseErr(response: retrofit2.Response<*>, fallback: String): String {
        val raw = runCatching { response.errorBody()?.string() }.getOrNull()
        return ApiClientFactory.parseErrorMessage(raw, fallback)
    }

    private fun MobileDeviceDto.toDomain() = MobileDeviceRegistration(
        id = id,
        userId = userId,
        registrationId = registrationId,
        manufacturer = manufacturer,
        model = model,
        androidVersion = androidVersion,
        sdkVersion = sdkVersion,
        appVersion = appVersion,
        registrationStatus = registrationStatus,
        syncStatus = syncStatus,
        lastSyncAt = lastSyncAt,
        registeredAt = registeredAt,
        deregisteredAt = deregisteredAt
    )

    private fun MobileHistoryEntryDto.toDomain() = RegistrationHistoryItem(
        id = id,
        registrationId = registrationId,
        eventType = eventType,
        batteryLevel = batteryLevel,
        chargingStatus = chargingStatus,
        networkStatus = networkStatus,
        connectionType = connectionType,
        syncStatus = syncStatus,
        recordedAt = recordedAt
    )
}
