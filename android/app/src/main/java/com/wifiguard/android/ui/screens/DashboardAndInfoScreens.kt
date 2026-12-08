package com.wifiguard.android.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.BatteryChargingFull
import androidx.compose.material.icons.filled.Devices
import androidx.compose.material.icons.filled.NetworkCheck
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material.icons.filled.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.wifiguard.android.domain.models.AppScreenRoute
import com.wifiguard.android.ui.WiFiGuardUiState
import com.wifiguard.android.ui.components.BadgeTone
import com.wifiguard.android.ui.components.DeviceRegistrationApprovalDialog
import com.wifiguard.android.ui.components.ErrorBanner
import com.wifiguard.android.ui.components.MetricRow
import com.wifiguard.android.ui.components.StatusBadge
import com.wifiguard.android.ui.components.SyncStatusBanner
import com.wifiguard.android.ui.components.WiFiGuardCard
import com.wifiguard.android.ui.components.formatBytesHuman
import com.wifiguard.android.ui.theme.ElectricBlue
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.TextSecondary

@Composable
fun HomeDashboardScreen(
    uiState: WiFiGuardUiState,
    onNavigate: (AppScreenRoute) -> Unit,
    onRequestRegister: () -> Unit,
    onConfirmRegister: () -> Unit,
    onDismissRegister: () -> Unit,
    onSyncNow: () -> Unit,
    onRefreshLocal: () -> Unit,
    onDismissError: () -> Unit
) {
    val snapshot = uiState.snapshot
    val registration = uiState.registration
    val isActiveReg = registration?.registrationStatus == "active"

    if (uiState.showRegistrationApprovalDialog && snapshot != null) {
        DeviceRegistrationApprovalDialog(
            manufacturer = snapshot.hardware.manufacturer,
            model = snapshot.hardware.model,
            androidVersion = snapshot.hardware.androidVersion,
            onConfirm = onConfirmRegister,
            onDismiss = onDismissRegister
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        // Card 1: Device Registration Status
        WiFiGuardCard(accentBorder = if (isActiveReg) NeonGreen else MaterialTheme.colorScheme.outline) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Devices, contentDescription = null, tint = NeonGreen)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Device Registration", style = MaterialTheme.typography.titleMedium)
                }
                StatusBadge(
                    label = if (isActiveReg) "Registered" else "Not Registered",
                    tone = if (isActiveReg) BadgeTone.SUCCESS else BadgeTone.WARNING
                )
            }
            MetricRow(
                "Registration ID",
                registration?.registrationId ?: uiState.preferences?.registrationId ?: "Not assigned"
            )
            MetricRow(
                "Device",
                snapshot?.let { "${it.hardware.manufacturer} ${it.hardware.model}" } ?: "Loading..."
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!isActiveReg) {
                    Button(
                        onClick = onRequestRegister,
                        colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Authorize & Register")
                    }
                } else {
                    Button(
                        onClick = onSyncNow,
                        enabled = !uiState.isSyncing,
                        colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Default.Sync, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(if (uiState.isSyncing) "Syncing..." else "Sync Now")
                    }
                }
                OutlinedButton(onClick = onRefreshLocal) {
                    Text("Refresh")
                }
            }
        }

        // Card 2: Battery Level
        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.BatteryChargingFull, contentDescription = null, tint = ElectricBlue)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Battery Level", style = MaterialTheme.typography.titleMedium)
                }
                TextButton(onClick = { onNavigate(AppScreenRoute.Battery) }) {
                    Text("Details", color = ElectricBlue)
                }
            }
            MetricRow(
                "Charge",
                snapshot?.battery?.levelPercent?.let { "$it%" } ?: "Unavailable"
            )
            MetricRow("Status", snapshot?.battery?.chargingStatus?.displayLabel ?: "Unavailable")
        }

        // Card 3: Storage Usage
        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Storage, contentDescription = null, tint = ElectricBlue)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Storage Usage", style = MaterialTheme.typography.titleMedium)
                }
                TextButton(onClick = { onNavigate(AppScreenRoute.Storage) }) {
                    Text("Details", color = ElectricBlue)
                }
            }
            MetricRow(
                "Used / Total",
                "${formatBytesHuman(snapshot?.storage?.usedBytes)} / ${formatBytesHuman(snapshot?.storage?.totalBytes)}"
            )
            MetricRow(
                "Usage",
                snapshot?.storage?.usagePercent?.let { "$it%" } ?: "Unavailable"
            )
        }

        // Card 4: Network Status
        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.NetworkCheck, contentDescription = null, tint = NeonGreen)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Network Status", style = MaterialTheme.typography.titleMedium)
                }
                TextButton(onClick = { onNavigate(AppScreenRoute.Network) }) {
                    Text("Details", color = ElectricBlue)
                }
            }
            MetricRow("State", snapshot?.network?.status?.displayLabel ?: "Unavailable")
            MetricRow("Connection Type", snapshot?.network?.connectionType?.displayLabel ?: "Unavailable")
            MetricRow(
                "Internet Validated",
                if (snapshot?.network?.internetAvailable == true) "Yes" else "No"
            )
        }

        // Card 5: Last Synchronization
        SyncStatusBanner(syncState = uiState.syncState)

        // Quick Links
        WiFiGuardCard {
            Text("Device & Security Controls", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(
                    onClick = { onNavigate(AppScreenRoute.DeviceInfo) },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Device Info")
                }
                OutlinedButton(
                    onClick = { onNavigate(AppScreenRoute.Permissions) },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Security, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Permissions")
                }
            }
            OutlinedButton(
                onClick = { onNavigate(AppScreenRoute.PairedDevices) },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("QR Pairing & Consent Remote Support")
            }
            Text(
                "Authorized telemetry only. WiFi Guard does not run covert background surveillance.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )
        }
    }
}

