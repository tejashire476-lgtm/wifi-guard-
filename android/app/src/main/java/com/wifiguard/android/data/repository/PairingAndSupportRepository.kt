package com.wifiguard.android.data.repository

import com.wifiguard.android.data.api.ApiClientFactory
import com.wifiguard.android.data.api.WiFiGuardApiService
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.models.PairedDeviceDto
import com.wifiguard.android.data.models.PairingApproveRequest
import com.wifiguard.android.data.models.PairingRejectRequest
import com.wifiguard.android.data.models.PairingSessionDto
import com.wifiguard.android.data.models.RemoteSupportApproveRequest
import com.wifiguard.android.data.models.RemoteSupportReasonRequest
import com.wifiguard.android.data.models.RemoteSupportSessionDto
import com.wifiguard.android.domain.models.IceServerModel
import com.wifiguard.android.domain.models.PairedDeviceInfo
import com.wifiguard.android.domain.models.PairingSessionInfo
import com.wifiguard.android.domain.models.RemoteSupportSessionInfo

data class PairingOverviewResult(
    val sessions: List<PairingSessionInfo>,
    val pairedDevices: List<PairedDeviceInfo>
)

class PairingAndSupportRepository(
    private val tokenStore: SecureTokenStore,
    private val preferencesDataStore: PreferencesDataStore,
    private val enforceHttps: Boolean = true,
    private val customBackendApi: WiFiGuardApiService? = null
) {

    private suspend fun api(): WiFiGuardApiService {
        val prefs = preferencesDataStore.getSnapshot()
        return customBackendApi ?: ApiClientFactory.createWiFiGuardApi(
            baseUrl = prefs.apiBaseUrl,
            tokenStore = tokenStore,
            enforceHttps = enforceHttps
        )
    }

    suspend fun fetchPairingOverview(): RepoOutcome<PairingOverviewResult> = try {
        val res = api().getPairingOverview()
        mapResponse(res) { data ->
            PairingOverviewResult(
                sessions = data.sessions.map { it.toDomain() },
                pairedDevices = data.pairedDevices.map { it.toDomain() }
            )
        }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to load paired devices.")
    }

    suspend fun inspectPairingSession(sessionId: String): RepoOutcome<PairingSessionInfo> = try {
        val res = api().getPairingSession(sessionId)
        mapResponse(res) { it.session.toDomain() }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to verify pairing session.")
    }

    suspend fun approvePairing(
        sessionId: String,
        pairingToken: String,
        deviceLabel: String?
    ): RepoOutcome<PairingSessionInfo> {
        val regId = preferencesDataStore.getSnapshot().registrationId
            ?: return RepoOutcome.Failure(
                "Register this Android device before approving pairing.",
                isTransient = false
            )
        return try {
            val res = api().approvePairingSession(
                sessionId = sessionId,
                body = PairingApproveRequest(
                    pairingToken = pairingToken,
                    registrationId = regId,
                    deviceLabel = deviceLabel,
                    userApproved = true
                )
            )
            mapResponse(res) { it.session.toDomain() }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Pairing approval failed.")
        }
    }

    suspend fun rejectPairing(sessionId: String, pairingToken: String): RepoOutcome<PairingSessionInfo> = try {
        val res = api().rejectPairingSession(
            sessionId = sessionId,
            body = PairingRejectRequest(
                pairingToken = pairingToken,
                reason = "Rejected by Android device owner"
            )
        )
        mapResponse(res) { it.session.toDomain() }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to reject pairing.")
    }

    suspend fun revokePairing(sessionId: String): RepoOutcome<PairingSessionInfo> = try {
        val res = api().revokePairingSession(sessionId)
        mapResponse(res) { it.session.toDomain() }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to revoke pairing.")
    }

    suspend fun fetchSupportSessions(): RepoOutcome<List<RemoteSupportSessionInfo>> = try {
        val res = api().getRemoteSupportSessions()
        mapResponse(res) { data -> data.sessions.map { it.toDomain() } }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to load remote support sessions.")
    }

    suspend fun approveSupportSession(
        sessionId: String,
        mediaProjectionGranted: Boolean
    ): RepoOutcome<RemoteSupportSessionInfo> {
        val regId = preferencesDataStore.getSnapshot().registrationId
        return try {
            val res = api().approveRemoteSupportSession(
                sessionId = sessionId,
                body = RemoteSupportApproveRequest(
                    userApproved = true,
                    mediaProjectionGranted = mediaProjectionGranted,
                    registrationId = regId
                )
            )
            mapResponse(res) { data ->
                data.session.toDomain(
                    sessionCredential = data.sessionCredential,
                    iceServers = data.iceServers?.map {
                        IceServerModel(it.urls, it.username, it.credential)
                    }.orEmpty()
                )
            }
        } catch (err: Exception) {
            RepoOutcome.Failure(err.message ?: "Failed to approve remote support session.")
        }
    }

    suspend fun rejectSupportSession(sessionId: String): RepoOutcome<RemoteSupportSessionInfo> = try {
        val res = api().rejectRemoteSupportSession(
            sessionId = sessionId,
            body = RemoteSupportReasonRequest("Rejected by Android device owner")
        )
        mapResponse(res) { it.session.toDomain() }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to reject support session.")
    }

    suspend fun endSupportSession(sessionId: String, reason: String = "Ended by Android device owner"): RepoOutcome<RemoteSupportSessionInfo> = try {
        val res = api().endRemoteSupportSession(
            sessionId = sessionId,
            body = RemoteSupportReasonRequest(reason)
        )
        mapResponse(res) { it.session.toDomain() }
    } catch (err: Exception) {
        RepoOutcome.Failure(err.message ?: "Failed to end support session.")
    }

    private fun <T, R> mapResponse(
        res: retrofit2.Response<com.wifiguard.android.data.models.ApiEnvelope<T>>,
        transform: (T) -> R
    ): RepoOutcome<R> {
        return when (res.code()) {
            401 -> RepoOutcome.Unauthorized("Session expired. Sign in again.")
            403 -> RepoOutcome.Forbidden(parseErr(res, "Access denied."))
            409, 410 -> RepoOutcome.Conflict(parseErr(res, "Session is expired or already consumed."))
            else -> {
                val payload = res.body()?.data
                if (res.isSuccessful && payload != null) {
                    RepoOutcome.Success(transform(payload))
                } else {
                    RepoOutcome.Failure(parseErr(res, "Request failed (HTTP ${res.code()})."))
                }
            }
        }
    }

    private fun parseErr(res: retrofit2.Response<*>, fallback: String): String {
        val raw = runCatching { res.errorBody()?.string() }.getOrNull()
        return ApiClientFactory.parseErrorMessage(raw, fallback)
    }

    private fun PairingSessionDto.toDomain() = PairingSessionInfo(
        id = id,
        userId = userId,
        requestedByEmail = requestedByEmail,
        targetRegistrationId = targetRegistrationId,
        status = status,
        deviceLabel = deviceLabel,
        expiresAt = expiresAt,
        approvedAt = approvedAt,
        rejectedAt = rejectedAt,
        revokedAt = revokedAt
    )

    private fun PairedDeviceDto.toDomain() = PairedDeviceInfo(
        id = id,
        ownerUserId = ownerUserId,
        pairingSessionId = pairingSessionId,
        registrationId = registrationId,
        deviceLabel = deviceLabel,
        manufacturer = manufacturer,
        model = model,
        androidVersion = androidVersion,
        pairingStatus = pairingStatus,
        pairedAt = pairedAt,
        revokedAt = revokedAt
    )

    private fun RemoteSupportSessionDto.toDomain(
        sessionCredential: String? = null,
        iceServers: List<IceServerModel> = emptyList()
    ) = RemoteSupportSessionInfo(
        id = id,
        userId = userId,
        pairingSessionId = pairingSessionId,
        pairedDeviceId = pairedDeviceId,
        registrationId = registrationId,
        deviceLabel = deviceLabel,
        status = status,
        credentialExpiresAt = credentialExpiresAt,
        screenShareOnly = screenShareOnly,
        mediaProjectionGranted = mediaProjectionGranted,
        requestedAt = requestedAt,
        approvedAt = approvedAt,
        startedAt = startedAt,
        endedAt = endedAt,
        endReason = endReason,
        sessionCredential = sessionCredential,
        iceServers = iceServers
    )
}
