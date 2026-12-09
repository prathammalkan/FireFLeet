package com.nisflow.firefleet.core.math

import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DefaultCatalog
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.core.model.TransactionRecord
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class MoneyAndBudgetEngineTest {

    @Test
    fun `matches all cross-platform arithmetic expression vectors`() {
        data class ExprVec(val expr: String, val factor: Long, val expectedMinor: Long, val valid: Boolean)
        val cases = listOf(
            ExprVec("250", 100L, 25000L, true),
            ExprVec("120+45", 100L, 16500L, true),
            ExprVec("0.1+0.2", 100L, 30L, true),
            ExprVec("100+2*50", 100L, 20000L, true),
            ExprVec("1000/3", 100L, 33333L, true),
            ExprVec("450×2÷3−50", 100L, 25000L, true),
            ExprVec("180+", 100L, 18000L, true),
            ExprVec("100/0", 100L, 0L, false),
            ExprVec("1000/3", 1L, 333L, true),
            ExprVec("9999999+1", 100L, 0L, false),
        )

        for (tc in cases) {
            val res = MoneyCalculator.evaluate(tc.expr, tc.factor)
            assertEquals("Validity mismatch for ${tc.expr}", tc.valid, res.valid)
            if (tc.valid) {
                assertEquals("Minor value mismatch for ${tc.expr}", tc.expectedMinor, res.minorUnits)
            }
        }
    }

    @Test
    fun `matches Buckwheat even redistribution with refunds and carryover`() {
        val today = LocalDate.of(2026, 12, 6)
        val yesterday = today.minusDays(1).toString()

        val budget = BudgetRecord(
            id = "b-1",
            amountMinor = 100_000L,
            currency = CurrencyCode.INR,
            periodType = PeriodType.CUSTOM,
            startDate = "2026-12-01",
            endDate = "2026-12-11",
            distributionStrategy = DistributionStrategy.EVEN,
            carryOverMinor = 20_000L
        )
        val txs = listOf(
            TransactionRecord("1", "b-1", 40_000L, "food", null, EntryType.EXPENSE, "${yesterday}T10:00:00Z", yesterday),
            TransactionRecord("2", "b-1", 10_000L, "food", null, EntryType.REFUND, "${yesterday}T12:00:00Z", yesterday),
            TransactionRecord("3", "b-1", 5_000L, "food", null, EntryType.EXPENSE, "${today}T10:00:00Z", today.toString()),
            TransactionRecord("4", "b-1", 2_000L, "food", null, EntryType.REFUND, "${today}T12:00:00Z", today.toString())
        )

        val pace = BudgetEngine.computeDailyPace(budget, txs, today)
        assertEquals(5L, pace.effectiveDays)
        assertEquals(18_000L, pace.dailyAllowanceMinor)
        assertEquals(3_000L, pace.todaySpentMinor)
        assertEquals(15_000L, pace.todayRemainingMinor)
        assertEquals(87_000L, pace.totalRemainingMinor)
    }

    @Test
    fun `matches carry_next_day strategy vector`() {
        val today = LocalDate.of(2026, 12, 2)
        val yesterday = today.minusDays(1).toString()

        val budget = BudgetRecord(
            id = "b-2",
            amountMinor = 70_000L,
            currency = CurrencyCode.INR,
            periodType = PeriodType.CUSTOM,
            startDate = "2026-12-01",
            endDate = "2026-12-08",
            distributionStrategy = DistributionStrategy.CARRY_NEXT_DAY
        )
        val txs = listOf(
            TransactionRecord("1", "b-2", 4_000L, "food", null, EntryType.EXPENSE, "${yesterday}T10:00:00Z", yesterday),
            TransactionRecord("2", "b-2", 2_000L, "food", null, EntryType.EXPENSE, "${today}T10:00:00Z", today.toString())
        )

        val pace = BudgetEngine.computeDailyPace(budget, txs, today)
        assertEquals(6L, pace.effectiveDays)
        assertEquals(16_000L, pace.dailyAllowanceMinor)
        assertEquals(2_000L, pace.todaySpentMinor)
        assertEquals(14_000L, pace.todayRemainingMinor)
        assertEquals(64_000L, pace.totalRemainingMinor)
    }

    @Test
    fun `sorts tags by most used first and roundtrips safe CSV`() {
        val txs = listOf(
            TransactionRecord("1", "b", 1000, "travel", null, EntryType.EXPENSE, "2026-12-09T10:00:00Z", "2026-12-09"),
            TransactionRecord("2", "b", 1500, "travel", null, EntryType.EXPENSE, "2026-12-09T11:00:00Z", "2026-12-09"),
            TransactionRecord("3", "b", 500, "bills", null, EntryType.EXPENSE, "2026-12-09T12:00:00Z", "2026-12-09")
        )
        val sorted = BudgetEngine.sortCategoriesByUsage(DefaultCatalog.categories, txs)
        assertEquals("travel", sorted[0].slug)
        assertEquals("bills", sorted[1].slug)

        val escaped = BudgetEngine.escapeCsvCell("=SUM(A1:A2)")
        assertFalse(escaped.startsWith("\"="))
        assertTrue(escaped.contains("'=SUM"))

        val csv = """
            Date,Category,Type,Amount,Currency,Comment
            2026-12-09T10:00:00Z,food,expense,125.50,INR,Lunch
            2026-12-09T12:00:00Z,shopping,refund,50,INR,Return
        """.trimIndent()
        val parsed = BudgetEngine.parseCsv(csv, 100L)
        assertEquals(2, parsed.size)
        assertEquals(12550L, parsed[0].amountMinor)
        assertEquals(EntryType.EXPENSE, parsed[0].entryType)
        assertEquals(5000L, parsed[1].amountMinor)
        assertEquals(EntryType.REFUND, parsed[1].entryType)
    }
}
