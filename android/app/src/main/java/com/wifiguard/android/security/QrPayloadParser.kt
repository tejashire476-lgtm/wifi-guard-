package com.wifiguard.android.security

import org.json.JSONObject

data class ParsedPairingQrPayload(
    val sessionId: String,
    val pairingToken: String,
    val expiresAt: String
)

object QrPayloadParser {
    fun parsePairingQr(rawText: String): Result<ParsedPairingQrPayload> {
        val trimmed = rawText.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("QR payload is empty."))
        }
        return try {
            val json = JSONObject(trimmed)
            val type = json.optString("type", "")
            if (type != "wifiguard_pair_v1") {
                return Result.failure(IllegalArgumentException("Unrecognized WiFi Guard QR format."))
            }
            val sessionId = json.optString("sessionId", "").trim()
            val pairingToken = json.optString("pairingToken", "").trim()
            val expiresAt = json.optString("expiresAt", "").trim()

            if (sessionId.isEmpty() || pairingToken.length < 16 || expiresAt.isEmpty()) {
                return Result.failure(IllegalArgumentException("Pairing QR payload is missing required fields."))
            }
            Result.success(
                ParsedPairingQrPayload(
                    sessionId = sessionId,
                    pairingToken = pairingToken,
                    expiresAt = expiresAt
                )
            )
        } catch (err: Exception) {
            Result.failure(IllegalArgumentException("Invalid QR code JSON payload."))
        }
    }
}
