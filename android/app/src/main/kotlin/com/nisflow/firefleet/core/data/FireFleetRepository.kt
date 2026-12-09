package com.nisflow.firefleet.core.data

import android.content.Context
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.math.FinishBudgetSummary
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.BudgetStatus
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.FireFleetBackup
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.core.model.QuickPreset
import com.nisflow.firefleet.core.model.TransactionRecord
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class FireFleetRepository private constructor(context: Context) {
    private val appContext = context.applicationContext
    val db = FireFleetDatabase(appContext)
    val prefs = PreferencesStore(appContext)

    private val json = Json {
        ignoreUnknownKeys = true
        prettyPrint = true
        encodeDefaults = true
    }

    private val _activeBudget = MutableStateFlow<BudgetRecord?>(null)
    val activeBudget: StateFlow<BudgetRecord?> = _activeBudget.asStateFlow()

    private val _pastBudgets = MutableStateFlow<List<BudgetRecord>>(emptyList())
    val pastBudgets: StateFlow<List<BudgetRecord>> = _pastBudgets.asStateFlow()

    private val _transactions = MutableStateFlow<List<TransactionRecord>>(emptyList())
    val transactions: StateFlow<List<TransactionRecord>> = _transactions.asStateFlow()

    private val _categories = MutableStateFlow<List<CategoryRecord>>(emptyList())
    val categories: StateFlow<List<CategoryRecord>> = _categories.asStateFlow()

    private val _quickPresets = MutableStateFlow<List<QuickPreset>>(emptyList())
    val quickPresets: StateFlow<List<QuickPreset>> = _quickPresets.asStateFlow()

    private val _pendingOutboxCount = MutableStateFlow(0)
    val pendingOutboxCount: StateFlow<Int> = _pendingOutboxCount.asStateFlow()

    private var onWidgetMutated: (() -> Unit)? = null

    init {
        refreshMemoryFromDb()
    }

    fun registerWidgetRefreshHook(hook: () -> Unit) {
        onWidgetMutated = hook
    }

    fun refreshMemoryFromDb() {
        val active = db.getActiveBudget()
        _activeBudget.value = active
        _pastBudgets.value = db.getPastBudgets()
        _transactions.value = if (active != null) db.getTransactionsForBudget(active.id) else emptyList()
        _categories.value = db.getCategories()
        _quickPresets.value = db.getQuickPresets()
        _pendingOutboxCount.value = db.countOutbox()
        onWidgetMutated?.invoke()
    }

    suspend fun createBudget(
        amountMinor: Long,
        currency: CurrencyCode,
        periodType: PeriodType,
        startDate: String,
        endDate: String,
        strategy: DistributionStrategy,
        carryOverMinor: Long = 0L,
        autoAddRest: Boolean = true
    ): BudgetRecord = withContext(Dispatchers.IO) {
        val existing = db.getActiveBudget()
        if (existing != null) {
            val closed = existing.copy(
                status = BudgetStatus.COMPLETED,
                finishedAtIso = Instant.now().toString(),
                updatedAtMs = System.currentTimeMillis()
            )
            db.upsertBudget(closed)
            queueIfCloudEnabled("upsert_budget", json.encodeToString(closed))
        }

        val created = BudgetRecord(
            id = UUID.randomUUID().toString(),
            amountMinor = amountMinor,
            currency = currency,
            periodType = periodType,
            startDate = startDate,
            endDate = endDate,
            status = BudgetStatus.ACTIVE,
            distributionStrategy = strategy,
            carryOverMinor = carryOverMinor,
            autoAddRest = autoAddRest
        )
        db.upsertBudget(created)
        queueIfCloudEnabled("upsert_budget", json.encodeToString(created))
        refreshMemoryFromDb()
        created
    }

    suspend fun updateBudgetCycle(
        amountMinor: Long,
        endDate: String,
        strategy: DistributionStrategy,
        autoAddRest: Boolean
    ) = withContext(Dispatchers.IO) {
        val active = db.getActiveBudget() ?: return@withContext
        val updated = active.copy(
            amountMinor = amountMinor,
            endDate = endDate,
            distributionStrategy = strategy,
            autoAddRest = autoAddRest,
            updatedAtMs = System.currentTimeMillis()
        )
        db.upsertBudget(updated)
        queueIfCloudEnabled("upsert_budget", json.encodeToString(updated))
        refreshMemoryFromDb()
    }

    suspend fun topUpBudget(addMinor: Long) = withContext(Dispatchers.IO) {
        val active = db.getActiveBudget() ?: return@withContext
        val updated = active.copy(
            amountMinor = active.amountMinor + addMinor,
            updatedAtMs = System.currentTimeMillis()
        )
        db.upsertBudget(updated)
        queueIfCloudEnabled("upsert_budget", json.encodeToString(updated))
        refreshMemoryFromDb()
    }

    suspend fun finishActiveBudgetEarly(): FinishBudgetSummary? = withContext(Dispatchers.IO) {
        val active = db.getActiveBudget() ?: return@withContext null
        val txs = db.getTransactionsForBudget(active.id)
        val summary = BudgetEngine.computeFinishSummary(active, txs)
        val completed = active.copy(
            status = BudgetStatus.COMPLETED,
            finishedAtIso = Instant.now().toString(),
            updatedAtMs = System.currentTimeMillis()
        )
        db.upsertBudget(completed)
        queueIfCloudEnabled("upsert_budget", json.encodeToString(completed))
        refreshMemoryFromDb()
        summary
    }

    suspend fun addTransaction(
        amountMinor: Long,
        categorySlug: String,
        comment: String?,
        entryType: EntryType = EntryType.EXPENSE,
        localDate: LocalDate = LocalDate.now(),
        createdAtIso: String = Instant.now().toString()
    ): TransactionRecord? = withContext(Dispatchers.IO) {
        val active = db.getActiveBudget() ?: return@withContext null
        val id = UUID.randomUUID().toString()
        val tx = TransactionRecord(
            id = id,
            budgetId = active.id,
            amountMinor = amountMinor,
            categorySlug = categorySlug.ifBlank { "other" },
            comment = comment?.trim()?.take(200)?.ifEmpty { null },
            entryType = entryType,
            createdAtIso = createdAtIso,
            localDateKey = localDate.toString(),
            clientTxId = id,
            syncedToCloud = false
        )
        db.upsertTransaction(tx)
        db.incrementCategoryUsage(tx.categorySlug)
        queueIfCloudEnabled("upsert_transaction", json.encodeToString(tx))
        refreshMemoryFromDb()
        tx
    }

    suspend fun updateTransaction(updated: TransactionRecord) = withContext(Dispatchers.IO) {
        db.upsertTransaction(updated.copy(syncedToCloud = false))
        queueIfCloudEnabled("upsert_transaction", json.encodeToString(updated))
        refreshMemoryFromDb()
    }

    suspend fun deleteTransaction(id: String): TransactionRecord? = withContext(Dispatchers.IO) {
        val existing = _transactions.value.firstOrNull { it.id == id }
        db.deleteTransaction(id)
        queueIfCloudEnabled("delete_transaction", id)
        refreshMemoryFromDb()
        existing
    }

    suspend fun restoreTransaction(tx: TransactionRecord) = withContext(Dispatchers.IO) {
        db.upsertTransaction(tx)
        queueIfCloudEnabled("upsert_transaction", json.encodeToString(tx))
        refreshMemoryFromDb()
    }

    suspend fun createCategory(name: String, emoji: String, colorHex: String): CategoryRecord =
        withContext(Dispatchers.IO) {
            val clean = name.trim().take(30)
            val slug = clean.lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-')
                .ifEmpty { "tag-${System.currentTimeMillis()}" }
            val cat = CategoryRecord(
                id = UUID.randomUUID().toString(),
                slug = slug,
                name = clean,
                emoji = emoji.ifBlank { "🏷️" },
                colorHex = if (Regex("^#[0-9a-fA-F]{6}$").matches(colorHex)) colorHex else "#F97316",
                usageCount = 1,
                lastUsedAtMs = System.currentTimeMillis(),
                isCustom = true
            )
            db.upsertCategory(cat)
            queueIfCloudEnabled("upsert_category", json.encodeToString(cat))
            refreshMemoryFromDb()
            cat
        }

    suspend fun exportCsv(): String = withContext(Dispatchers.IO) {
        val budget = db.getActiveBudget()
        val currencyCode = budget?.currency ?: CurrencyCode.INR
        val txs = if (budget != null) db.getTransactionsForBudget(budget.id) else db.getAllTransactions()
        val sb = StringBuilder()
        sb.appendLine("Date,Category,Type,Amount,Currency,Comment")
        for (tx in txs) {
            val amountStr = (tx.amountMinor.toDouble() / currencyCode.minorFactor.toDouble()).toString()
            val row = listOf(
                tx.createdAtIso,
                tx.categorySlug,
                tx.entryType.wire,
                amountStr,
                currencyCode.code,
                tx.comment.orEmpty()
            ).joinToString(",") { BudgetEngine.escapeCsvCell(it) }
            sb.appendLine(row)
        }
        sb.toString()
    }

    suspend fun importCsv(csvText: String): Int = withContext(Dispatchers.IO) {
        val budget = db.getActiveBudget() ?: return@withContext 0
        val rows = BudgetEngine.parseCsv(csvText, budget.currency.minorFactor)
        var count = 0
        for (row in rows.take(500)) {
            val id = UUID.randomUUID().toString()
            val tx = TransactionRecord(
                id = id,
                budgetId = budget.id,
                amountMinor = row.amountMinor,
                categorySlug = row.categorySlug,
                comment = row.comment,
                entryType = row.entryType,
                createdAtIso = row.createdAtIso,
                localDateKey = row.localDateKey,
                clientTxId = id
            )
            db.upsertTransaction(tx)
            queueIfCloudEnabled("upsert_transaction", json.encodeToString(tx))
            count++
        }
        refreshMemoryFromDb()
        count
    }

    suspend fun exportJsonBackup(): String = withContext(Dispatchers.IO) {
        val backup = FireFleetBackup(
            schemaVersion = 1,
            exportedAtIso = Instant.now().toString(),
            activeBudget = db.getActiveBudget(),
            pastBudgets = db.getPastBudgets(),
            transactions = db.getAllTransactions(),
            categories = db.getCategories(),
            quickPresets = db.getQuickPresets()
        )
        json.encodeToString(backup)
    }

    suspend fun restoreJsonBackup(rawJson: String): Int = withContext(Dispatchers.IO) {
        val backup = json.decodeFromString<FireFleetBackup>(rawJson)
        if (backup.schemaVersion != 1) throw IllegalArgumentException("Unsupported backup version")
        db.clearAllFinancialData()
        for (cat in backup.categories) db.upsertCategory(cat)
        for (preset in backup.quickPresets) db.upsertQuickPreset(preset)
        backup.activeBudget?.let { db.upsertBudget(it) }
        for (pb in backup.pastBudgets) db.upsertBudget(pb)
        for (tx in backup.transactions) db.upsertTransaction(tx)
        refreshMemoryFromDb()
        backup.transactions.size
    }

    suspend fun resetAllLocalData() = withContext(Dispatchers.IO) {
        db.clearAllFinancialData()
        refreshMemoryFromDb()
    }

    private fun queueIfCloudEnabled(kind: String, payloadJson: String) {
        if (prefs.state.value.cloudUserId != null) {
            db.enqueueOutbox(UUID.randomUUID().toString(), kind, payloadJson)
        }
    }

    companion object {
        @Volatile
        private var INSTANCE: FireFleetRepository? = null

        fun getInstance(context: Context): FireFleetRepository {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: FireFleetRepository(context.applicationContext).also { INSTANCE = it }
            }
        }
    }
}
