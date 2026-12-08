package com.wifiguard.android

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.wifiguard.android.ui.WiFiGuardViewModel
import com.wifiguard.android.ui.navigation.WiFiGuardNavHost
import com.wifiguard.android.ui.theme.WiFiGuardTheme

class MainActivity : ComponentActivity() {
    private val viewModel: WiFiGuardViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            WiFiGuardTheme {
                WiFiGuardNavHost(viewModel = viewModel)
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.refreshLocalTelemetry()
        viewModel.refreshPermissions()
    }
}
