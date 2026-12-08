package com.wifiguard.android.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.wifiguard.android.data.local.AppPreferencesState
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.repository.AuthRepository
import com.wifiguard.android.data.repository.AuthResult
import com.wifiguard.android.data.repository.DeviceTelemetryRepository
import com.wifiguard.android.data.repository.MobileDeviceRepository
import com.wifiguard.android.data.repository.RepoOutcome
import com.wifiguard.android.domain.models.AppScreenRoute
import com.wifiguard.android.domain.models.DeviceTelemetrySnapshot
import com.wifiguard.android.domain.models.MobileDeviceRegistration
import com.wifiguard.android.domain.models.PermissionStateItem
import com.wifiguard.android.domain.models.RegistrationHistoryItem
import com.wifiguard.android.domain.models.SyncResultStatus
import com.wifiguard.android.domain.models.SyncState
import com.wifiguard.android.domain.models.UserProfile
import com.wifiguard.android.domain.usecases.CollectDeviceSnapshotUseCase
import com.wifiguard.android.domain.usecases.ManagePermissionsUseCase
import com.wifiguard.android.domain.usecases.RegisterMobileDeviceUseCase
import com.wifiguard.android.domain.usecases.SyncMobileDeviceUseCase
import com.wifiguard.android.domain.usecases.ValidateEndpointConfigUseCase
import com.wifiguard.android.monitoring.BatteryMonitor
import com.wifiguard.android.monitoring.DeviceInfoProvider
import com.wifiguard.android.monitoring.NetworkStatusMonitor
import com.wifiguard.android.monitoring.PermissionManager
import com.wifiguard.android.monitoring.StorageMonitor
import com.wifiguard.android.security.AndroidKeystoreCipher
import com.wifiguard.android.workers.DeviceSyncWorker
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class WiFiGuardUiState(
    val startupRoute: AppScreenRoute = AppScreenRoute.Splash,
    val isLoading: Boolean = false,
    val isSyncing: Boolean = false,
    val errorMessage: String? = null,
    val sessionNotice: String? = null,
    val userProfile: UserProfile? = null,
    val preferences: AppPreferencesState? = null,
    val snapshot: DeviceTelemetrySnapshot? = null,
    val registration: MobileDeviceRegistration? = null,
    val registrationHistory: List<RegistrationHistoryItem> = emptyList(),
    val permissions: List<PermissionStateItem> = emptyList(),
    val syncState: SyncState = SyncState(
        status = SyncResultStatus.IDLE,
        lastSyncAtIso = null,
        lastError = null,
        backgroundSyncEnabled = false
    ),
    val showRegistrationApprovalDialog: Boolean = false
)

class WiFiGuardViewModel(application: Application) : AndroidViewModel(application) {

    private val preferencesDataStore = PreferencesDataStore(application)
    private val tokenStore = SecureTokenStore(application, AndroidKeystoreCipher())
    private val authRepository = AuthRepository(tokenStore, preferencesDataStore)
    private val telemetryRepository = DeviceTelemetryRepository(
        deviceInfoProvider = DeviceInfoProvider(application),
        batteryMonitor = BatteryMonitor(application),
        storageMonitor = StorageMonitor(),
        networkStatusMonitor = NetworkStatusMonitor(application),
        permissionManager = PermissionManager(application)
    )
    private val mobileRepository = MobileDeviceRepository(tokenStore, preferencesDataStore)

    private val validateEndpointsUseCase = ValidateEndpointConfigUseCase()
    private val collectSnapshotUseCase = CollectDeviceSnapshotUseCase(telemetryRepository)
    private val registerDeviceUseCase = RegisterMobileDeviceUseCase(telemetryRepository, mobileRepository)
    private val syncDeviceUseCase = SyncMobileDeviceUseCase(telemetryRepository, mobileRepository)
    private val managePermissionsUseCase = ManagePermissionsUseCase(telemetryRepository)

    private val _uiState = MutableStateFlow(WiFiGuardUiState())
    val uiState: StateFlow<WiFiGuardUiState> = _uiState.asStateFlow()

    init {
        observePreferences()
        observeNetworkChanges()
        refreshLocalTelemetry()
        validateStartupSession()
    }

