package com.wifiguard.android.workers

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.wifiguard.android.data.local.PreferencesDataStore
import com.wifiguard.android.data.local.SecureTokenStore
import com.wifiguard.android.data.repository.DeviceTelemetryRepository
import com.wifiguard.android.data.repository.MobileDeviceRepository
import com.wifiguard.android.data.repository.RepoOutcome
import com.wifiguard.android.monitoring.BatteryMonitor
import com.wifiguard.android.monitoring.DeviceInfoProvider
import com.wifiguard.android.monitoring.NetworkStatusMonitor
import com.wifiguard.android.monitoring.PermissionManager
import com.wifiguard.android.monitoring.StorageMonitor
import com.wifiguard.android.security.AndroidKeystoreCipher
import com.wifiguard.android.security.SafeLogger
import java.util.concurrent.TimeUnit

/**
 * Controlled background synchronization worker using WorkManager constraints and exponential backoff.
 * Respects Android Doze/Battery restrictions; never promises continuous monitoring when restricted or closed.
 */
class DeviceSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val tokenStore = SecureTokenStore(applicationContext, AndroidKeystoreCipher())
        val prefsDataStore = PreferencesDataStore(applicationContext)
        val prefs = prefsDataStore.getSnapshot()

        if (!prefs.backgroundSyncEnabled || !prefs.registeredActive || !tokenStore.hasValidAccessToken()) {
            return Result.success()
        }

        val telemetryRepo = DeviceTelemetryRepository(
            deviceInfoProvider = DeviceInfoProvider(applicationContext),
            batteryMonitor = BatteryMonitor(applicationContext),
            storageMonitor = StorageMonitor(),
            networkStatusMonitor = NetworkStatusMonitor(applicationContext),
            permissionManager = PermissionManager(applicationContext)
        )
        val mobileRepo = MobileDeviceRepository(
            tokenStore = tokenStore,
            preferencesDataStore = prefsDataStore
        )

        val snapshot = telemetryRepo.collectSnapshot()
        return when (val outcome = mobileRepo.syncDevice(snapshot, trigger = "background")) {
            is RepoOutcome.Success -> {
                SafeLogger.info("DeviceSyncWorker", "Background telemetry sync completed")
                Result.success()
            }
            is RepoOutcome.Unauthorized, is RepoOutcome.Forbidden, is RepoOutcome.Conflict -> {
                SafeLogger.warn("DeviceSyncWorker", "Background sync halted: non-retryable auth/state response")
                Result.failure()
            }
            is RepoOutcome.Failure -> {
                if (outcome.isTransient) {
                    SafeLogger.warn("DeviceSyncWorker", "Transient sync failure; scheduling backoff retry")
                    Result.retry()
                } else {
                    Result.failure()
                }
            }
        }
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "wifi_guard_periodic_device_sync"

        fun schedulePeriodicSync(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .setRequiresBatteryNotLow(true)
                .build()

            val request = PeriodicWorkRequestBuilder<DeviceSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                request
            )
        }

        fun cancelPeriodicSync(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_WORK_NAME)
        }
    }
}
