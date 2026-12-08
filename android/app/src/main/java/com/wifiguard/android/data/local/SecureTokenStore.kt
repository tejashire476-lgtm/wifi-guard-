package com.wifiguard.android.data.local

import android.content.Context
import android.content.SharedPreferences
import com.wifiguard.android.security.SafeLogger
import com.wifiguard.android.security.TokenCipher

/**
 * Persists encrypted session tokens only, backed by Android Keystore AES-256-GCM encryption.
 * Never logs or persists plaintext passwords.
 */
class SecureTokenStore(
    context: Context,
    private val cipher: TokenCipher
) {
    private val prefs: SharedPreferences = context.getSharedPreferences(
        PREFS_NAME,
        Context.MODE_PRIVATE
    )

    fun saveSessionTokens(accessToken: String, refreshToken: String?, expiresAtEpochSeconds: Long?) {
        val encryptedAccess = cipher.encrypt(accessToken)
        val encryptedRefresh = refreshToken?.takeIf { it.isNotBlank() }?.let { cipher.encrypt(it) }

        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, encryptedAccess)
            .putString(KEY_REFRESH_TOKEN, encryptedRefresh)
            .putLong(KEY_EXPIRES_AT, expiresAtEpochSeconds ?: -1L)
            .apply()
    }

    fun getAccessToken(): String? {
        val encoded = prefs.getString(KEY_ACCESS_TOKEN, null) ?: return null
        return try {
            cipher.decrypt(encoded)
        } catch (err: Exception) {
            SafeLogger.warn("SecureTokenStore", "Failed to decrypt access token; clearing session", err)
            clearTokens()
            null
        }
    }

    fun getRefreshToken(): String? {
        val encoded = prefs.getString(KEY_REFRESH_TOKEN, null) ?: return null
        return try {
            cipher.decrypt(encoded)
        } catch (_: Exception) {
            null
        }
    }

    fun getTokenExpiryEpochSeconds(): Long? {
        val exp = prefs.getLong(KEY_EXPIRES_AT, -1L)
        return if (exp > 0L) exp else null
    }

    fun isTokenLocallyExpired(nowEpochSeconds: Long = System.currentTimeMillis() / 1000L): Boolean {
        val exp = getTokenExpiryEpochSeconds() ?: return false
        return exp <= nowEpochSeconds
    }

    fun hasValidAccessToken(): Boolean {
        val token = getAccessToken() ?: return false
        if (token.isBlank()) return false
        return !isTokenLocallyExpired()
    }

    fun clearTokens() {
        prefs.edit().clear().apply()
    }

    companion object {
        private const val PREFS_NAME = "wifi_guard_secure_session"
        private const val KEY_ACCESS_TOKEN = "enc_access_token"
        private const val KEY_REFRESH_TOKEN = "enc_refresh_token"
        private const val KEY_EXPIRES_AT = "token_expires_at"
    }
}
