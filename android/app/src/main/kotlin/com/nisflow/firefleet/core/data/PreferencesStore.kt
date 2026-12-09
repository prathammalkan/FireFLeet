package com.nisflow.firefleet.core.data

import android.content.Context
import android.content.SharedPreferences
import com.nisflow.firefleet.core.model.AppThemeMode
import com.nisflow.firefleet.core.model.UserPreferencesState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class PreferencesStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences("firefleet_prefs", Context.MODE_PRIVATE)

    private val _state = MutableStateFlow(readState())
    val state: StateFlow<UserPreferencesState> = _state.asStateFlow()

    private fun readState(): UserPreferencesState {
        val themeName = prefs.getString(KEY_THEME, AppThemeMode.EMBER_DARK.name)
        val theme = runCatching { AppThemeMode.valueOf(themeName ?: AppThemeMode.EMBER_DARK.name) }
            .getOrDefault(AppThemeMode.EMBER_DARK)

        return UserPreferencesState(
            themeMode = theme,
            hideBalances = prefs.getBoolean(KEY_HIDE_BALANCES, false),
            biometricLockEnabled = prefs.getBoolean(KEY_BIOMETRIC, false),
            privacyScreenEnabled = prefs.getBoolean(KEY_PRIVACY_SCREEN, false),
            widgetTransparentBg = prefs.getBoolean(KEY_WIDGET_TRANSPARENT, false),
            cloudEmail = prefs.getString(KEY_CLOUD_EMAIL, null),
            cloudUserId = prefs.getString(KEY_CLOUD_UID, null),
            supabaseUrl = prefs.getString(KEY_SUPABASE_URL, null),
            supabaseAnonKey = prefs.getString(KEY_SUPABASE_KEY, null),
            lastSyncedIso = prefs.getString(KEY_LAST_SYNC, null)
        )
    }

    fun getAccessToken(): String? = prefs.getString(KEY_ACCESS_TOKEN, null)
    fun getRefreshToken(): String? = prefs.getString(KEY_REFRESH_TOKEN, null)

    fun saveCloudSession(
        supabaseUrl: String,
        anonKey: String,
        userId: String,
        email: String,
        accessToken: String,
        refreshToken: String
    ) {
        prefs.edit()
            .putString(KEY_SUPABASE_URL, supabaseUrl.trimEnd('/'))
            .putString(KEY_SUPABASE_KEY, anonKey)
            .putString(KEY_CLOUD_UID, userId)
            .putString(KEY_CLOUD_EMAIL, email)
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .apply()
        _state.value = readState()
    }

    fun clearCloudSession() {
        prefs.edit()
            .remove(KEY_CLOUD_UID)
            .remove(KEY_CLOUD_EMAIL)
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_LAST_SYNC)
            .apply()
        _state.value = readState()
    }

    fun updateLastSynced(iso: String) {
        prefs.edit().putString(KEY_LAST_SYNC, iso).apply()
        _state.value = readState()
    }

    fun setThemeMode(mode: AppThemeMode) {
        prefs.edit().putString(KEY_THEME, mode.name).apply()
        _state.value = readState()
    }

    fun setHideBalances(hide: Boolean) {
        prefs.edit().putBoolean(KEY_HIDE_BALANCES, hide).apply()
        _state.value = readState()
    }

    fun setBiometricLock(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_BIOMETRIC, enabled).apply()
        _state.value = readState()
    }

    fun setPrivacyScreen(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_PRIVACY_SCREEN, enabled).apply()
        _state.value = readState()
    }

    fun setWidgetTransparentBg(transparent: Boolean) {
        prefs.edit().putBoolean(KEY_WIDGET_TRANSPARENT, transparent).apply()
        _state.value = readState()
    }

    companion object {
        private const val KEY_THEME = "theme_mode"
        private const val KEY_HIDE_BALANCES = "hide_balances"
        private const val KEY_BIOMETRIC = "biometric_lock"
        private const val KEY_PRIVACY_SCREEN = "privacy_screen"
        private const val KEY_WIDGET_TRANSPARENT = "widget_transparent"
        private const val KEY_CLOUD_EMAIL = "cloud_email"
        private const val KEY_CLOUD_UID = "cloud_uid"
        private const val KEY_SUPABASE_URL = "supabase_url"
        private const val KEY_SUPABASE_KEY = "supabase_key"
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_LAST_SYNC = "last_synced_iso"
    }
}
