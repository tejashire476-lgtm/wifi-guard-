package com.wifiguard.android.monitoring

import android.os.Environment
import android.os.StatFs
import com.wifiguard.android.domain.models.StorageInfo
import java.time.Instant
import kotlin.math.roundToInt

/**
 * Reads system internal storage volume capacity using official StatFs APIs.
 * Never inspects private files or directories belonging to other applications.
 */
class StorageMonitor {

    fun readStorageInfo(): StorageInfo {
        return try {
            val stat = StatFs(Environment.getDataDirectory().path)
            val total = stat.totalBytes
            val available = stat.availableBytes
            calculateStorageMetrics(total, available, Instant.now().toString())
        } catch (_: Exception) {
            StorageInfo(
                totalBytes = null,
                availableBytes = null,
                usedBytes = null,
                usagePercent = null,
                updatedAtIso = Instant.now().toString()
            )
        }
    }

    companion object {
        fun calculateStorageMetrics(
            totalBytes: Long,
            availableBytes: Long,
            updatedAtIso: String
        ): StorageInfo {
            if (totalBytes <= 0L || availableBytes < 0L || availableBytes > totalBytes) {
                return StorageInfo(
                    totalBytes = if (totalBytes > 0L) totalBytes else null,
                    availableBytes = if (availableBytes >= 0L) availableBytes else null,
                    usedBytes = null,
                    usagePercent = null,
                    updatedAtIso = updatedAtIso
                )
            }
            val usedBytes = totalBytes - availableBytes
            val usagePercent = ((usedBytes.toDouble() / totalBytes.toDouble()) * 10000.0)
                .roundToInt() / 100.0
            return StorageInfo(
                totalBytes = totalBytes,
                availableBytes = availableBytes,
                usedBytes = usedBytes,
                usagePercent = usagePercent,
                updatedAtIso = updatedAtIso
            )
        }
    }
}
