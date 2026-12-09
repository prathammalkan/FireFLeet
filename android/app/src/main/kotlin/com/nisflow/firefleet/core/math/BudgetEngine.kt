package com.nisflow.firefleet.core.math

import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.TransactionRecord
import java.text.NumberFormat
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToLong

data class DailyPaceMetrics(
    val dailyAllowanceMinor: Long,
    val todaySpentMinor: Long,
    val todayRemainingMinor: Long,
    val totalRemainingMinor: Long,
    val grossSpentMinor: Long,
    val refundTotalMinor: Long,
    val netSpentMinor: Long,
    val effectivePoolMinor: Long,
    val spentPercentage: Double,
    val effectiveDays: Long,
    val daysLeft: Long,
    val strategy: DistributionStrategy
)

data class FinishBudgetSummary(
    val effectivePoolMinor: Long,
    val grossSpentMinor: Long,
    val refundTotalMinor: Long,
    val netSpentMinor: Long,
    val restMinor: Long,
    val daysUsed: Long,
    val totalDays: Long,
    val dailyAverageMinor: Long
)

data class ParsedCsvRow(
    val createdAtIso: String,
    val localDateKey: String,
    val categorySlug: String,
    val entryType: EntryType,
    val amountMinor: Long,
    val comment: String?
)

object BudgetEngine {

    fun parseIsoDate(dateStr: String): LocalDate? = runCatching { LocalDate.parse(dateStr) }.getOrNull()

    fun diffCalendarDays(startDate: String, endDate: String): Long {
        val start = parseIsoDate(startDate) ?: return 0L
        val end = parseIsoDate(endDate) ?: return 0L
        return ChronoUnit.DAYS.between(start, end)
    }

    fun getDaysLeft(endDate: String, today: LocalDate = LocalDate.now()): Long {
        val end = parseIsoDate(endDate) ?: return 0L
        return max(0L, ChronoUnit.DAYS.between(today, end))
    }

    private fun signedMinor(t: TransactionRecord): Long =
        if (t.entryType == EntryType.REFUND) -t.amountMinor else t.amountMinor

    fun computeDailyPace(
        budget: BudgetRecord,
        transactions: List<TransactionRecord>,
        today: LocalDate = LocalDate.now()
    ): DailyPaceMetrics {
        val todayKey = today.toString()
        var todayNetMinor = 0L
        var priorNetMinor = 0L
        var grossSpentMinor = 0L
        var refundTotalMinor = 0L

        for (tx in transactions) {
            val s = signedMinor(tx)
            if (tx.entryType == EntryType.REFUND) {
                refundTotalMinor += tx.amountMinor
            } else {
                grossSpentMinor += tx.amountMinor
            }
            if (tx.localDateKey == todayKey) {
                todayNetMinor += s
            } else {
                priorNetMinor += s
            }
        }

        val netSpentMinor = priorNetMinor + todayNetMinor
        val effectivePoolMinor = max(0L, budget.amountMinor + budget.carryOverMinor)
        val remainingStartMinor = max(0L, effectivePoolMinor - priorNetMinor)
        val daysLeft = getDaysLeft(budget.endDate, today)
        val effectiveDays = max(1L, daysLeft)

        val dailyAllowanceMinor = when (budget.distributionStrategy) {
            DistributionStrategy.CARRY_NEXT_DAY -> {
                val totalDays = max(1L, diffCalendarDays(budget.startDate, budget.endDate))
                val elapsedInclToday = min(
                    totalDays,
                    max(1L, diffCalendarDays(budget.startDate, todayKey) + 1L)
                )
                val baseDaily = (effectivePoolMinor.toDouble() / totalDays.toDouble()).roundToLong()
                val targetCumulative = if (elapsedInclToday >= totalDays) {
                    effectivePoolMinor
                } else {
                    baseDaily * elapsedInclToday
                }
                min(remainingStartMinor, max(0L, targetCumulative - priorNetMinor))
            }
            DistributionStrategy.EVEN -> {
                val perDay = remainingStartMinor.toDouble() / effectiveDays.toDouble()
                perDay.roundToLong()
            }
        }

        val totalRemainingMinor = max(0L, effectivePoolMinor - netSpentMinor)
        val spentPct = if (effectivePoolMinor > 0L) {
            min(100.0, (max(0L, netSpentMinor).toDouble() / effectivePoolMinor.toDouble()) * 100.0)
        } else 0.0

        return DailyPaceMetrics(
            dailyAllowanceMinor = dailyAllowanceMinor,
            todaySpentMinor = todayNetMinor,
            todayRemainingMinor = dailyAllowanceMinor - todayNetMinor,
            totalRemainingMinor = totalRemainingMinor,
            grossSpentMinor = grossSpentMinor,
            refundTotalMinor = refundTotalMinor,
            netSpentMinor = netSpentMinor,
            effectivePoolMinor = effectivePoolMinor,
            spentPercentage = spentPct,
            effectiveDays = effectiveDays,
            daysLeft = daysLeft,
            strategy = budget.distributionStrategy
        )
    }

