package com.wifiguard.android.monitoring

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.wifiguard.android.BuildConfig
import com.wifiguard.android.domain.models.DeviceHardwareInfo

/**
 * Reads genuine device hardware and OS identifiers via official Android Build and PackageManager APIs.
 * Explicitly excludes IMEI, hardware serial numbers, contacts, call logs, or personal identifiers.
 */
class DeviceInfoProvider(private val context: Context) {

    fun getDeviceHardwareInfo(): DeviceHardwareInfo {
        val manufacturer = Build.MANUFACTURER?.takeIf { it.isNotBlank() } ?: "Unavailable"
        val model = Build.MODEL?.takeIf { it.isNotBlank() } ?: "Unavailable"
        val androidVersion = Build.VERSION.RELEASE?.takeIf { it.isNotBlank() } ?: "Unavailable"
        val sdkVersion = Build.VERSION.SDK_INT
        val appVersion = resolveAppVersion()

        return DeviceHardwareInfo(
            manufacturer = manufacturer,
            model = model,
            androidVersion = androidVersion,
            sdkVersion = sdkVersion,
            appVersion = appVersion
        )
    }

    private fun resolveAppVersion(): String {
        return try {
            val pm = context.packageManager
            val packageInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(context.packageName, 0)
            }
            packageInfo.versionName ?: BuildConfig.VERSION_NAME
        } catch (_: Exception) {
            BuildConfig.VERSION_NAME
        }
    }
}
