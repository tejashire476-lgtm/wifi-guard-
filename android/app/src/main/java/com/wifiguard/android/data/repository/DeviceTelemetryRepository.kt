package com.wifiguard.android.data.repository

import com.wifiguard.android.domain.models.DeviceTelemetrySnapshot
import com.wifiguard.android.domain.models.NetworkConnectivityInfo
import com.wifiguard.android.domain.models.PermissionStateItem
import com.wifiguard.android.monitoring.BatteryMonitor
import com.wifiguard.android.monitoring.DeviceInfoProvider
import com.wifiguard.android.monitoring.NetworkStatusMonitor
import com.wifiguard.android.monitoring.PermissionManager
import com.wifiguard.android.monitoring.StorageMonitor
import kotlinx.coroutines.flow.StateFlow
import java.time.Instant

class DeviceTelemetryRepository(
    private val deviceInfoProvider: DeviceInfoProvider,
    private val batteryMonitor: BatteryMonitor,
    private val storageMonitor: StorageMonitor,
    private val networkStatusMonitor: NetworkStatusMonitor,
    private val permissionManager: PermissionManager
) {
    val networkStateFlow: StateFlow<NetworkConnectivityInfo>
        get() = networkStatusMonitor.networkState

    fun startNetworkObservation() {
        networkStatusMonitor.startMonitoring()
    }

    fun stopNetworkObservation() {
        networkStatusMonitor.stopMonitoring()
    }

    fun collectSnapshot(): DeviceTelemetrySnapshot {
        val hardware = deviceInfoProvider.getDeviceHardwareInfo()
        val battery = batteryMonitor.readBatteryInfo()
        val storage = storageMonitor.readStorageInfo()
        val network = networkStatusMonitor.refresh()

        return DeviceTelemetrySnapshot(
            hardware = hardware,
            battery = battery,
            storage = storage,
            network = network,
            capturedAtIso = Instant.now().toString()
        )
    }

    fun getPermissions(): List<PermissionStateItem> = permissionManager.getPermissionStates()
}
