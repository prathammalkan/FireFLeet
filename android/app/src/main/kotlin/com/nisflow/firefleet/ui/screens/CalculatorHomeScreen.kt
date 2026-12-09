package com.nisflow.firefleet.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.math.MoneyCalculator
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.DistributionStrategy
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.QuickPreset
import com.nisflow.firefleet.core.model.TransactionRecord
import com.nisflow.firefleet.ui.theme.EmberDanger
import com.nisflow.firefleet.ui.theme.EmberOrange
import com.nisflow.firefleet.ui.theme.EmberSafe
import com.nisflow.firefleet.ui.theme.EmberWarning

@Composable
fun CalculatorHomeScreen(
    budget: BudgetRecord,
    transactions: List<TransactionRecord>,
    categories: List<CategoryRecord>,
    quickPresets: List<QuickPreset>,
    hideBalances: Boolean,
    pendingOutboxCount: Int,
    onToggleHideBalances: () -> Unit,
    onLogTransaction: (amountMinor: Long, categorySlug: String, comment: String?, entryType: EntryType) -> Unit,
    onTopUp: (addMinor: Long) -> Unit,
    onUpdateCycle: (amountMinor: Long, endDate: String, strategy: DistributionStrategy, autoAddRest: Boolean) -> Unit,
    onFinishEarly: (carryOverRest: Boolean) -> Unit,
    onCreateTag: (name: String, emoji: String, colorHex: String, onDone: (String) -> Unit) -> Unit,
    onOpenHistory: () -> Unit
) {
    val haptics = LocalHapticFeedback.current
    val currency = budget.currency
    val pace = remember(budget, transactions) { BudgetEngine.computeDailyPace(budget, transactions) }
    val sortedTags = remember(categories, transactions) { BudgetEngine.sortCategoriesByUsage(categories, transactions) }

    var expr by remember { mutableStateOf("0") }
    var selectedTag by remember { mutableStateOf(sortedTags.firstOrNull()?.slug ?: "food") }
    var comment by remember { mutableStateOf("") }
    var entryType by remember { mutableStateOf(EntryType.EXPENSE) }

    var showTopUpDialog by remember { mutableStateOf(false) }
    var showCycleDialog by remember { mutableStateOf(false) }
    var showNewTagDialog by remember { mutableStateOf(false) }

    val eval = MoneyCalculator.evaluate(expr, currency.minorFactor)
    val liveAfterMinor = if (eval.valid && eval.minorUnits > 0L) {
        if (entryType == EntryType.REFUND) pace.todayRemainingMinor + eval.minorUnits
        else pace.todayRemainingMinor - eval.minorUnits
    } else pace.todayRemainingMinor

    val barColor = when {
        pace.spentPercentage < 70.0 -> EmberSafe
        pace.spentPercentage < 90.0 -> EmberWarning
        else -> EmberDanger
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Buckwheat Hero Card: Safe Today + Pool + Cycle Actions
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "SAFE TODAY",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Surface(
                            shape = RoundedCornerShape(99.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant
                        ) {
                            Text(
                                if (pace.daysLeft == 0L) "Final day" else "${pace.daysLeft}d left",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        if (pendingOutboxCount > 0) {
                            Surface(
                                shape = RoundedCornerShape(99.dp),
                                color = EmberWarning.copy(alpha = 0.16f)
                            ) {
                                Text(
                                    "$pendingOutboxCount queued",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = EmberWarning,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp)
                                )
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = onToggleHideBalances, modifier = Modifier.size(30.dp)) {
                            Icon(
                                if (hideBalances) Icons.Filled.VisibilityOff else Icons.Filled.Visibility,
                                contentDescription = "Toggle balance visibility",
                                modifier = Modifier.size(17.dp),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = EmberSafe.copy(alpha = 0.14f),
                            border = BorderStroke(1.dp, EmberSafe.copy(alpha = 0.35f)),
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { showTopUpDialog = true }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Icon(Icons.Filled.Add, contentDescription = null, tint = EmberSafe, modifier = Modifier.size(14.dp))
                                Text("Top-up", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = EmberSafe)
                            }
                        }
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { showCycleDialog = true }
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp)
                            ) {
                                Icon(Icons.Filled.Tune, contentDescription = "Manage cycle", tint = EmberOrange, modifier = Modifier.size(14.dp))
                                Text("Cycle", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Bottom
                ) {
                    Text(
                        text = if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.todayRemainingMinor, currency),
                        fontSize = 32.sp,
                        fontWeight = FontWeight.Black,
                        color = if (pace.todayRemainingMinor < 0L) EmberDanger else MaterialTheme.colorScheme.onSurface
                    )
                    Column(horizontalAlignment = Alignment.End) {
                        Text(
                            text = if (hideBalances) "Pool: ••••" else "Pool: ${BudgetEngine.formatMoney(pace.totalRemainingMinor, currency)}",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Text(
                            text = "${transactions.size} logged · View History →",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = EmberOrange,
                            modifier = Modifier.clickable { onOpenHistory() }
                        )
                    }
                }

                LinearProgressIndicator(
                    progress = { (pace.spentPercentage / 100.0).toFloat().coerceIn(0f, 1f) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(6.dp)
                        .clip(RoundedCornerShape(99.dp)),
                    color = barColor,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant
                )
            }
        }

        // 1-Tap Quick Presets Strip
        if (quickPresets.isNotEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(quickPresets, key = { it.id }) { preset ->
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier
                            .clip(RoundedCornerShape(14.dp))
                            .clickable {
                                haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                onLogTransaction(preset.amountMinor, preset.categorySlug, preset.label, EntryType.EXPENSE)
                            }
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            Text(preset.emoji, fontSize = 14.sp)
                            Text(preset.label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(
                                BudgetEngine.formatMoney(preset.amountMinor, currency),
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                color = EmberOrange
                            )
                        }
                    }
                }
            }
        }

        // Calculator Expression Readout + Smart Tags + Note
        Surface(
            shape = RoundedCornerShape(24.dp),
            color = MaterialTheme.colorScheme.surface,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .padding(3.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        EntryType.entries.forEach { t ->
                            val selected = entryType == t
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        when {
                                            selected && t == EntryType.REFUND -> EmberSafe
                                            selected -> EmberOrange
                                            else -> Color.Transparent
                                        }
                                    )
                                    .clickable { entryType = t }
                                    .padding(horizontal = 10.dp, vertical = 5.dp)
                            ) {
                                Text(
                                    if (t == EntryType.EXPENSE) "Spend" else "Refund +",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }

                    if (expr != "0") {
                        TextButton(onClick = { expr = "0" }) {
                            Text("Clear", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }

                Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
                    if (eval.hasOperator) {
                        Text(
                            expr,
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Text(
                        text = buildString {
                            if (entryType == EntryType.REFUND) append("+")
                            append(currency.symbol)
                            append(
                                if (eval.valid) BudgetEngine.formatNumberOnly(eval.minorUnits, currency)
                                else "Err"
                            )
                        },
                        fontSize = 38.sp,
                        fontWeight = FontWeight.Black,
                        color = if (entryType == EntryType.REFUND) EmberSafe else MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = when {
                            !eval.valid -> eval.error ?: "Invalid"
                            eval.minorUnits > 0L -> {
                                val fmt = BudgetEngine.formatMoney(kotlin.math.abs(liveAfterMinor), currency)
                                if (liveAfterMinor < 0L) "After this: Over by $fmt today"
                                else "After this: $fmt left today"
                            }
                            else -> "Allowance: ${BudgetEngine.formatMoney(pace.dailyAllowanceMinor, currency)}/day"
                        },
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        color = when {
                            !eval.valid || (eval.minorUnits > 0L && liveAfterMinor < 0L) -> EmberDanger
                            eval.minorUnits > 0L -> EmberSafe
                            else -> MaterialTheme.colorScheme.onSurfaceVariant
                        }
                    )
                }

                // Smart Tag Strip (most-used sorted first)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    sortedTags.forEach { cat ->
                        val isSelected = cat.slug == selectedTag
                        val tagColor = runCatching { Color(android.graphics.Color.parseColor(cat.colorHex)) }
                            .getOrDefault(EmberOrange)
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier
                                .width(58.dp)
                                .clickable { selectedTag = cat.slug }
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(44.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(if (isSelected) tagColor.copy(alpha = 0.2f) else MaterialTheme.colorScheme.surfaceVariant),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(cat.emoji, fontSize = 20.sp)
                            }
                            Spacer(Modifier.height(3.dp))
                            Text(
                                cat.name,
                                fontSize = 10.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Normal,
                                color = if (isSelected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier
                            .width(58.dp)
                            .clickable { showNewTagDialog = true }
                    ) {
                        Box(
                            modifier = Modifier
                                .size(44.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(Icons.Filled.Add, contentDescription = "New tag", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Spacer(Modifier.height(3.dp))
                        Text("New", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }

                OutlinedTextField(
                    value = comment,
                    onValueChange = { if (it.length <= 80) comment = it },
                    placeholder = { Text("Add a note…", fontSize = 13.sp) },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        // 4x4 Arithmetic Keypad
        val keypad = listOf(
            listOf("7", "8", "9", "÷"),
            listOf("4", "5", "6", "×"),
            listOf("1", "2", "3", "-"),
            listOf(".", "0", "⌫", "+")
        )
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            keypad.forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    row.forEach { key ->
                        val isOp = key in listOf("÷", "×", "-", "+")
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = if (isOp) EmberOrange.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                            border = BorderStroke(
                                1.dp,
                                if (isOp) EmberOrange.copy(alpha = 0.35f) else MaterialTheme.colorScheme.outline
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .height(52.dp)
                                .clip(RoundedCornerShape(16.dp))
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
                                        tint = EmberOrange,
                                        modifier = Modifier.size(20.dp)
                                    )
                                } else {
                                    Text(
                                        key,
                                        fontSize = 20.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (isOp) EmberOrange else MaterialTheme.colorScheme.onSurface
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        Button(
            onClick = {
                if (eval.valid && eval.minorUnits > 0L) {
                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                    onLogTransaction(eval.minorUnits, selectedTag, comment.ifBlank { null }, entryType)
                    expr = "0"
                    comment = ""
                    entryType = EntryType.EXPENSE
                }
            },
            enabled = eval.valid && eval.minorUnits > 0L,
            colors = ButtonDefaults.buttonColors(
                containerColor = if (entryType == EntryType.REFUND) EmberSafe else EmberOrange
            ),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(54.dp)
                .alpha(if (eval.valid && eval.minorUnits > 0L) 1f else 0.5f)
        ) {
            Icon(Icons.Filled.Check, contentDescription = null)
            Spacer(Modifier.width(8.dp))
            Text(
                text = when {
                    eval.minorUnits <= 0L -> if (entryType == EntryType.REFUND) "Credit Refund" else "Log Expense"
                    entryType == EntryType.REFUND -> "Credit ${BudgetEngine.formatMoney(eval.minorUnits, currency)}"
                    else -> "Log ${BudgetEngine.formatMoney(eval.minorUnits, currency)}"
                },
                fontWeight = FontWeight.Bold,
                fontSize = 16.sp
            )
        }
    }

    if (showTopUpDialog) {
        TopUpDialog(
            currencySymbol = budget.currency.symbol,
            minorFactor = budget.currency.minorFactor,
            onDismiss = { showTopUpDialog = false },
            onConfirm = { addMinor ->
                onTopUp(addMinor)
                showTopUpDialog = false
            }
        )
    }

    if (showCycleDialog) {
        CycleManagementDialog(
            budget = budget,
            transactions = transactions,
            onDismiss = { showCycleDialog = false },
            onSave = { amtMinor, endDate, strat, autoRest ->
                onUpdateCycle(amtMinor, endDate, strat, autoRest)
                showCycleDialog = false
            },
            onFinishEarly = { carry ->
                onFinishEarly(carry)
                showCycleDialog = false
            }
        )
    }

    if (showNewTagDialog) {
        NewTagDialog(
            onDismiss = { showNewTagDialog = false },
            onCreate = { name, emoji, hex ->
                onCreateTag(name, emoji, hex) { slug -> selectedTag = slug }
                showNewTagDialog = false
            }
        )
    }
}

@Composable
private fun TopUpDialog(
    currencySymbol: String,
    minorFactor: Long,
    onDismiss: () -> Unit,
    onConfirm: (Long) -> Unit
) {
    var input by remember { mutableStateOf("500") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Top-up Budget") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Add extra funds to your active cycle:", fontSize = 13.sp)
                OutlinedTextField(
                    value = input,
                    onValueChange = { input = it },
                    prefix = { Text(currencySymbol) },
                    singleLine = true
                )
            }
        },
        confirmButton = {
            Button(onClick = {
                val res = MoneyCalculator.evaluate(input, minorFactor)
                if (res.valid && res.minorUnits > 0L) onConfirm(res.minorUnits)
            }) { Text("Add Funds") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}

@Composable
private fun CycleManagementDialog(
    budget: BudgetRecord,
    transactions: List<TransactionRecord>,
    onDismiss: () -> Unit,
    onSave: (Long, String, DistributionStrategy, Boolean) -> Unit,
    onFinishEarly: (Boolean) -> Unit
) {
    val summary = remember(budget, transactions) { BudgetEngine.computeFinishSummary(budget, transactions) }
    var amountStr by remember { mutableStateOf((budget.amountMinor / budget.currency.minorFactor).toString()) }
    var endDateStr by remember { mutableStateOf(budget.endDate) }
    var strategy by remember { mutableStateOf(budget.distributionStrategy) }
    var autoAddRest by remember { mutableStateOf(budget.autoAddRest) }
    var carryRestOnFinish by remember { mutableStateOf(budget.autoAddRest) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Budget Cycle & Finish Early") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedTextField(
                    value = amountStr,
                    onValueChange = { amountStr = it },
                    label = { Text("Total Budget (${budget.currency.code})") },
                    singleLine = true
                )
                OutlinedTextField(
                    value = endDateStr,
                    onValueChange = { endDateStr = it },
                    label = { Text("End Date (YYYY-MM-DD)") },
                    singleLine = true
                )
                DistributionStrategy.entries.forEach { opt ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (strategy == opt) EmberOrange.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceVariant)
                            .clickable { strategy = opt }
                            .padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(opt.title, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                            Text(opt.subtitle, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = autoAddRest, onCheckedChange = { autoAddRest = it })
                    Text("Auto-add rest on next cycle", fontSize = 12.sp)
                }

                Surface(
                    color = EmberSafe.copy(alpha = 0.1f),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(Icons.Filled.Flag, contentDescription = null, tint = EmberSafe, modifier = Modifier.size(16.dp))
                            Text("Finish Period Early", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = EmberSafe)
                        }
                        Text(
                            "Leftover rest: ${BudgetEngine.formatMoney(summary.restMinor, budget.currency)}",
                            fontSize = 12.sp
                        )
                        if (summary.restMinor > 0L) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checked = carryRestOnFinish, onCheckedChange = { carryRestOnFinish = it })
                                Text("Carry rest into next cycle", fontSize = 12.sp)
                            }
                        }
                        OutlinedButton(
                            onClick = { onFinishEarly(carryRestOnFinish) },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Finish Cycle Now")
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(onClick = {
                val res = MoneyCalculator.evaluate(amountStr, budget.currency.minorFactor)
                val validDate = BudgetEngine.parseIsoDate(endDateStr) != null
                if (res.valid && res.minorUnits > 0L && validDate) {
                    onSave(res.minorUnits, endDateStr, strategy, autoAddRest)
                }
            }) { Text("Save Changes") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close") } }
    )
}

@Composable
private fun NewTagDialog(
    onDismiss: () -> Unit,
    onCreate: (name: String, emoji: String, hex: String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var emoji by remember { mutableStateOf("☕") }
    var colorHex by remember { mutableStateOf("#F97316") }
    val emojis = listOf("☕", "🛒", "🏠", "🚕", "🍽️", "💪", "🎮", "🎁")
    val colors = listOf("#F97316", "#3B82F6", "#22C55E", "#A855F7", "#EC4899", "#EAB308")

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("New Custom Tag") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { if (it.length <= 30) name = it },
                    label = { Text("Tag Name") },
                    singleLine = true
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    emojis.forEach { e ->
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (emoji == e) EmberOrange.copy(alpha = 0.25f) else MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier
                                .size(34.dp)
                                .clickable { emoji = e }
                        ) { Box(contentAlignment = Alignment.Center) { Text(e) } }
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    colors.forEach { hex ->
                        val parsed = Color(android.graphics.Color.parseColor(hex))
                        Box(
                            modifier = Modifier
                                .size(28.dp)
                                .clip(CircleShape)
                                .background(parsed)
                                .clickable { colorHex = hex },
                            contentAlignment = Alignment.Center
                        ) {
                            if (colorHex == hex) Icon(Icons.Filled.Check, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(enabled = name.isNotBlank(), onClick = { onCreate(name, emoji, colorHex) }) {
                Text("Save Tag")
            }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } }
    )
}
