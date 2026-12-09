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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Backspace
import androidx.compose.material.icons.filled.Archive
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.math.MoneyCalculator
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CategoryRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.EntryType
import com.nisflow.firefleet.core.model.TransactionRecord
import com.nisflow.firefleet.ui.theme.EmberDanger
import com.nisflow.firefleet.ui.theme.EmberOrange
import com.nisflow.firefleet.ui.theme.EmberSafe
import java.time.LocalDate
import java.time.format.DateTimeFormatter

@Composable
fun HistoryScreen(
    budget: BudgetRecord?,
    pastBudgets: List<BudgetRecord>,
    transactions: List<TransactionRecord>,
    categories: List<CategoryRecord>,
    hideBalances: Boolean,
    onEditTransaction: (TransactionRecord) -> Unit,
    onDeleteTransaction: (String) -> Unit
) {
    val currency = budget?.currency ?: CurrencyCode.INR
    var search by remember { mutableStateOf("") }
    var searchOpen by remember { mutableStateOf(false) }
    var filterCat by remember { mutableStateOf<String?>(null) }
    var filterType by remember { mutableStateOf<EntryType?>(null) }
    var showPastCycles by remember { mutableStateOf(false) }
    var editingTx by remember { mutableStateOf<TransactionRecord?>(null) }

    val sortedCats = remember(categories, transactions) {
        BudgetEngine.sortCategoriesByUsage(categories, transactions)
    }

    val filtered = remember(transactions, search, filterCat, filterType) {
        transactions.filter { tx ->
            val matchSearch = if (search.isBlank()) true else {
                tx.comment?.contains(search, ignoreCase = true) == true ||
                    tx.categorySlug.contains(search, ignoreCase = true)
            }
            val matchCat = filterCat == null || tx.categorySlug == filterCat
            val matchType = filterType == null || tx.entryType == filterType
            matchSearch && matchCat && matchType
        }
    }

    val grouped = remember(filtered) {
        filtered.groupBy { it.localDateKey }.entries.sortedByDescending { it.key }
    }

    val netTotalMinor = remember(filtered) {
        filtered.sumOf { if (it.entryType == EntryType.REFUND) -it.amountMinor else it.amountMinor }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 16.dp, vertical = 10.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                "History",
                fontSize = 22.sp,
                fontWeight = FontWeight.Black,
                color = MaterialTheme.colorScheme.onBackground
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (pastBudgets.isNotEmpty()) {
                    FilterChip(
                        selected = showPastCycles,
                        onClick = { showPastCycles = !showPastCycles },
                        label = { Text("Cycles (${pastBudgets.size})", fontSize = 11.sp) },
                        leadingIcon = { Icon(Icons.Filled.Archive, contentDescription = null, modifier = Modifier.size(16.dp)) }
                    )
                }
                IconButton(onClick = {
                    searchOpen = !searchOpen
                    if (!searchOpen) search = ""
                }) {
                    Icon(if (searchOpen) Icons.Filled.Close else Icons.Filled.Search, contentDescription = "Search")
                }
            }
        }

        if (searchOpen) {
            OutlinedTextField(
                value = search,
                onValueChange = { search = it },
                placeholder = { Text("Search notes or tags…") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 8.dp)
            )
        }

        // Type & Category Filter Strips
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            FilterChip(selected = filterType == null, onClick = { filterType = null }, label = { Text("All", fontSize = 11.sp) })
            FilterChip(selected = filterType == EntryType.EXPENSE, onClick = { filterType = EntryType.EXPENSE }, label = { Text("Expenses", fontSize = 11.sp) })
            FilterChip(selected = filterType == EntryType.REFUND, onClick = { filterType = EntryType.REFUND }, label = { Text("Refunds", fontSize = 11.sp) })
            sortedCats.forEach { cat ->
                FilterChip(
                    selected = filterCat == cat.slug,
                    onClick = { filterCat = if (filterCat == cat.slug) null else cat.slug },
                    label = { Text("${cat.emoji} ${cat.name}", fontSize = 11.sp) }
                )
            }
        }

        Spacer(Modifier.height(8.dp))

        LazyColumn(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (showPastCycles && pastBudgets.isNotEmpty()) {
                item {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("PAST BUDGET CYCLES", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            pastBudgets.forEach { pb ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Column {
                                        Text(
                                            "${BudgetEngine.formatMoney(pb.amountMinor, pb.currency)} (${pb.periodType.label})",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp
                                        )
                                        Text("${pb.startDate} → ${pb.endDate}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Text(pb.status.wire.uppercase(), fontSize = 10.sp, fontWeight = FontWeight.Bold, color = EmberSafe)
                                }
                            }
                        }
                    }
                }
            }

            if (filtered.isNotEmpty()) {
                item {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(Modifier.padding(14.dp)) {
                            Text(
                                "${filtered.size} transactions · Tap row to edit",
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                if (hideBalances) "••••" else "${BudgetEngine.formatMoney(netTotalMinor, currency)} net total",
                                fontSize = 19.sp,
                                fontWeight = FontWeight.Black,
                                color = MaterialTheme.colorScheme.onSurface
                            )
                        }
                    }
                }
            }

            if (grouped.isEmpty()) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 48.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("🔍", fontSize = 36.sp)
                            Spacer(Modifier.height(8.dp))
                            Text("No transactions found", fontWeight = FontWeight.Bold)
                            Text("Log an expense on the Calculator tab", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            } else {
                grouped.forEach { (dateKey, dayTxs) ->
                    val dayTotalMinor = dayTxs.sumOf {
                        if (it.entryType == EntryType.REFUND) -it.amountMinor else it.amountMinor
                    }
                    item(key = "header-$dateKey") {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(
                                relativeDateLabel(dateKey),
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Text(
                                if (hideBalances) "••••" else BudgetEngine.formatMoney(dayTotalMinor, currency),
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }

                    items(dayTxs, key = { it.id }) { tx ->
                        val cat = categories.firstOrNull { it.slug == tx.categorySlug }
                            ?: CategoryRecord("other", "other", "Other", "💸", "#9CA3AF")
                        val isRefund = tx.entryType == EntryType.REFUND
                        val tagColor = runCatching { Color(android.graphics.Color.parseColor(cat.colorHex)) }
                            .getOrDefault(EmberOrange)

                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(18.dp))
                                .clickable { editingTx = tx }
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(42.dp)
                                        .clip(RoundedCornerShape(12.dp))
                                        .background(tagColor.copy(alpha = 0.16f)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(cat.emoji, fontSize = 19.sp)
                                }

                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(
                                            tx.comment ?: cat.name,
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 14.sp,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                        if (isRefund) {
                                            Surface(
                                                shape = RoundedCornerShape(6.dp),
                                                color = EmberSafe.copy(alpha = 0.16f)
                                            ) {
                                                Text(
                                                    "Refund",
                                                    fontSize = 10.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    color = EmberSafe,
                                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp)
                                                )
                                            }
                                        }
                                    }
                                    Text(
                                        "${cat.name} · ${tx.createdAtIso.substringAfter('T').take(5)}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }

                                Text(
                                    text = if (hideBalances) "••••" else {
                                        val fmt = BudgetEngine.formatMoney(tx.amountMinor, currency)
                                        if (isRefund) "+$fmt" else "-$fmt"
                                    },
                                    fontWeight = FontWeight.Bold,
                                    color = if (isRefund) EmberSafe else MaterialTheme.colorScheme.onSurface
                                )

                                IconButton(
                                    onClick = { onDeleteTransaction(tx.id) },
                                    modifier = Modifier.size(34.dp)
                                ) {
                                    Icon(Icons.Filled.Delete, contentDescription = "Delete", tint = EmberDanger, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    editingTx?.let { tx ->
        EditTransactionDialog(
            tx = tx,
            currency = currency,
            categories = sortedCats,
            onDismiss = { editingTx = null },
            onSave = { updated ->
                onEditTransaction(updated)
                editingTx = null
            },
            onDelete = {
                onDeleteTransaction(tx.id)
                editingTx = null
            }
        )
    }
}

@Composable
private fun EditTransactionDialog(
    tx: TransactionRecord,
    currency: CurrencyCode,
    categories: List<CategoryRecord>,
    onDismiss: () -> Unit,
    onSave: (TransactionRecord) -> Unit,
    onDelete: () -> Unit
) {
    var expr by remember(tx.id) { mutableStateOf((tx.amountMinor.toDouble() / currency.minorFactor.toDouble()).toString().removeSuffix(".0")) }
    var categorySlug by remember(tx.id) { mutableStateOf(tx.categorySlug) }
    var comment by remember(tx.id) { mutableStateOf(tx.comment.orEmpty()) }
    var entryType by remember(tx.id) { mutableStateOf(tx.entryType) }
    var dateKey by remember(tx.id) { mutableStateOf(tx.localDateKey) }
    val eval = MoneyCalculator.evaluate(expr, currency.minorFactor)

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit Transaction") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    EntryType.entries.forEach { t ->
                        val sel = entryType == t
                        OutlinedButton(
                            onClick = { entryType = t },
                            modifier = Modifier.weight(1f),
                            border = BorderStroke(1.dp, if (sel) EmberOrange else MaterialTheme.colorScheme.outline)
                        ) {
                            Text(if (t == EntryType.EXPENSE) "Expense" else "Refund +", fontSize = 12.sp)
                        }
                    }
                }

                Text(
                    text = "${if (entryType == EntryType.REFUND) "+" else ""}${currency.symbol}${
                        if (eval.valid) BudgetEngine.formatNumberOnly(eval.minorUnits, currency) else "Err"
                    }",
                    fontSize = 26.sp,
                    fontWeight = FontWeight.Black,
                    color = if (entryType == EntryType.REFUND) EmberSafe else MaterialTheme.colorScheme.onSurface
                )

                val keys = listOf("7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "-", ".", "0", "⌫", "+")
                keys.chunked(4).forEach { r ->
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        r.forEach { k ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp)
                                    .clickable { expr = MoneyCalculator.appendKey(expr, k) }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    if (k == "⌫") Icon(Icons.AutoMirrored.Filled.Backspace, contentDescription = null, modifier = Modifier.size(16.dp))
                                    else Text(k, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }

                Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    categories.forEach { cat ->
                        FilterChip(
                            selected = categorySlug == cat.slug,
                            onClick = { categorySlug = cat.slug },
                            label = { Text("${cat.emoji} ${cat.name}", fontSize = 11.sp) }
                        )
                    }
                }

                OutlinedTextField(value = comment, onValueChange = { comment = it }, label = { Text("Note") }, singleLine = true)
                OutlinedTextField(value = dateKey, onValueChange = { dateKey = it }, label = { Text("Date (YYYY-MM-DD)") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(
                enabled = eval.valid && eval.minorUnits > 0L,
                onClick = {
                    val safeDate = if (BudgetEngine.parseIsoDate(dateKey) != null) dateKey else tx.localDateKey
                    onSave(
                        tx.copy(
                            amountMinor = eval.minorUnits,
                            categorySlug = categorySlug,
                            comment = comment.trim().ifEmpty { null },
                            entryType = entryType,
                            localDateKey = safeDate
                        )
                    )
                }
            ) { Text("Save") }
        },
        dismissButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                TextButton(onClick = onDelete, colors = ButtonDefaults.textButtonColors(contentColor = EmberDanger)) { Text("Delete") }
                TextButton(onClick = onDismiss) { Text("Cancel") }
            }
        }
    )
}

private fun relativeDateLabel(dateKey: String): String {
    val today = LocalDate.now()
    val parsed = BudgetEngine.parseIsoDate(dateKey) ?: return dateKey
    return when (parsed) {
        today -> "TODAY"
        today.minusDays(1) -> "YESTERDAY"
        else -> parsed.format(DateTimeFormatter.ofPattern("d MMM yyyy")).uppercase()
    }
}
