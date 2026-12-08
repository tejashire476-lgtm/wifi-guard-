package com.wifiguard.android.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val CharcoalBg = Color(0xFF0B0F14)
val CharcoalSurface = Color(0xFF121820)
val CharcoalCard = Color(0xFF18222F)
val CharcoalBorder = Color(0xFF263445)

val NeonGreen = Color(0xFF10E88A)
val NeonGreenDim = Color(0xFF0B3B28)
val ElectricBlue = Color(0xFF38BDF8)
val ElectricBlueDim = Color(0xFF0E344D)

val TextPrimary = Color(0xFFF1F5F9)
val TextSecondary = Color(0xFF94A3B8)
val WarningAmber = Color(0xFFFBBF24)
val DangerRed = Color(0xFFF87171)

private val WiFiGuardDarkColors = darkColorScheme(
    primary = NeonGreen,
    onPrimary = Color(0xFF032114),
    primaryContainer = NeonGreenDim,
    onPrimaryContainer = NeonGreen,
    secondary = ElectricBlue,
    onSecondary = Color(0xFF052233),
    secondaryContainer = ElectricBlueDim,
    onSecondaryContainer = ElectricBlue,
    background = CharcoalBg,
    onBackground = TextPrimary,
    surface = CharcoalSurface,
    onSurface = TextPrimary,
    surfaceVariant = CharcoalCard,
    onSurfaceVariant = TextSecondary,
    outline = CharcoalBorder,
    error = DangerRed,
    onError = Color(0xFF2B0808)
)

private val WiFiGuardTypography = Typography(
    headlineMedium = TextStyle(
        fontWeight = FontWeight.Bold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
        color = TextPrimary
    ),
    titleLarge = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 18.sp,
        lineHeight = 24.sp,
        color = TextPrimary
    ),
    titleMedium = TextStyle(
        fontWeight = FontWeight.SemiBold,
        fontSize = 15.sp,
        lineHeight = 20.sp,
        color = TextPrimary
    ),
    bodyMedium = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        color = TextPrimary
    ),
    bodySmall = TextStyle(
        fontWeight = FontWeight.Normal,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = TextSecondary
    ),
    labelMedium = TextStyle(
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = TextSecondary
    )
)

@Composable
fun WiFiGuardTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = WiFiGuardDarkColors,
        typography = WiFiGuardTypography,
        content = content
    )
}