    fun computeFinishSummary(
        budget: BudgetRecord,
        transactions: List<TransactionRecord>,
        today: LocalDate = LocalDate.now()
    ): FinishBudgetSummary {
        val pace = computeDailyPace(budget, transactions, today)
        val restMinor = pace.effectivePoolMinor - pace.netSpentMinor
        val totalDays = max(1L, diffCalendarDays(budget.startDate, budget.endDate))
        val daysUsed = max(1L, min(totalDays, diffCalendarDays(budget.startDate, today.toString()) + 1L))
        val avgMinor = (max(0L, pace.netSpentMinor).toDouble() / daysUsed.toDouble()).roundToLong()

        return FinishBudgetSummary(
            effectivePoolMinor = pace.effectivePoolMinor,
            grossSpentMinor = pace.grossSpentMinor,
            refundTotalMinor = pace.refundTotalMinor,
            netSpentMinor = pace.netSpentMinor,
            restMinor = restMinor,
            daysUsed = daysUsed,
            totalDays = totalDays,
            dailyAverageMinor = avgMinor
        )
    }

    fun sortCategoriesByUsage(
        categories: List<CategoryRecord>,
        transactions: List<TransactionRecord>
    ): List<CategoryRecord> {
        val counts = transactions.groupingBy { it.categorySlug }.eachCount()
        return categories
            .filter { !it.isArchived }
            .sortedWith(
                compareByDescending<CategoryRecord> { it.usageCount + (counts[it.slug] ?: 0) * 2 }
                    .thenByDescending { it.lastUsedAtMs }
            )
    }

    fun formatMoney(minorUnits: Long, currency: CurrencyCode, signedPlus: Boolean = false): String {
        val factor = currency.minorFactor.toDouble()
        val value = minorUnits.toDouble() / factor
        val absValue = abs(value)
        val hasFractional = currency != CurrencyCode.JPY && (abs(minorUnits) % currency.minorFactor != 0L)
        val locale = Locale.forLanguageTag(currency.languageTag)
        val fmt = NumberFormat.getCurrencyInstance(locale).apply {
            this.currency = java.util.Currency.getInstance(currency.code)
            minimumFractionDigits = if (hasFractional) 2 else 0
            maximumFractionDigits = if (hasFractional) 2 else 0
        }
        val formatted = fmt.format(absValue)
        return when {
            minorUnits < 0L -> "-$formatted"
            signedPlus && minorUnits > 0L -> "+$formatted"
            else -> formatted
        }
    }

