package com.nisflow.firefleet.core.sync

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.widget.FireFleetWidgetUpdater
import java.time.Duration
import java.time.LocalDateTime
import java.util.concurrent.TimeUnit

class SyncAndWidgetWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val repo = FireFleetRepository.getInstance(applicationContext)
        runCatching { SupabaseCloudSync.flushOutbox(repo) }
        FireFleetWidgetUpdater.updateAllAsync(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK_SYNC = "firefleet_periodic_sync"
        private const val WORK_MIDNIGHT = "firefleet_midnight_rollover"

        fun schedule(context: Context) {
            val wm = WorkManager.getInstance(context.applicationContext)

            val syncRequest = PeriodicWorkRequestBuilder<SyncAndWidgetWorker>(6, TimeUnit.HOURS)
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build()
                )
                .build()

            wm.enqueueUniquePeriodicWork(
                WORK_SYNC,
                ExistingPeriodicWorkPolicy.KEEP,
                syncRequest
            )

            // Refresh home widgets cleanly right after midnight local rollover
            val now = LocalDateTime.now()
            val nextMidnight = now.toLocalDate().plusDays(1).atTime(0, 1)
            val delayMinutes = Duration.between(now, nextMidnight).toMinutes().coerceAtLeast(1L)

            val midnightRequest = PeriodicWorkRequestBuilder<SyncAndWidgetWorker>(24, TimeUnit.HOURS)
                .setInitialDelay(delayMinutes, TimeUnit.MINUTES)
                .build()

            wm.enqueueUniquePeriodicWork(
                WORK_MIDNIGHT,
                ExistingPeriodicWorkPolicy.UPDATE,
                midnightRequest
            )
        }
    }
}
