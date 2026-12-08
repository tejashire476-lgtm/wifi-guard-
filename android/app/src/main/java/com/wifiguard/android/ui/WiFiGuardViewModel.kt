package com.wifiguard.android.ui

import android.app.Application
import android.content.Intent
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.wifiguard.android.data.local.AppPreferencesState
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.repository.AuthRepository
import com.wifiguard.android.data.repository.AuthResult
import com.wifiguard.android.data.repository.DeviceTelemetryRepository
import com.wifiguard.android.data.repository.MobileDeviceRepository
import com.wifiguard.android.data.repository.PairingAndSupportRepository
import com.wifiguard.android.data.repository.RepoOutcome
import com.wifiguard.android.domain.models.AppScreenRoute
import com.wifiguard.android.domain.models.DeviceTelemetrySnapshot
import com.wifiguard.android.domain.models.MobileDeviceRegistration
import com.wifiguard.android.domain.models.PairedDeviceInfo
import com.wifiguard.android.domain.models.PairingSessionInfo
import com.wifiguard.android.domain.models.PermissionStateItem
import com.wifiguard.android.domain.models.RegistrationHistoryItem
import com.wifiguard.android.domain.models.RemoteSupportSessionInfo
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
import com.wifiguard.android.security.ParsedPairingQrPayload
import com.wifiguard.android.security.QrPayloadParser
import com.wifiguard.android.support.ScreenShareForegroundService
import com.wifiguard.android.support.SignalingClient
import com.wifiguard.android.support.SignalingEvent
import com.wifiguard.android.support.WebRtcScreenShareManager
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
    val showRegistrationApprovalDialog: Boolean = false,
    val scannedQrPayload: ParsedPairingQrPayload? = null,
    val pendingPairingSession: PairingSessionInfo? = null,
    val pairedDevices: List<PairedDeviceInfo> = emptyList(),
    val supportSessions: List<RemoteSupportSessionInfo> = emptyList(),
    val activeSupportSession: RemoteSupportSessionInfo? = null,
    val isScreenSharingActive: Boolean = false,
    val webRtcConnectionState: String = "idle",
    val navigationTriggerRoute: AppScreenRoute? = null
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
    private val pairingRepository = PairingAndSupportRepository(tokenStore, preferencesDataStore)
    private val signalingClient = SignalingClient()
    private val screenShareManager = WebRtcScreenShareManager(application, signalingClient)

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
        observeSignalingEvents()
        ScreenShareForegroundService.onStopRequestedCallback = {
            val activeId = _uiState.value.activeSupportSession?.id
            if (activeId != null) {
                stopAndEndSupportSession(activeId)
            } else {
                stopLocalScreenShareOnly()
            }
        }
        refreshLocalTelemetry()
        validateStartupSession()
    }

    override fun onCleared() {
        stopLocalScreenShareOnly()
        signalingClient.disconnect()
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
            tokenStore.getAccessToken()?.let { token ->
                val baseUrl = preferencesDataStore.getSnapshot().apiBaseUrl
                signalingClient.connect(baseUrl, token)
            }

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

            loadPairingAndSupportData()
        }
    }

    fun loadPairingAndSupportData() {
        viewModelScope.launch {
            when (val pairingRes = pairingRepository.fetchPairingOverview()) {
                is RepoOutcome.Success -> {
                    _uiState.update { it.copy(pairedDevices = pairingRes.value.pairedDevices) }
                }
                is RepoOutcome.Unauthorized -> handleUnauthorized(pairingRes.message)
                else -> Unit
            }

            when (val supportRes = pairingRepository.fetchSupportSessions()) {
                is RepoOutcome.Success -> {
                    val sessions = supportRes.value
                    _uiState.update { state ->
                        val updatedActive = state.activeSupportSession?.let { active ->
                            sessions.firstOrNull { it.id == active.id } ?: active
                        }
                        state.copy(
                            supportSessions = sessions,
                            activeSupportSession = updatedActive
                        )
                    }
                }
                is RepoOutcome.Unauthorized -> handleUnauthorized(supportRes.message)
                else -> Unit
            }
        }
    }

    private fun observeSignalingEvents() {
        viewModelScope.launch {
            signalingClient.events.collect { event ->
                when (event) {
                    is SignalingEvent.SupportRequested -> loadPairingAndSupportData()
                    is SignalingEvent.PairingStatusChanged -> loadPairingAndSupportData()
                    is SignalingEvent.SupportStateChanged -> {
                        if (event.status in setOf("ENDED", "REJECTED", "EXPIRED") &&
                            event.sessionId == _uiState.value.activeSupportSession?.id
                        ) {
                            stopLocalScreenShareOnly()
                        }
                        loadPairingAndSupportData()
                    }
                    is SignalingEvent.WebRtcAnswer -> {
                        if (event.sessionId == _uiState.value.activeSupportSession?.id) {
                            screenShareManager.applyRemoteAnswer(event.sdp)
                        }
                    }
                    is SignalingEvent.WebRtcIceCandidate -> {
                        if (event.sessionId == _uiState.value.activeSupportSession?.id) {
                            screenShareManager.addRemoteIceCandidate(
                                event.candidate,
                                event.sdpMid,
                                event.sdpMLineIndex
                            )
                        }
                    }
                    is SignalingEvent.Error -> {
                        _uiState.update { it.copy(errorMessage = event.message) }
                    }
                }
            }
        }
    }

    fun handleQrPayloadScanned(rawQr: String) {
        val parsed = QrPayloadParser.parsePairingQr(rawQr)
        if (parsed.isFailure) {
            _uiState.update {
                it.copy(errorMessage = parsed.exceptionOrNull()?.message ?: "Invalid pairing QR code.")
            }
            return
        }
        val payload = parsed.getOrThrow()
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null, scannedQrPayload = payload) }
            when (val outcome = pairingRepository.inspectPairingSession(payload.sessionId)) {
                is RepoOutcome.Success -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            pendingPairingSession = outcome.value,
                            navigationTriggerRoute = AppScreenRoute.PairingConfirm
                        )
                    }
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun approveScannedPairing() {
        val scanned = _uiState.value.scannedQrPayload ?: return
        val hardware = _uiState.value.snapshot?.hardware
        val label = hardware?.let { "${it.manufacturer} ${it.model}" }
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (
                val outcome = pairingRepository.approvePairing(
                    sessionId = scanned.sessionId,
                    pairingToken = scanned.pairingToken,
                    deviceLabel = label
                )
            ) {
                is RepoOutcome.Success -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            scannedQrPayload = null,
                            pendingPairingSession = null,
                            navigationTriggerRoute = AppScreenRoute.PairedDevices
                        )
                    }
                    loadPairingAndSupportData()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun rejectScannedPairing() {
        val scanned = _uiState.value.scannedQrPayload ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val outcome = pairingRepository.rejectPairing(scanned.sessionId, scanned.pairingToken)) {
                is RepoOutcome.Success -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            scannedQrPayload = null,
                            pendingPairingSession = null,
                            navigationTriggerRoute = AppScreenRoute.PairedDevices
                        )
                    }
                    loadPairingAndSupportData()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun revokePairing(pairingSessionId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val outcome = pairingRepository.revokePairing(pairingSessionId)) {
                is RepoOutcome.Success -> {
                    stopLocalScreenShareOnly()
                    _uiState.update { it.copy(isLoading = false) }
                    loadPairingAndSupportData()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun openSupportSession(sessionId: String) {
        val found = _uiState.value.supportSessions.firstOrNull { it.id == sessionId } ?: return
        _uiState.update {
            it.copy(
                activeSupportSession = found,
                navigationTriggerRoute = AppScreenRoute.ActiveSupport
            )
        }
    }

    fun approveSupportAndStartScreenShare(sessionId: String, projectionResultData: Intent) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (
                val outcome = pairingRepository.approveSupportSession(
                    sessionId = sessionId,
                    mediaProjectionGranted = true
                )
            ) {
                is RepoOutcome.Success -> {
                    val approved = outcome.value
                    val cred = approved.sessionCredential
                    if (cred.isNullOrBlank()) {
                        _uiState.update {
                            it.copy(isLoading = false, errorMessage = "Server did not issue session signaling credential.")
                        }
                        return@launch
                    }
                    ScreenShareForegroundService.start(getApplication())
                    signalingClient.joinSupportRoom(approved.id, cred) { joined, err ->
                        if (!joined) {
                            stopLocalScreenShareOnly()
                            _uiState.update {
                                it.copy(
                                    isLoading = false,
                                    errorMessage = err ?: "Failed to join authorized signaling room."
                                )
                            }
                        } else {
                            screenShareManager.startScreenShare(
                                sessionId = approved.id,
                                mediaProjectionResultData = projectionResultData,
                                iceServers = approved.iceServers,
                                onConnectionStateChange = { stateName ->
                                    _uiState.update { s ->
                                        s.copy(
                                            webRtcConnectionState = stateName,
                                            isScreenSharingActive = stateName !in setOf("closed", "failed", "stopped_by_os")
                                        )
                                    }
                                },
                                onError = { webrtcErr ->
                                    stopAndEndSupportSession(approved.id)
                                    _uiState.update { s -> s.copy(errorMessage = webrtcErr) }
                                }
                            )
                            _uiState.update {
                                it.copy(
                                    isLoading = false,
                                    activeSupportSession = approved,
                                    isScreenSharingActive = true,
                                    webRtcConnectionState = "offer_sent"
                                )
                            }
                        }
                    }
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun rejectSupportSession(sessionId: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, errorMessage = null) }
            when (val outcome = pairingRepository.rejectSupportSession(sessionId)) {
                is RepoOutcome.Success -> {
                    stopLocalScreenShareOnly()
                    _uiState.update {
                        it.copy(isLoading = false, activeSupportSession = outcome.value)
                    }
                    loadPairingAndSupportData()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    fun stopAndEndSupportSession(sessionId: String) {
        stopLocalScreenShareOnly()
        viewModelScope.launch {
            when (val outcome = pairingRepository.endSupportSession(sessionId)) {
                is RepoOutcome.Success -> {
                    _uiState.update { it.copy(activeSupportSession = outcome.value) }
                    loadPairingAndSupportData()
                }
                else -> handleRepoFailure(outcome)
            }
        }
    }

    private fun stopLocalScreenShareOnly() {
        screenShareManager.stopScreenShare()
        ScreenShareForegroundService.stop(getApplication())
        _uiState.update {
            it.copy(isScreenSharingActive = false, webRtcConnectionState = "closed")
        }
    }

    fun consumeNavigationTrigger() {
        _uiState.update { it.copy(navigationTriggerRoute = null) }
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
