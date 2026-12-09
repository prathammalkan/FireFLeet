package com.nisflow.firefleet.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.math.FinishBudgetSummary
import com.nisflow.firefleet.core.math.MoneyCalculator
import com.nisflow.firefleet.core.model.AppThemeMode
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.core.model.QuickPreset
import com.nisflow.firefleet.core.model.TransactionRecord
import com.nisflow.firefleet.core.model.UserPreferencesState
import com.nisflow.firefleet.core.sync.SupabaseCloudSync
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.LocalDate

enum class AppTab {
    CALCULATOR,
    HISTORY,
    ANALYTICS,
    SETTINGS
}

data class AppUiState(
    val activeBudget: BudgetRecord? = null,
    val pastBudgets: List<BudgetRecord> = emptyList(),
    val transactions: List<TransactionRecord> = emptyList(),
    val categories: List<CategoryRecord> = emptyList(),
    val quickPresets: List<QuickPreset> = emptyList(),
    val prefs: UserPreferencesState = UserPreferencesState(),
    val pendingOutboxCount: Int = 0
)

class FireFleetViewModel(application: Application) : AndroidViewModel(application) {
    val repo = FireFleetRepository.getInstance(application)

    private val _selectedTab = MutableStateFlow(AppTab.CALCULATOR)
    val selectedTab: StateFlow<AppTab> = _selectedTab.asStateFlow()

    private val _carryOverMinorForNextSetup = MutableStateFlow(0L)
    val carryOverMinorForNextSetup: StateFlow<Long> = _carryOverMinorForNextSetup.asStateFlow()

    private val _lastDeletedTx = MutableStateFlow<TransactionRecord?>(null)
    val lastDeletedTx: StateFlow<TransactionRecord?> = _lastDeletedTx.asStateFlow()

    private val _statusBanner = MutableStateFlow<String?>(null)
    val statusBanner: StateFlow<String?> = _statusBanner.asStateFlow()

    val uiState: StateFlow<AppUiState> = combine(
        repo.activeBudget,
        repo.pastBudgets,
        repo.transactions,
        repo.categories,
        repo.quickPresets,
        repo.prefs.state,
        repo.pendingOutboxCount
    ) { values ->
        @Suppress("UNCHECKED_CAST")
        AppUiState(
            activeBudget = values[0] as BudgetRecord?,
            pastBudgets = values[1] as List<BudgetRecord>,
            transactions = values[2] as List<TransactionRecord>,
            categories = values[3] as List<CategoryRecord>,
            quickPresets = values[4] as List<QuickPreset>,
            prefs = values[5] as UserPreferencesState,
            pendingOutboxCount = values[6] as Int
        )
    }.stateIn(viewModelScope, SharingStarted.Eagerly, AppUiState())

    fun selectTab(tab: AppTab) {
        _selectedTab.value = tab
    }

    fun clearBanner() {
        _statusBanner.value = null
    }

    fun clearCarryOverPrompt() {
        _carryOverMinorForNextSetup.value = 0L
    }

