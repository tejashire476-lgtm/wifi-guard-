package com.wifiguard.android.support

import com.wifiguard.android.security.SafeLogger
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.ValidationResult
import io.socket.client.Ack
import io.socket.client.IO
import io.socket.client.Socket
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import org.json.JSONObject

sealed class SignalingEvent {
    data class SupportRequested(val sessionId: String, val requesterEmail: String?) : SignalingEvent()
    data class SupportStateChanged(val sessionId: String, val status: String) : SignalingEvent()
    data class PairingStatusChanged(val sessionId: String, val status: String) : SignalingEvent()
    data class WebRtcAnswer(val sessionId: String, val sdp: String, val type: String) : SignalingEvent()
    data class WebRtcIceCandidate(
        val sessionId: String,
        val candidate: String,
        val sdpMid: String?,
        val sdpMLineIndex: Int
    ) : SignalingEvent()
    data class Error(val message: String) : SignalingEvent()
}

/**
 * Authenticated Socket.IO signaling client over HTTPS/WSS.
 * Sends Bearer JWT in the auth handshake and joins only server-authorized support rooms.
 */
class SignalingClient {
    private var socket: Socket? = null
    private val _events = MutableSharedFlow<SignalingEvent>(extraBufferCapacity = 32)
    val events: SharedFlow<SignalingEvent> = _events.asSharedFlow()

    fun connect(apiBaseUrl: String, accessToken: String) {
        disconnect()
        if (SecurityValidators.validateHttpsUrl(apiBaseUrl) !is ValidationResult.Valid) {
            SafeLogger.warn("SignalingClient", "Blocked non-HTTPS Socket.IO connection attempt")
            return
        }

        val options = IO.Options().apply {
            auth = mapOf("token" to accessToken)
            transports = arrayOf("websocket", "polling")
            reconnection = true
            reconnectionAttempts = 6
        }

        val instance = IO.socket(apiBaseUrl.trimEnd('/'), options)
        instance.on("pairing:status") { args ->
            val obj = args.firstOrNull() as? JSONObject
            val session = obj?.optJSONObject("session") ?: obj
            val id = session?.optString("id").orEmpty()
            val status = session?.optString("status").orEmpty()
            if (id.isNotBlank()) {
                _events.tryEmit(SignalingEvent.PairingStatusChanged(id, status))
            }
        }
        instance.on("support:request") { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val id = obj.optString("id").ifBlank { obj.optString("sessionId") }
            val requester = obj.optString("requestedByEmail").takeIf { it.isNotBlank() }
            if (id.isNotBlank()) {
                _events.tryEmit(SignalingEvent.SupportRequested(id, requester))
            }
        }
        instance.on("support:state") { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val id = obj.optString("id")
            val status = obj.optString("status")
            if (id.isNotBlank()) {
                _events.tryEmit(SignalingEvent.SupportStateChanged(id, status))
            }
        }
        instance.on("webrtc:answer") { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val sessionId = obj.optString("sessionId")
            val sdp = obj.optString("sdp")
            val type = obj.optString("type", "answer")
            if (sessionId.isNotBlank() && sdp.isNotBlank()) {
                _events.tryEmit(SignalingEvent.WebRtcAnswer(sessionId, sdp, type))
            }
        }
        instance.on("webrtc:ice-candidate") { args ->
            val obj = args.firstOrNull() as? JSONObject ?: return@on
            val sessionId = obj.optString("sessionId")
            val candidate = obj.optString("candidate")
            val sdpMid = obj.optString("sdpMid").takeIf { it.isNotBlank() }
            val sdpMLineIndex = obj.optInt("sdpMLineIndex", 0)
            if (sessionId.isNotBlank() && candidate.isNotBlank()) {
                _events.tryEmit(
                    SignalingEvent.WebRtcIceCandidate(sessionId, candidate, sdpMid, sdpMLineIndex)
                )
            }
        }
        instance.on("webrtc:error") { args ->
            val obj = args.firstOrNull() as? JSONObject
            val err = obj?.optString("error").orEmpty()
            if (err.isNotBlank()) {
                _events.tryEmit(SignalingEvent.Error(err))
            }
        }

        instance.connect()
        socket = instance
    }

    fun joinSupportRoom(
        sessionId: String,
        sessionCredential: String,
        onResult: (Boolean, String?) -> Unit
    ) {
        val current = socket ?: run {
            onResult(false, "Signaling socket is not connected.")
            return
        }
        val payload = JSONObject()
            .put("sessionId", sessionId)
            .put("sessionCredential", sessionCredential)

        current.emit("webrtc:join", arrayOf(payload), Ack { ackArgs ->
            val resp = ackArgs.firstOrNull() as? JSONObject
            val joined = resp?.optBoolean("joined", false) == true
            val error = resp?.optString("error")?.takeIf { it.isNotBlank() }
            onResult(joined, error)
        })
    }

    fun sendOffer(sessionId: String, sdp: String) {
        socket?.emit(
            "webrtc:offer",
            JSONObject()
                .put("sessionId", sessionId)
                .put("type", "offer")
                .put("sdp", sdp)
        )
    }

    fun sendIceCandidate(sessionId: String, candidate: String, sdpMid: String?, sdpMLineIndex: Int) {
        socket?.emit(
            "webrtc:ice-candidate",
            JSONObject()
                .put("sessionId", sessionId)
                .put("candidate", candidate)
                .put("sdpMid", sdpMid)
                .put("sdpMLineIndex", sdpMLineIndex)
        )
    }

    fun leaveSupportRoom(sessionId: String) {
        socket?.emit("webrtc:leave", JSONObject().put("sessionId", sessionId))
    }

    fun disconnect() {
        socket?.disconnect()
        socket?.off()
        socket = null
    }
}
