package com.nisflow.firefleet.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nisflow.firefleet.core.model.AppThemeMode
import com.nisflow.firefleet.core.model.UserPreferencesState
import com.nisflow.firefleet.ui.theme.EmberDanger
import com.nisflow.firefleet.ui.theme.EmberOrange

@Composable
fun SettingsScreen(
    prefs: UserPreferencesState,
    pendingOutboxCount: Int,
    onSetTheme: (AppThemeMode) -> Unit,
    onSetHideBalances: (Boolean) -> Unit,
    onSetBiometricLock: (Boolean) -> Unit,
    onSetPrivacyScreen: (Boolean) -> Unit,
    onSetWidgetTransparent: (Boolean) -> Unit,
    onExportCsv: () -> Unit,
    onImportCsv: () -> Unit,
    onExportBackup: () -> Unit,
    onRestoreBackup: () -> Unit,
    onConnectCloud: (url: String, key: String, email: String, password: String) -> Unit,
    onSyncNow: () -> Unit,
    onDisconnectCloud: () -> Unit,
    onResetAllData: () -> Unit
) {
    var showCloudDialog by remember { mutableStateOf(false) }
    var showResetDialog by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Settings", fontSize = 22.sp, fontWeight = FontWeight.Black)

        // Appearance & Material You
        SettingsCard("APPEARANCE & WIDGETS") {
            Text("Theme Palette", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                AppThemeMode.entries.forEach { mode ->
                    FilterChip(
                        selected = prefs.themeMode == mode,
                        onClick = { onSetTheme(mode) },
                        label = { Text(mode.label, fontSize = 11.sp) }
                    )
                }
            }
            ToggleRow("Transparent Home Widget", "Blend widget over wallpaper", prefs.widgetTransparentBg, onSetWidgetTransparent)
        }

        // Security & Privacy
        SettingsCard("SECURITY & PRIVACY") {
            ToggleRow("Biometric App Lock", "Require fingerprint or PIN on open", prefs.biometricLockEnabled, onSetBiometricLock)
            ToggleRow("Hide Balances", "Mask daily allowance and totals", prefs.hideBalances, onSetHideBalances)
            ToggleRow("Hide in Android Recents", "Prevent app switcher screenshots", prefs.privacyScreenEnabled, onSetPrivacyScreen)
        }

        // Optional Cloud Sync
        SettingsCard("OPTIONAL CLOUD SYNC") {
            if (prefs.cloudUserId == null) {
                Text(
                    "Running 100% locally in offline-first mode. Connect Supabase anytime for multi-device sync.",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Button(
                    onClick = { showCloudDialog = true },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberOrange),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Connect Cloud Sync")
                }
            } else {
                Text("Connected: ${prefs.cloudEmail ?: prefs.cloudUserId}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                Text("Queued changes: $pendingOutboxCount", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(onClick = onSyncNow, modifier = Modifier.weight(1f)) { Text("Sync Now") }
                    OutlinedButton(onClick = onDisconnectCloud, modifier = Modifier.weight(1f)) { Text("Disconnect") }
                }
            }
        }

        // Data Portability
        SettingsCard("BACKUP & PORTABILITY") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onExportCsv, modifier = Modifier.weight(1f)) { Text("Export CSV", fontSize = 12.sp) }
                OutlinedButton(onClick = onImportCsv, modifier = Modifier.weight(1f)) { Text("Import CSV", fontSize = 12.sp) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onExportBackup, modifier = Modifier.weight(1f)) { Text("JSON Backup", fontSize = 12.sp) }
                OutlinedButton(onClick = onRestoreBackup, modifier = Modifier.weight(1f)) { Text("Restore JSON", fontSize = 12.sp) }
            }
            OutlinedButton(
                onClick = { showResetDialog = true },
                colors = ButtonDefaults.outlinedButtonColors(contentColor = EmberDanger),
                border = BorderStroke(1.dp, EmberDanger.copy(alpha = 0.4f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Reset All Local Data")
            }
        }

        Text(
            "FireFleet Android v2.0.0 · Buckwheat-Grade Safe-to-Spend Engine · NisFlow Finance",
            fontSize = 11.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(vertical = 8.dp)
        )
    }

    if (showCloudDialog) {
        CloudSyncDialog(
            initialUrl = prefs.supabaseUrl.orEmpty(),
            initialKey = prefs.supabaseAnonKey.orEmpty(),
            onDismiss = { showCloudDialog = false },
            onConnect = { u, k, e, p ->
                onConnectCloud(u, k, e, p)
                showCloudDialog = false
            }
        )
    }

    if (showResetDialog) {
        AlertDialog(
            onDismissRequest = { showResetDialog = false },
            title = { Text("Reset all local data?") },
            text = { Text("This deletes all budgets, transactions, and custom tags stored on this device.") },
            confirmButton = {
                Button(
                    onClick = {
                        onResetAllData()
                        showResetDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = EmberDanger)
                ) { Text("Delete Everything") }
            },
            dismissButton = { TextButton(onClick = { showResetDialog = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
            content()
        }
    }
}

@Composable
private fun ToggleRow(title: String, subtitle: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onCheckedChange(!checked) },
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(Modifier.weight(1f)) {
            Text(title, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Text(subtitle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}

@Composable
private fun CloudSyncDialog(
    initialUrl: String,
    initialKey: String,
    onDismiss: () -> Unit,
    onConnect: (String, String, String, String) -> Unit
) {
    var url by remember { mutableStateOf(initialUrl.ifBlank { "https://your-project.supabase.co" }) }
    var key by remember { mutableStateOf(initialKey) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Connect Supabase Sync") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(value = url, onValueChange = { url = it }, label = { Text("Supabase URL") }, singleLine = true)
                OutlinedTextField(value = key, onValueChange = { key = it }, label = { Text("Publishable / Anon Key") }, singleLine = true)
                OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, singleLine = true)
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Password (leave blank for Magic Link)") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true
                )
            }
        },
        confirmButton = {
            Button(
                enabled = url.isNotBlank() && key.isNotBlank() && email.isNotBlank(),
                onClick = { onConnect(url, key, email, password) }
            ) { Text("Connect") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