    fun formatNumberOnly(minorUnits: Long, currency: CurrencyCode): String {
        val factor = currency.minorFactor.toDouble()
        val value = minorUnits.toDouble() / factor
        val hasFractional = currency != CurrencyCode.JPY && (abs(minorUnits) % currency.minorFactor != 0L)
        val locale = Locale.forLanguageTag(currency.languageTag)
        val fmt = NumberFormat.getNumberInstance(locale).apply {
            minimumFractionDigits = 0
            maximumFractionDigits = if (hasFractional) 2 else 0
        }
        return fmt.format(value)
    }

    fun escapeCsvCell(raw: Any?): String {
        val text = raw?.toString() ?: ""
        val safe = if (text.isNotEmpty() && text[0] in charArrayOf('=', '+', '-', '@')) "'$text" else text
        return "\"${safe.replace("\"", "\"\"")}\""
    }

    fun parseCsv(csvText: String, minorFactor: Long): List<ParsedCsvRow> {
        val lines = csvText.replace("\r\n", "\n").replace("\r", "\n")
            .split('\n')
            .filter { it.isNotBlank() }
        if (lines.size < 2) return emptyList()

        fun splitLine(line: String): List<String> {
            val out = mutableListOf<String>()
            val cur = StringBuilder()
            var inQuotes = false
            var i = 0
            while (i < line.length) {
                val ch = line[i]
                if (ch == '"') {
                    if (inQuotes && i + 1 < line.length && line[i + 1] == '"') {
                        cur.append('"')
                        i++
                    } else {
                        inQuotes = !inQuotes
                    }
                } else if (ch == ',' && !inQuotes) {
                    out.add(cur.toString().trim())
                    cur.clear()
                } else {
                    cur.append(ch)
                }
                i++
            }
            out.add(cur.toString().trim())
            return out
        }

        val headers = splitLine(lines.first()).map { it.lowercase(Locale.ROOT) }
        val dateIdx = headers.indexOfFirst { "date" in it }
        val catIdx = headers.indexOfFirst { "cat" in it || "tag" in it }
        val typeIdx = headers.indexOfFirst { "type" in it }
        val amtIdx = headers.indexOfFirst { "amount" in it }
        val commentIdx = headers.indexOfFirst { "comment" in it || "note" in it }
        if (amtIdx == -1) return emptyList()

        val result = mutableListOf<ParsedCsvRow>()
        for (idx in 1 until lines.size) {
            val cols = splitLine(lines[idx])
            val rawAmt = cols.getOrNull(amtIdx)?.replace(Regex("[^0-9.-]"), "")?.toDoubleOrNull() ?: continue
            if (!rawAmt.isFinite() || rawAmt <= 0.0 || rawAmt > MoneyCalculator.MAX_MONEY_AMOUNT) continue

            val minorUnits = (rawAmt * minorFactor.toDouble()).roundToLong()
            val rawDate = if (dateIdx >= 0) cols.getOrNull(dateIdx).orEmpty() else ""
            val localDate = runCatching { LocalDate.parse(rawDate.take(10)) }.getOrNull() ?: LocalDate.now()
            val createdAtIso = if (rawDate.contains("T")) rawDate else "${localDate}T12:00:00Z"

            val rawCat = (if (catIdx >= 0) cols.getOrNull(catIdx).orEmpty() else "other")
                .removePrefix("'")
                .trim()
                .lowercase(Locale.ROOT)
                .take(50)
                .ifEmpty { "other" }

            val rawComment = if (commentIdx >= 0) {
                cols.getOrNull(commentIdx)?.removePrefix("'")?.trim()?.take(200)?.ifEmpty { null }
            } else null

            val rawType = if (typeIdx >= 0) cols.getOrNull(typeIdx).orEmpty().lowercase(Locale.ROOT) else "expense"
            val entryType = if ("refund" in rawType) EntryType.REFUND else EntryType.EXPENSE

            result.add(
                ParsedCsvRow(
                    createdAtIso = createdAtIso,
                    localDateKey = localDate.toString(),
                    categorySlug = rawCat,
                    entryType = entryType,
                    amountMinor = minorUnits,
                    comment = rawComment
                )
            )
        }
        return result
    }
}
