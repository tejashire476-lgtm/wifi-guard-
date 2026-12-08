package com.wifiguard.android

import com.google.gson.Gson
import com.wifiguard.android.data.api.SupabaseAuthApiService
import com.wifiguard.android.data.api.WiFiGuardApiService
import com.wifiguard.android.data.models.AuthVerifyRequest
import com.wifiguard.android.data.models.MobileSyncRequest
import com.wifiguard.android.data.models.MobileTelemetryDto
import com.wifiguard.android.data.models.RegisterMobileDeviceRequest
import com.wifiguard.android.data.models.SupabasePasswordGrantRequest
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.TokenCipher
import kotlinx.coroutines.test.runTest
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory

class WiFiGuardRepositoryTests {

    private lateinit var server: MockWebServer
    private lateinit var backendApi: WiFiGuardApiService
    private lateinit var supabaseApi: SupabaseAuthApiService

    private val fakeCipher = object : TokenCipher {
        override fun encrypt(plaintext: String): String = "enc:$plaintext"
        override fun decrypt(encodedPayload: String): String = encodedPayload.removePrefix("enc:")
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val baseUrl = SecurityValidators.normalizeBaseUrl(server.url("/").toString())

        val retrofit = Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(OkHttpClient.Builder().build())
            .addConverterFactory(GsonConverterFactory.create(Gson()))
            .build()

        backendApi = retrofit.create(WiFiGuardApiService::class.java)
        supabaseApi = retrofit.create(SupabaseAuthApiService::class.java)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `tokenCipher contract round-trips sensitive token cleanly`() {
        val ciphered = fakeCipher.encrypt("jwt-token-value")
        assertFalse(ciphered == "jwt-token-value")
        assertEquals("jwt-token-value", fakeCipher.decrypt(ciphered))
    }

    @Test
    fun `supabase signIn and backend verify flow succeeds and surfaces 401 on invalid auth`() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"access_token":"jwt.sample.token","refresh_token":"ref-1","expires_in":3600}""")
        )
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBody("""{"success":true,"data":{"user":{"id":"u-1","email":"op@wifiguard.test","role":"network_operator","permissions":["dashboard:read"]}}}""")
        )
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setBody("""{"success":false,"error":{"code":"UNAUTHORIZED","message":"Invalid token"}}""")
        )

        val authRes = supabaseApi.signInWithPassword(
            "pub-key",
            SupabasePasswordGrantRequest("op@wifiguard.test", "secret123")
        )
        assertTrue(authRes.isSuccessful)
        assertEquals("jwt.sample.token", authRes.body()?.accessToken)

        val verifyRes = backendApi.verifySession(AuthVerifyRequest(accessToken = "jwt.sample.token"))
        assertTrue(verifyRes.isSuccessful)
        assertEquals("network_operator", verifyRes.body()?.data?.user?.role)

        val unauthorizedRes = backendApi.getDevice()
        assertEquals(401, unauthorizedRes.code())
    }

    @Test
    fun `mobile registration, duplicate 409 conflict, sync, and deregister contracts work`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(201).setBody(
                """{"success":true,"data":{"device":{"id":"d-1","userId":"u-1","registrationId":"wg-android-12345678","manufacturer":"Google","model":"Pixel 8","androidVersion":"14","sdkVersion":34,"appVersion":"1.0.0","registrationStatus":"active","syncStatus":"success","lastSyncAt":"2026-12-08T12:00:00Z","registeredAt":"2026-12-08T12:00:00Z","deregisteredAt":null}}}"""
            )
        )
        server.enqueue(
            MockResponse().setResponseCode(409).setBody(
                """{"success":false,"error":{"code":"CONFLICT","message":"Duplicate registration"}}"""
            )
        )
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"device":{"id":"d-1","userId":"u-1","registrationId":"wg-android-12345678","manufacturer":"Google","model":"Pixel 8","androidVersion":"14","sdkVersion":34,"appVersion":"1.0.0","registrationStatus":"active","syncStatus":"success","lastSyncAt":"2026-12-08T12:05:00Z","registeredAt":"2026-12-08T12:00:00Z","deregisteredAt":null},"syncedAt":"2026-12-08T12:05:00Z","syncStatus":"success"}}"""
            )
        )
        server.enqueue(
            MockResponse().setResponseCode(200).setBody(
                """{"success":true,"data":{"device":{"id":"d-1","userId":"u-1","registrationId":"wg-android-12345678","manufacturer":"Google","model":"Pixel 8","androidVersion":"14","sdkVersion":34,"appVersion":"1.0.0","registrationStatus":"deregistered","syncStatus":"success","lastSyncAt":"2026-12-08T12:05:00Z","registeredAt":"2026-12-08T12:00:00Z","deregisteredAt":"2026-12-08T12:10:00Z"}}}"""
            )
        )

        val regReq = RegisterMobileDeviceRequest(
            registrationId = "wg-android-12345678",
            manufacturer = "Google",
            model = "Pixel 8",
            androidVersion = "14",
            sdkVersion = 34,
            appVersion = "1.0.0",
            userApproved = true,
            telemetry = MobileTelemetryDto(90, "discharging", "Good", 50_000L, 100_000L, "connected", "wifi", true)
        )

        val regResp = backendApi.registerDevice(regReq)
        assertEquals(201, regResp.code())
        assertEquals("active", regResp.body()?.data?.device?.registrationStatus)

        val dupResp = backendApi.registerDevice(regReq)
        assertEquals(409, dupResp.code())

        val syncResp = backendApi.syncDevice(
            MobileSyncRequest(registrationId = "wg-android-12345678", batteryLevel = 89)
        )
        assertEquals(200, syncResp.code())
        assertEquals("success", syncResp.body()?.data?.syncStatus)

        val deregResp = backendApi.deregisterDevice("wg-android-12345678")
        assertEquals(200, deregResp.code())
        assertEquals("deregistered", deregResp.body()?.data?.device?.registrationStatus)
    }
}
