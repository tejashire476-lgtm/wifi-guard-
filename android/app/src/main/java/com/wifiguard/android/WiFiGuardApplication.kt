package com.wifiguard.android

import android.app.Application
import com.wifiguard.android.security.SafeLogger

class WiFiGuardApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        SafeLogger.info("WiFiGuardApp", "WiFi Guard Companion initialized")
    }
}
