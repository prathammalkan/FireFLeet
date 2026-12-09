package com.nisflow.firefleet.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.math.MoneyCalculator
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.PeriodType
import com.nisflow.firefleet.ui.theme.EmberOrange
import com.nisflow.firefleet.ui.theme.EmberSafe
import java.time.LocalDate

@Composable
fun OnboardingSetupScreen(
    carryOverMinor: Long,
    onCreateBudget: (
        expr: String,
        currency: CurrencyCode,
        periodType: PeriodType,
        customEndDate: LocalDate,
        strategy: DistributionStrategy,
        includeCarryOver: Boolean
    ) -> Unit
) {
    val haptics = LocalHapticFeedback.current
    var step by remember { mutableIntStateOf(0) }
    var expr by remember { mutableStateOf("0") }
    var currency by remember { mutableStateOf(CurrencyCode.INR) }
    var period by remember { mutableStateOf(PeriodType.MONTHLY) }
    var customDays by remember { mutableIntStateOf(14) }
    var strategy by remember { mutableStateOf(DistributionStrategy.EVEN) }
    var includeCarryOver by remember(carryOverMinor) { mutableStateOf(carryOverMinor > 0L) }

    val eval = MoneyCalculator.evaluate(expr, currency.minorFactor)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 20.dp, vertical = 16.dp)
    ) {
        // Header + Progress
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (step > 0) {
                IconButton(onClick = { step-- }) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                }
            } else {
                Box(
                    modifier = Modifier
                        .size(40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(EmberOrange),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Filled.LocalFireDepartment, contentDescription = null, tint = MaterialTheme.colorScheme.onPrimary)
                }
            }
            LinearProgressIndicator(
                progress = { (step + 1) / 3f },
                modifier = Modifier
                    .weight(1f)
                    .height(6.dp)
                    .clip(RoundedCornerShape(99.dp)),
                color = EmberOrange
            )
        }

        Spacer(Modifier.height(16.dp))

        if (carryOverMinor > 0L) {
            Surface(
                color = EmberSafe.copy(alpha = 0.14f),
                border = BorderStroke(1.dp, EmberSafe.copy(alpha = 0.35f)),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp)
                    .clickable { includeCarryOver = !includeCarryOver }
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            "Carry over ${BudgetEngine.formatMoney(carryOverMinor, currency)} rest?",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            "Leftover savings from your previous budget",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Checkbox(checked = includeCarryOver, onCheckedChange = { includeCarryOver = it })
                }
            }
        }

        Text(
            text = when (step) {
                0 -> "Set your spending limit"
                1 -> "Choose currency"
                else -> "Budget period & pace"
            },
            fontSize = 26.sp,
            fontWeight = FontWeight.Black,
            color = MaterialTheme.colorScheme.onBackground
        )
        Text(
            text = when (step) {
                0 -> "No account needed — starts offline in seconds."
                1 -> "Pick your primary wallet currency."
                else -> "FireFleet splits this cleanly into a daily safe number."
            },
            fontSize = 13.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Spacer(Modifier.height(16.dp))

        Box(modifier = Modifier.weight(1f)) {
            when (step) {
                0 -> {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        verticalArrangement = Arrangement.SpaceBetween
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = "${currency.symbol} ${
                                    if (eval.valid) BudgetEngine.formatNumberOnly(eval.minorUnits, currency)
                                    else "0"
                                }",
                                fontSize = 48.sp,
                                fontWeight = FontWeight.Black,
                                color = MaterialTheme.colorScheme.onBackground,
                                textAlign = TextAlign.Center
                            )
                            if (eval.hasOperator) {
                                Text(expr, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }

                        val keys = listOf(
                            "1", "2", "3",
                            "4", "5", "6",
                            "7", "8", "9",
                            ".", "0", "⌫"
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            keys.chunked(3).forEach { row ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    row.forEach { key ->
                                        Surface(
                                            shape = RoundedCornerShape(18.dp),
                                            color = MaterialTheme.colorScheme.surface,
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                            modifier = Modifier
                                                .weight(1f)
                                                .height(60.dp)
                                                .clip(RoundedCornerShape(18.dp))
                                                .clickable {
                                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    expr = MoneyCalculator.appendKey(expr, key)
                                                }
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                if (key == "⌫") {
                                                    Icon(
                                                        Icons.AutoMirrored.Filled.Backspace,
                                                        contentDescription = "Backspace",
                                                        tint = EmberOrange
                                                    )
                                                } else {
                                                    Text(
                                                        key,
                                                        fontSize = 22.sp,
                                                        fontWeight = FontWeight.SemiBold,
                                                        color = MaterialTheme.colorScheme.onSurface
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                1 -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(CurrencyCode.entries) { item ->
                            val selected = item == currency
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = if (selected) EmberOrange.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(
                                    1.dp,
                                    if (selected) EmberOrange else MaterialTheme.colorScheme.outline
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { currency = item }
                            ) {
                                Row(
                                    modifier = Modifier.padding(16.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(14.dp)
                                    ) {
                                        Text(
                                            item.symbol,
                                            fontSize = 22.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = if (selected) EmberOrange else MaterialTheme.colorScheme.onSurface
                                        )
                                        Column {
                                            Text(item.code, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                                            Text(item.displayName, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                    if (selected) {
                                        Icon(Icons.Filled.Check, contentDescription = null, tint = EmberOrange)
                                    }
                                }
                            }
                        }
                    }
                }

                else -> {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(PeriodType.entries) { p ->
                            val selected = period == p
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = if (selected) EmberOrange.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, if (selected) EmberOrange else MaterialTheme.colorScheme.outline),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { period = p }
                            ) {
                                Row(
                                    modifier = Modifier.padding(16.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column {
                                        Text(p.label, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface)
                                        Text(
                                            when (p) {
                                                PeriodType.WEEKLY -> "Resets every 7 days"
                                                PeriodType.MONTHLY -> "1 full calendar month"
                                                PeriodType.CUSTOM -> "Pick exact number of days ($customDays days)"
                                            },
                                            fontSize = 12.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    if (selected) {
                                        Icon(Icons.Filled.Check, contentDescription = null, tint = EmberOrange)
                                    }
                                }
                            }
                        }

                        if (period == PeriodType.CUSTOM) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Row(
                                        modifier = Modifier.padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text("Trip / Cycle Days", fontWeight = FontWeight.SemiBold)
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                            OutlinedButton(onClick = { if (customDays > 1) customDays-- }) { Text("-1") }
                                            Text("$customDays d", fontWeight = FontWeight.Bold)
                                            OutlinedButton(onClick = { if (customDays < 365) customDays++ }) { Text("+1") }
                                        }
                                    }
                                }
                            }
                        }

                        item {
                            Spacer(Modifier.height(6.dp))
                            Text(
                                "SURPLUS & OVERSPEND MODE",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        items(DistributionStrategy.entries) { s ->
                            val selected = strategy == s
                            Surface(
                                shape = RoundedCornerShape(18.dp),
                                color = if (selected) EmberOrange.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, if (selected) EmberOrange else MaterialTheme.colorScheme.outline),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(18.dp))
                                    .clickable { strategy = s }
                            ) {
                                Column(Modifier.padding(14.dp)) {
                                    Text(s.title, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurface)
                                    Text(s.subtitle, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        Button(
            onClick = {
                if (step < 2) {
                    step++
                } else {
                    onCreateBudget(
                        expr,
                        currency,
                        period,
                        LocalDate.now().plusDays(customDays.toLong()),
                        strategy,
                        includeCarryOver
                    )
                }
            },
            enabled = !(step == 0 && (!eval.valid || eval.minorUnits <= 0L)),
            colors = ButtonDefaults.buttonColors(containerColor = EmberOrange),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
        ) {
            Text(
                if (step < 2) "Continue" else "Start Budgeting",
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp
            )
        }
    }
}
