package com.wifiguard.android.ui.navigation

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.BatteryChargingFull
import androidx.compose.material.icons.filled.Devices
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.NetworkCheck
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Storage
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.wifiguard.android.domain.models.AppScreenRoute
import com.wifiguard.android.ui.WiFiGuardViewModel
import com.wifiguard.android.ui.screens.ActiveSupportSessionScreen
import com.wifiguard.android.ui.screens.AccountSettingsScreen
import com.wifiguard.android.ui.screens.BatteryMonitoringScreen
import com.wifiguard.android.ui.screens.DeviceInfoScreen
import com.wifiguard.android.ui.screens.HomeDashboardScreen
import com.wifiguard.android.ui.screens.LoginScreen
import com.wifiguard.android.ui.screens.NetworkStatusScreen
import com.wifiguard.android.ui.screens.PairedDevicesScreen
import com.wifiguard.android.ui.screens.PairingConfirmScreen
import com.wifiguard.android.ui.screens.PermissionsScreen
import com.wifiguard.android.ui.screens.QrScannerScreen
import com.wifiguard.android.ui.screens.SplashScreen
import com.wifiguard.android.ui.screens.StorageMonitoringScreen
import com.wifiguard.android.ui.theme.CharcoalBg
import com.wifiguard.android.ui.theme.CharcoalSurface
import com.wifiguard.android.ui.theme.NeonGreen

private data class BottomTabItem(
    val route: AppScreenRoute,
    val icon: ImageVector,
    val title: String
)

