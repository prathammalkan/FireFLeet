package com.nisflow.firefleet.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import com.nisflow.firefleet.core.model.AppThemeMode

private val EmberDarkColorScheme = darkColorScheme(
    primary = EmberOrange,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF2E1A0C),
    onPrimaryContainer = Color(0xFFFFDBC7),
    secondary = EmberSafe,
    onSecondary = Color.White,
    background = EmberBgDark,
    onBackground = Color.White,
    surface = EmberSurfaceDark,
    onSurface = Color.White,
    surfaceVariant = EmberSurfaceVariantDark,
    onSurfaceVariant = EmberTextSecondaryDark,
    outline = EmberOutlineDark,
    error = EmberDanger,
    onError = Color.White,
)

private val AmoledColorScheme = darkColorScheme(
    primary = EmberOrange,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF2B180B),
    onPrimaryContainer = Color(0xFFFFDBC7),
    secondary = EmberSafe,
    onSecondary = Color.White,
    background = AmoledBg,
    onBackground = Color.White,
    surface = AmoledSurface,
    onSurface = Color.White,
    surfaceVariant = AmoledSurfaceVariant,
    onSurfaceVariant = EmberTextSecondaryDark,
    outline = EmberOutlineDark,
    error = EmberDanger,
    onError = Color.White,
)

private val CleanLightColorScheme = lightColorScheme(
    primary = EmberOrangeDark,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFEDD5),
    onPrimaryContainer = Color(0xFF7C2D12),
    secondary = Color(0xFF16A34A),
    onSecondary = Color.White,
    background = LightBg,
    onBackground = LightTextPrimary,
    surface = LightSurface,
    onSurface = LightTextPrimary,
    surfaceVariant = LightSurfaceVariant,
    onSurfaceVariant = LightTextSecondary,
    outline = LightOutline,
    error = Color(0xFFDC2626),
    onError = Color.White,
)

@Composable
fun FireFleetTheme(
    themeMode: AppThemeMode = AppThemeMode.EMBER_DARK,
    content: @Composable () -> Unit
) {
    val systemDark = isSystemInDarkTheme()
    val context = LocalContext.current

    val colorScheme = when (themeMode) {
        AppThemeMode.MATERIAL_YOU -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (systemDark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
            } else {
                if (systemDark) EmberDarkColorScheme else CleanLightColorScheme
            }
        }
        AppThemeMode.EMBER_DARK -> EmberDarkColorScheme
        AppThemeMode.AMOLED_BLACK -> AmoledColorScheme
        AppThemeMode.CLEAN_LIGHT -> CleanLightColorScheme
    }

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content
    )
}
