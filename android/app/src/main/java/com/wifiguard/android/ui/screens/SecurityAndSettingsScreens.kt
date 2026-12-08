package com.wifiguard.android.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.wifiguard.android.domain.models.PermissionStateItem
import com.wifiguard.android.ui.WiFiGuardUiState
import com.wifiguard.android.ui.components.BadgeTone
import com.wifiguard.android.ui.components.ErrorBanner
import com.wifiguard.android.ui.components.MetricRow
import com.wifiguard.android.ui.components.StatusBadge
import com.wifiguard.android.ui.components.WiFiGuardCard
import com.wifiguard.android.ui.theme.CharcoalCard
import com.wifiguard.android.ui.theme.DangerRed
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.TextSecondary

@Composable
fun PermissionsScreen(
    uiState: WiFiGuardUiState,
    onRefreshPermissions: () -> Unit
) {
    var rationaleTarget by remember { mutableStateOf<PermissionStateItem?>(null) }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) {
        onRefreshPermissions()
    }

    rationaleTarget?.let { item ->
        AlertDialog(
            onDismissRequest = { rationaleTarget = null },
            containerColor = CharcoalCard,
            title = { Text("Permission Request: ${item.displayName}") },
            text = {
                Text(
                    "${item.purpose}\n\nYou remain in full control and may deny or revoke this in Android System Settings at any time.",
                    style = MaterialTheme.typography.bodyMedium
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val perm = item.manifestPermission
                        rationaleTarget = null
                        permissionLauncher.launch(perm)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = NeonGreen)
                ) {
                    Text("Continue")
                }
            },
            dismissButton = {
                TextButton(onClick = { rationaleTarget = null }) { Text("Cancel") }
            }
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        WiFiGuardCard {
            Text("Transparent Permission Management", style = MaterialTheme.typography.titleLarge)
            Text(
                "WiFi Guard requests only the minimal permissions needed for authenticated communication and user-approved alerts.",
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondary
            )
        }

        uiState.permissions.forEach { perm ->
            WiFiGuardCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(perm.displayName, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    StatusBadge(
                        label = if (perm.isGranted) "Granted" else "Not Granted",
                        tone = if (perm.isGranted) BadgeTone.SUCCESS else BadgeTone.WARNING
                    )
                }
                Text(perm.manifestPermission, style = MaterialTheme.typography.bodySmall, color = TextSecondary)
                Text(perm.purpose, style = MaterialTheme.typography.bodyMedium)

                if (perm.isRuntimePermission && !perm.isGranted) {
                    Button(
                        onClick = { rationaleTarget = perm },
                        colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text("Request Permission")
                    }
                }
            }
        }
    }
}

@Composable
fun AccountSettingsScreen(
    uiState: WiFiGuardUiState,
    onToggleBackgroundSync: (Boolean) -> Unit,
    onSaveEndpoints: (String, String, String) -> Unit,
    onDeregisterDevice: () -> Unit,
    onLogout: () -> Unit,
    onDismissError: () -> Unit
) {
    var apiBaseUrl by remember(uiState.preferences?.apiBaseUrl) {
        mutableStateOf(uiState.preferences?.apiBaseUrl.orEmpty())
    }
    var supabaseUrl by remember(uiState.preferences?.supabaseUrl) {
        mutableStateOf(uiState.preferences?.supabaseUrl.orEmpty())
    }
    var publishableKey by remember(uiState.preferences?.supabasePublishableKey) {
        mutableStateOf(uiState.preferences?.supabasePublishableKey.orEmpty())
    }
    var confirmDeregister by remember { mutableStateOf(false) }

    if (confirmDeregister) {
        AlertDialog(
            onDismissRequest = { confirmDeregister = false },
            containerColor = CharcoalCard,
            title = { Text("Deregister Android Device?") },
            text = {
                Text("This device will stop syncing with WiFi Guard. Registration audit history remains preserved.")
            },
            confirmButton = {
                Button(
                    onClick = {
                        confirmDeregister = false
                        onDeregisterDevice()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = DangerRed)
                ) {
                    Text("Deregister")
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmDeregister = false }) { Text("Cancel") }
            }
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

        WiFiGuardCard {
            Text("Authenticated Profile", style = MaterialTheme.typography.titleLarge)
            MetricRow("Email", uiState.userProfile?.email ?: "Not available")
            MetricRow("Server Role", uiState.userProfile?.role ?: "viewer")
            MetricRow("User ID", uiState.userProfile?.id ?: "—")
        }

        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Controlled Background Sync", style = MaterialTheme.typography.titleMedium)
                    Text(
                        "Periodic WorkManager sync when network is connected & battery is not low.",
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondary
                    )
                }
                Switch(
                    checked = uiState.syncState.backgroundSyncEnabled,
                    onCheckedChange = onToggleBackgroundSync
                )
            }
        }

        WiFiGuardCard {
            Text("HTTPS Endpoint Settings", style = MaterialTheme.typography.titleMedium)
            OutlinedTextField(
                value = apiBaseUrl,
                onValueChange = { apiBaseUrl = it },
                label = { Text("Backend HTTPS URL") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = supabaseUrl,
                onValueChange = { supabaseUrl = it },
                label = { Text("Supabase Project URL") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedTextField(
                value = publishableKey,
                onValueChange = { publishableKey = it },
                label = { Text("Supabase Publishable Key") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            OutlinedButton(
                onClick = { onSaveEndpoints(apiBaseUrl, supabaseUrl, publishableKey) },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Update HTTPS Endpoints")
            }
        }

        if (uiState.registrationHistory.isNotEmpty()) {
            WiFiGuardCard {
                Text("Registration & Sync History", style = MaterialTheme.typography.titleMedium)
                uiState.registrationHistory.take(8).forEach { entry ->
                    MetricRow(
                        label = entry.eventType.uppercase(),
                        value = entry.recordedAt
                    )
                }
            }
        }

        if (uiState.registration?.registrationStatus == "active") {
            OutlinedButton(
                onClick = { confirmDeregister = true },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Deregister This Device", color = DangerRed)
            }
        }

        Spacer(modifier = Modifier.height(4.dp))
        Button(
            onClick = onLogout,
            colors = ButtonDefaults.buttonColors(containerColor = DangerRed),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Sign Out & Clear Encrypted Session")
        }
    }
}
