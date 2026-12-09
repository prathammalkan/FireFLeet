package com.nisflow.firefleet.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.TransactionRecord
import com.nisflow.firefleet.ui.theme.EmberDanger
import com.nisflow.firefleet.ui.theme.EmberOrange
import com.nisflow.firefleet.ui.theme.EmberSafe
import com.nisflow.firefleet.ui.theme.EmberWarning
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToLong

@Composable
fun AnalyticsScreen(
    budget: BudgetRecord?,
    transactions: List<TransactionRecord>,
    categories: List<CategoryRecord>,
    hideBalances: Boolean
) {
    if (budget == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Text("Set a budget to unlock analytics", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }

    val currency = budget.currency
    val pace = remember(budget, transactions) { BudgetEngine.computeDailyPace(budget, transactions) }

    val tagSlices = remember(transactions, categories) {
        val grouped = transactions.filter { it.entryType == EntryType.EXPENSE }
            .groupBy { it.categorySlug }
            .mapValues { (_, list) -> list.sumOf { it.amountMinor } }
        grouped.entries.map { (slug, minor) ->
            val cat = categories.firstOrNull { it.slug == slug }
                ?: CategoryRecord(slug, slug, slug.replaceFirstChar { it.uppercase() }, "🏷️", "#F97316")
            Triple(cat, minor, runCatching { Color(android.graphics.Color.parseColor(cat.colorHex)) }.getOrDefault(EmberOrange))
        }.sortedByDescending { it.second }
    }

    val sevenDays = remember(transactions) {
        val today = LocalDate.now()
        (6L downTo 0L).map { offset ->
            val day = today.minusDays(offset)
            val key = day.toString()
            val net = transactions.filter { it.localDateKey == key }
                .sumOf { if (it.entryType == EntryType.REFUND) -it.amountMinor else it.amountMinor }
            Triple(
                day.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault()),
                max(0L, net),
                offset == 0L
            )
        }
    }

    val projectedEndMinor = remember(budget, pace) {
        val totalDays = max(1L, BudgetEngine.diffCalendarDays(budget.startDate, budget.endDate))
        val elapsed = max(1L, totalDays - pace.daysLeft)
        val burnPerDay = max(0L, pace.netSpentMinor).toDouble() / elapsed.toDouble()
        pace.totalRemainingMinor - (burnPerDay * pace.daysLeft.toDouble()).roundToLong()
    }

    val barColor = when {
        pace.spentPercentage < 70.0 -> EmberSafe
        pace.spentPercentage < 90.0 -> EmberWarning
        else -> EmberDanger
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("Analytics", fontSize = 22.sp, fontWeight = FontWeight.Black)
        Text(
            "${pace.daysLeft} days left · ${budget.periodType.label} · ${budget.distributionStrategy.title}",
            fontSize = 12.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MetricTile("NET SPENT", if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.netSpentMinor, currency), EmberDanger, Modifier.weight(1f))
            MetricTile("REMAINING", if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.totalRemainingMinor, currency), EmberSafe, Modifier.weight(1f))
        }

        if (pace.refundTotalMinor > 0L) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                MetricTile("GROSS SPEND", if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.grossSpentMinor, currency), EmberOrange, Modifier.weight(1f))
                MetricTile("REFUNDS", if (hideBalances) "••••" else "+${BudgetEngine.formatMoney(pace.refundTotalMinor, currency)}", EmberSafe, Modifier.weight(1f))
            }
        }

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Budget Used", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("${String.format(Locale.US, "%.1f", pace.spentPercentage)}%", fontWeight = FontWeight.Bold, color = barColor)
                }
                LinearProgressIndicator(
                    progress = { (pace.spentPercentage / 100.0).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(10.dp)
                        .clip(RoundedCornerShape(99.dp)),
                    color = barColor,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant
                )
            }
        }

        // 7-Day Bar Chart
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Last 7 Days", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                val maxDay = max(1L, sevenDays.maxOf { it.second })
                val muted = MaterialTheme.colorScheme.surfaceVariant
                val dimBar = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f)

                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(120.dp)
                ) {
                    val slotW = size.width / sevenDays.size
                    val barW = slotW * 0.56f
                    sevenDays.forEachIndexed { idx, (_, minor, isToday) ->
                        val ratio = minor.toFloat() / maxDay.toFloat()
                        val barH = max(8f, ratio * (size.height - 12f))
                        val left = idx * slotW + (slotW - barW) / 2f
                        drawRoundRect(
                            color = when {
                                isToday -> EmberOrange
                                minor > 0L -> dimBar
                                else -> muted
                            },
                            topLeft = Offset(left, size.height - barH),
                            size = Size(barW, barH),
                            cornerRadius = CornerRadius(12f, 12f)
                        )
                    }
                }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                    sevenDays.forEach { (label, _, isToday) ->
                        Text(
                            label,
                            fontSize = 11.sp,
                            fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal,
                            color = if (isToday) EmberOrange else MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            }
        }

        // Category Donut Breakdown
        if (tagSlices.isNotEmpty()) {
            val totalExp = max(1L, tagSlices.sumOf { it.second })
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("By Tag", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Canvas(modifier = Modifier.size(104.dp)) {
                            var startAngle = -90f
                            tagSlices.forEach { (_, minor, color) ->
                                val sweep = (minor.toFloat() / totalExp.toFloat()) * 360f
                                drawArc(
                                    color = color,
                                    startAngle = startAngle,
                                    sweepAngle = max(2f, sweep - 2f),
                                    useCenter = false,
                                    style = Stroke(width = 24f)
                                )
                                startAngle += sweep
                            }
                        }

                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            tagSlices.forEach { (cat, minor, color) ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Box(Modifier.size(8.dp).clip(CircleShape).background(color))
                                        Text("${cat.emoji} ${cat.name}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Text(
                                        if (hideBalances) "••••" else BudgetEngine.formatMoney(minor, currency),
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
        ) {
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("PROJECTED END BALANCE", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(
                    text = if (hideBalances) "••••" else {
                        val fmt = BudgetEngine.formatMoney(kotlin.math.abs(projectedEndMinor), currency)
                        if (projectedEndMinor >= 0L) "$fmt left" else "-$fmt over"
                    },
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Black,
                    color = if (projectedEndMinor >= 0L) EmberSafe else EmberDanger
                )
                Text("Based on current net daily burn pace", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun MetricTile(label: String, value: String, color: Color, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(18.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = modifier
    ) {
        Column(Modifier.padding(14.dp)) {
            Text(label, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Text(value, fontSize = 18.sp, fontWeight = FontWeight.Black, color = color)
        }
    }
}
