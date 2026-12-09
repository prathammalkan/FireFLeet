package com.nisflow.firefleet.widget

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import com.nisflow.firefleet.MainActivity
import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.core.math.BudgetEngine
import com.nisflow.firefleet.core.model.BudgetRecord
import com.nisflow.firefleet.core.model.CurrencyCode
import com.nisflow.firefleet.core.model.TransactionRecord
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

class FireFleetGlanceWidget : GlanceAppWidget() {

    override val sizeMode: SizeMode = SizeMode.Responsive(
        setOf(
            DpSize(120.dp, 48.dp),
            DpSize(240.dp, 110.dp)
        )
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = FireFleetRepository.getInstance(context)
        val budget = repo.db.getActiveBudget()
        val txs = if (budget != null) repo.db.getTransactionsForBudget(budget.id) else emptyList()
        val prefs = repo.prefs.state.value

        provideContent {
            GlanceTheme {
                WidgetSurface(
                    context = context,
                    budget = budget,
                    transactions = txs,
                    transparentBg = prefs.widgetTransparentBg,
                    hideBalances = prefs.hideBalances
                )
            }
        }
    }
}

@Composable
private fun WidgetSurface(
    context: Context,
    budget: BudgetRecord?,
    transactions: List<TransactionRecord>,
    transparentBg: Boolean,
    hideBalances: Boolean
) {
    val launchIntent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        putExtra("quick_log", true)
    }

    val bgColor = if (transparentBg) Color(0xCC0A0A0F) else Color(0xFF13131A)
    val accent = Color(0xFFF97316)
    val safe = Color(0xFF22C55E)
    val danger = Color(0xFFEF4444)
    val muted = Color(0xFF9CA3AF)

    Box(
        modifier = GlanceModifier
            .fillMaxSize()
            .cornerRadius(20.dp)
            .background(bgColor)
            .clickable(actionStartActivity(launchIntent))
            .padding(14.dp),
        contentAlignment = Alignment.CenterStart
    ) {
        if (budget == null) {
            Column {
                Text(
                    text = "FireFleet",
                    style = TextStyle(color = ColorProvider(accent), fontSize = 13.sp, fontWeight = FontWeight.Bold)
                )
                Spacer(GlanceModifier.height(4.dp))
                Text(
                    text = "Tap to set a daily budget →",
                    style = TextStyle(color = ColorProvider(Color.White), fontSize = 14.sp, fontWeight = FontWeight.Bold)
                )
            }
        } else {
            val pace = BudgetEngine.computeDailyPace(budget, transactions)
            val currency: CurrencyCode = budget.currency
            val todayText = if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.todayRemainingMinor, currency)
            val poolText = if (hideBalances) "••••" else BudgetEngine.formatMoney(pace.totalRemainingMinor, currency)
            val isOver = pace.todayRemainingMinor < 0L

            Column(modifier = GlanceModifier.fillMaxSize()) {
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "SAFE TODAY",
                        style = TextStyle(color = ColorProvider(muted), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    )
                    Spacer(GlanceModifier.defaultWeight())
                    Text(
                        text = if (pace.daysLeft == 0L) "Last day" else "${pace.daysLeft}d left",
                        style = TextStyle(color = ColorProvider(accent), fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    )
                }

                Spacer(GlanceModifier.height(4.dp))

                Text(
                    text = todayText,
                    style = TextStyle(
                        color = ColorProvider(if (isOver) danger else Color.White),
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold
                    )
                )

                Spacer(GlanceModifier.defaultWeight())

                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Pool: $poolText",
                        style = TextStyle(color = ColorProvider(muted), fontSize = 11.sp)
                    )
                    Spacer(GlanceModifier.defaultWeight())
                    Text(
                        text = "+ Log",
                        style = TextStyle(color = ColorProvider(safe), fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    )
                }
            }
        }
    }
}

class FireFleetGlanceWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = FireFleetGlanceWidget()
}

object FireFleetWidgetUpdater {
    fun updateAllAsync(context: Context) {
        val appContext = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            runCatching {
                val manager = GlanceAppWidgetManager(appContext)
                if (manager.getGlanceIds(FireFleetGlanceWidget::class.java).isNotEmpty()) {
                    FireFleetGlanceWidget().updateAll(appContext)
                }
            }
        }
    }
}
