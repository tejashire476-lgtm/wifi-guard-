package com.wifiguard.android.support

import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjection
import android.util.DisplayMetrics
import android.view.WindowManager
import com.wifiguard.android.domain.models.IceServerModel
import com.wifiguard.android.security.SafeLogger
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.ScreenCapturerAndroid
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoCapturer
import org.webrtc.VideoSource

/**
 * Manages consented Android MediaProjection -> WebRTC screen video track ONLY (no microphone or camera).
 */
class WebRtcScreenShareManager(
    private val context: Context,
    private val signalingClient: SignalingClient
) {
    private var eglBase: EglBase? = null
    private var peerConnectionFactory: PeerConnectionFactory? = null
    private var peerConnection: PeerConnection? = null
    private var videoCapturer: VideoCapturer? = null
    private var videoSource: VideoSource? = null
    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var activeSessionId: String? = null

    fun startScreenShare(
        sessionId: String,
        mediaProjectionResultData: Intent,
        iceServers: List<IceServerModel>,
        onConnectionStateChange: (String) -> Unit,
        onError: (String) -> Unit
    ) {
        stopScreenShare()
        activeSessionId = sessionId

        try {
            PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(context)
                    .createInitializationOptions()
            )
            val egl = EglBase.create()
            eglBase = egl

            val factory = PeerConnectionFactory.builder()
                .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
                .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
                .createPeerConnectionFactory()
            peerConnectionFactory = factory

            val rtcIce = iceServers.map { server ->
                PeerConnection.IceServer.builder(server.urls).apply {
                    if (!server.username.isNullOrBlank()) setUsername(server.username)
                    if (!server.credential.isNullOrBlank()) setPassword(server.credential)
                }.createIceServer()
            }

            val config = PeerConnection.RTCConfiguration(rtcIce)
            val pc = factory.createPeerConnection(config, object : PeerConnection.Observer {
                override fun onIceCandidate(candidate: IceCandidate) {
                    signalingClient.sendIceCandidate(
                        sessionId = sessionId,
                        candidate = candidate.sdp,
                        sdpMid = candidate.sdpMid,
                        sdpMLineIndex = candidate.sdpMLineIndex
                    )
                }

                override fun onConnectionChange(newState: PeerConnection.PeerConnectionState) {
                    onConnectionStateChange(newState.name.lowercase())
                }

                override fun onSignalingChange(p0: PeerConnection.SignalingState) = Unit
                override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState) = Unit
                override fun onIceConnectionReceivingChange(p0: Boolean) = Unit
                override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState) = Unit
                override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>) = Unit
                override fun onAddStream(p0: MediaStream) = Unit
                override fun onRemoveStream(p0: MediaStream) = Unit
                override fun onDataChannel(p0: DataChannel) = Unit
                override fun onRenegotiationNeeded() = Unit
                override fun onAddTrack(p0: RtpReceiver, p1: Array<out MediaStream>) = Unit
            }) ?: run {
                onError("Unable to initialize WebRTC PeerConnection.")
                return
            }
            peerConnection = pc

            val capturer = ScreenCapturerAndroid(
                mediaProjectionResultData,
                object : MediaProjection.Callback() {
                    override fun onStop() {
                        SafeLogger.info("WebRtcScreenShare", "MediaProjection stopped by OS/user")
                        stopScreenShare()
                        onConnectionStateChange("stopped_by_os")
                    }
                }
            )
            videoCapturer = capturer

            val helper = SurfaceTextureHelper.create("WiFiGuardCaptureThread", egl.eglBaseContext)
            surfaceTextureHelper = helper
            val source = factory.createVideoSource(true)
            videoSource = source
            capturer.initialize(helper, context, source.capturerObserver)

            val metrics = resolveDisplayMetrics()
            val width = metrics.widthPixels.coerceAtLeast(720).coerceAtMost(1280)
            val height = metrics.heightPixels.coerceAtLeast(1280).coerceAtMost(1920)
            capturer.startCapture(width, height, 15)

            val track = factory.createVideoTrack("wifiguard_screen_v0", source)
            pc.addTrack(track, listOf("wifiguard_screen_stream"))

            pc.createOffer(object : SdpObserver {
                override fun onCreateSuccess(desc: SessionDescription) {
                    pc.setLocalDescription(object : SdpObserver {
                        override fun onSetSuccess() {
                            signalingClient.sendOffer(sessionId, desc.description)
                        }
                        override fun onSetFailure(err: String?) = onError(err ?: "Failed to set local SDP")
                        override fun onCreateSuccess(p0: SessionDescription?) = Unit
                        override fun onCreateFailure(p0: String?) = Unit
                    }, desc)
                }

                override fun onCreateFailure(err: String?) = onError(err ?: "Failed to create WebRTC offer")
                override fun onSetSuccess() = Unit
                override fun onSetFailure(p0: String?) = Unit
            }, MediaConstraints())
        } catch (err: Exception) {
            SafeLogger.error("WebRtcScreenShare", "Failed starting MediaProjection WebRTC", err)
            stopScreenShare()
            onError(err.message ?: "Unable to start screen sharing.")
        }
    }

    fun applyRemoteAnswer(sdp: String) {
        val pc = peerConnection ?: return
        pc.setRemoteDescription(object : SdpObserver {
            override fun onSetSuccess() = Unit
            override fun onSetFailure(err: String?) {
                SafeLogger.warn("WebRtcScreenShare", "Remote SDP failure: $err")
            }
            override fun onCreateSuccess(p0: SessionDescription?) = Unit
            override fun onCreateFailure(p0: String?) = Unit
        }, SessionDescription(SessionDescription.Type.ANSWER, sdp))
    }

    fun addRemoteIceCandidate(candidate: String, sdpMid: String?, sdpMLineIndex: Int) {
        peerConnection?.addIceCandidate(IceCandidate(sdpMid, sdpMLineIndex, candidate))
    }

    fun stopScreenShare() {
        activeSessionId?.let { signalingClient.leaveSupportRoom(it) }
        activeSessionId = null

        runCatching { videoCapturer?.stopCapture() }
        runCatching { videoCapturer?.dispose() }
        videoCapturer = null

        runCatching { videoSource?.dispose() }
        videoSource = null

        runCatching { surfaceTextureHelper?.dispose() }
        surfaceTextureHelper = null

        runCatching { peerConnection?.close() }
        runCatching { peerConnection?.dispose() }
        peerConnection = null

        runCatching { peerConnectionFactory?.dispose() }
        peerConnectionFactory = null

        runCatching { eglBase?.release() }
        eglBase = null
    }

    private fun resolveDisplayMetrics(): DisplayMetrics {
        val metrics = DisplayMetrics()
        val wm = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        return metrics
    }
}
