package com.wifiguard.android.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.wifiguard.android.ui.WiFiGuardUiState
import com.wifiguard.android.ui.components.BadgeTone
import com.wifiguard.android.ui.components.ErrorBanner
import com.wifiguard.android.ui.components.StatusBadge
import com.wifiguard.android.ui.components.WiFiGuardCard
import com.wifiguard.android.ui.theme.CharcoalBg
import com.wifiguard.android.ui.theme.ElectricBlue
import com.wifiguard.android.ui.theme.NeonGreen
import com.wifiguard.android.ui.theme.TextSecondary

@Composable
fun SplashScreen(
    uiState: WiFiGuardUiState,
    onContinueToDestination: () -> Unit
) {
    LaunchedEffect(uiState.isLoading, uiState.startupRoute) {
        if (!uiState.isLoading && uiState.startupRoute != com.wifiguard.android.domain.models.AppScreenRoute.Splash) {
            onContinueToDestination()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(CharcoalBg)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            imageVector = Icons.Default.Shield,
            contentDescription = "WiFi Guard",
            tint = NeonGreen,
            modifier = Modifier.size(64.dp)
        )
        Spacer(modifier = Modifier.height(16.dp))
        Text("WiFi Guard", style = MaterialTheme.typography.headlineMedium)
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            "Smart Wi-Fi Monitoring & Authorized Device Companion",
            style = MaterialTheme.typography.bodySmall,
            color = TextSecondary
        )
        Spacer(modifier = Modifier.height(24.dp))
        CircularProgressIndicator(color = NeonGreen)
        Spacer(modifier = Modifier.height(12.dp))
        Text(
            "Validating encrypted session...",
            style = MaterialTheme.typography.bodySmall,
            color = ElectricBlue
        )
    }
}

@Composable
fun LoginScreen(
    uiState: WiFiGuardUiState,
    onLogin: (String, String) -> Unit,
    onSaveServerConfig: (String, String, String) -> Unit,
    onDismissError: () -> Unit
) {
    var email by remember { mutableStateOf(uiState.preferences?.cachedUserEmail.orEmpty()) }
    var password by remember { mutableStateOf("") }
    var showServerConfig by remember { mutableStateOf(false) }

    var apiBaseUrl by remember(uiState.preferences?.apiBaseUrl) {
        mutableStateOf(uiState.preferences?.apiBaseUrl.orEmpty())
    }
    var supabaseUrl by remember(uiState.preferences?.supabaseUrl) {
        mutableStateOf(uiState.preferences?.supabaseUrl.orEmpty())
    }
    var publishableKey by remember(uiState.preferences?.supabasePublishableKey) {
        mutableStateOf(uiState.preferences?.supabasePublishableKey.orEmpty())
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(CharcoalBg)
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Spacer(modifier = Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Icon(Icons.Default.Shield, contentDescription = null, tint = NeonGreen, modifier = Modifier.size(36.dp))
            Column {
                Text("WiFi Guard Companion", style = MaterialTheme.typography.headlineMedium)
                Text(
                    "Authorized Mobile Device Registration & Health",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextSecondary
                )
            }
        }

        if (!uiState.sessionNotice.isNullOrBlank()) {
            Surface(
                color = MaterialTheme.colorScheme.secondaryContainer,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = uiState.sessionNotice,
                    style = MaterialTheme.typography.bodySmall,
                    color = ElectricBlue,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        if (!uiState.errorMessage.isNullOrBlank()) {
            ErrorBanner(message = uiState.errorMessage, onDismiss = onDismissError)
        }

        WiFiGuardCard {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Operator / User Sign In", style = MaterialTheme.typography.titleLarge)
                StatusBadge("HTTPS Only", BadgeTone.SUCCESS)
            }

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email Address") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                modifier = Modifier.fillMaxWidth()
            )

            Button(
                onClick = { onLogin(email, password) },
                enabled = !uiState.isLoading,
                colors = ButtonDefaults.buttonColors(containerColor = NeonGreen),
                modifier = Modifier.fillMaxWidth()
            ) {
                if (uiState.isLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                } else {
                    Icon(Icons.Default.Lock, contentDescription = null)
                    Spacer(modifier = Modifier.size(8.dp))
                    Text("Sign In Securely", fontWeight = FontWeight.SemiBold)
                }
            }
        }

        TextButton(onClick = { showServerConfig = !showServerConfig }) {
            Text(
                if (showServerConfig) "Hide Server & Supabase Config" else "Configure HTTPS Server & Supabase Key",
                color = ElectricBlue
            )
        }

        if (showServerConfig) {
            WiFiGuardCard {
                Text("Connection Configuration (HTTPS Only)", style = MaterialTheme.typography.titleMedium)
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
                    label = { Text("Supabase Publishable Key (Public Only)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedButton(
                    onClick = { onSaveServerConfig(apiBaseUrl, supabaseUrl, publishableKey) },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Save Configuration")
                }
            }
        }
    }
}
