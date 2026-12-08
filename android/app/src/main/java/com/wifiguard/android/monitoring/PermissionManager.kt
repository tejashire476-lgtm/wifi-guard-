package com.wifiguard.android.monitoring

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.wifiguard.android.domain.models.PermissionStateItem

/**
 * Audits only the minimal permissions declared by WiFi Guard so users see clear purpose & status.
 */
class PermissionManager(private val context: Context) {

    fun getPermissionStates(): List<PermissionStateItem> {
        val internetGranted = isGranted(Manifest.permission.INTERNET)
        val networkStateGranted = isGranted(Manifest.permission.ACCESS_NETWORK_STATE)

        val items = mutableListOf(
            PermissionStateItem(
                manifestPermission = Manifest.permission.INTERNET,
                displayName = "Encrypted HTTPS Network Access",
                purpose = "Required to authenticate via Supabase and synchronize approved device status over HTTPS.",
                isGranted = internetGranted,
                isRuntimePermission = false
            ),
            PermissionStateItem(
                manifestPermission = Manifest.permission.ACCESS_NETWORK_STATE,
                displayName = "Network Connectivity Status",
                purpose = "Reads Wi-Fi vs. Cellular transport and internet validation state without capturing traffic or passwords.",
                isGranted = networkStateGranted,
                isRuntimePermission = false
            ),
            PermissionStateItem(
                manifestPermission = Manifest.permission.CAMERA,
                displayName = "QR Pairing Scanner Camera",
                purpose = "Used strictly on demand inside the QR Pairing Scanner screen to read single-use pairing QR codes. Never activated in background.",
                isGranted = isGranted(Manifest.permission.CAMERA),
                isRuntimePermission = true
            )
        )

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            items += PermissionStateItem(
                manifestPermission = Manifest.permission.POST_NOTIFICATIONS,
                displayName = "Sync & Security Notifications",
                purpose = "Optional permission to alert you when background synchronization or session updates occur.",
                isGranted = isGranted(Manifest.permission.POST_NOTIFICATIONS),
                isRuntimePermission = true
            )
        }

        return items
    }

    private fun isGranted(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(context, permission) ==
            PackageManager.PERMISSION_GRANTED
    }
}