    override fun onCleared() {
        telemetryRepository.stopNetworkObservation()
        super.onCleared()
    }

    private fun observePreferences() {
        viewModelScope.launch {
            preferencesDataStore.stateFlow.collect { prefs ->
                val syncStatus = when (prefs.lastSyncStatus) {
                    "SUCCESS" -> SyncResultStatus.SUCCESS
                    "FAILED" -> SyncResultStatus.FAILED
                    else -> SyncResultStatus.IDLE
                }
                _uiState.update { state ->
                    state.copy(
                        preferences = prefs,
                        syncState = SyncState(
                            status = if (state.isSyncing) SyncResultStatus.SYNCING else syncStatus,
                            lastSyncAtIso = prefs.lastSyncAtIso,
                            lastError = prefs.lastSyncError,
                            backgroundSyncEnabled = prefs.backgroundSyncEnabled
                        )
                    )
                }
            }
        }
    }

    private fun observeNetworkChanges() {
        telemetryRepository.startNetworkObservation()
        viewModelScope.launch {
            telemetryRepository.networkStateFlow.collect { networkInfo ->
                _uiState.update { state ->
                    val current = state.snapshot ?: return@update state
                    state.copy(snapshot = current.copy(network = networkInfo))
                }
            }
        }
    }

    fun refreshLocalTelemetry() {
        val snapshot = collectSnapshotUseCase()
        val permissions = managePermissionsUseCase()
        _uiState.update {
            it.copy(snapshot = snapshot, permissions = permissions)
        }
    }

    fun refreshPermissions() {
        _uiState.update { it.copy(permissions = managePermissionsUseCase()) }
    }