    fun createBudget(
        amountExpr: String,
        currency: CurrencyCode,
        periodType: PeriodType,
        customEndDate: LocalDate,
        strategy: DistributionStrategy,
        includeCarryOver: Boolean
    ) {
        val eval = MoneyCalculator.evaluate(amountExpr, currency.minorFactor)
        if (!eval.valid || eval.minorUnits <= 0L) {
            _statusBanner.value = eval.error ?: "Enter a valid budget above 0"
            return
        }
        val today = LocalDate.now()
        val endDate = when (periodType) {
            PeriodType.WEEKLY -> today.plusDays(7)
            PeriodType.MONTHLY -> today.plusMonths(1)
            PeriodType.CUSTOM -> if (customEndDate.isBefore(today)) today else customEndDate
        }
        val carry = if (includeCarryOver) _carryOverMinorForNextSetup.value else 0L
        viewModelScope.launch {
            repo.createBudget(
                amountMinor = eval.minorUnits,
                currency = currency,
                periodType = periodType,
                startDate = today.toString(),
                endDate = endDate.toString(),
                strategy = strategy,
                carryOverMinor = carry
            )
            _carryOverMinorForNextSetup.value = 0L
            _selectedTab.value = AppTab.CALCULATOR
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun updateCycle(
        amountMinor: Long,
        endDate: String,
        strategy: DistributionStrategy,
        autoAddRest: Boolean
    ) {
        viewModelScope.launch {
            repo.updateBudgetCycle(amountMinor, endDate, strategy, autoAddRest)
            _statusBanner.value = "Cycle updated"
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun topUpBudget(addMinor: Long) {
        if (addMinor <= 0L) return
        viewModelScope.launch {
            repo.topUpBudget(addMinor)
            _statusBanner.value = "Budget topped up"
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun finishEarly(carryOverRest: Boolean, onDone: (FinishBudgetSummary?) -> Unit = {}) {
        viewModelScope.launch {
            val summary = repo.finishActiveBudgetEarly()
            if (summary != null && carryOverRest && summary.restMinor > 0L) {
                _carryOverMinorForNextSetup.value = summary.restMinor
            } else {
                _carryOverMinorForNextSetup.value = 0L
            }
            onDone(summary)
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun logTransaction(
        amountMinor: Long,
        categorySlug: String,
        comment: String?,
        entryType: EntryType
    ) {
        if (amountMinor <= 0L) return
        viewModelScope.launch {
            repo.addTransaction(
                amountMinor = amountMinor,
                categorySlug = categorySlug,
                comment = comment,
                entryType = entryType
            )
            val currency = uiState.value.activeBudget?.currency ?: CurrencyCode.INR
            val formatted = BudgetEngine.formatMoney(amountMinor, currency)
            _statusBanner.value = if (entryType == EntryType.REFUND) {
                "Refund +$formatted credited"
            } else {
                "Logged $formatted"
            }
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun editTransaction(updated: TransactionRecord) {
        viewModelScope.launch {
            repo.updateTransaction(updated)
            _statusBanner.value = "Transaction updated"
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun deleteTransaction(id: String) {
        viewModelScope.launch {
            val deleted = repo.deleteTransaction(id)
            _lastDeletedTx.value = deleted
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun undoLastDelete() {
        val tx = _lastDeletedTx.value ?: return
        _lastDeletedTx.value = null
        viewModelScope.launch {
            repo.restoreTransaction(tx)
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun clearUndo() {
        _lastDeletedTx.value = null
    }

    fun createTag(name: String, emoji: String, colorHex: String, onCreated: (String) -> Unit) {
        if (name.isBlank()) return
        viewModelScope.launch {
            val created = repo.createCategory(name, emoji, colorHex)
            onCreated(created.slug)
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun setThemeMode(mode: AppThemeMode) = repo.prefs.setThemeMode(mode)
    fun setHideBalances(hide: Boolean) = repo.prefs.setHideBalances(hide)
    fun setBiometricLock(enabled: Boolean) = repo.prefs.setBiometricLock(enabled)
    fun setPrivacyScreen(enabled: Boolean) = repo.prefs.setPrivacyScreen(enabled)
    fun setWidgetTransparent(transparent: Boolean) {
        repo.prefs.setWidgetTransparentBg(transparent)
        repo.refreshMemoryFromDb()
    }

    fun importCsv(text: String) {
        viewModelScope.launch {
            val count = repo.importCsv(text)
            _statusBanner.value = if (count > 0) "Imported $count CSV rows" else "No valid rows found in CSV"
            SupabaseCloudSync.flushOutbox(repo)
        }
    }

    fun restoreBackup(rawJson: String) {
        viewModelScope.launch {
            runCatching { repo.restoreJsonBackup(rawJson) }
                .onSuccess { n -> _statusBanner.value = "Restored $n transactions from backup" }
                .onFailure { _statusBanner.value = "Invalid FireFleet JSON backup" }
        }
    }

    fun resetAllData() {
        viewModelScope.launch {
            repo.resetAllLocalData()
            _statusBanner.value = "All local data cleared"
        }
    }

    fun connectCloudAccount(supabaseUrl: String, anonKey: String, email: String, password: String) {
        viewModelScope.launch {
            val res = SupabaseCloudSync.signInWithPasswordOrMagicLink(supabaseUrl, anonKey, email, password)
            res.onSuccess { msg ->
                if (msg.startsWith("SIGNED_IN:")) {
                    val parts = msg.split(":", limit = 4)
                    if (parts.size == 4) {
                        repo.prefs.saveCloudSession(supabaseUrl, anonKey, parts[1], email, parts[2], parts[3])
                        val synced = SupabaseCloudSync.flushOutbox(repo)
                        _statusBanner.value = "Cloud Sync connected ($synced queued items synced)"
                    }
                } else {
                    _statusBanner.value = "Magic link sent to $email"
                }
            }.onFailure { err ->
                _statusBanner.value = "Cloud sign-in failed: ${err.message}"
            }
        }
    }

    fun disconnectCloud() {
        repo.prefs.clearCloudSession()
        _statusBanner.value = "Signed out of Cloud Sync (local data preserved)"
    }

    fun syncNow() {
        viewModelScope.launch {
            val count = SupabaseCloudSync.flushOutbox(repo)
            _statusBanner.value = if (count > 0) "Synced $count queued changes" else "Cloud already up to date"
        }
    }
}
