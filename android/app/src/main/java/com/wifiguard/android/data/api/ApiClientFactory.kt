package com.wifiguard.android.data.api

import com.google.gson.Gson
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.models.ApiEnvelope
import com.wifiguard.android.security.SafeLogger
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.ValidationResult
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

class HttpsEnforcementInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (!request.url.isHttps) {
            throw IOException("Blocked non-HTTPS API request to ${request.url.host}")
        }
        return chain.proceed(request)
    }
}

class AuthBearerInterceptor(
    private val tokenProvider: () -> String?
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val token = tokenProvider()
        val updated = if (!token.isNullOrBlank()) {
            original.newBuilder()
                .header("Authorization", "Bearer $token")
                .header("Accept", "application/json")
                .build()
        } else {
            original.newBuilder()
                .header("Accept", "application/json")
                .build()
        }
        return chain.proceed(updated)
    }
}

class SafeHttpLoggingInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val req = chain.request()
        SafeLogger.info("WiFiGuardHttp", "--> ${req.method} ${req.url.encodedPath}")
        val res = chain.proceed(req)
        SafeLogger.info("WiFiGuardHttp", "<-- ${res.code} ${req.method} ${req.url.encodedPath}")
        return res
    }
}

object ApiClientFactory {
    private val gson = Gson()

    fun createWiFiGuardApi(
        baseUrl: String,
        tokenStore: SecureTokenStore,
        enforceHttps: Boolean = true
    ): WiFiGuardApiService {
        if (enforceHttps) {
            when (val check = SecurityValidators.validateHttpsUrl(baseUrl)) {
                is ValidationResult.Invalid -> throw IllegalArgumentException(check.reason)
                ValidationResult.Valid -> Unit
            }
        }

        val clientBuilder = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .writeTimeout(20, TimeUnit.SECONDS)
            .addInterceptor(AuthBearerInterceptor { tokenStore.getAccessToken() })
            .addInterceptor(SafeHttpLoggingInterceptor())

        if (enforceHttps) {
            clientBuilder.addInterceptor(HttpsEnforcementInterceptor())
        }

        return Retrofit.Builder()
            .baseUrl(SecurityValidators.normalizeBaseUrl(baseUrl))
            .client(clientBuilder.build())
            .addConverterFactory(GsonConverterFactory.create(gson))
            .build()
            .create(WiFiGuardApiService::class.java)
    }

    fun createSupabaseAuthApi(
        supabaseUrl: String,
        enforceHttps: Boolean = true
    ): SupabaseAuthApiService {
        if (enforceHttps) {
            when (val check = SecurityValidators.validateHttpsUrl(supabaseUrl)) {
                is ValidationResult.Invalid -> throw IllegalArgumentException(check.reason)
                ValidationResult.Valid -> Unit
            }
        }

        val clientBuilder = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(20, TimeUnit.SECONDS)
            .addInterceptor(SafeHttpLoggingInterceptor())

        if (enforceHttps) {
            clientBuilder.addInterceptor(HttpsEnforcementInterceptor())
        }

        return Retrofit.Builder()
            .baseUrl(SecurityValidators.normalizeBaseUrl(supabaseUrl))
            .client(clientBuilder.build())
            .addConverterFactory(GsonConverterFactory.create(gson))
            .build()
            .create(SupabaseAuthApiService::class.java)
    }

    fun parseErrorMessage(errorBody: String?, fallback: String): String {
        if (errorBody.isNullOrBlank()) return fallback
        return try {
            val envelope = gson.fromJson(errorBody, ApiEnvelope::class.java)
            envelope?.error?.message ?: fallback
        } catch (_: Exception) {
            fallback
        }
    }
}