@Composable
fun DeviceInfoScreen(
    uiState: WiFiGuardUiState,
    onRefresh: () -> Unit
) {
    val snapshot = uiState.snapshot
    val registration = uiState.registration

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Hardware & OS Information", style = MaterialTheme.typography.titleLarge)
                OutlinedButton(onClick = onRefresh) { Text("Refresh") }
            }
            MetricRow("Manufacturer", snapshot?.hardware?.manufacturer ?: "Unavailable")
            MetricRow("Model", snapshot?.hardware?.model ?: "Unavailable")
            MetricRow("Android Version", snapshot?.hardware?.androidVersion ?: "Unavailable")
            MetricRow("SDK Version", snapshot?.hardware?.sdkVersion?.let { "API $it" } ?: "Unavailable")
            MetricRow("App Version", snapshot?.hardware?.appVersion ?: "Unavailable")
        }

        WiFiGuardCard {
            Text("Live Storage & Power Snapshot", style = MaterialTheme.typography.titleMedium)
            MetricRow("Available Storage", formatBytesHuman(snapshot?.storage?.availableBytes))
            MetricRow("Total Storage", formatBytesHuman(snapshot?.storage?.totalBytes))
            MetricRow(
                "Battery Level",
                snapshot?.battery?.levelPercent?.let { "$it%" } ?: "Unavailable"
            )
            MetricRow("Charging Status", snapshot?.battery?.chargingStatus?.displayLabel ?: "Unavailable")
        }

        WiFiGuardCard {
            Text("Registration Identity", style = MaterialTheme.typography.titleMedium)
            MetricRow(
                "Registration ID",
                registration?.registrationId ?: uiState.preferences?.registrationId ?: "Pending authorization"
            )
            MetricRow("Status", registration?.registrationStatus ?: "Not Registered")
            MetricRow("Registered At", registration?.registeredAt ?: "—")
            Text(
                "Privacy guarantee: IMEI, SIM serial, contacts, messages, and call logs are never read or transmitted.",
                style = MaterialTheme.typography.bodySmall,
                color = NeonGreen
            )
        }
    }
}
