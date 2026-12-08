package com.wifiguard.android.security

import java.net.URI

sealed class ValidationResult {
    data object Valid : ValidationResult()
    data class Invalid(val reason: String) : ValidationResult()
}

object SecurityValidators {
    private val EMAIL_REGEX = Regex("^[A-Za-z0-9+_.-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")
    private val REG_ID_REGEX = Regex("^[A-Za-z0-9_-]{8,128}$")

    fun validateHttpsUrl(rawUrl: String): ValidationResult {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) {
            return ValidationResult.Invalid("Server URL cannot be empty.")
        }
        val uri = try {
            URI(trimmed)
        } catch (_: Exception) {
            return ValidationResult.Invalid("Malformed URL format.")
        }
        val scheme = uri.scheme?.lowercase()
        if (scheme != "https") {
            return ValidationResult.Invalid("Only HTTPS URLs are permitted for WiFi Guard communication.")
        }
        if (uri.host.isNullOrBlank()) {
            return ValidationResult.Invalid("URL must include a valid hostname.")
        }
        return ValidationResult.Valid
    }

    fun normalizeBaseUrl(rawUrl: String): String {
        val trimmed = rawUrl.trim()
        return if (trimmed.endsWith("/")) trimmed else "$trimmed/"
    }

    fun validateEmail(email: String): ValidationResult {
        val trimmed = email.trim()
        return if (EMAIL_REGEX.matches(trimmed)) {
            ValidationResult.Valid
        } else {
            ValidationResult.Invalid("Enter a valid email address.")
        }
    }

    fun validateRegistrationId(registrationId: String): ValidationResult {
        return if (REG_ID_REGEX.matches(registrationId.trim())) {
            ValidationResult.Valid
        } else {
            ValidationResult.Invalid("Invalid registration identifier format.")
        }
    }
}
