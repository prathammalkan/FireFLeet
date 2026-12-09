# Keep Kotlinx Serialization models & serializers
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.SerializationKt
-keepclassmembers class com.nisflow.firefleet.core.model.** {
    *** Companion;
    <fields>;
}
-keep,includedescriptorclasses class com.nisflow.firefleet.core.model.**$$serializer { *; }

# Keep Android AppWidget receiver, Quick Settings Tile & WorkManager worker
-keep class com.nisflow.firefleet.widget.** { *; }
-keep class com.nisflow.firefleet.service.** { *; }
-keep class com.nisflow.firefleet.core.sync.SyncAndWidgetWorker { *; }
