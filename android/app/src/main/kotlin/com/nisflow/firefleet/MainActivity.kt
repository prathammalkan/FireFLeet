package com.nisflow.firefleet

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Analytics
import androidx.compose.material.icons.filled.Calculate
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nisflow.firefleet.security.BiometricLockHelper
import com.nisflow.firefleet.ui.AppTab
import com.nisflow.firefleet.ui.FireFleetViewModel
import com.nisflow.firefleet.ui.screens.AnalyticsScreen
import com.nisflow.firefleet.ui.screens.CalculatorHomeScreen
import com.nisflow.firefleet.ui.screens.HistoryScreen
import com.nisflow.firefleet.ui.screens.OnboardingSetupScreen
import com.nisflow.firefleet.ui.screens.SettingsScreen
import com.nisflow.firefleet.ui.theme.EmberOrange
import com.nisflow.firefleet.ui.theme.FireFleetTheme
import kotlinx.coroutines.launch
import java.time.LocalDate

class MainActivity : FragmentActivity() {
    private val viewModel: FireFleetViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)

        setContent {
            val state by viewModel.uiState.collectAsStateWithLifecycle()
            val selectedTab by viewModel.selectedTab.collectAsStateWithLifecycle()
            val carryOverMinor by viewModel.carryOverMinorForNextSetup.collectAsStateWithLifecycle()
            val lastDeleted by viewModel.lastDeletedTx.collectAsStateWithLifecycle()
            val statusBanner by viewModel.statusBanner.collectAsStateWithLifecycle()

            var isUnlocked by remember {
                mutableStateOf(!state.prefs.biometricLockEnabled || !BiometricLockHelper.canAuthenticate(this))
            }

            // Enforce Android Recents Privacy Blur (FLAG_SECURE) dynamically
            LaunchedEffect(state.prefs.privacyScreenEnabled) {
                if (state.prefs.privacyScreenEnabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                }
            }

            // Trigger biometric prompt on cold start when lock is enabled
            LaunchedEffect(Unit) {
                if (state.prefs.biometricLockEnabled && BiometricLockHelper.canAuthenticate(this@MainActivity)) {
                    BiometricLockHelper.authenticate(
                        activity = this@MainActivity,
                        onSuccess = { isUnlocked = true },
                        onError = { isUnlocked = false }
                    )
                }
            }

            val scope = rememberCoroutineScope()
            val snackbarHostState = remember { SnackbarHostState() }

            val exportCsvLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.CreateDocument("text/csv")
            ) { uri: Uri? ->
                if (uri != null) {
                    scope.launch {
                        val csv = viewModel.repo.exportCsv()
                        contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(csv) }
                        snackbarHostState.showSnackbar("Exported CSV successfully")
                    }
                }
            }

            val exportJsonLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.CreateDocument("application/json")
            ) { uri: Uri? ->
                if (uri != null) {
                    scope.launch {
                        val jsonStr = viewModel.repo.exportJsonBackup()
                        contentResolver.openOutputStream(uri)?.bufferedWriter()?.use { it.write(jsonStr) }
                        snackbarHostState.showSnackbar("Backup JSON saved")
                    }
                }
            }

            val importCsvLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.OpenDocument()
            ) { uri: Uri? ->
                if (uri != null) {
                    scope.launch {
                        val text = contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
                        viewModel.importCsv(text)
                    }
                }
            }

            val restoreJsonLauncher = rememberLauncherForActivityResult(
                ActivityResultContracts.OpenDocument()
            ) { uri: Uri? ->
                if (uri != null) {
                    scope.launch {
                        val text = contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
                        viewModel.restoreBackup(text)
                    }
                }
            }

            LaunchedEffect(lastDeleted) {
                val tx = lastDeleted ?: return@LaunchedEffect
                val res = snackbarHostState.showSnackbar(
                    message = "Transaction deleted (${tx.categorySlug})",
                    actionLabel = "Undo",
                    duration = SnackbarDuration.Short
                )
                if (res == SnackbarResult.ActionPerformed) {
                    viewModel.undoLastDelete()
                } else {
                    viewModel.clearUndo()
                }
            }

            LaunchedEffect(statusBanner) {
                val msg = statusBanner ?: return@LaunchedEffect
                snackbarHostState.showSnackbar(msg, duration = SnackbarDuration.Short)
                viewModel.clearBanner()
            }

            FireFleetTheme(themeMode = state.prefs.themeMode) {
                if (!isUnlocked) {
                    BiometricLockGate(
                        onUnlock = {
                            BiometricLockHelper.authenticate(
                                activity = this@MainActivity,
                                onSuccess = { isUnlocked = true },
                                onError = { }
                            )
                        }
                    )
                } else if (state.activeBudget == null) {
                    Scaffold(snackbarHost = { SnackbarHost(snackbarHostState) }) { padding ->
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(padding)
                        ) {
                            OnboardingSetupScreen(
                                carryOverMinor = carryOverMinor,
                                onCreateBudget = { expr, currency, period, endDate, strategy, includeCarry ->
                                    viewModel.createBudget(expr, currency, period, endDate, strategy, includeCarry)
                                }
                            )
                        }
                    }
                } else {
                    val activeBudget = state.activeBudget!!
                    Scaffold(
                        snackbarHost = { SnackbarHost(snackbarHostState) },
                        bottomBar = {
                            NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                                NavigationBarItem(
                                    selected = selectedTab == AppTab.CALCULATOR,
                                    onClick = { viewModel.selectTab(AppTab.CALCULATOR) },
                                    icon = { Icon(Icons.Filled.Calculate, contentDescription = null) },
                                    label = { Text("Budget") }
                                )
                                NavigationBarItem(
                                    selected = selectedTab == AppTab.HISTORY,
                                    onClick = { viewModel.selectTab(AppTab.HISTORY) },
                                    icon = { Icon(Icons.Filled.History, contentDescription = null) },
                                    label = { Text("History") }
                                )
                                NavigationBarItem(
                                    selected = selectedTab == AppTab.ANALYTICS,
                                    onClick = { viewModel.selectTab(AppTab.ANALYTICS) },
                                    icon = { Icon(Icons.Filled.Analytics, contentDescription = null) },
                                    label = { Text("Charts") }
                                )
                                NavigationBarItem(
                                    selected = selectedTab == AppTab.SETTINGS,
                                    onClick = { viewModel.selectTab(AppTab.SETTINGS) },
                                    icon = { Icon(Icons.Filled.Settings, contentDescription = null) },
                                    label = { Text("Settings") }
                                )
                            }
                        }
                    ) { innerPadding ->
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(innerPadding)
                        ) {
                            when (selectedTab) {
                                AppTab.CALCULATOR -> CalculatorHomeScreen(
                                    budget = activeBudget,
                                    transactions = state.transactions,
                                    categories = state.categories,
                                    quickPresets = state.quickPresets,
                                    hideBalances = state.prefs.hideBalances,
                                    pendingOutboxCount = state.pendingOutboxCount,
                                    onToggleHideBalances = {
                                        viewModel.setHideBalances(!state.prefs.hideBalances)
                                    },
                                    onLogTransaction = { amt, tag, note, type ->
                                        viewModel.logTransaction(amt, tag, note, type)
                                    },
                                    onTopUp = viewModel::topUpBudget,
                                    onUpdateCycle = viewModel::updateCycle,
                                    onFinishEarly = { carry -> viewModel.finishEarly(carry) },
                                    onCreateTag = viewModel::createTag,
                                    onOpenHistory = { viewModel.selectTab(AppTab.HISTORY) }
                                )

                                AppTab.HISTORY -> HistoryScreen(
                                    budget = activeBudget,
                                    pastBudgets = state.pastBudgets,
                                    transactions = state.transactions,
                                    categories = state.categories,
                                    hideBalances = state.prefs.hideBalances,
                                    onEditTransaction = viewModel::editTransaction,
                                    onDeleteTransaction = viewModel::deleteTransaction
                                )

                                AppTab.ANALYTICS -> AnalyticsScreen(
                                    budget = activeBudget,
                                    transactions = state.transactions,
                                    categories = state.categories,
                                    hideBalances = state.prefs.hideBalances
                                )

                                AppTab.SETTINGS -> SettingsScreen(
                                    prefs = state.prefs,
                                    pendingOutboxCount = state.pendingOutboxCount,
                                    onSetTheme = viewModel::setThemeMode,
                                    onSetHideBalances = viewModel::setHideBalances,
                                    onSetBiometricLock = viewModel::setBiometricLock,
                                    onSetPrivacyScreen = viewModel::setPrivacyScreen,
                                    onSetWidgetTransparent = viewModel::setWidgetTransparent,
                                    onExportCsv = {
                                        exportCsvLauncher.launch("firefleet-${LocalDate.now()}.csv")
                                    },
                                    onImportCsv = {
                                        importCsvLauncher.launch(arrayOf("text/csv", "text/comma-separated-values", "*/*"))
                                    },
                                    onExportBackup = {
                                        exportJsonLauncher.launch("firefleet-backup-${LocalDate.now()}.json")
                                    },
                                    onRestoreBackup = {
                                        restoreJsonLauncher.launch(arrayOf("application/json", "*/*"))
                                    },
                                    onConnectCloud = viewModel::connectCloudAccount,
                                    onSyncNow = viewModel::syncNow,
                                    onDisconnectCloud = viewModel::disconnectCloud,
                                    onResetAllData = viewModel::resetAllData
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLinkIntent(intent)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val tabExtra = intent?.getStringExtra("tab") ?: return
        when (tabExtra) {
            "history" -> viewModel.selectTab(AppTab.HISTORY)
            "analytics" -> viewModel.selectTab(AppTab.ANALYTICS)
            "settings" -> viewModel.selectTab(AppTab.SETTINGS)
            else -> viewModel.selectTab(AppTab.CALCULATOR)
        }
    }
}

@Composable
private fun BiometricLockGate(onUnlock: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Icon(
            Icons.Filled.Fingerprint,
            contentDescription = null,
            tint = EmberOrange,
            modifier = Modifier.size(64.dp)
        )
        Text(
            "FireFleet Locked",
            fontSize = 24.sp,
            fontWeight = FontWeight.Black,
            color = MaterialTheme.colorScheme.onBackground,
            modifier = Modifier.padding(top = 16.dp, bottom = 8.dp)
        )
        Text(
            "Verify with fingerprint or device PIN",
            fontSize = 14.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(bottom = 24.dp)
        )
        Button(
            onClick = onUnlock,
            colors = ButtonDefaults.buttonColors(containerColor = EmberOrange),
            shape = RoundedCornerShape(16.dp)
        ) {
            Text("Unlock", fontWeight = FontWeight.Bold)
        }
    }
}
