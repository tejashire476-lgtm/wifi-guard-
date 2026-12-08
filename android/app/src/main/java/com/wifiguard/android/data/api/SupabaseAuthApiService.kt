package com.wifiguard.android.data.api

import com.wifiguard.android.data.models.SupabaseAuthResponse
import com.wifiguard.android.data.models.SupabasePasswordGrantRequest
import com.wifiguard.android.data.models.SupabaseRefreshRequest
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.Header
import retrofit2.http.POST

/**
 * Integrates strictly with Supabase Auth public endpoints using the publishable anon key.
 * Service-role / secret keys must never appear inside Android client code.
 */
interface SupabaseAuthApiService {

    @POST("auth/v1/token?grant_type=password")
    suspend fun signInWithPassword(
        @Header("apikey") publishableKey: String,
        @Body body: SupabasePasswordGrantRequest
    ): Response<SupabaseAuthResponse>

    @POST("auth/v1/token?grant_type=refresh_token")
    suspend fun refreshSession(
        @Header("apikey") publishableKey: String,
        @Body body: SupabaseRefreshRequest
    ): Response<SupabaseAuthResponse>

    @POST("auth/v1/logout")
    suspend fun signOut(
        @Header("apikey") publishableKey: String,
        @Header("Authorization") bearerToken: String
    ): Response<Unit>
}
