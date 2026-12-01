package com.adnancall.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors

@CapacitorPlugin(
    name = "AdnanCallNative",
    permissions = [
        Permission(
            strings = [Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS],
            alias = "contacts"
        ),
        Permission(
            strings = [Manifest.permission.READ_CALL_LOG],
            alias = "callLog"
        ),
        Permission(
            strings = [Manifest.permission.CALL_PHONE],
            alias = "phone"
        ),
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications"
        )
    ]
)
class AdnanCallPlugin : Plugin() {

    companion object {
        @Volatile
        private var instanceRef: WeakReference<AdnanCallPlugin>? = null

        fun notifyWatchdogRestored(names: List<String>) {
            val plugin = instanceRef?.get() ?: return
            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")

            val namesArray = JSArray()
            names.forEach { namesArray.put(it) }

            val payload = JSObject().apply {
                put("restoredCount", names.size)
                put("names", namesArray)
                put("timestamp", sdf.format(Date()))
            }
            plugin.notifyListeners("watchdogContactsRestored", payload)
        }
    }

    private val worker = Executors.newSingleThreadExecutor()

    override fun load() {
        super.load()
        instanceRef = WeakReference(this)
    }

    override fun handleOnDestroy() {
        worker.shutdownNow()
        super.handleOnDestroy()
    }

    private fun buildPermissionStatus(): JSObject {
        val notifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }

