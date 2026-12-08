package com.wifiguard.android.data.local

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.wifiguard.android.BuildConfig
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import java.util.UUID

private val Context.wifiGuardDataStore: DataStore<Preferences> by preferencesDataStore(
    name = "wifi_guard_preferences"
)

data class AppPreferencesState(
    val apiBaseUrl: String,
    val supabaseUrl: String,
    val supabasePublishableKey: String,
    val registrationId: String?,
    val registeredActive: Boolean,
    val lastSyncAtIso: String?,
    val lastSyncStatus: String?,
    val lastSyncError: String?,
    val backgroundSyncEnabled: Boolean,
    val cachedUserEmail: String?,
    val cachedUserRole: String?
)

/**
 * Stores ONLY non-secret operational settings & status metadata via Jetpack DataStore.
 * Authentication tokens and sensitive secrets never enter DataStore.
 */
class PreferencesDataStore(private val context: Context) {

    val stateFlow: Flow<AppPreferencesState> = context.wifiGuardDataStore.data.map { prefs ->
        AppPreferencesState(
            apiBaseUrl = prefs[KEY_API_BASE_URL] ?: BuildConfig.DEFAULT_API_BASE_URL,
            supabaseUrl = prefs[KEY_SUPABASE_URL] ?: BuildConfig.DEFAULT_SUPABASE_URL,
            supabasePublishableKey = prefs[KEY_SUPABASE_PUBLISHABLE_KEY]
                ?: BuildConfig.DEFAULT_SUPABASE_PUBLISHABLE_KEY,
            registrationId = prefs[KEY_REGISTRATION_ID],
            registeredActive = prefs[KEY_REGISTERED_ACTIVE] ?: false,
            lastSyncAtIso = prefs[KEY_LAST_SYNC_AT],
            lastSyncStatus = prefs[KEY_LAST_SYNC_STATUS],
            lastSyncError = prefs[KEY_LAST_SYNC_ERROR],
            backgroundSyncEnabled = prefs[KEY_BACKGROUND_SYNC_ENABLED] ?: false,
            cachedUserEmail = prefs[KEY_USER_EMAIL],
            cachedUserRole = prefs[KEY_USER_ROLE]
        )
    }

    suspend fun getSnapshot(): AppPreferencesState = stateFlow.first()

    suspend fun getOrCreateStableRegistrationId(): String {
        val current = context.wifiGuardDataStore.data.first()[KEY_REGISTRATION_ID]
        if (!current.isNullOrBlank()) return current

        val generated = "wg-android-${UUID.randomUUID().toString().replace("-", "").take(16)}"
        context.wifiGuardDataStore.edit { prefs ->
            prefs[KEY_REGISTRATION_ID] = generated
        }
        return generated
    }

    suspend fun saveEndpointsConfig(
        apiBaseUrl: String,
        supabaseUrl: String,
        supabasePublishableKey: String
    ) {
        context.wifiGuardDataStore.edit { prefs ->
            prefs[KEY_API_BASE_URL] = apiBaseUrl.trim()
            prefs[KEY_SUPABASE_URL] = supabaseUrl.trim()
            prefs[KEY_SUPABASE_PUBLISHABLE_KEY] = supabasePublishableKey.trim()
        }
    }

    suspend fun saveUserSummary(email: String?, role: String?) {
        context.wifiGuardDataStore.edit { prefs ->
            if (email != null) prefs[KEY_USER_EMAIL] = email else prefs.remove(KEY_USER_EMAIL)
            if (role != null) prefs[KEY_USER_ROLE] = role else prefs.remove(KEY_USER_ROLE)
        }
    }

    suspend fun saveRegistrationState(registrationId: String, active: Boolean) {
        context.wifiGuardDataStore.edit { prefs ->
            prefs[KEY_REGISTRATION_ID] = registrationId
            prefs[KEY_REGISTERED_ACTIVE] = active
        }
    }

    suspend fun saveSyncResult(status: String, lastSyncAtIso: String?, errorMessage: String?) {
        context.wifiGuardDataStore.edit { prefs ->
            prefs[KEY_LAST_SYNC_STATUS] = status
            if (lastSyncAtIso != null) prefs[KEY_LAST_SYNC_AT] = lastSyncAtIso
            if (errorMessage != null) prefs[KEY_LAST_SYNC_ERROR] = errorMessage
            else prefs.remove(KEY_LAST_SYNC_ERROR)
        }
    }

    suspend fun setBackgroundSyncEnabled(enabled: Boolean) {
        context.wifiGuardDataStore.edit { prefs ->
            prefs[KEY_BACKGROUND_SYNC_ENABLED] = enabled
        }
    }

    suspend fun clearSessionState() {
        context.wifiGuardDataStore.edit { prefs ->
            prefs.remove(KEY_USER_EMAIL)
            prefs.remove(KEY_USER_ROLE)
        }
    }

    companion object {
        private val KEY_API_BASE_URL = stringPreferencesKey("api_base_url")
        private val KEY_SUPABASE_URL = stringPreferencesKey("supabase_url")
        private val KEY_SUPABASE_PUBLISHABLE_KEY = stringPreferencesKey("supabase_publishable_key")
        private val KEY_REGISTRATION_ID = stringPreferencesKey("registration_id")
        private val KEY_REGISTERED_ACTIVE = booleanPreferencesKey("registered_active")
        private val KEY_LAST_SYNC_AT = stringPreferencesKey("last_sync_at")
        private val KEY_LAST_SYNC_STATUS = stringPreferencesKey("last_sync_status")
        private val KEY_LAST_SYNC_ERROR = stringPreferencesKey("last_sync_error")
        private val KEY_BACKGROUND_SYNC_ENABLED = booleanPreferencesKey("background_sync_enabled")
        private val KEY_USER_EMAIL = stringPreferencesKey("user_email")
        private val KEY_USER_ROLE = stringPreferencesKey("user_role")
    }
}