private val CORE_TABS = listOf(
    BottomTabItem(AppScreenRoute.Dashboard, Icons.Default.Home, "Home"),
    BottomTabItem(AppScreenRoute.PairedDevices, Icons.Default.QrCodeScanner, "Pair"),
    BottomTabItem(AppScreenRoute.DeviceInfo, Icons.Default.Devices, "Device"),
    BottomTabItem(AppScreenRoute.Network, Icons.Default.NetworkCheck, "Network"),
    BottomTabItem(AppScreenRoute.Settings, Icons.Default.Settings, "Account")
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WiFiGuardNavHost(viewModel: WiFiGuardViewModel) {
    val navController = rememberNavController()
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route ?: AppScreenRoute.Splash.route

    // Enforce navigation back to Login when session expires or user logs out
    LaunchedEffect(uiState.userProfile, uiState.startupRoute) {
        val inAuthFlow = currentRoute == AppScreenRoute.Splash.route || currentRoute == AppScreenRoute.Login.route
        if (uiState.userProfile == null && !inAuthFlow && uiState.startupRoute == AppScreenRoute.Login) {
            navController.navigate(AppScreenRoute.Login.route) {
                popUpTo(0) { inclusive = true }
            }
        } else if (uiState.userProfile != null && currentRoute == AppScreenRoute.Login.route) {
            navController.navigate(AppScreenRoute.Dashboard.route) {
                popUpTo(0) { inclusive = true }
            }
        }
    }

    LaunchedEffect(uiState.navigationTriggerRoute) {
        val target = uiState.navigationTriggerRoute ?: return@LaunchedEffect
        navController.navigate(target.route)
        viewModel.consumeNavigationTrigger()
    }

    val isAuthenticatedShell =
        currentRoute != AppScreenRoute.Splash.route && currentRoute != AppScreenRoute.Login.route

    val currentScreen = AppScreenRoute.entries.firstOrNull { it.route == currentRoute }
    val showBackButton = currentRoute in setOf(
        AppScreenRoute.Battery.route,
        AppScreenRoute.Storage.route,
        AppScreenRoute.Permissions.route,
        AppScreenRoute.QrScanner.route,
        AppScreenRoute.PairingConfirm.route,
        AppScreenRoute.ActiveSupport.route
    )

    Scaffold(
        containerColor = CharcoalBg,
        topBar = {
            if (isAuthenticatedShell) {
                TopAppBar(
                    title = { Text(currentScreen?.label ?: "WiFi Guard") },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = CharcoalSurface),
                    navigationIcon = {
                        if (showBackButton) {
                            IconButton(onClick = { navController.popBackStack() }) {
                                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                            }
                        }
                    },
                    actions = {
                        IconButton(onClick = { navController.navigate(AppScreenRoute.Battery.route) }) {
                            Icon(Icons.Default.BatteryChargingFull, contentDescription = "Battery", tint = NeonGreen)
                        }
                        IconButton(onClick = { navController.navigate(AppScreenRoute.Storage.route) }) {
                            Icon(Icons.Default.Storage, contentDescription = "Storage", tint = NeonGreen)
                        }
                    }
                )
            }
        },
        bottomBar = {
            if (isAuthenticatedShell) {
                NavigationBar(containerColor = CharcoalSurface) {
                    CORE_TABS.forEach { tab ->
                        val selected = currentRoute == tab.route.route
                        NavigationBarItem(
                            selected = selected,
                            onClick = {
                                navController.navigate(tab.route.route) {
                                    popUpTo(navController.graph.findStartDestination().id) {
                                        saveState = true
                                    }
                                    launchSingleTop = true
                                    restoreState = true
                                }
                            },
                            icon = { Icon(tab.icon, contentDescription = tab.title) },
                            label = { Text(tab.title) }
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = AppScreenRoute.Splash.route,
            modifier = Modifier.padding(innerPadding)
        ) {
            composable(AppScreenRoute.Splash.route) {
                SplashScreen(
                    uiState = uiState,
                    onContinueToDestination = {
                        val dest = if (uiState.userProfile != null) {
                            AppScreenRoute.Dashboard.route
                        } else {
                            AppScreenRoute.Login.route
                        }
                        navController.navigate(dest) {
                            popUpTo(AppScreenRoute.Splash.route) { inclusive = true }
                        }
                    }
                )
            }
            composable(AppScreenRoute.Login.route) {
                LoginScreen(
                    uiState = uiState,
                    onLogin = viewModel::login,
                    onSaveServerConfig = viewModel::saveEndpointSettings,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.Dashboard.route) {
                HomeDashboardScreen(
                    uiState = uiState,
                    onNavigate = { route -> navController.navigate(route.route) },
                    onRequestRegister = viewModel::requestRegistrationApproval,
                    onConfirmRegister = viewModel::confirmAndRegisterDevice,
                    onDismissRegister = viewModel::dismissRegistrationApproval,
                    onSyncNow = viewModel::syncNow,
                    onRefreshLocal = viewModel::refreshLocalTelemetry,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.DeviceInfo.route) {
                DeviceInfoScreen(
                    uiState = uiState,
                    onRefresh = viewModel::refreshLocalTelemetry
                )
            }
            composable(AppScreenRoute.Battery.route) {
                BatteryMonitoringScreen(
                    uiState = uiState,
                    onRefresh = viewModel::refreshLocalTelemetry
                )
            }
            composable(AppScreenRoute.Storage.route) {
                StorageMonitoringScreen(
                    uiState = uiState,
                    onRefresh = viewModel::refreshLocalTelemetry
                )
            }
            composable(AppScreenRoute.Network.route) {
                NetworkStatusScreen(
                    uiState = uiState,
                    onRefresh = viewModel::refreshLocalTelemetry
                )
            }
            composable(AppScreenRoute.Permissions.route) {
                PermissionsScreen(
                    uiState = uiState,
                    onRefreshPermissions = viewModel::refreshPermissions
                )
            }
            composable(AppScreenRoute.QrScanner.route) {
                QrScannerScreen(
                    uiState = uiState,
                    onQrScanned = viewModel::handleQrPayloadScanned,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.PairingConfirm.route) {
                PairingConfirmScreen(
                    uiState = uiState,
                    onApprovePairing = viewModel::approveScannedPairing,
                    onRejectPairing = viewModel::rejectScannedPairing,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.PairedDevices.route) {
                PairedDevicesScreen(
                    uiState = uiState,
                    onNavigate = { route -> navController.navigate(route.route) },
                    onRefresh = viewModel::loadPairingAndSupportData,
                    onRevokePairing = viewModel::revokePairing,
                    onOpenSupportSession = viewModel::openSupportSession,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.ActiveSupport.route) {
                ActiveSupportSessionScreen(
                    uiState = uiState,
                    onApproveWithMediaProjection = viewModel::approveSupportAndStartScreenShare,
                    onRejectSupport = viewModel::rejectSupportSession,
                    onStopAndEndSupport = viewModel::stopAndEndSupportSession,
                    onRevokePairing = viewModel::revokePairing,
                    onDismissError = viewModel::clearError
                )
            }
            composable(AppScreenRoute.Settings.route) {
                AccountSettingsScreen(
                    uiState = uiState,
                    onToggleBackgroundSync = viewModel::setBackgroundSyncEnabled,
                    onSaveEndpoints = viewModel::saveEndpointSettings,
                    onDeregisterDevice = viewModel::deregisterDevice,
                    onLogout = viewModel::logout,
                    onDismissError = viewModel::clearError
                )
            }
        }
    }
}
