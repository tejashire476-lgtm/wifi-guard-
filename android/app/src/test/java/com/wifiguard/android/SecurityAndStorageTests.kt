package com.wifiguard.android

import com.wifiguard.android.monitoring.StorageMonitor
import com.wifiguard.android.security.SafeLogger
import com.wifiguard.android.security.SecurityValidators
import com.wifiguard.android.security.ValidationResult
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SecurityAndStorageTests {

    @Test
    fun `validateHttpsUrl rejects http and malformed URLs while accepting https`() {
        assertTrue(SecurityValidators.validateHttpsUrl("https://api.wifiguard.example.com") is ValidationResult.Valid)
        assertTrue(SecurityValidators.validateHttpsUrl("http://api.wifiguard.example.com") is ValidationResult.Invalid)
        assertTrue(SecurityValidators.validateHttpsUrl("ftp://example.com") is ValidationResult.Invalid)
        assertTrue(SecurityValidators.validateHttpsUrl("not-a-url") is ValidationResult.Invalid)
    }

    @Test
    fun `safeLogger redacts bearer tokens, JWTs, and JSON credential fields`() {
        val sampleJwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123456"
        val raw = "Authorization: Bearer $sampleJwt {\"password\":\"s3cret\",\"access_token\":\"$sampleJwt\"}"
        val cleaned = SafeLogger.redact(raw)

        assertFalse(cleaned.contains(sampleJwt))
        assertFalse(cleaned.contains("s3cret"))
        assertTrue(cleaned.contains("[REDACTED]"))
    }

    @Test
    fun `calculateStorageMetrics computes exact used bytes and percentage and rejects impossible values`() {
        val valid = StorageMonitor.calculateStorageMetrics(
            totalBytes = 100_000_000_000L,
            availableBytes = 25_000_000_000L,
            updatedAtIso = "2026-12-08T12:00:00Z"
        )
        assertEquals(75_000_000_000L, valid.usedBytes)
        assertEquals(75.0, valid.usagePercent!!, 0.01)

        val impossible = StorageMonitor.calculateStorageMetrics(
            totalBytes = 1000L,
            availableBytes = 2000L,
            updatedAtIso = "2026-12-08T12:00:00Z"
        )
        assertNull(impossible.usedBytes)
        assertNull(impossible.usagePercent)
    }
}
