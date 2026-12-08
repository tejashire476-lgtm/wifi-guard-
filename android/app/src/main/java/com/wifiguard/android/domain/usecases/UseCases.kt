package com.wifiguard.android.domain.usecases

import com.wifiguard.android.data.repository.DeviceTelemetryRepository
import com.wifiguard.android.data.repository.MobileDeviceRepository
import com.wifiguard.android.data.repository.RepoOutcome
import com.wifiguard.android.domain.models.DeviceTelemetrySnapshot
import com.wifiguard.android.domain.models.MobileDeviceRegistration
import com.wifiguard.android.domain.models.PermissionStateItem
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.ValidationResult

class ValidateEndpointConfigUseCase {
    operator fun invoke(apiBaseUrl: String, supabaseUrl: String): String? {
        val apiCheck = SecurityValidators.validateHttpsUrl(apiBaseUrl)
        if (apiCheck is ValidationResult.Invalid) {
            return "Backend URL: ${apiCheck.reason}"
        }
        val supaCheck = SecurityValidators.validateHttpsUrl(supabaseUrl)
        if (supaCheck is ValidationResult.Invalid) {
            return "Supabase URL: ${supaCheck.reason}"
        }
        return null
    }
}

class CollectDeviceSnapshotUseCase(
    private val telemetryRepository: DeviceTelemetryRepository
) {
    operator fun invoke(): DeviceTelemetrySnapshot = telemetryRepository.collectSnapshot()
}

class RegisterMobileDeviceUseCase(
    private val telemetryRepository: DeviceTelemetryRepository,
    private val mobileDeviceRepository: MobileDeviceRepository
) {
    suspend operator fun invoke(userApproved: Boolean): RepoOutcome<MobileDeviceRegistration> {
        val snapshot = telemetryRepository.collectSnapshot()
        return mobileDeviceRepository.registerDevice(snapshot, userApproved)
    }
}

class SyncMobileDeviceUseCase(
    private val telemetryRepository: DeviceTelemetryRepository,
    private val mobileDeviceRepository: MobileDeviceRepository
) {
    suspend operator fun invoke(trigger: String = "manual"): RepoOutcome<MobileDeviceRegistration> {
        val snapshot = telemetryRepository.collectSnapshot()
        return mobileDeviceRepository.syncDevice(snapshot, trigger)
    }
}

class ManagePermissionsUseCase(
    private val telemetryRepository: DeviceTelemetryRepository
) {
    operator fun invoke(): List<PermissionStateItem> = telemetryRepository.getPermissions()
}
