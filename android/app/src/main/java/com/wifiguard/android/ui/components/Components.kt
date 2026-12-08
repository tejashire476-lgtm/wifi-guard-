package com.wifiguard.android.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.wifiguard.android.domain.models.SyncResultStatus
import com.wifiguard.android.domain.models.SyncState
import com.wifiguard.android.ui.theme.CharcoalBorder
import com.wifiguard.android.ui.theme.CharcoalCard
import com.wifiguard.android.ui.theme.DangerRed
import com.wifiguard.android.ui.theme.ElectricBlue
import com.wifiguard.android.ui.theme.ElectricBlueDim
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.NeonGreenDim
import com.wifiguard.android.ui.theme.TextSecondary
import com.wifiguard.android.ui.theme.WarningAmber
import java.util.Locale

@Composable
fun WiFiGuardCard(
    modifier: Modifier = Modifier,
    accentBorder: Color = CharcoalBorder,
    content: @Composable ColumnScope.() -> Unit
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = CharcoalCard),
        border = BorderStroke(1.dp, accentBorder)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            content = content
        )
    }
}

@Composable
fun StatusBadge(
    label: String,
    tone: BadgeTone = BadgeTone.INFO
) {
    val (bg, fg) = when (tone) {
        BadgeTone.SUCCESS -> NeonGreenDim to NeonGreen
        BadgeTone.INFO -> ElectricBlueDim to ElectricBlue
        BadgeTone.WARNING -> Color(0xFF3F2E07) to WarningAmber
        BadgeTone.ERROR -> Color(0xFF3F1313) to DangerRed
        BadgeTone.NEUTRAL -> Color(0xFF1E293B) to TextSecondary
    }
    Surface(
        shape = RoundedCornerShape(999.dp),
        color = bg
    ) {
        Text(
            text = label,
            color = fg,
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
        )
    }
}

enum class BadgeTone { SUCCESS, INFO, WARNING, ERROR, NEUTRAL }

@Composable
fun MetricRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = TextSecondary
        )
        Spacer(modifier = Modifier.width(12.dp))
        Text(
            text = value,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium
        )
    }
}

@Composable
fun ErrorBanner(
    message: String,
    onDismiss: () -> Unit
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFF3B1219),
        border = BorderStroke(1.dp, DangerRed)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(Icons.Default.Warning, contentDescription = null, tint = DangerRed)
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = Color(0xFFFECACA),
                modifier = Modifier.weight(1f)
            )
            IconButton(onClick = onDismiss) {
                Icon(Icons.Default.Close, contentDescription = "Dismiss error", tint = Color(0xFFFECACA))
            }
        }
    }
}

@Composable
fun SyncStatusBanner(syncState: SyncState) {
    val tone = when (syncState.status) {
        SyncResultStatus.SUCCESS -> BadgeTone.SUCCESS
        SyncResultStatus.SYNCING -> BadgeTone.INFO
        SyncResultStatus.FAILED -> BadgeTone.ERROR
        SyncResultStatus.IDLE -> BadgeTone.NEUTRAL
    }
    WiFiGuardCard {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Synchronization Status", style = MaterialTheme.typography.titleMedium)
            StatusBadge(label = syncState.status.label, tone = tone)
        }
        MetricRow("Last Sync", syncState.lastSyncAtIso ?: "Never synchronized")
        MetricRow("Background Sync", if (syncState.backgroundSyncEnabled) "Enabled (WorkManager)" else "Manual Only")
        if (!syncState.lastError.isNullOrBlank()) {
            Text(
                text = syncState.lastError,
                style = MaterialTheme.typography.bodySmall,
                color = DangerRed
            )
        }
    }
}

@Composable
fun DeviceRegistrationApprovalDialog(
    manufacturer: String,
    model: String,
    androidVersion: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = CharcoalCard,
        title = { Text("Authorize Device Registration") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Registering this Android device with WiFi Guard sends only the following explicitly approved metadata:",
                    style = MaterialTheme.typography.bodyMedium
                )
                Spacer(modifier = Modifier.height(4.dp))
                MetricRow("Manufacturer / Model", "$manufacturer $model")
                MetricRow("Android Version", androidVersion)
                MetricRow("Telemetry Shared", "Battery, Storage & Network type")
                Text(
                    "IMEI, contacts, call logs, SMS, saved Wi-Fi passwords, and private app files are never collected.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NeonGreen
                )
            }
        },
        confirmButton = {
            Button(
                onClick = onConfirm,
                colors = ButtonDefaults.buttonColors(containerColor = NeonGreen)
            ) {
                Text("Approve & Register")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancel")
            }
        }
    )
}

fun formatBytesHuman(bytes: Long?): String {
    if (bytes == null || bytes < 0L) return "Unavailable"
    val kb = 1024.0
    val mb = kb * 1024.0
    val gb = mb * 1024.0
    return when {
        bytes >= gb -> String.format(Locale.US, "%.2f GB", bytes / gb)
        bytes >= mb -> String.format(Locale.US, "%.1f MB", bytes / mb)
        bytes >= kb -> String.format(Locale.US, "%.0f KB", bytes / kb)
        else -> "$bytes B"
    }
}