        return JSObject().apply {
            put("contacts", getPermissionState("contacts") == PermissionState.GRANTED)
            put("callLog", getPermissionState("callLog") == PermissionState.GRANTED)
            put("phone", getPermissionState("phone") == PermissionState.GRANTED)
            put("notifications", notifGranted)
        }
    }

    @PluginMethod
    fun checkDevicePermissions(call: PluginCall) {
        call.resolve(buildPermissionStatus())
    }

    @PluginMethod
    fun requestDevicePermissions(call: PluginCall) {
        val aliases = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf("contacts", "callLog", "phone", "notifications")
        } else {
            arrayOf("contacts", "callLog", "phone")
        }
        requestPermissionForAliases(aliases, call, "permissionsCallback")
    }

    @PermissionCallback
    private fun permissionsCallback(call: PluginCall) {
        call.resolve(buildPermissionStatus())
    }

    @PluginMethod
    fun getDeviceContacts(call: PluginCall) {
        if (!AdnanCallVaultStore.hasContactsPermission(context)) {
            call.resolve(JSObject().put("contacts", JSArray()))
            return
        }
        worker.execute {
            val raw = AdnanCallVaultStore.readSystemContacts(context)
            val jsArr = JSArray()
            for (i in 0 until raw.length()) {
                jsArr.put(JSObject(raw.getJSONObject(i).toString()))
            }
            call.resolve(JSObject().put("contacts", jsArr))
        }
    }

    @PluginMethod
    fun getDeviceCallLogs(call: PluginCall) {
        if (!AdnanCallVaultStore.hasCallLogPermission(context)) {
            call.resolve(JSObject().put("callLogs", JSArray()))
            return
        }
        worker.execute {
            val raw = AdnanCallVaultStore.readSystemCallLogs(context)
            val jsArr = JSArray()
            for (i in 0 until raw.length()) {
                jsArr.put(JSObject(raw.getJSONObject(i).toString()))
            }
            call.resolve(JSObject().put("callLogs", jsArr))
        }
    }

    @PluginMethod
    fun syncProtectedVault(call: PluginCall) {
        val incoming = call.getArray("contacts") ?: JSArray()
        val autoRestore = call.getBoolean("autoRestore") ?: true
        val jsonArr = JSONArray(incoming.toString())
        worker.execute {
            val count = AdnanCallVaultStore.saveVault(context, jsonArr, autoRestore)
            call.resolve(JSObject().put("savedCount", count))
        }
    }

    @PluginMethod
    fun saveContactToDevice(call: PluginCall) {
        val contactObj = call.getObject("contact")
        if (contactObj == null) {
            call.resolve(JSObject().put("ok", false))
            return
        }
        val json = JSONObject(contactObj.toString())
        worker.execute {
            val ok = AdnanCallVaultStore.ensureContactInSystem(context, json)
            call.resolve(JSObject().put("ok", ok))
        }
    }

    @PluginMethod
    fun deleteContactFromDevice(call: PluginCall) {
        val phones = call.getArray("phoneNumbers")
        val name = call.getString("name").orEmpty()
        val phonesJson = phones?.let { JSONArray(it.toString()) }
        worker.execute {
            val ok = AdnanCallVaultStore.deleteContactFromSystem(context, phonesJson, name)
            call.resolve(JSObject().put("ok", ok))
        }
    }

    @PluginMethod
    fun placeDirectCall(call: PluginCall) {
        val phoneNumber = call.getString("phoneNumber")?.trim().orEmpty()
        if (phoneNumber.isEmpty()) {
            call.resolve(JSObject().put("ok", false))
            return
        }
        val hasCallPerm = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED

        val intent = Intent(
            if (hasCallPerm) Intent.ACTION_CALL else Intent.ACTION_DIAL,
            Uri.parse("tel:$phoneNumber")
        ).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
        call.resolve(JSObject().put("ok", true))
    }

    @PluginMethod
    fun startWatchdogService(call: PluginCall) {
        val autoRestore = call.getBoolean("autoRestore") ?: true
        AdnanCallVaultStore.updateAutoRestoreFlag(context, autoRestore)
        if (!AdnanCallVaultStore.hasContactsPermission(context)) {
            call.resolve(JSObject().put("active", false))
            return
        }
        val intent = Intent(context, ContactWatchdogService::class.java)
        ContextCompat.startForegroundService(context, intent)
        call.resolve(JSObject().put("active", true))
    }

    @PluginMethod
    fun stopWatchdogService(call: PluginCall) {
        AdnanCallVaultStore.updateAutoRestoreFlag(context, false)
        val intent = Intent(context, ContactWatchdogService::class.java)
        context.stopService(intent)
        call.resolve(JSObject().put("active", false))
    }

    @PluginMethod
    fun getWatchdogEvents(call: PluginCall) {
        worker.execute {
            val raw = AdnanCallVaultStore.readEvents(context)
            val jsArr = JSArray()
            for (i in 0 until raw.length()) {
                jsArr.put(JSObject(raw.getJSONObject(i).toString()))
            }
            call.resolve(JSObject().put("events", jsArr))
        }
    }

    @PluginMethod
    fun saveIsolatedSecureVault(call: PluginCall) {
        val incoming = call.getArray("contacts") ?: JSArray()
        val jsonArr = JSONArray(incoming.toString())
        worker.execute {
            val savedCount = AdnanCallVaultStore.saveEncryptedSecureVault(context, jsonArr)
            call.resolve(JSObject().put("savedCount", savedCount))
        }
    }

    @PluginMethod
    fun loadIsolatedSecureVault(call: PluginCall) {
        worker.execute {
            val raw = AdnanCallVaultStore.loadEncryptedSecureVault(context)
            val jsArr = JSArray()
            for (i in 0 until raw.length()) {
                jsArr.put(JSObject(raw.getJSONObject(i).toString()))
            }
            call.resolve(JSObject().put("contacts", jsArr))
        }
    }

    @PluginMethod
    fun getInstalledContactsApps(call: PluginCall) {
        worker.execute {
            val raw = AdnanCallVaultStore.scanInstalledContactsApps(context)
            val jsArr = JSArray()
            for (i in 0 until raw.length()) {
                jsArr.put(JSObject(raw.getJSONObject(i).toString()))
            }
            call.resolve(JSObject().put("apps", jsArr))
        }
    }

    @PluginMethod
    fun openAppPermissionSettings(call: PluginCall) {
        val packageId = call.getString("packageId")?.trim().orEmpty()
        try {
            val intent = if (packageId.isNotEmpty()) {
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", packageId, null)
                )
            } else {
                Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS)
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            call.resolve(JSObject().put("ok", true))
        } catch (_: Exception) {
            try {
                val fallback = Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(fallback)
                call.resolve(JSObject().put("ok", true))
            } catch (_: Exception) {
                call.resolve(JSObject().put("ok", false))
            }
        }
    }
}
