package com.adnancall.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!AdnanCallVaultStore.hasContactsPermission(context)) return
        if (!AdnanCallVaultStore.isAutoRestoreEnabled(context)) return

        try {
            val serviceIntent = Intent(context, ContactWatchdogService::class.java)
            ContextCompat.startForegroundService(context, serviceIntent)
        } catch (_: Exception) {
            // Some OEM ROMs block background foreground-service start on boot until app launch
        }
    }
}
