package com.wifiguard.android.security

import android.util.Log

/**
 * Redacts JWTs, Bearer tokens, passwords, and API keys before emitting log output.
 */
object SafeLogger {
    private val SENSITIVE_PATTERNS = listOf(
        Regex("(?i)(bearer\\s+)[A-Za-z0-9._\\-]+"),
        Regex("eyJ[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}\\.[A-Za-z0-9_-]{8,}"),
        Regex("(?i)(\"(?:access_?token|refresh_?token|password|apikey|secret|authorization)\"\\s*:\\s*\")[^\"]*(\")")
    )

    fun redact(input: String): String {
        var sanitized = input
        sanitized = SENSITIVE_PATTERNS[0].replace(sanitized) { "${it.groupValues[1]}[REDACTED]" }
        sanitized = SENSITIVE_PATTERNS[1].replace(sanitized, "[REDACTED_JWT]")
        sanitized = SENSITIVE_PATTERNS[2].replace(sanitized) { "${it.groupValues[1]}[REDACTED]${it.groupValues[2]}" }
        return sanitized
    }

    fun info(tag: String, message: String) {
        runCatching { Log.i(tag, redact(message)) }
    }

    fun warn(tag: String, message: String, error: Throwable? = null) {
        val suffix = error?.message?.let { ": ${redact(it)}" }.orEmpty()
        runCatching { Log.w(tag, "${redact(message)}$suffix") }
    }

    fun error(tag: String, message: String, error: Throwable? = null) {
        val suffix = error?.message?.let { ": ${redact(it)}" }.orEmpty()
        runCatching { Log.e(tag, "${redact(message)}$suffix") }
    }
}
