package com.nisflow.firefleet.service

import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.nisflow.firefleet.MainActivity
import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.core.math.BudgetEngine

/**
 * Android Quick Settings Tile ("Log Expense") accessible from anywhere by swiping down
 * the notification shade — mirrors instant Buckwheat-grade access.
 */
class QuickLogTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        val tile = qsTile ?: return
        val repo = FireFleetRepository.getInstance(applicationContext)
        val budget = repo.db.getActiveBudget()

        tile.state = Tile.STATE_ACTIVE
        if (budget != null && !repo.prefs.state.value.hideBalances) {
            val txs = repo.db.getTransactionsForBudget(budget.id)
            val pace = BudgetEngine.computeDailyPace(budget, txs)
            tile.label = "FireFleet"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.subtitle = BudgetEngine.formatMoney(pace.todayRemainingMinor, budget.currency)
            }
        } else {
            tile.label = "Log Expense"
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                tile.subtitle = "Quick Add"
            }
        }
        tile.updateTile()
    }

    override fun onClick() {
        super.onClick()
        val intent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("quick_log", true)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pi = PendingIntent.getActivity(
                this,
                0,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            startActivityAndCollapse(pi)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(intent)
        }
    }
}
