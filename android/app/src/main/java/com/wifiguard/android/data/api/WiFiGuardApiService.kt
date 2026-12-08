package com.wifiguard.android.data.api

import com.wifiguard.android.data.models.ApiEnvelope
import com.wifiguard.android.data.models.AuthVerifyData
import com.wifiguard.android.data.models.AuthVerifyRequest
import com.wifiguard.android.data.models.HealthResponseData
import com.wifiguard.android.data.models.MobileDeviceOverviewData
import com.wifiguard.android.data.models.MobileDeviceSingleData
import com.wifiguard.android.data.models.MobileHistoryData
import com.wifiguard.android.data.models.MobileStatusUpdateRequest
import com.wifiguard.android.data.models.MobileSyncRequest
import com.wifiguard.android.data.models.MobileSyncResponseData
import com.wifiguard.android.data.models.PairingActionResultData
import com.wifiguard.android.data.models.PairingApproveRequest
import com.wifiguard.android.data.models.PairingOverviewData
import com.wifiguard.android.data.models.PairingRejectRequest
import com.wifiguard.android.data.models.PairingSingleSessionData
import com.wifiguard.android.data.models.RegisterMobileDeviceRequest
import com.wifiguard.android.data.models.RemoteSupportActionData
import com.wifiguard.android.data.models.RemoteSupportApproveRequest
import com.wifiguard.android.data.models.RemoteSupportListData
import com.wifiguard.android.data.models.RemoteSupportReasonRequest
import retrofit2.http.Path
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Query

interface WiFiGuardApiService {

    @GET("api/health")
    suspend fun getHealth(): Response<ApiEnvelope<HealthResponseData>>

    @POST("api/auth/verify")
    suspend fun verifySession(@Body body: AuthVerifyRequest): Response<ApiEnvelope<AuthVerifyData>>

    @GET("api/auth/me")
    suspend fun getMe(): Response<ApiEnvelope<AuthVerifyData>>

    @POST("api/auth/logout")
    suspend fun logout(): Response<ApiEnvelope<Map<String, Boolean>>>

    @POST("api/mobile/register")
    suspend fun registerDevice(
        @Body body: RegisterMobileDeviceRequest
    ): Response<ApiEnvelope<MobileDeviceSingleData>>

    @GET("api/mobile/device")
    suspend fun getDevice(
        @Query("registrationId") registrationId: String? = null
    ): Response<ApiEnvelope<MobileDeviceOverviewData>>

    @GET("api/mobile/device/status")
    suspend fun getDeviceStatus(
        @Query("registrationId") registrationId: String? = null
    ): Response<ApiEnvelope<MobileDeviceSingleData>>

    @PATCH("api/mobile/device/status")
    suspend fun updateDeviceStatus(
        @Body body: MobileStatusUpdateRequest
    ): Response<ApiEnvelope<MobileDeviceSingleData>>

    @POST("api/mobile/device/sync")
    suspend fun syncDevice(
        @Body body: MobileSyncRequest
    ): Response<ApiEnvelope<MobileSyncResponseData>>

    @DELETE("api/mobile/device/registration")
    suspend fun deregisterDevice(
        @Query("registrationId") registrationId: String? = null
    ): Response<ApiEnvelope<MobileDeviceSingleData>>

    @GET("api/mobile/device/history")
    suspend fun getDeviceHistory(
        @Query("registrationId") registrationId: String? = null,
        @Query("limit") limit: Int = 50
    ): Response<ApiEnvelope<MobileHistoryData>>

    // Phase 10: Pairing & Remote Support
    @GET("api/pairing/devices")
    suspend fun getPairingOverview(): Response<ApiEnvelope<PairingOverviewData>>

    @GET("api/pairing/sessions/{id}")
    suspend fun getPairingSession(
        @Path("id") sessionId: String
    ): Response<ApiEnvelope<PairingSingleSessionData>>

    @POST("api/pairing/sessions/{id}/approve")
    suspend fun approvePairingSession(
        @Path("id") sessionId: String,
        @Body body: PairingApproveRequest
    ): Response<ApiEnvelope<PairingActionResultData>>

    @POST("api/pairing/sessions/{id}/reject")
    suspend fun rejectPairingSession(
        @Path("id") sessionId: String,
        @Body body: PairingRejectRequest
    ): Response<ApiEnvelope<PairingSingleSessionData>>

    @POST("api/pairing/sessions/{id}/revoke")
    suspend fun revokePairingSession(
        @Path("id") sessionId: String
    ): Response<ApiEnvelope<PairingActionResultData>>

    @GET("api/remote-support/sessions")
    suspend fun getRemoteSupportSessions(): Response<ApiEnvelope<RemoteSupportListData>>

    @POST("api/remote-support/sessions/{id}/approve")
    suspend fun approveRemoteSupportSession(
        @Path("id") sessionId: String,
        @Body body: RemoteSupportApproveRequest
    ): Response<ApiEnvelope<RemoteSupportActionData>>

    @POST("api/remote-support/sessions/{id}/reject")
    suspend fun rejectRemoteSupportSession(
        @Path("id") sessionId: String,
        @Body body: RemoteSupportReasonRequest
    ): Response<ApiEnvelope<RemoteSupportActionData>>

    @POST("api/remote-support/sessions/{id}/end")
    suspend fun endRemoteSupportSession(
        @Path("id") sessionId: String,
        @Body body: RemoteSupportReasonRequest
    ): Response<ApiEnvelope<RemoteSupportActionData>>
}
