package com.wifiguard.android.data.repository

import com.wifiguard.android.data.api.ApiClientFactory
import com.wifiguard.android.data.api.SupabaseAuthApiService
import com.wifiguard.android.data.api.WiFiGuardApiService
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.models.AuthVerifyRequest
import com.wifiguard.android.data.models.SupabasePasswordGrantRequest
import com.wifiguard.android.data.models.SupabaseRefreshRequest
import com.wifiguard.android.domain.models.UserProfile
import com.wifiguard.android.security.SafeLogger
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.ValidationResult

sealed class AuthResult {
    data class Authenticated(val user: UserProfile) : AuthResult()
    data class SessionExpired(val message: String) : AuthResult()
    data class Unauthenticated(val message: String? = null) : AuthResult()
    data class Error(val message: String, val isUnauthorized: Boolean = false) : AuthResult()
}

class AuthRepository(
    private val tokenStore: SecureTokenStore,
    private val preferencesDataStore: PreferencesDataStore,
    private val enforceHttps: Boolean = true,
    private val customSupabaseApi: SupabaseAuthApiService? = null,
    private val customBackendApi: WiFiGuardApiService? = null
) {

    suspend fun login(email: String, password: String): AuthResult {
        if (SecurityValidators.validateEmail(email) is ValidationResult.Invalid) {
            return AuthResult.Error("Please enter a valid email address.")
        }
        if (password.length < 6) {
            return AuthResult.Error("Password must be at least 6 characters.")
        }

        val prefs = preferencesDataStore.getSnapshot()
        if (prefs.supabasePublishableKey.isBlank()) {
            return AuthResult.Error(
                "Supabase publishable key is not configured. Configure it in Account Settings or local.properties."
            )
        }

        return try {
            val supabaseApi = customSupabaseApi ?: ApiClientFactory.createSupabaseAuthApi(
                supabaseUrl = prefs.supabaseUrl,
                enforceHttps = enforceHttps
            )
            val backendApi = customBackendApi ?: ApiClientFactory.createWiFiGuardApi(
                baseUrl = prefs.apiBaseUrl,
                tokenStore = tokenStore,
                enforceHttps = enforceHttps
            )

            val supabaseResp = supabaseApi.signInWithPassword(
                publishableKey = prefs.supabasePublishableKey,
                body = SupabasePasswordGrantRequest(email = email.trim(), password = password)
            )
            if (!supabaseResp.isSuccessful) {
                return AuthResult.Error(
                    message = "Authentication failed (HTTP ${supabaseResp.code()}). Verify your credentials.",
                    isUnauthorized = supabaseResp.code() == 400 || supabaseResp.code() == 401
                )
            }

            val session = supabaseResp.body()
            val accessToken = session?.accessToken
            if (accessToken.isNullOrBlank()) {
                return AuthResult.Error("Authentication server returned an empty access token.")
            }

            val expiresAt = session.expiresAt
                ?: session.expiresIn?.let { (System.currentTimeMillis() / 1000L) + it }

            tokenStore.saveSessionTokens(accessToken, session.refreshToken, expiresAt)

            val verifyResp = backendApi.verifySession(AuthVerifyRequest(accessToken = accessToken))
            if (!verifyResp.isSuccessful || verifyResp.body()?.success != true) {
                tokenStore.clearTokens()
                val errMsg = ApiClientFactory.parseErrorMessage(
                    verifyResp.errorBody()?.string(),
                    "Backend session verification failed (HTTP ${verifyResp.code()})."
                )
                return AuthResult.Error(
                    message = errMsg,
                    isUnauthorized = verifyResp.code() == 401
                )
            }

            val userDto = verifyResp.body()?.data?.user
                ?: run {
                    tokenStore.clearTokens()
                    return AuthResult.Error("Backend returned empty user profile.")
                }

            val profile = UserProfile(
                id = userDto.id,
                email = userDto.email,
                role = userDto.role,
                permissions = userDto.permissions.orEmpty(),
                tokenExpiresAtEpochSeconds = userDto.tokenExpiresAt ?: expiresAt
            )
            preferencesDataStore.saveUserSummary(profile.email, profile.role)
            AuthResult.Authenticated(profile)
        } catch (err: Exception) {
            SafeLogger.warn("AuthRepository", "Login failed", err)
            tokenStore.clearTokens()
            AuthResult.Error(err.message ?: "Unable to connect to authentication service.")
        }
    }

    suspend fun validateSession(): AuthResult {
        val currentToken = tokenStore.getAccessToken()
        if (currentToken.isNullOrBlank()) {
            return AuthResult.Unauthenticated()
        }

        val prefs = preferencesDataStore.getSnapshot()

        if (tokenStore.isTokenLocallyExpired()) {
            val refreshed = tryRefreshToken(prefs.supabaseUrl, prefs.supabasePublishableKey)
            if (!refreshed) {
                clearLocalSession()
                return AuthResult.SessionExpired("Your session has expired. Please sign in again.")
            }
        }

        return try {
            val backendApi = customBackendApi ?: ApiClientFactory.createWiFiGuardApi(
                baseUrl = prefs.apiBaseUrl,
                tokenStore = tokenStore,
                enforceHttps = enforceHttps
            )
            val response = backendApi.getMe()
            if (response.code() == 401) {
                clearLocalSession()
                return AuthResult.SessionExpired("Session expired or revoked by backend. Please sign in again.")
            }
            if (!response.isSuccessful || response.body()?.success != true) {
                val msg = ApiClientFactory.parseErrorMessage(
                    response.errorBody()?.string(),
                    "Session validation failed (HTTP ${response.code()})."
                )
                return AuthResult.Error(msg)
            }

            val userDto = response.body()?.data?.user
                ?: return AuthResult.Error("Empty session user data.")
            val profile = UserProfile(
                id = userDto.id,
                email = userDto.email,
                role = userDto.role,
                permissions = userDto.permissions.orEmpty(),
                tokenExpiresAtEpochSeconds = userDto.tokenExpiresAt
            )
            preferencesDataStore.saveUserSummary(profile.email, profile.role)
            AuthResult.Authenticated(profile)
        } catch (err: Exception) {
            SafeLogger.warn("AuthRepository", "Session check network/server error", err)
            AuthResult.Error(err.message ?: "Could not reach WiFi Guard server to validate session.")
        }
    }

    suspend fun logout() {
        val prefs = preferencesDataStore.getSnapshot()
        val token = tokenStore.getAccessToken()
        if (!token.isNullOrBlank()) {
            runCatching {
                val backendApi = customBackendApi ?: ApiClientFactory.createWiFiGuardApi(
                    baseUrl = prefs.apiBaseUrl,
                    tokenStore = tokenStore,
                    enforceHttps = enforceHttps
                )
                backendApi.logout()
            }
            if (prefs.supabasePublishableKey.isNotBlank()) {
                runCatching {
                    val supabaseApi = customSupabaseApi ?: ApiClientFactory.createSupabaseAuthApi(
                        supabaseUrl = prefs.supabaseUrl,
                        enforceHttps = enforceHttps
                    )
                    supabaseApi.signOut(prefs.supabasePublishableKey, "Bearer $token")
                }
            }
        }
        clearLocalSession()
    }

    suspend fun clearLocalSession() {
        tokenStore.clearTokens()
        preferencesDataStore.clearSessionState()
    }

    private suspend fun tryRefreshToken(supabaseUrl: String, publishableKey: String): Boolean {
        val refreshToken = tokenStore.getRefreshToken() ?: return false
        if (publishableKey.isBlank()) return false
        return try {
            val supabaseApi = customSupabaseApi ?: ApiClientFactory.createSupabaseAuthApi(
                supabaseUrl = supabaseUrl,
                enforceHttps = enforceHttps
            )
            val resp = supabaseApi.refreshSession(
                publishableKey = publishableKey,
                body = SupabaseRefreshRequest(refreshToken = refreshToken)
            )
            val body = resp.body()
            val newAccess = body?.accessToken
            if (resp.isSuccessful && !newAccess.isNullOrBlank()) {
                val newExp = body.expiresAt
                    ?: body.expiresIn?.let { (System.currentTimeMillis() / 1000L) + it }
                tokenStore.saveSessionTokens(newAccess, body.refreshToken ?: refreshToken, newExp)
                true
            } else {
                false
            }
        } catch (_: Exception) {
            false
        }
    }
}
