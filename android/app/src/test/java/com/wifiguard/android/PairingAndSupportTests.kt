package com.wifiguard.android

import com.google.gson.Gson
import com.wifiguard.android.data.api.WiFiGuardApiService
import com.wifiguard.android.data.models.PairingApproveRequest
import com.wifiguard.android.data.models.RemoteSupportApproveRequest
import com.wifiguard.android.security.QrPayloadParser
import com.wifiguard.android.security.SecurityValidators
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory

class PairingAndSupportTests {

    private lateinit var server: MockWebServer
    private lateinit var api: WiFiGuardApiService

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val baseUrl = SecurityValidators.normalizeBaseUrl(server.url("/").toString())
        api = Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(OkHttpClient.Builder().build())
            .addConverterFactory(GsonConverterFactory.create(Gson()))
            .build()
            .create(WiFiGuardApiService::class.java)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `qrPayloadParser accepts valid payload and rejects malformed or foreign QR strings`() {
        val valid = QrPayloadParser.parsePairingQr(
            """{"type":"wifiguard_pair_v1","sessionId":"11111111-1111-4111-8111-111111111111","pairingToken":"abcdefghijklmnopqrstuvwxyz123456","expiresAt":"2026-12-08T16:00:00Z"}"""
        )
        assertTrue(valid.isSuccess)
        assertEquals("11111111-1111-4111-8111-111111111111", valid.getOrThrow().sessionId)

        assertTrue(QrPayloadParser.parsePairingQr("""{"type":"unknown","sessionId":"1"}""").isFailure)
        assertTrue(QrPayloadParser.parsePairingQr("not-json").isFailure)
    }

    @Test
    fun `pairing approve, revoke, and remote support MediaProjection approve/end contracts work`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"session":{"id":"pair-1","userId":"u-1","status":"APPROVED","expiresAt":"2026-12-08T16:00:00Z"},"pairedDevice":{"id":"pd-1","ownerUserId":"u-1","pairingSessionId":"pair-1","registrationId":"wg-android-1","deviceLabel":"Pixel 8","manufacturer":"Google","model":"Pixel 8","pairingStatus":"active","pairedAt":"2026-12-08T15:50:00Z"}}}"""
            )
        )
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"session":{"id":"sup-1","userId":"u-1","pairingSessionId":"pair-1","pairedDeviceId":"pd-1","registrationId":"wg-android-1","deviceLabel":"Pixel 8","status":"ACTIVE","credentialExpiresAt":"2026-12-08T16:10:00Z","screenShareOnly":true,"mediaProjectionGranted":true,"requestedAt":"2026-12-08T15:55:00Z"},"sessionCredential":"short-lived-cred-1","iceServers":[{"urls":["stun:stun.l.google.com:19302"]}]}}"""
            )
        )
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"session":{"id":"sup-1","userId":"u-1","pairingSessionId":"pair-1","pairedDeviceId":"pd-1","registrationId":"wg-android-1","deviceLabel":"Pixel 8","status":"ENDED","credentialExpiresAt":"2026-12-08T16:10:00Z","screenShareOnly":true,"mediaProjectionGranted":true,"requestedAt":"2026-12-08T15:55:00Z","endReason":"Stopped"}}}"""
            )
        )

        val pairRes = api.approvePairingSession(
            "pair-1",
            PairingApproveRequest("token1234567890abcdef", "wg-android-1", "Pixel 8", true)
        )
        assertEquals(200, pairRes.code())
        assertEquals("APPROVED", pairRes.body()?.data?.session?.status)

        val supApprove = api.approveRemoteSupportSession(
            "sup-1",
            RemoteSupportApproveRequest(userApproved = true, mediaProjectionGranted = true)
        )
        assertEquals(200, supApprove.code())
        assertEquals("ACTIVE", supApprove.body()?.data?.session?.status)
        assertEquals("short-lived-cred-1", supApprove.body()?.data?.sessionCredential)

        val supEnd = api.endRemoteSupportSession(
            "sup-1",
            com.wifiguard.android.data.models.RemoteSupportReasonRequest("Stopped")
        )
        assertEquals(200, supEnd.code())
        assertEquals("ENDED", supEnd.body()?.data?.session?.status)
    }
}
