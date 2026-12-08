package com.wifiguard.android.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.wifiguard.android.domain.models.NetworkConnectivityStatus
import com.wifiguard.android.ui.WiFiGuardUiState
import com.wifiguard.android.ui.components.BadgeTone
import com.wifiguard.android.ui.components.MetricRow
import com.wifiguard.android.ui.components.StatusBadge
import com.wifiguard.android.ui.components.WiFiGuardCard
import com.wifiguard.android.ui.components.formatBytesHuman
import com.wifiguard.android.ui.theme.ElectricBlue
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.TextSecondary

@Composable
fun BatteryMonitoringScreen(
    uiState: WiFiGuardUiState,
    onRefresh: () -> Unit
) {
    val battery = uiState.snapshot?.battery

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
                Text("Battery Telemetry", style = MaterialTheme.typography.titleLarge)
                OutlinedButton(onClick = onRefresh) { Text("Refresh") }
            }

            val pct = battery?.levelPercent
            if (pct != null) {
                LinearProgressIndicator(
                    progress = { pct / 100f },
                    color = NeonGreen,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            MetricRow("Battery Percentage", pct?.let { "$it%" } ?: "Unavailable")
            MetricRow("Charging Status", battery?.chargingStatus?.displayLabel ?: "Unavailable")
            MetricRow("Battery Health", battery?.healthLabel ?: "Unavailable on this device")
            MetricRow("Last Updated", battery?.updatedAtIso ?: "Unavailable")
        }

        WiFiGuardCard {
            Text("Power Efficiency Note", style = MaterialTheme.typography.titleMedium)
            Text(
                "WiFi Guard reads battery telemetry on-demand via official Android BatteryManager APIs and optional WorkManager windows — no continuous background wakelock service is run.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )
        }
    }
}

@Composable
fun StorageMonitoringScreen(
    uiState: WiFiGuardUiState,
    onRefresh: () -> Unit
) {
    val storage = uiState.snapshot?.storage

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
                Text("Internal Storage Monitoring", style = MaterialTheme.typography.titleLarge)
                OutlinedButton(onClick = onRefresh) { Text("Refresh") }
            }

            val fraction = storage?.usagePercent?.let { (it / 100.0).toFloat().coerceIn(0f, 1f) }
            if (fraction != null) {
                LinearProgressIndicator(
                    progress = { fraction },
                    color = ElectricBlue,
                    modifier = Modifier.fillMaxWidth()
                )
            }

            MetricRow("Total Storage", formatBytesHuman(storage?.totalBytes))
            MetricRow("Available Storage", formatBytesHuman(storage?.availableBytes))
            MetricRow("Used Storage", formatBytesHuman(storage?.usedBytes))
            MetricRow(
                "Storage Usage Percentage",
                storage?.usagePercent?.let { "$it%" } ?: "Unavailable"
            )
            MetricRow("Last Updated", storage?.updatedAtIso ?: "Unavailable")
        }

        WiFiGuardCard {
            Text("Application Isolation", style = MaterialTheme.typography.titleMedium)
            Text(
                "Storage capacity is read solely via StatFs volume counters. WiFi Guard never lists, reads, or inspects private directories belonging to other apps.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )
        }
    }
}

@Composable
fun NetworkStatusScreen(
    uiState: WiFiGuardUiState,
    onRefresh: () -> Unit
) {
    val network = uiState.snapshot?.network
    val isConnected = network?.status == NetworkConnectivityStatus.CONNECTED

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
                Text("Network Connectivity", style = MaterialTheme.typography.titleLarge)
                StatusBadge(
                    label = network?.status?.displayLabel ?: "Unknown",
                    tone = if (isConnected) BadgeTone.SUCCESS else BadgeTone.ERROR
                )
            }

            MetricRow("Connection State", network?.status?.displayLabel ?: "Unavailable")
            MetricRow("Connection Type", network?.connectionType?.displayLabel ?: "Unavailable")
            MetricRow(
                "Internet Validated",
                if (network?.internetAvailable == true) "Available" else "Not Available"
            )
            MetricRow("Last Status Update", network?.updatedAtIso ?: "Unavailable")

            OutlinedButton(onClick = onRefresh, modifier = Modifier.fillMaxWidth()) {
                Text("Re-check Connectivity")
            }
        }

        WiFiGuardCard {
            Text("Strict Network Boundaries", style = MaterialTheme.typography.titleMedium)
            Text(
                "Observed using Android ConnectivityManager NetworkCallbacks only. Does not capture packets, access saved Wi-Fi credentials, or perform unauthorized LAN scanning.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )
        }
    }
}