    fun validateStartupSession() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val result = authRepository.validateSession()) {
                is AuthResult.Authenticated -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userProfile = result.user,
                            startupRoute = AppScreenRoute.Dashboard,
                            sessionNotice = null
                        )
                    }
                    loadRegistrationAndHistory()
                }
                is AuthResult.SessionExpired -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userProfile = null,
                            startupRoute = AppScreenRoute.Login,
                            sessionNotice = result.message
                        )
                    }
                }
                is AuthResult.Unauthenticated -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userProfile = null,
                            startupRoute = AppScreenRoute.Login
                        )
                    }
                }
                is AuthResult.Error -> {
                    // Offline or unreachable backend: do not silently trust stale token if expired
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            startupRoute = AppScreenRoute.Login,
                            errorMessage = result.message
                        )
                    }
                }
            }
        }
    }

    fun login(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null, sessionNotice = null) }
            when (val result = authRepository.login(email, password)) {
                is AuthResult.Authenticated -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            userProfile = result.user,
                            startupRoute = AppScreenRoute.Dashboard
                        )
                    }
                    loadRegistrationAndHistory()
                }
                is AuthResult.SessionExpired -> {
                    _uiState.update {
                        it.copy(isLoading = false, sessionNotice = result.message)
                    }
                }
                is AuthResult.Unauthenticated -> {
                    _uiState.update {
                        it.copy(isLoading = false, errorMessage = result.message ?: "Authentication required.")
                    }
                }
                is AuthResult.Error -> {
                    _uiState.update {
                        it.copy(isLoading = false, errorMessage = result.message)
                    }
                }
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            DeviceSyncWorker.cancelPeriodicSync(getApplication())
            preferencesDataStore.setBackgroundSyncEnabled(false)
            authRepository.logout()
            _uiState.update {
                it.copy(
                    isLoading = false,
                    userProfile = null,
                    registration = null,
                    registrationHistory = emptyList(),
                    startupRoute = AppScreenRoute.Login,
                    sessionNotice = "Signed out securely."
                )
            }
        }
    }

    fun requestRegistrationApproval() {
        _uiState.update { it.copy(showRegistrationApprovalDialog = true) }
    }

    fun dismissRegistrationApproval() {
        _uiState.update { it.copy(showRegistrationApprovalDialog = false) }
    }

    fun confirmAndRegisterDevice() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    showRegistrationApprovalDialog = false,
                    isLoading = true,
                    errorMessage = null
                )
            }
            when (val outcome = registerDeviceUseCase(userApproved = true)) {
                is RepoOutcome.Success -> {
                    _uiState.update {
                        it.copy(isLoading = false, registration = outcome.value)
                    }
                    loadRegistrationAndHistory()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun deregisterDevice() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val outcome = mobileRepository.deregisterDevice()) {
                is RepoOutcome.Success -> {
                    DeviceSyncWorker.cancelPeriodicSync(getApplication())
                    preferencesDataStore.setBackgroundSyncEnabled(false)
                    _uiState.update {
                        it.copy(isLoading = false, registration = outcome.value)
                    }
                    loadRegistrationAndHistory()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun syncNow() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSyncing = true,
                    errorMessage = null,
                    syncState = it.syncState.copy(status = SyncResultStatus.SYNCING)
                )
            }
            when (val outcome = syncDeviceUseCase(trigger = "manual")) {
                is RepoOutcome.Success -> {
                    _uiState.update {
                        it.copy(
                            isSyncing = false,
                            registration = outcome.value
                        )
                    }
                    loadRegistrationAndHistory()
                }
                else -> {
                    _uiState.update { it.copy(isSyncing = false) }
                    handleRepoFailure(outcome)
                }
            }
        }
    }

    fun setBackgroundSyncEnabled(enabled: Boolean) {
        viewModelScope.launch {
            preferencesDataStore.setBackgroundSyncEnabled(enabled)
            if (enabled) {
                DeviceSyncWorker.schedulePeriodicSync(getApplication())
            } else {
                DeviceSyncWorker.cancelPeriodicSync(getApplication())
            }
        }
    }

    fun saveEndpointSettings(
        apiBaseUrl: String,
        supabaseUrl: String,
        supabasePublishableKey: String
    ) {
        val validationError = validateEndpointsUseCase(apiBaseUrl, supabaseUrl)
        if (validationError != null) {
            _uiState.update { it.copy(errorMessage = validationError) }
            return
        }
        viewModelScope.launch {
            preferencesDataStore.saveEndpointsConfig(
                apiBaseUrl = apiBaseUrl,
                supabaseUrl = supabaseUrl,
                supabasePublishableKey = supabasePublishableKey
            )
            _uiState.update {
                it.copy(errorMessage = null, sessionNotice = "HTTPS endpoint configuration saved.")
            }
        }
    }

    fun loadRegistrationAndHistory() {
        viewModelScope.launch {
            when (val deviceOutcome = mobileRepository.fetchRegisteredDevice()) {
                is RepoOutcome.Success -> {
                    _uiState.update { it.copy(registration = deviceOutcome.value) }
                }
                is RepoOutcome.Unauthorized -> handleUnauthorized(deviceOutcome.message)
                else -> Unit
            }

            when (val historyOutcome = mobileRepository.fetchHistory()) {
                is RepoOutcome.Success -> {
                    _uiState.update { it.copy(registrationHistory = historyOutcome.value) }
                }
                is RepoOutcome.Unauthorized -> handleUnauthorized(historyOutcome.message)
                else -> Unit
            }
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    private fun handleRepoFailure(outcome: RepoOutcome<*>) {
        when (outcome) {
            is RepoOutcome.Unauthorized -> handleUnauthorized(outcome.message)
            is RepoOutcome.Forbidden -> {
                _uiState.update { it.copy(isLoading = false, errorMessage = outcome.message) }
            }
            is RepoOutcome.Conflict -> {
                _uiState.update { it.copy(isLoading = false, errorMessage = outcome.message) }
            }
            is RepoOutcome.Failure -> {
                _uiState.update { it.copy(isLoading = false, errorMessage = outcome.message) }
            }
            is RepoOutcome.Success -> {
                _uiState.update { it.copy(isLoading = false) }
            }
        }
    }

    private fun handleUnauthorized(message: String) {
        viewModelScope.launch {
            DeviceSyncWorker.cancelPeriodicSync(getApplication())
            authRepository.clearLocalSession()
            _uiState.update {
                it.copy(
                    isLoading = false,
                    isSyncing = false,
                    userProfile = null,
                    registration = null,
                    startupRoute = AppScreenRoute.Login,
                    sessionNotice = message
                )
            }
        }
    }
}
