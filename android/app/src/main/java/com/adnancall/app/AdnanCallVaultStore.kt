package com.adnancall.app

import android.Manifest
import android.content.ContentProviderOperation
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.provider.CallLog
import android.provider.ContactsContract
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object AdnanCallVaultStore {
    private const val VAULT_FILENAME = "adnan_call_vault.json"
    private const val SECURE_VAULT_ENC_FILENAME = "adnan_secure_vault.enc"
    private const val SECURE_KEYSTORE_ALIAS = "AdnanCallSecureVaultKey_v1"
    private const val EVENTS_FILENAME = "watchdog_events.json"
    private val lock = Any()
    private val secureLock = Any()

    @Volatile
    var lastRestoreCompletedAtMs: Long = 0L

    private fun isoNow(): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date())
    }

    private fun isoFromMillis(millis: Long): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date(millis))
    }

    fun hasContactsPermission(context: Context): Boolean {
        val readGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
        val writeGranted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.WRITE_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
        return readGranted && writeGranted
    }

    fun hasCallLogPermission(context: Context): Boolean {
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.READ_CALL_LOG
        ) == PackageManager.PERMISSION_GRANTED
    }

    fun normalizePhoneComparisonKey(rawPhone: String): String {
        if (rawPhone.isBlank()) return ""
        val sb = StringBuilder()
        for (ch in rawPhone) {
            when (ch) {
                in '0'..'9' -> sb.append(ch)
                in '\u0660'..'\u0669' -> sb.append(('0'.code + (ch.code - '\u0660'.code)).toChar())
                in '\u06F0'..'\u06F9' -> sb.append(('0'.code + (ch.code - '\u06F0'.code)).toChar())
            }
        }
        val digits = sb.toString()
        if (digits.isEmpty()) return ""
        return if (digits.length >= 9) digits.takeLast(9) else digits
    }

    private fun vaultFile(context: Context): File = File(context.filesDir, VAULT_FILENAME)
    private fun secureVaultEncFile(context: Context): File = File(context.filesDir, SECURE_VAULT_ENC_FILENAME)
    private fun eventsFile(context: Context): File = File(context.filesDir, EVENTS_FILENAME)

    private fun getOrCreateSecureVaultKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getEntry(SECURE_KEYSTORE_ALIAS, null) as? KeyStore.SecretKeyEntry
        if (existing != null) {
            return existing.secretKey
        }
        val keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            "AndroidKeyStore"
        )
        val spec = KeyGenParameterSpec.Builder(
            SECURE_KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    fun saveEncryptedSecureVault(context: Context, secureContacts: JSONArray): Int {
        synchronized(secureLock) {
            val payload = JSONObject().apply {
                put("version", 1)
                put("isolated", true)
                put("updatedAt", isoNow())
                put("contacts", secureContacts)
            }
            val plainBytes = payload.toString().toByteArray(Charsets.UTF_8)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecureVaultKey())
            val iv = cipher.iv
            val cipherBytes = cipher.doFinal(plainBytes)

            val output = ByteArray(1 + iv.size + cipherBytes.size)
            output[0] = iv.size.toByte()
            System.arraycopy(iv, 0, output, 1, iv.size)
            System.arraycopy(cipherBytes, 0, output, 1 + iv.size, cipherBytes.size)

            secureVaultEncFile(context).writeBytes(output)
            return secureContacts.length()
        }
    }

    fun loadEncryptedSecureVault(context: Context): JSONArray {
        synchronized(secureLock) {
            val file = secureVaultEncFile(context)
            if (!file.exists()) return JSONArray()
            return try {
                val raw = file.readBytes()
                if (raw.size < 14) return JSONArray()
                val ivLen = raw[0].toInt() and 0xFF
                if (ivLen <= 0 || raw.size <= 1 + ivLen) return JSONArray()
                val iv = raw.copyOfRange(1, 1 + ivLen)
                val cipherBytes = raw.copyOfRange(1 + ivLen, raw.size)

                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(
                    Cipher.DECRYPT_MODE,
                    getOrCreateSecureVaultKey(),
                    GCMParameterSpec(128, iv)
                )
                val plainJson = String(cipher.doFinal(cipherBytes), Charsets.UTF_8)
                val root = JSONObject(plainJson)
                root.optJSONArray("contacts") ?: JSONArray()
            } catch (_: Exception) {
                JSONArray()
            }
        }
    }

    fun saveVault(context: Context, contacts: JSONArray, autoRestore: Boolean): Int {
        synchronized(lock) {
            val root = JSONObject()
            root.put("autoRestore", autoRestore)
            root.put("updatedAt", isoNow())
            root.put("contacts", contacts)
            vaultFile(context).writeText(root.toString(), Charsets.UTF_8)
            return contacts.length()
        }
    }

    fun updateAutoRestoreFlag(context: Context, autoRestore: Boolean) {
        synchronized(lock) {
            val root = readVaultRootLocked(context)
            root.put("autoRestore", autoRestore)
            root.put("updatedAt", isoNow())
            vaultFile(context).writeText(root.toString(), Charsets.UTF_8)
        }
    }

    fun isAutoRestoreEnabled(context: Context): Boolean {
        synchronized(lock) {
            val root = readVaultRootLocked(context)
            return root.optBoolean("autoRestore", true)
        }
    }

    private fun readVaultRootLocked(context: Context): JSONObject {
        val file = vaultFile(context)
        if (!file.exists()) {
            return JSONObject().apply {
                put("autoRestore", true)
                put("contacts", JSONArray())
            }
        }
        return try {
            JSONObject(file.readText(Charsets.UTF_8))
        } catch (_: Exception) {
            JSONObject().apply {
                put("autoRestore", true)
                put("contacts", JSONArray())
            }
        }
    }

    fun readEvents(context: Context): JSONArray {
        synchronized(lock) {
            val file = eventsFile(context)
            if (!file.exists()) return JSONArray()
            return try {
                JSONArray(file.readText(Charsets.UTF_8))
            } catch (_: Exception) {
                JSONArray()
            }
        }
    }

    private fun appendEvent(
        context: Context,
        severity: String,
        title: String,
        details: String,
        affectedCount: Int
    ) {
        synchronized(lock) {
            val current = readEvents(context)
            val next = JSONArray()
            val item = JSONObject().apply {
                put("id", "native_${System.currentTimeMillis()}")
                put("timestamp", isoNow())
                put("severity", severity)
                put("title", title)
                put("details", details)
                put("affectedCount", affectedCount)
            }
            next.put(item)
            val limit = minOf(current.length(), 49)
            for (i in 0 until limit) {
                next.put(current.getJSONObject(i))
            }
            eventsFile(context).writeText(next.toString(), Charsets.UTF_8)
        }
    }

    fun readSystemContacts(context: Context): JSONArray {
        val result = JSONArray()
        if (!hasContactsPermission(context)) return result

        val cr = context.contentResolver
        val contactMap = LinkedHashMap<String, JSONObject>()
        val phonesById = HashMap<String, MutableList<String>>()
        val emailsById = HashMap<String, String>()
        val companyById = HashMap<String, String>()
        val notesById = HashMap<String, String>()

        cr.query(
            ContactsContract.Contacts.CONTENT_URI,
            arrayOf(
                ContactsContract.Contacts._ID,
                ContactsContract.Contacts.DISPLAY_NAME_PRIMARY,
                ContactsContract.Contacts.STARRED,
                ContactsContract.Contacts.CONTACT_LAST_UPDATED_TIMESTAMP
            ),
            null,
            null,
            "${ContactsContract.Contacts.DISPLAY_NAME_PRIMARY} ASC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(ContactsContract.Contacts._ID)
            val nameIdx = cursor.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY)
            val starIdx = cursor.getColumnIndex(ContactsContract.Contacts.STARRED)
            val updIdx = cursor.getColumnIndex(ContactsContract.Contacts.CONTACT_LAST_UPDATED_TIMESTAMP)

            while (cursor.moveToNext()) {
                val id = cursor.getString(idIdx) ?: continue
                val name = cursor.getString(nameIdx)?.trim().orEmpty()
                if (name.isEmpty()) continue
                val starred = starIdx >= 0 && cursor.getInt(starIdx) == 1
                val updatedMs = if (updIdx >= 0) cursor.getLong(updIdx) else 0L
                val ts = if (updatedMs > 0L) isoFromMillis(updatedMs) else isoNow()

                val obj = JSONObject().apply {
                    put("id", "android_$id")
                    put("name", name)
                    put("phones", JSONArray())
                    put("category", "عام")
                    put("favorite", starred)
                    put("inVault", true)
                    put("protectedFromDelete", true)
                    put("createdAt", ts)
                    put("updatedAt", ts)
                    put("source", "system")
                }
                contactMap[id] = obj
            }
        }

        cr.query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            arrayOf(
                ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            ),
            null,
            null,
            null
        )?.use { cursor ->
            val cidIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.CONTACT_ID)
            val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
            while (cursor.moveToNext()) {
                val cid = cursor.getString(cidIdx) ?: continue
                val num = cursor.getString(numIdx)?.trim().orEmpty()
                if (num.isEmpty()) continue
                val list = phonesById.getOrPut(cid) { mutableListOf() }
                val key = normalizePhoneComparisonKey(num)
                if (list.none { normalizePhoneComparisonKey(it) == key && key.isNotEmpty() }) {
                    list.add(num)
                }
            }
        }

        cr.query(
            ContactsContract.CommonDataKinds.Email.CONTENT_URI,
            arrayOf(
                ContactsContract.CommonDataKinds.Email.CONTACT_ID,
                ContactsContract.CommonDataKinds.Email.ADDRESS
            ),
            null,
            null,
            null
        )?.use { cursor ->
            val cidIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.CONTACT_ID)
            val addrIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Email.ADDRESS)
            while (cursor.moveToNext()) {
                val cid = cursor.getString(cidIdx) ?: continue
                val addr = cursor.getString(addrIdx)?.trim().orEmpty()
                if (addr.isNotEmpty() && !emailsById.containsKey(cid)) {
                    emailsById[cid] = addr
                }
            }
        }

        cr.query(
            ContactsContract.Data.CONTENT_URI,
            arrayOf(
                ContactsContract.Data.CONTACT_ID,
                ContactsContract.Data.MIMETYPE,
                ContactsContract.CommonDataKinds.Organization.COMPANY,
                ContactsContract.CommonDataKinds.Note.NOTE
            ),
            "${ContactsContract.Data.MIMETYPE} IN (?, ?)",
            arrayOf(
                ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE,
                ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE
            ),
            null
        )?.use { cursor ->
            val cidIdx = cursor.getColumnIndex(ContactsContract.Data.CONTACT_ID)
            val mimeIdx = cursor.getColumnIndex(ContactsContract.Data.MIMETYPE)
            val compIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Organization.COMPANY)
            val noteIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Note.NOTE)

            while (cursor.moveToNext()) {
                val cid = cursor.getString(cidIdx) ?: continue
                val mime = cursor.getString(mimeIdx) ?: continue
                if (mime == ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE) {
                    val comp = if (compIdx >= 0) cursor.getString(compIdx)?.trim().orEmpty() else ""
                    if (comp.isNotEmpty() && !companyById.containsKey(cid)) {
                        companyById[cid] = comp
                    }
                } else if (mime == ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE) {
                    val note = if (noteIdx >= 0) cursor.getString(noteIdx)?.trim().orEmpty() else ""
                    if (note.isNotEmpty() && !notesById.containsKey(cid)) {
                        notesById[cid] = note
                    }
                }
            }
        }

        for ((cid, obj) in contactMap) {
            val phones = phonesById[cid]
            val phonesArr = JSONArray()
            phones?.forEach { phonesArr.put(it) }
            obj.put("phones", phonesArr)
            emailsById[cid]?.let { obj.put("email", it) }
            companyById[cid]?.let { obj.put("company", it) }
            notesById[cid]?.let { obj.put("notes", it) }
            result.put(obj)
        }

        return result
    }

    fun readSystemCallLogs(context: Context): JSONArray {
        val result = JSONArray()
        if (!hasCallLogPermission(context)) return result

        context.contentResolver.query(
            CallLog.Calls.CONTENT_URI,
            arrayOf(
                CallLog.Calls._ID,
                CallLog.Calls.NUMBER,
                CallLog.Calls.TYPE,
                CallLog.Calls.DATE,
                CallLog.Calls.DURATION
            ),
            null,
            null,
            "${CallLog.Calls.DATE} DESC"
        )?.use { cursor ->
            val idIdx = cursor.getColumnIndex(CallLog.Calls._ID)
            val numIdx = cursor.getColumnIndex(CallLog.Calls.NUMBER)
            val typeIdx = cursor.getColumnIndex(CallLog.Calls.TYPE)
            val dateIdx = cursor.getColumnIndex(CallLog.Calls.DATE)
            val durIdx = cursor.getColumnIndex(CallLog.Calls.DURATION)

            var count = 0
            while (cursor.moveToNext() && count < 150) {
                val id = cursor.getString(idIdx) ?: continue
                val number = cursor.getString(numIdx)?.trim().orEmpty()
                if (number.isEmpty()) continue
                val typeCode = if (typeIdx >= 0) cursor.getInt(typeIdx) else CallLog.Calls.OUTGOING_TYPE
                val direction = when (typeCode) {
                    CallLog.Calls.INCOMING_TYPE -> "incoming"
                    CallLog.Calls.MISSED_TYPE, CallLog.Calls.REJECTED_TYPE -> "missed"
                    else -> "outgoing"
                }
                val dateMs = if (dateIdx >= 0) cursor.getLong(dateIdx) else System.currentTimeMillis()
                val duration = if (durIdx >= 0) cursor.getInt(durIdx) else 0

                val entry = JSONObject().apply {
                    put("id", "android_log_$id")
                    put("phoneNumber", number)
                    put("direction", direction)
                    put("timestamp", isoFromMillis(dateMs))
                    put("durationSeconds", duration)
                }
                result.put(entry)
                count++
            }
        }
        return result
    }

    fun insertContactIntoSystem(context: Context, contact: JSONObject): Boolean {
        if (!hasContactsPermission(context)) return false
        val name = contact.optString("name").trim()
        if (name.isEmpty()) return false

        val ops = ArrayList<ContentProviderOperation>()
        ops.add(
            ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
                .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, null)
                .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, null)
                .withValue(
                    ContactsContract.RawContacts.STARRED,
                    if (contact.optBoolean("favorite", false)) 1 else 0
                )
                .build()
        )

        ops.add(
            ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                .withValue(
                    ContactsContract.Data.MIMETYPE,
                    ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE
                )
                .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, name)
                .build()
        )

        val phones = contact.optJSONArray("phones")
        if (phones != null) {
            for (i in 0 until phones.length()) {
                val p = phones.optString(i).trim()
                if (p.isEmpty()) continue
                ops.add(
                    ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                        .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                        .withValue(
                            ContactsContract.Data.MIMETYPE,
                            ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE
                        )
                        .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, p)
                        .withValue(
                            ContactsContract.CommonDataKinds.Phone.TYPE,
                            ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE
                        )
                        .build()
                )
            }
        }

        val email = contact.optString("email").trim()
        if (email.isNotEmpty()) {
            ops.add(
                ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                    .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                    .withValue(
                        ContactsContract.Data.MIMETYPE,
                        ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE
                    )
                    .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, email)
                    .withValue(
                        ContactsContract.CommonDataKinds.Email.TYPE,
                        ContactsContract.CommonDataKinds.Email.TYPE_MOBILE
                    )
                    .build()
            )
        }

        val company = contact.optString("company").trim()
        if (company.isNotEmpty()) {
            ops.add(
                ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                    .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                    .withValue(
                        ContactsContract.Data.MIMETYPE,
                        ContactsContract.CommonDataKinds.Organization.CONTENT_ITEM_TYPE
                    )
                    .withValue(ContactsContract.CommonDataKinds.Organization.COMPANY, company)
                    .build()
            )
        }

        val notes = contact.optString("notes").trim()
        if (notes.isNotEmpty()) {
            ops.add(
                ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                    .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                    .withValue(
                        ContactsContract.Data.MIMETYPE,
                        ContactsContract.CommonDataKinds.Note.CONTENT_ITEM_TYPE
                    )
                    .withValue(ContactsContract.CommonDataKinds.Note.NOTE, notes)
                    .build()
            )
        }

        return try {
            context.contentResolver.applyBatch(ContactsContract.AUTHORITY, ops)
            true
        } catch (_: Exception) {
            false
        }
    }

    fun ensureContactInSystem(context: Context, contact: JSONObject): Boolean {
        if (!hasContactsPermission(context)) return false
        val systemContacts = readSystemContacts(context)
        val systemPhoneKeys = HashSet<String>()
        val systemNames = HashSet<String>()

        for (i in 0 until systemContacts.length()) {
            val sc = systemContacts.getJSONObject(i)
            systemNames.add(sc.optString("name").trim().lowercase(Locale.ROOT))
            val sp = sc.optJSONArray("phones")
            if (sp != null) {
                for (j in 0 until sp.length()) {
                    val key = normalizePhoneComparisonKey(sp.optString(j))
                    if (key.isNotEmpty()) systemPhoneKeys.add(key)
                }
            }
        }

        val targetPhones = contact.optJSONArray("phones")
        if (targetPhones != null && targetPhones.length() > 0) {
            for (i in 0 until targetPhones.length()) {
                val key = normalizePhoneComparisonKey(targetPhones.optString(i))
                if (key.isNotEmpty() && systemPhoneKeys.contains(key)) {
                    return true
                }
            }
        } else {
            val targetName = contact.optString("name").trim().lowercase(Locale.ROOT)
            if (targetName.isNotEmpty() && systemNames.contains(targetName)) {
                return true
            }
        }

        lastRestoreCompletedAtMs = System.currentTimeMillis()
        return insertContactIntoSystem(context, contact)
    }

    fun deleteContactFromSystem(
        context: Context,
        phoneNumbers: JSONArray?,
        name: String
    ): Boolean {
        if (!hasContactsPermission(context)) return false
        val targetKeys = HashSet<String>()
        if (phoneNumbers != null) {
            for (i in 0 until phoneNumbers.length()) {
                val k = normalizePhoneComparisonKey(phoneNumbers.optString(i))
                if (k.isNotEmpty()) targetKeys.add(k)
            }
        }

        val rawIdsToDelete = HashSet<String>()
        val cr = context.contentResolver

        if (targetKeys.isNotEmpty()) {
            cr.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(
                    ContactsContract.CommonDataKinds.Phone.RAW_CONTACT_ID,
                    ContactsContract.CommonDataKinds.Phone.NUMBER
                ),
                null,
                null,
                null
            )?.use { cursor ->
                val rawIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.RAW_CONTACT_ID)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext()) {
                    val rawId = cursor.getString(rawIdx) ?: continue
                    val num = cursor.getString(numIdx) ?: continue
                    val key = normalizePhoneComparisonKey(num)
                    if (key.isNotEmpty() && targetKeys.contains(key)) {
                        rawIdsToDelete.add(rawId)
                    }
                }
            }
        } else if (name.isNotBlank()) {
            cr.query(
                ContactsContract.Data.CONTENT_URI,
                arrayOf(ContactsContract.Data.RAW_CONTACT_ID),
                "${ContactsContract.Data.MIMETYPE} = ? AND ${ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME} = ?",
                arrayOf(
                    ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE,
                    name.trim()
                ),
                null
            )?.use { cursor ->
                val rawIdx = cursor.getColumnIndex(ContactsContract.Data.RAW_CONTACT_ID)
                while (cursor.moveToNext()) {
                    cursor.getString(rawIdx)?.let { rawIdsToDelete.add(it) }
                }
            }
        }

        if (rawIdsToDelete.isEmpty()) return true

        lastRestoreCompletedAtMs = System.currentTimeMillis()
        var deletedAny = false
        for (rawId in rawIdsToDelete) {
            val rows = cr.delete(
                ContactsContract.RawContacts.CONTENT_URI,
                "${ContactsContract.RawContacts._ID} = ?",
                arrayOf(rawId)
            )
            if (rows > 0) deletedAny = true
        }
        return deletedAny
    }

    fun checkAndRestoreMissingProtectedContacts(context: Context): List<String> {
        if (!hasContactsPermission(context)) return emptyList()

        val vaultRoot: JSONObject
        synchronized(lock) {
            vaultRoot = readVaultRootLocked(context)
        }
        if (!vaultRoot.optBoolean("autoRestore", true)) {
            return emptyList()
        }

        val protectedArray = vaultRoot.optJSONArray("contacts") ?: return emptyList()
        if (protectedArray.length() == 0) return emptyList()

        val systemContacts = readSystemContacts(context)
        val systemPhoneKeys = HashSet<String>()
        val systemNames = HashSet<String>()

        for (i in 0 until systemContacts.length()) {
            val sc = systemContacts.getJSONObject(i)
            systemNames.add(sc.optString("name").trim().lowercase(Locale.ROOT))
            val phones = sc.optJSONArray("phones")
            if (phones != null) {
                for (j in 0 until phones.length()) {
                    val key = normalizePhoneComparisonKey(phones.optString(j))
                    if (key.isNotEmpty()) systemPhoneKeys.add(key)
                }
            }
        }

        val restoredNames = mutableListOf<String>()
        for (i in 0 until protectedArray.length()) {
            val vc = protectedArray.getJSONObject(i)
            if (!vc.optBoolean("protectedFromDelete", false)) continue

            val phones = vc.optJSONArray("phones")
            var existsInSystem = false
            if (phones != null && phones.length() > 0) {
                for (j in 0 until phones.length()) {
                    val key = normalizePhoneComparisonKey(phones.optString(j))
                    if (key.isNotEmpty() && systemPhoneKeys.contains(key)) {
                        existsInSystem = true
                        break
                    }
                }
            } else {
                val n = vc.optString("name").trim().lowercase(Locale.ROOT)
                existsInSystem = n.isNotEmpty() && systemNames.contains(n)
            }

            if (!existsInSystem) {
                if (insertContactIntoSystem(context, vc)) {
                    val restoredName = vc.optString("name").trim()
                    if (restoredName.isNotEmpty()) {
                        restoredNames.add(restoredName)
                    }
                }
            }
        }

        if (restoredNames.isNotEmpty()) {
            lastRestoreCompletedAtMs = System.currentTimeMillis()
            val suspectWriteApps = getActiveWriteContactsAppNames(context)
            val suspectSummary = if (suspectWriteApps.isNotEmpty()) {
                " | تطبيقات تملك صلاحية التعديل/الحذف: ${suspectWriteApps.take(4).joinToString("، ")}"
            } else {
                ""
            }
            appendEvent(
                context,
                "warning",
                "رصد حذف واستعادة تلقائية (${restoredNames.size})",
                "تمت إعادة ${restoredNames.joinToString("، ")} إلى جهات اتصال الهاتف بعد رصد حذف خارجي.$suspectSummary",
                restoredNames.size
            )
        }

        return restoredNames
    }

    private fun getActiveWriteContactsAppNames(context: Context): List<String> {
        val pm = context.packageManager
        val selfPkg = context.packageName
        val names = mutableListOf<String>()
        val packages = getInstalledPackagesCompat(pm)
        for (pkg in packages) {
            if (pkg.packageName == selfPkg) continue
            val appInfo = pkg.applicationInfo ?: continue
            val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
            if (isSystem) continue
            val req = pkg.requestedPermissions ?: continue
            if (!req.contains(Manifest.permission.WRITE_CONTACTS)) continue
            if (pm.checkPermission(Manifest.permission.WRITE_CONTACTS, pkg.packageName) == PackageManager.PERMISSION_GRANTED) {
                val label = pm.getApplicationLabel(appInfo).toString().trim()
                if (label.isNotEmpty()) names.add(label)
            }
        }
        return names
    }

    private fun getInstalledPackagesCompat(pm: PackageManager): List<PackageInfo> {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getInstalledPackages(PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong()))
            } else {
                @Suppress("DEPRECATION")
                pm.getInstalledPackages(PackageManager.GET_PERMISSIONS)
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    fun scanInstalledContactsApps(context: Context): JSONArray {
        val pm = context.packageManager
        val selfPkg = context.packageName
        val packages = getInstalledPackagesCompat(pm)
        val list = mutableListOf<Pair<Int, JSONObject>>()

        for (pkg in packages) {
            val pkgName = pkg.packageName ?: continue
            if (pkgName == selfPkg) continue
            val requested = pkg.requestedPermissions ?: continue
            val asksRead = requested.contains(Manifest.permission.READ_CONTACTS)
            val asksWrite = requested.contains(Manifest.permission.WRITE_CONTACTS)
            if (!asksRead && !asksWrite) continue

            val appInfo = pkg.applicationInfo ?: continue
            val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
            val readGranted = asksRead && pm.checkPermission(Manifest.permission.READ_CONTACTS, pkgName) == PackageManager.PERMISSION_GRANTED
            val writeGranted = asksWrite && pm.checkPermission(Manifest.permission.WRITE_CONTACTS, pkgName) == PackageManager.PERMISSION_GRANTED
            val internetDeclared = requested.contains(Manifest.permission.INTERNET)
            val bootDeclared = requested.contains(Manifest.permission.RECEIVE_BOOT_COMPLETED)

            val osContactsGranted = readGranted || writeGranted
            val permsArr = JSONArray().apply {
                if (asksRead) put("READ_CONTACTS")
                if (asksWrite) put("WRITE_CONTACTS")
                if (internetDeclared) put("INTERNET")
                if (bootDeclared) put("BOOT_COMPLETED")
            }

            val riskLevel = when {
                asksWrite && internetDeclared && !isSystem -> "high"
                asksRead && internetDeclared && !isSystem -> "medium"
                else -> "low"
            }

            val appLabel = try {
                pm.getApplicationLabel(appInfo).toString().trim().ifEmpty { pkgName }
            } catch (_: Exception) {
                pkgName
            }

            val note = when {
                !osContactsGranted -> "إذن جهات الاتصال مقيّد ومغلق حالياً في إعدادات النظام."
                asksWrite && internetDeclared -> "يملك صلاحية القراءة والتعديل/الحذف مع اتصال بالإنترنت."
                asksRead && internetDeclared -> "يملك صلاحية قراءة جهات الاتصال والوصول للشبكة."
                else -> "صلاحية محلية دون اتصال بالشبكة."
            }

            val lastUpdatedLabel = try {
                val sdf = SimpleDateFormat("yyyy/MM/dd", Locale.US)
                "تحديث: ${sdf.format(Date(pkg.lastUpdateTime))}"
            } catch (_: Exception) {
                "مثبّت على الجهاز"
            }

            val obj = JSONObject().apply {
                put("packageId", pkgName)
                put("appName", appLabel)
                put("permissions", permsArr)
                put("riskLevel", riskLevel)
                put("lastAccessed", lastUpdatedLabel)
                put("revoked", !osContactsGranted)
                put("isSystemApp", isSystem)
                put("osContactsGranted", osContactsGranted)
                put("note", note)
            }

            val sortPriority = when {
                !isSystem && asksWrite && osContactsGranted -> 0
                !isSystem && osContactsGranted -> 1
                !isSystem -> 2
                else -> 3
            }
            list.add(sortPriority to obj)
        }

        list.sortBy { it.first }
        val result = JSONArray()
        for ((_, item) in list.take(120)) {
            result.put(item)
        }
        return result
    }
}
