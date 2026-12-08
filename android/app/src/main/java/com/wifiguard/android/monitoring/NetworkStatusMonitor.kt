package com.wifiguard.android.monitoring

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import com.wifiguard.android.domain.models.NetworkConnectionType
import com.wifiguard.android.domain.models.NetworkConnectivityInfo
import com.wifiguard.android.domain.models.NetworkConnectivityStatus
import com.wifiguard.android.security.SafeLogger
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Instant

/**
 * Observes network state via ConnectivityManager and NetworkCallback.
 * Strictly reads transport type and internet capability only; never inspects traffic or saved Wi-Fi passwords.
 */
class NetworkStatusMonitor(context: Context) {
    private val connectivityManager =
        context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

    private val _networkState = MutableStateFlow(readCurrentStatus())
    val networkState: StateFlow<NetworkConnectivityInfo> = _networkState.asStateFlow()

    private var callbackRegistered = false

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            refresh()
        }

        override fun onLost(network: Network) {
            refresh()
        }

        override fun onCapabilitiesChanged(
            network: Network,
            networkCapabilities: NetworkCapabilities
        ) {
            refresh()
        }
    }

    fun startMonitoring() {
        if (callbackRegistered) return
        try {
            connectivityManager.registerDefaultNetworkCallback(networkCallback)
            callbackRegistered = true
            refresh()
        } catch (err: Exception) {
            SafeLogger.warn("NetworkStatusMonitor", "Unable to register network callback", err)
        }
    }

    fun stopMonitoring() {
        if (!callbackRegistered) return
        try {
            connectivityManager.unregisterNetworkCallback(networkCallback)
        } catch (err: Exception) {
            SafeLogger.warn("NetworkStatusMonitor", "Error unregistering network callback", err)
        } finally {
            callbackRegistered = false
        }
    }

    fun refresh(): NetworkConnectivityInfo {
        val current = readCurrentStatus()
        _networkState.value = current
        return current
    }

    fun readCurrentStatus(): NetworkConnectivityInfo {
        val now = Instant.now().toString()
        val activeNetwork = connectivityManager.activeNetwork
            ?: return NetworkConnectivityInfo(
                status = NetworkConnectivityStatus.DISCONNECTED,
                connectionType = NetworkConnectionType.NONE,
                internetAvailable = false,
                updatedAtIso = now
            )

        val caps = connectivityManager.getNetworkCapabilities(activeNetwork)
            ?: return NetworkConnectivityInfo(
                status = NetworkConnectivityStatus.DISCONNECTED,
                connectionType = NetworkConnectionType.NONE,
                internetAvailable = false,
                updatedAtIso = now
            )

        val hasInternet =
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
                caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)

        val type = when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> NetworkConnectionType.WIFI
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> NetworkConnectionType.CELLULAR
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> NetworkConnectionType.ETHERNET
            else -> NetworkConnectionType.UNKNOWN
        }

        val status = if (type != NetworkConnectionType.NONE) {
            NetworkConnectivityStatus.CONNECTED
        } else {
            NetworkConnectivityStatus.DISCONNECTED
        }

        return NetworkConnectivityInfo(
            status = status,
            connectionType = type,
            internetAvailable = hasInternet,
            updatedAtIso = now
        )
    }
}
