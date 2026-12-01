package com.adnancall.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.database.ContentObserver
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.ContactsContract
import androidx.core.app.NotificationCompat
import java.util.concurrent.Executors

class ContactWatchdogService : Service() {

    companion object {
        private const val CHANNEL_ID = "adnan_call_watchdog_channel"
        private const val NOTIFICATION_ID = 7071
        private const val RESTORE_ALERT_BASE_ID = 7080
        private const val DEBOUNCE_DELAY_MS = 1600L
        private const val COOLDOWN_AFTER_RESTORE_MS = 3200L
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private var contactsObserver: ContentObserver? = null

    private val checkRunnable = Runnable {
        worker.execute {
            val now = System.currentTimeMillis()
            if (now - AdnanCallVaultStore.lastRestoreCompletedAtMs < COOLDOWN_AFTER_RESTORE_MS) {
                return@execute
            }
            val restored = AdnanCallVaultStore.checkAndRestoreMissingProtectedContacts(applicationContext)
            if (restored.isNotEmpty()) {
                postRestoreNotification(restored)
                AdnanCallPlugin.notifyWatchdogRestored(restored)
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        startForegroundSafely()
        registerContactsObserver()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForegroundSafely()
        return START_STICKY
    }

    override fun onDestroy() {
        contactsObserver?.let {
            try {
                contentResolver.unregisterContentObserver(it)
            } catch (_: Exception) {
                // Ignore if already unregistered
            }
        }
        mainHandler.removeCallbacks(checkRunnable)
        worker.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startForegroundSafely() {
        val notification = buildPersistentNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "حماية جهات اتصال Adnan Call",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "مراقبة وحماية جهات الاتصال المحفوظة ضد الحذف التلقائي أو العشوائي"
                setShowBadge(false)
            }
            manager.createNotificationChannel(channel)
        }
    }

    private fun buildPersistentNotification(): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = PendingIntent.getActivity(this, 0, openIntent, pendingFlags)
        val iconRes = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.ic_lock_lock

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(iconRes)
            .setContentTitle("Adnan Call — الحماية نشطة")
            .setContentText("تتم مراقبة الخزنة وحماية جهات اتصالك من الحذف التلقائي")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(pendingIntent)
            .build()
    }

    private fun postRestoreNotification(restoredNames: List<String>) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val iconRes = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.ic_lock_lock
        val summary = if (restoredNames.size == 1) {
            "تمت استعادة \"${restoredNames[0]}\" تلقائياً بعد حذف خارجي."
        } else {
            "تمت استعادة ${restoredNames.size} جهات اتصال محمية تلقائياً."
        }
        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(iconRes)
            .setContentTitle("حماية Adnan Call منعت فقدان أسماء")
            .setContentText(summary)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        try {
            manager.notify(RESTORE_ALERT_BASE_ID, notif)
        } catch (_: SecurityException) {
            // Ignored if POST_NOTIFICATIONS wasn't granted on Android 13+
        }
    }

    private fun registerContactsObserver() {
        if (contactsObserver != null) return
        val observer = object : ContentObserver(mainHandler) {
            override fun onChange(selfChange: Boolean, uri: Uri?) {
                super.onChange(selfChange, uri)
                mainHandler.removeCallbacks(checkRunnable)
                mainHandler.postDelayed(checkRunnable, DEBOUNCE_DELAY_MS)
            }
        }
        contactsObserver = observer
        contentResolver.registerContentObserver(
            ContactsContract.Contacts.CONTENT_URI,
            true,
            observer
        )
    }
}
