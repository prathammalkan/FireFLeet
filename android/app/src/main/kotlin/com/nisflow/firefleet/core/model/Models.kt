package com.nisflow.firefleet.core.model

import kotlinx.serialization.Serializable

@Serializable
enum class CurrencyCode(
    val code: String,
    val displayName: String,
    val symbol: String,
    val languageTag: String,
    val minorFactor: Long
) {
    INR("INR", "Indian Rupee", "₹", "en-IN", 100L),
    USD("USD", "US Dollar", "$", "en-US", 100L),
    EUR("EUR", "Euro", "€", "de-DE", 100L),
    GBP("GBP", "British Pound", "£", "en-GB", 100L),
    JPY("JPY", "Japanese Yen", "¥", "ja-JP", 1L),
    AUD("AUD", "Australian Dollar", "A$", "en-AU", 100L),
    CAD("CAD", "Canadian Dollar", "C$", "en-CA", 100L),
    CHF("CHF", "Swiss Franc", "CHF", "de-CH", 100L),
    SGD("SGD", "Singapore Dollar", "S$", "en-SG", 100L),
    AED("AED", "UAE Dirham", "د.إ", "en-AE", 100L);

    companion object {
        fun fromCode(raw: String?): CurrencyCode {
            return entries.firstOrNull { it.code.equals(raw, ignoreCase = true) } ?: INR
        }
    }
}

@Serializable
enum class PeriodType(val wire: String, val label: String) {
    WEEKLY("weekly", "Weekly"),
    MONTHLY("monthly", "Monthly"),
    CUSTOM("custom", "Custom / Trip");

    companion object {
        fun fromWire(raw: String?): PeriodType =
            entries.firstOrNull { it.wire == raw } ?: MONTHLY
    }
}

@Serializable
enum class DistributionStrategy(val wire: String, val title: String, val subtitle: String) {
    EVEN(
        "even",
        "Redistribute Evenly (Buckwheat Classic)",
        "Spreads surplus or overspend across all remaining days."
    ),
    CARRY_NEXT_DAY(
        "carry_next_day",
        "Strict Daily Target + Carry Tomorrow",
        "Saves today's surplus for tomorrow; tightens tomorrow on overspend."
    );

    companion object {
        fun fromWire(raw: String?): DistributionStrategy =
            entries.firstOrNull { it.wire == raw } ?: EVEN
    }
}

@Serializable
enum class BudgetStatus(val wire: String) {
    ACTIVE("active"),
    COMPLETED("completed"),
    ARCHIVED("archived");

    companion object {
        fun fromWire(raw: String?): BudgetStatus =
            entries.firstOrNull { it.wire == raw } ?: ACTIVE
    }
}

@Serializable
enum class EntryType(val wire: String) {
    EXPENSE("expense"),
    REFUND("refund");

    companion object {
        fun fromWire(raw: String?): EntryType =
            if (raw == "refund") REFUND else EXPENSE
    }
}

@Serializable
enum class AppThemeMode(val label: String) {
    MATERIAL_YOU("Material You"),
    EMBER_DARK("Ember Dark"),
    AMOLED_BLACK("AMOLED"),
    CLEAN_LIGHT("Light")
}

@Serializable
data class BudgetRecord(
    val id: String,
    val amountMinor: Long,
    val currency: CurrencyCode,
    val periodType: PeriodType,
    val startDate: String, // YYYY-MM-DD
    val endDate: String,   // YYYY-MM-DD
    val status: BudgetStatus = BudgetStatus.ACTIVE,
    val finishedAtIso: String? = null,
    val distributionStrategy: DistributionStrategy = DistributionStrategy.EVEN,
    val carryOverMinor: Long = 0L,
    val autoAddRest: Boolean = true,
    val createdAtMs: Long = System.currentTimeMillis(),
    val updatedAtMs: Long = System.currentTimeMillis()
)

@Serializable
data class TransactionRecord(
    val id: String,
    val budgetId: String,
    val amountMinor: Long,
    val categorySlug: String,
    val comment: String? = null,
    val entryType: EntryType = EntryType.EXPENSE,
    val createdAtIso: String,
    val localDateKey: String,
    val clientTxId: String = id,
    val syncedToCloud: Boolean = false
)

@Serializable
data class CategoryRecord(
    val id: String,
    val slug: String,
    val name: String,
    val emoji: String,
    val colorHex: String,
    val usageCount: Int = 0,
    val lastUsedAtMs: Long = 0L,
    val isCustom: Boolean = false,
    val isArchived: Boolean = false
)

@Serializable
data class QuickPreset(
    val id: String,
    val label: String,
    val amountMinor: Long,
    val categorySlug: String,
    val emoji: String
)

@Serializable
data class UserPreferencesState(
    val themeMode: AppThemeMode = AppThemeMode.EMBER_DARK,
    val hideBalances: Boolean = false,
    val biometricLockEnabled: Boolean = false,
    val privacyScreenEnabled: Boolean = false,
    val widgetTransparentBg: Boolean = false,
    val cloudEmail: String? = null,
    val cloudUserId: String? = null,
    val supabaseUrl: String? = null,
    val supabaseAnonKey: String? = null,
    val lastSyncedIso: String? = null
)

@Serializable
data class FireFleetBackup(
    val schemaVersion: Int = 1,
    val exportedAtIso: String,
    val activeBudget: BudgetRecord? = null,
    val pastBudgets: List<BudgetRecord> = emptyList(),
    val transactions: List<TransactionRecord> = emptyList(),
    val categories: List<CategoryRecord> = emptyList(),
    val quickPresets: List<QuickPreset> = emptyList()
)

object DefaultCatalog {
    val categories: List<CategoryRecord> = listOf(
        CategoryRecord("food", "food", "Food", "🍔", "#F97316"),
        CategoryRecord("transport", "transport", "Transport", "🚗", "#3B82F6"),
        CategoryRecord("shopping", "shopping", "Shopping", "🛍️", "#A855F7"),
        CategoryRecord("entertainment", "entertainment", "Entertainment", "🎬", "#EC4899"),
        CategoryRecord("health", "health", "Health", "💊", "#22C55E"),
        CategoryRecord("bills", "bills", "Bills", "🧾", "#EAB308"),
        CategoryRecord("travel", "travel", "Travel", "✈️", "#06B6D4"),
        CategoryRecord("education", "education", "Education", "📚", "#8B5CF6"),
        CategoryRecord("other", "other", "Other", "💸", "#9CA3AF")
    )

    fun defaultPresets(minorFactor: Long = 100L): List<QuickPreset> = listOf(
        QuickPreset("preset-coffee", "Coffee", 50L * minorFactor, "food", "☕"),
        QuickPreset("preset-transit", "Transit", 40L * minorFactor, "transport", "🚌"),
        QuickPreset("preset-lunch", "Lunch", 150L * minorFactor, "food", "🍱")
    )
}
