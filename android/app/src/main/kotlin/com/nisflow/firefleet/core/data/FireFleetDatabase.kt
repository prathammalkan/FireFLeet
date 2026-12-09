package com.nisflow.firefleet.core.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.BudgetStatus
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DefaultCatalog
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.core.model.QuickPreset
import com.nisflow.firefleet.core.model.TransactionRecord

/**
 * Local-first ACID SQLite database aligned with Supabase Migration 004.
 * Runs in WAL mode with foreign keys enabled for instant offline reliability.
 */
class FireFleetDatabase(context: Context) : SQLiteOpenHelper(
    context.applicationContext,
    DB_NAME,
    null,
    DB_VERSION
) {
    companion object {
        private const val DB_NAME = "firefleet_local.db"
        private const val DB_VERSION = 1
    }

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.setForeignKeyConstraintsEnabled(true)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE budgets (
                id TEXT PRIMARY KEY,
                amount_minor INTEGER NOT NULL,
                currency TEXT NOT NULL,
                period_type TEXT NOT NULL,
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                finished_at_iso TEXT,
                distribution_strategy TEXT NOT NULL DEFAULT 'even',
                carryover_minor INTEGER NOT NULL DEFAULT 0,
                auto_add_rest INTEGER NOT NULL DEFAULT 1,
                created_at_ms INTEGER NOT NULL,
                updated_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE transactions (
                id TEXT PRIMARY KEY,
                budget_id TEXT NOT NULL,
                amount_minor INTEGER NOT NULL,
                category_slug TEXT NOT NULL,
                comment TEXT,
                entry_type TEXT NOT NULL DEFAULT 'expense',
                created_at_iso TEXT NOT NULL,
                local_date_key TEXT NOT NULL,
                client_tx_id TEXT NOT NULL,
                synced_to_cloud INTEGER NOT NULL DEFAULT 0,
                FOREIGN KEY(budget_id) REFERENCES budgets(id) ON DELETE CASCADE
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_tx_budget_date ON transactions(budget_id, created_at_iso DESC)")

        db.execSQL(
            """
            CREATE TABLE categories (
                id TEXT PRIMARY KEY,
                slug TEXT NOT NULL UNIQUE,
                name TEXT NOT NULL,
                emoji TEXT NOT NULL,
                color_hex TEXT NOT NULL,
                usage_count INTEGER NOT NULL DEFAULT 0,
                last_used_at_ms INTEGER NOT NULL DEFAULT 0,
                is_custom INTEGER NOT NULL DEFAULT 0,
                is_archived INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE quick_presets (
                id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                amount_minor INTEGER NOT NULL,
                category_slug TEXT NOT NULL,
                emoji TEXT NOT NULL
            )
            """.trimIndent()
        )

        db.execSQL(
            """
            CREATE TABLE sync_outbox (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                queued_at_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )

        seedDefaults(db)
    }

    private fun seedDefaults(db: SQLiteDatabase) {
        for (cat in DefaultCatalog.categories) {
            db.insertWithOnConflict("categories", null, cat.toContentValues(), SQLiteDatabase.CONFLICT_IGNORE)
        }
        for (preset in DefaultCatalog.defaultPresets()) {
            db.insertWithOnConflict("quick_presets", null, preset.toContentValues(), SQLiteDatabase.CONFLICT_IGNORE)
        }
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun getActiveBudget(): BudgetRecord? {
        readableDatabase.rawQuery(
            "SELECT * FROM budgets WHERE status = 'active' ORDER BY created_at_ms DESC LIMIT 1",
            null
        ).use { cursor ->
            if (!cursor.moveToFirst()) return null
            return cursor.toBudgetRecord()
        }
    }

    fun getPastBudgets(): List<BudgetRecord> {
        val list = mutableListOf<BudgetRecord>()
        readableDatabase.rawQuery(
            "SELECT * FROM budgets WHERE status != 'active' ORDER BY end_date DESC, created_at_ms DESC LIMIT 36",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) list.add(cursor.toBudgetRecord())
        }
        return list
    }

    fun upsertBudget(budget: BudgetRecord) {
        writableDatabase.insertWithOnConflict(
            "budgets",
            null,
            budget.toContentValues(),
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun getTransactionsForBudget(budgetId: String): List<TransactionRecord> {
        val list = mutableListOf<TransactionRecord>()
        readableDatabase.rawQuery(
            "SELECT * FROM transactions WHERE budget_id = ? ORDER BY created_at_iso DESC",
            arrayOf(budgetId)
        ).use { cursor ->
            while (cursor.moveToNext()) list.add(cursor.toTransactionRecord())
        }
        return list
    }

    fun getAllTransactions(): List<TransactionRecord> {
        val list = mutableListOf<TransactionRecord>()
        readableDatabase.rawQuery(
            "SELECT * FROM transactions ORDER BY created_at_iso DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) list.add(cursor.toTransactionRecord())
        }
        return list
    }

    fun upsertTransaction(tx: TransactionRecord) {
        writableDatabase.insertWithOnConflict(
            "transactions",
            null,
            tx.toContentValues(),
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun deleteTransaction(id: String) {
        writableDatabase.delete("transactions", "id = ?", arrayOf(id))
    }

    fun getCategories(): List<CategoryRecord> {
        val list = mutableListOf<CategoryRecord>()
        readableDatabase.rawQuery(
            "SELECT * FROM categories WHERE is_archived = 0 ORDER BY usage_count DESC, last_used_at_ms DESC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) list.add(cursor.toCategoryRecord())
        }
        if (list.isEmpty()) return DefaultCatalog.categories
        return list
    }

    fun upsertCategory(cat: CategoryRecord) {
        writableDatabase.insertWithOnConflict(
            "categories",
            null,
            cat.toContentValues(),
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun incrementCategoryUsage(slug: String, nowMs: Long = System.currentTimeMillis()) {
        writableDatabase.execSQL(
            "UPDATE categories SET usage_count = usage_count + 1, last_used_at_ms = ? WHERE slug = ?",
            arrayOf<Any>(nowMs, slug)
        )
    }

    fun getQuickPresets(): List<QuickPreset> {
        val list = mutableListOf<QuickPreset>()
        readableDatabase.rawQuery("SELECT * FROM quick_presets", null).use { cursor ->
            while (cursor.moveToNext()) {
                list.add(
                    QuickPreset(
                        id = cursor.getString(cursor.getColumnIndexOrThrow("id")),
                        label = cursor.getString(cursor.getColumnIndexOrThrow("label")),
                        amountMinor = cursor.getLong(cursor.getColumnIndexOrThrow("amount_minor")),
                        categorySlug = cursor.getString(cursor.getColumnIndexOrThrow("category_slug")),
                        emoji = cursor.getString(cursor.getColumnIndexOrThrow("emoji"))
                    )
                )
            }
        }
        return list
    }

    fun upsertQuickPreset(preset: QuickPreset) {
        writableDatabase.insertWithOnConflict(
            "quick_presets",
            null,
            preset.toContentValues(),
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun deleteQuickPreset(id: String) {
        writableDatabase.delete("quick_presets", "id = ?", arrayOf(id))
    }

    fun enqueueOutbox(id: String, kind: String, payloadJson: String) {
        val cv = ContentValues().apply {
            put("id", id)
            put("kind", kind)
            put("payload_json", payloadJson)
            put("queued_at_ms", System.currentTimeMillis())
        }
        writableDatabase.insertWithOnConflict("sync_outbox", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    fun getOutboxItems(): List<Triple<String, String, String>> {
        val list = mutableListOf<Triple<String, String, String>>()
        readableDatabase.rawQuery(
            "SELECT id, kind, payload_json FROM sync_outbox ORDER BY queued_at_ms ASC",
            null
        ).use { cursor ->
            while (cursor.moveToNext()) {
                list.add(
                    Triple(
                        cursor.getString(0),
                        cursor.getString(1),
                        cursor.getString(2)
                    )
                )
            }
        }
        return list
    }

    fun deleteOutboxItem(id: String) {
        writableDatabase.delete("sync_outbox", "id = ?", arrayOf(id))
    }

    fun countOutbox(): Int {
        readableDatabase.rawQuery("SELECT COUNT(*) FROM sync_outbox", null).use { cursor ->
            return if (cursor.moveToFirst()) cursor.getInt(0) else 0
        }
    }

    fun clearAllFinancialData() {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("sync_outbox", null, null)
            db.delete("transactions", null, null)
            db.delete("budgets", null, null)
            db.delete("categories", null, null)
            db.delete("quick_presets", null, null)
            seedDefaults(db)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun android.database.Cursor.toBudgetRecord(): BudgetRecord {
        return BudgetRecord(
            id = getString(getColumnIndexOrThrow("id")),
            amountMinor = getLong(getColumnIndexOrThrow("amount_minor")),
            currency = CurrencyCode.fromCode(getString(getColumnIndexOrThrow("currency"))),
            periodType = PeriodType.fromWire(getString(getColumnIndexOrThrow("period_type"))),
            startDate = getString(getColumnIndexOrThrow("start_date")),
            endDate = getString(getColumnIndexOrThrow("end_date")),
            status = BudgetStatus.fromWire(getString(getColumnIndexOrThrow("status"))),
            finishedAtIso = getString(getColumnIndexOrThrow("finished_at_iso")),
            distributionStrategy = DistributionStrategy.fromWire(
                getString(getColumnIndexOrThrow("distribution_strategy"))
            ),
            carryOverMinor = getLong(getColumnIndexOrThrow("carryover_minor")),
            autoAddRest = getInt(getColumnIndexOrThrow("auto_add_rest")) == 1,
            createdAtMs = getLong(getColumnIndexOrThrow("created_at_ms")),
            updatedAtMs = getLong(getColumnIndexOrThrow("updated_at_ms"))
        )
    }

    private fun android.database.Cursor.toTransactionRecord(): TransactionRecord {
        return TransactionRecord(
            id = getString(getColumnIndexOrThrow("id")),
            budgetId = getString(getColumnIndexOrThrow("budget_id")),
            amountMinor = getLong(getColumnIndexOrThrow("amount_minor")),
            categorySlug = getString(getColumnIndexOrThrow("category_slug")),
            comment = getString(getColumnIndexOrThrow("comment")),
            entryType = EntryType.fromWire(getString(getColumnIndexOrThrow("entry_type"))),
            createdAtIso = getString(getColumnIndexOrThrow("created_at_iso")),
            localDateKey = getString(getColumnIndexOrThrow("local_date_key")),
            clientTxId = getString(getColumnIndexOrThrow("client_tx_id")),
            syncedToCloud = getInt(getColumnIndexOrThrow("synced_to_cloud")) == 1
        )
    }

    private fun android.database.Cursor.toCategoryRecord(): CategoryRecord {
        return CategoryRecord(
            id = getString(getColumnIndexOrThrow("id")),
            slug = getString(getColumnIndexOrThrow("slug")),
            name = getString(getColumnIndexOrThrow("name")),
            emoji = getString(getColumnIndexOrThrow("emoji")),
            colorHex = getString(getColumnIndexOrThrow("color_hex")),
            usageCount = getInt(getColumnIndexOrThrow("usage_count")),
            lastUsedAtMs = getLong(getColumnIndexOrThrow("last_used_at_ms")),
            isCustom = getInt(getColumnIndexOrThrow("is_custom")) == 1,
            isArchived = getInt(getColumnIndexOrThrow("is_archived")) == 1
        )
    }

    private fun BudgetRecord.toContentValues() = ContentValues().apply {
        put("id", id)
        put("amount_minor", amountMinor)
        put("currency", currency.code)
        put("period_type", periodType.wire)
        put("start_date", startDate)
        put("end_date", endDate)
        put("status", status.wire)
        put("finished_at_iso", finishedAtIso)
        put("distribution_strategy", distributionStrategy.wire)
        put("carryover_minor", carryOverMinor)
        put("auto_add_rest", if (autoAddRest) 1 else 0)
        put("created_at_ms", createdAtMs)
        put("updated_at_ms", updatedAtMs)
    }

    private fun TransactionRecord.toContentValues() = ContentValues().apply {
        put("id", id)
        put("budget_id", budgetId)
        put("amount_minor", amountMinor)
        put("category_slug", categorySlug)
        put("comment", comment)
        put("entry_type", entryType.wire)
        put("created_at_iso", createdAtIso)
        put("local_date_key", localDateKey)
        put("client_tx_id", clientTxId)
        put("synced_to_cloud", if (syncedToCloud) 1 else 0)
    }

    private fun CategoryRecord.toContentValues() = ContentValues().apply {
        put("id", id)
        put("slug", slug)
        put("name", name)
        put("emoji", emoji)
        put("color_hex", colorHex)
        put("usage_count", usageCount)
        put("last_used_at_ms", lastUsedAtMs)
        put("is_custom", if (isCustom) 1 else 0)
        put("is_archived", if (isArchived) 1 else 0)
    }

    private fun QuickPreset.toContentValues() = ContentValues().apply {
        put("id", id)
        put("label", label)
        put("amount_minor", amountMinor)
        put("category_slug", categorySlug)
        put("emoji", emoji)
    }
}
