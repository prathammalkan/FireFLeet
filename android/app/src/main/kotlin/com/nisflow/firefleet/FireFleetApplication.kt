package com.nisflow.firefleet

import android.app.Application
import com.nisflow.firefleet.core.data.FireFleetRepository
import com.nisflow.firefleet.core.sync.SyncAndWidgetWorker
import com.nisflow.firefleet.widget.FireFleetWidgetUpdater

class FireFleetApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        val repo = FireFleetRepository.getInstance(this)
        repo.registerWidgetRefreshHook {
            FireFleetWidgetUpdater.updateAllAsync(this)
        }
        SyncAndWidgetWorker.schedule(this)
    }
}
