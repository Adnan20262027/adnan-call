import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderArchive,
  Grip,
  Lock,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import { ContactsDirectory } from './components/ContactsDirectory';
import {
  INITIAL_APPS_AUDIT,
  INITIAL_CALL_LOGS,
  INITIAL_CONTACTS,
  INITIAL_WATCHDOG_EVENTS,
} from './data/sampleContacts';
import {
  createDefaultAutoBackupSchedule,
  isChannelBackupDue,
  isValidAutoBackupScheduleState,
  markChannelRunCompleted,
  updateChannelSchedule,
} from './modules/backup/autoBackupScheduler';
import {
  createEncryptedLocalBackup,
  exportEncryptedBackupToDevice,
  shareEncryptedBackupByEmail,
} from './modules/backup/backupService';
import {
  ContactInput,
  ContactSortMode,
  createContactRecord,
  normalizeAllContactPhones,
  updateContactRecord,
} from './modules/contacts/contactService';
import {
  cloneContactToSecureVault,
  copyContactsToIsolatedVault,
  createIsolatedSecureContact,
  isContactInSecureVault,
} from './modules/contacts/secureVaultService';
import {
  analyzeDuplicates,
  applyMergeAllSafe,
  applyMergeGroup,
  restoreMergeUndo,
} from './modules/duplicates/duplicateService';
import {
  checkNativePermissions,
  deleteContactFromAndroidDevice,
  fetchNativeWatchdogEvents,
  fetchRealDeviceCallLogs,
  fetchRealDeviceContacts,
  getInstalledContactsAppsNative,
  isAndroidNativeApp,
  loadIsolatedSecureVaultNative,
  NativePermissionStatus,
  openAppPermissionSettingsNative,
  requestNativePermissions,
  saveContactToAndroidDevice,
  saveIsolatedSecureVaultNative,
  startAndroidWatchdog,
  stopAndroidWatchdog,
  subscribeWatchdogRestored,
  syncNativeProtectedVault,
} from './modules/native/androidContactsBridge';
import {
  createWatchdogEvent,
  simulateExternalDeletion,
} from './modules/protection/watchdogService';
import {
  mergeNativeInstalledAppsAudit,
  resolveAppTrustStatus,
  setAppTrustPolicy,
} from './modules/security/permissionAuditService';
import {
  BrowserLocalStorageAdapter,
  clearAllPhantomStorage,
  safeReadJson,
  safeWriteJson,
  STORAGE_KEYS,
} from './modules/storage/localStore';
import { CallLogScreen } from './modules/ui/CallLogScreen';
import { ContactDetailsCard } from './modules/ui/ContactDetailsCard';
import { DialPadScreen } from './modules/ui/DialPadScreen';
import { FavoritesScreen } from './modules/ui/FavoritesScreen';
import { HomeOverview } from './modules/ui/HomeOverview';
import { SecureContactsScreen } from './modules/ui/SecureContactsScreen';
import { SettingsScreen } from './modules/ui/SettingsScreen';
import { SortFilterModal } from './modules/ui/SortFilterModal';
import {
  AppNavigationTarget,
  AppPermissionAudit,
  AppTrustPolicy,
  AutoBackupChannelConfig,
  AutoBackupChannelId,
  AutoBackupScheduleState,
  CallLogDirection,
  CallLogEntry,
  ContactRecord,
  ContactSaveMode,
  DeletedContactEntry,
  DuplicateGroup,
  LocalBackupEntry,
  MergeUndoSnapshot,
  PinLockConfig,
  SecureContactRecord,
  SettingsSubScreen,
  WatchdogEvent,
} from './types/contacts';
import { getPhoneComparisonKey, normalizeText } from './utils/arabicNormalize';
import { exportToVcf, parseVcf, readVcfOrBackupFile } from './utils/vcfCodec';

const storage = new BrowserLocalStorageAdapter();

function mergeDeviceContactsWithVault(
  deviceContacts: ContactRecord[],
  localContacts: ContactRecord[]
): ContactRecord[] {
  const byPhoneKey = new Map<string, ContactRecord>();
  const byNameKey = new Map<string, ContactRecord>();

  for (const lc of localContacts) {
    for (const p of lc.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk && !byPhoneKey.has(pk)) {
        byPhoneKey.set(pk, lc);
      }
    }
    const nk = normalizeText(lc.name);
    if (nk && !byNameKey.has(nk)) {
      byNameKey.set(nk, lc);
    }
  }

  const matchedLocalIds = new Set<string>();
  const merged: ContactRecord[] = [];

  for (const dc of deviceContacts) {
    let matched: ContactRecord | undefined;
    for (const p of dc.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk && byPhoneKey.has(pk)) {
        matched = byPhoneKey.get(pk);
        break;
      }
    }
    if (!matched) {
      const nk = normalizeText(dc.name);
      if (nk && byNameKey.has(nk)) {
        matched = byNameKey.get(nk);
      }
    }

    if (matched) {
      matchedLocalIds.add(matched.id);
      const seenPhoneKeys = new Set<string>();
      const combinedPhones: string[] = [];
      for (const p of [...dc.phones, ...matched.phones]) {
        const pk = getPhoneComparisonKey(p) || p;
        if (pk && !seenPhoneKeys.has(pk)) {
          seenPhoneKeys.add(pk);
          combinedPhones.push(p);
        }
      }
      merged.push({
        ...dc,
        id: matched.id,
        phones: combinedPhones,
        email: matched.email || dc.email,
        company: matched.company || dc.company,
        category: matched.category || dc.category || 'عام',
        notes: matched.notes || dc.notes,
        favorite: Boolean(matched.favorite || dc.favorite),
        photoUrl: matched.photoUrl || dc.photoUrl,
        inVault: matched.inVault,
        protectedFromDelete: matched.protectedFromDelete,
        createdAt: matched.createdAt ?? dc.createdAt,
        updatedAt: dc.updatedAt || matched.updatedAt,
      });
    } else {
      merged.push({
        ...dc,
        inVault: true,
        protectedFromDelete: true,
      });
    }
  }

  // Keep vault-protected local records even if deleted externally from system
  for (const lc of localContacts) {
    if (!matchedLocalIds.has(lc.id) && (lc.inVault || lc.protectedFromDelete)) {
      merged.push(lc);
    }
  }

  return merged;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppNavigationTarget>('home');
  const [settingsSubScreen, setSettingsSubScreen] =
    useState<SettingsSubScreen>('menu');
  const [contacts, setContacts] = useState<ContactRecord[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.contacts, [], Array.isArray)
  );
  const [secureContacts, setSecureContacts] = useState<SecureContactRecord[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.secureContacts, [], Array.isArray)
  );
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.callLogs, [], Array.isArray)
  );
  const [deletedBin, setDeletedBin] = useState<DeletedContactEntry[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.deletedBin, [], Array.isArray)
  );
  const [events, setEvents] = useState<WatchdogEvent[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.events, [], Array.isArray)
  );
  const [apps, setApps] = useState<AppPermissionAudit[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.apps, INITIAL_APPS_AUDIT, Array.isArray)
  );
  const [autoRestore, setAutoRestore] = useState<boolean>(() =>
    safeReadJson(storage, STORAGE_KEYS.autoRestore, true)
  );
  const [autoBackup, setAutoBackup] = useState<boolean>(() =>
    safeReadJson(storage, STORAGE_KEYS.autoBackup, false)
  );
  const [autoBackupSchedule, setAutoBackupSchedule] =
    useState<AutoBackupScheduleState>(() =>
      safeReadJson(
        storage,
        STORAGE_KEYS.autoBackupSchedule,
        createDefaultAutoBackupSchedule(),
        isValidAutoBackupScheduleState
      )
    );
  const [backups, setBackups] = useState<LocalBackupEntry[]>(() =>
    safeReadJson(storage, STORAGE_KEYS.backups, [], Array.isArray)
  );
  const [lastUndoSnapshot, setLastUndoSnapshot] = useState<MergeUndoSnapshot | null>(() =>
    safeReadJson(storage, STORAGE_KEYS.mergeUndo, null)
  );
  const [pinLock, setPinLock] = useState<PinLockConfig | null>(() =>
    safeReadJson(storage, STORAGE_KEYS.pinLock, null)
  );
  const [vaultUnlocked, setVaultUnlocked] = useState<boolean>(() => {
    const cfg = safeReadJson<PinLockConfig | null>(storage, STORAGE_KEYS.pinLock, null);
    return !cfg?.enabled;
  });
  const [vaultSnapshot, setVaultSnapshot] = useState<{
    savedAt: string;
    contacts: ContactRecord[];
  } | null>(() => safeReadJson(storage, STORAGE_KEYS.vaultSnapshot, null));

  const isNativeAndroid = useMemo(() => isAndroidNativeApp(), []);
  const [nativePermissions, setNativePermissions] =
    useState<NativePermissionStatus | null>(null);
  const [syncingNative, setSyncingNative] = useState(false);
  const [scanningApps, setScanningApps] = useState(false);

  const [sortMode, setSortMode] = useState<ContactSortMode>('alpha_asc');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [withPhotoOnly, setWithPhotoOnly] = useState(false);
  const [sortModalOpen, setSortModalOpen] = useState(false);

  const [pendingEditId, setPendingEditId] = useState<string | null>(null);
  const [pendingOpenAdd, setPendingOpenAdd] = useState(false);
  const [pendingPrefillPhone, setPendingPrefillPhone] = useState<string | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [detailsReturnTab, setDetailsReturnTab] =
    useState<AppNavigationTarget>('home');
  const [returnToDetailsId, setReturnToDetailsId] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'info' | 'warning';
    text: string;
  } | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return (
        window.localStorage.getItem('adnan_call_theme_v1') === 'dark' ||
        window.localStorage.getItem('phantom_contacts_theme_v1') === 'dark'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem(
        'adnan_call_theme_v1',
        darkMode ? 'dark' : 'light'
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [darkMode]);

  const vcfInputRef = useRef<HTMLInputElement | null>(null);
  const secureVcfInputRef = useRef<HTMLInputElement | null>(null);
  const contactsRef = useRef(contacts);
  contactsRef.current = contacts;
  const secureContactsRef = useRef(secureContacts);
  secureContactsRef.current = secureContacts;
  const autoRestoreRef = useRef(autoRestore);
  autoRestoreRef.current = autoRestore;
  const nativeSecureHydratedRef = useRef(false);
  const lastSavedVaultOnlyRef = useRef(false);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.contacts, contacts);
  }, [contacts]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.secureContacts, secureContacts);
  }, [secureContacts]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.callLogs, callLogs);
  }, [callLogs]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.deletedBin, deletedBin);
  }, [deletedBin]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.events, events);
  }, [events]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.apps, apps);
  }, [apps]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.autoRestore, autoRestore);
  }, [autoRestore]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.autoBackup, autoBackup);
  }, [autoBackup]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.autoBackupSchedule, autoBackupSchedule);
  }, [autoBackupSchedule]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.backups, backups);
  }, [backups]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.mergeUndo, lastUndoSnapshot);
  }, [lastUndoSnapshot]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.pinLock, pinLock);
  }, [pinLock]);

  useEffect(() => {
    safeWriteJson(storage, STORAGE_KEYS.vaultSnapshot, vaultSnapshot);
  }, [vaultSnapshot]);

  useEffect(() => {
    if (!autoBackup || contacts.length === 0) return;
    const timer = window.setTimeout(async () => {
      try {
        const entry = await createEncryptedLocalBackup({
          contacts,
          passphrase: 'auto_local_vault_key',
          trigger: 'auto',
          label: `نسخة تلقائية (${contacts.length} جهة)`,
        });
        setBackups((prev) => [entry, ...prev.slice(0, 9)]);
      } catch {
        // Ignore auto backup background error
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [contacts, autoBackup]);

  const autoBackupScheduleRef = useRef(autoBackupSchedule);
  autoBackupScheduleRef.current = autoBackupSchedule;

  useEffect(() => {
    let running = false;
    const checkDueBackups = async () => {
      if (running) return;
      const currentSchedule = autoBackupScheduleRef.current;
      const currentContacts = contactsRef.current;
      if (currentContacts.length === 0) return;

      running = true;
      try {
        const nowMs = Date.now();
        if (isChannelBackupDue(currentSchedule.localStorageDevice, nowMs)) {
          const entry = await createEncryptedLocalBackup({
            contacts: currentContacts,
            passphrase: 'auto_local_vault_key',
            trigger: 'auto',
            label: `نسخة تلقائية مجدولة للهاتف (${currentContacts.length} جهة)`,
          });
          setBackups((prev) => [entry, ...prev.slice(0, 19)]);
          const completedAt = new Date().toISOString();
          setAutoBackupSchedule((prev) =>
            markChannelRunCompleted(prev, 'localStorageDevice', completedAt)
          );
          setStatusBanner({
            tone: 'info',
            text: 'تم إنشاء النسخة الاحتياطية التلقائية المجدولة للهاتف بنجاح.',
          });
        } else if (isChannelBackupDue(currentSchedule.email, nowMs)) {
          setStatusBanner({
            tone: 'info',
            text: 'حان موعد النسخة الاحتياطية المجدولة للبريد الإلكتروني. افتح الإعدادات ← نسخة احتياطية تلقائية لتأكيد الإرسال.',
          });
        }
      } catch {
        // Ignore scheduled local backup errors cleanly
      } finally {
        running = false;
      }
    };

    void checkDueBackups();
    const intervalId = window.setInterval(() => {
      void checkDueBackups();
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  const syncWithAndroidDevice = async (requestIfMissing: boolean) => {
    if (!isNativeAndroid || syncingNative) return;
    setSyncingNative(true);
    try {
      let perms = await checkNativePermissions();
      if (requestIfMissing && (!perms.contacts || !perms.callLog)) {
        perms = await requestNativePermissions();
      }
      setNativePermissions(perms);

      if (!perms.contacts) {
        if (requestIfMissing) {
          setStatusBanner({
            tone: 'warning',
            text: 'يرجى منح صلاحية جهات الاتصال لتفعيل المزامنة والحماية في الهاتف.',
          });
        }
        return;
      }

      const [deviceContacts, deviceCallLogs] = await Promise.all([
        fetchRealDeviceContacts(),
        perms.callLog ? fetchRealDeviceCallLogs() : Promise.resolve([]),
      ]);

      const merged = mergeDeviceContactsWithVault(
        deviceContacts,
        contactsRef.current
      );
      setContacts(merged);

      if (deviceCallLogs.length > 0) {
        setCallLogs((prev) => {
          const seen = new Set(
            deviceCallLogs.map(
              (l) => `${l.timestamp}_${getPhoneComparisonKey(l.phoneNumber) || l.phoneNumber}`
            )
          );
          const localOnly = prev.filter(
            (l) =>
              !seen.has(
                `${l.timestamp}_${getPhoneComparisonKey(l.phoneNumber) || l.phoneNumber}`
              )
          );
          return [...deviceCallLogs, ...localOnly]
            .sort(
              (a, b) =>
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            )
            .slice(0, 200);
        });
      }

      await syncNativeProtectedVault(merged, autoRestoreRef.current);
      if (autoRestoreRef.current) {
        await startAndroidWatchdog(true);
      }

      if (requestIfMissing) {
        setStatusBanner({
          tone: 'info',
          text: `تمت مزامنة ${merged.length} جهة اتصال حقيقية وتأمينها داخل خزنة Adnan Call.`,
        });
      }
    } catch {
      if (requestIfMissing) {
        setStatusBanner({
          tone: 'warning',
          text: 'تعذر إتمام المزامنة مع نظام أندرويد. تأكد من منح الصلاحيات المطلوبة.',
        });
      }
    } finally {
      setSyncingNative(false);
    }
  };

  const scanNativeContactsApps = async (showNotice = false) => {
    if (!isNativeAndroid || scanningApps) return;
    setScanningApps(true);
    try {
      const [scanned, nativeEvents] = await Promise.all([
        getInstalledContactsAppsNative(),
        fetchNativeWatchdogEvents(),
      ]);
      if (scanned.length > 0) {
        setApps((prev) => mergeNativeInstalledAppsAudit(prev, scanned));
        if (showNotice) {
          setStatusBanner({
            tone: 'info',
            text: `تم فحص ${scanned.length} تطبيق مثبّت يطلب صلاحية الوصول إلى جهات الاتصال.`,
          });
        }
      }
      if (nativeEvents.length > 0) {
        setEvents((prev) => {
          const seen = new Set(prev.map((e) => e.id));
          const merged = [...nativeEvents.filter((e) => !seen.has(e.id)), ...prev];
          return merged
            .sort(
              (a, b) =>
                new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            )
            .slice(0, 60);
        });
      }
    } finally {
      setScanningApps(false);
    }
  };

  useEffect(() => {
    if (!isNativeAndroid) return;
    void syncWithAndroidDevice(false);
    void scanNativeContactsApps(false);
    const subPromise = subscribeWatchdogRestored((payload) => {
      const namesLabel =
        payload.names.length > 0 ? payload.names.join('، ') : 'جهات اتصال محمية';
      const ev = createWatchdogEvent(
        'warning',
        `حماية الخلفية: استعادة ${payload.restoredCount} جهة اتصال`,
        `تمت إعادة ${namesLabel} تلقائياً إلى نظام الهاتف بعد رصد حذف خارجي.`,
        payload.restoredCount
      );
      setEvents((prev) => [ev, ...prev].slice(0, 60));
      setStatusBanner({
        tone: 'info',
        text: `رصدت حماية الخلفية حذفاً خارجياً وتمت استعادة ${payload.restoredCount} جهة اتصال تلقائياً.`,
      });
    });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void scanNativeContactsApps(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void subPromise?.then((handle) => handle.remove());
    };
  }, [isNativeAndroid]);

  useEffect(() => {
    if (!isNativeAndroid) return;
    let cancelled = false;
    void loadIsolatedSecureVaultNative()
      .then((nativeVault) => {
        if (cancelled) return;
        if (nativeVault.length > 0) {
          setSecureContacts((prev) => {
            const seenIds = new Set(prev.map((item) => item.id));
            const merged = [...prev];
            for (const entry of nativeVault) {
              if (!seenIds.has(entry.id)) {
                merged.push(entry);
              }
            }
            return merged;
          });
        }
      })
      .finally(() => {
        nativeSecureHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [isNativeAndroid]);

  useEffect(() => {
    if (!isNativeAndroid) return;
    const timer = window.setTimeout(() => {
      void syncNativeProtectedVault(contacts, autoRestore);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isNativeAndroid, contacts, autoRestore]);

  useEffect(() => {
    if (!isNativeAndroid || !nativeSecureHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void saveIsolatedSecureVaultNative(secureContacts);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [isNativeAndroid, secureContacts]);

  const duplicateGroups = useMemo(() => analyzeDuplicates(contacts), [contacts]);
  const protectedCount = useMemo(
    () => contacts.filter((c) => c.protectedFromDelete).length,
    [contacts]
  );
  const highRiskAppsCount = useMemo(
    () =>
      apps.filter(
        (a) =>
          resolveAppTrustStatus(a) === 'unreviewed' &&
          (a.riskLevel === 'high' || a.permissions.includes('WRITE_CONTACTS'))
      ).length,
    [apps]
  );
  const lastBackupDate = backups[0]?.createdAt ?? vaultSnapshot?.savedAt ?? null;

  const logEvent = (
    severity: WatchdogEvent['severity'],
    title: string,
    details: string,
    affectedCount: number
  ) => {
    const ev = createWatchdogEvent(severity, title, details, affectedCount);
    setEvents((prev) => [ev, ...prev].slice(0, 60));
  };

  const selectedContact = useMemo(
    () =>
      selectedContactId
        ? contacts.find((c) => c.id === selectedContactId) ?? null
        : null,
    [contacts, selectedContactId]
  );

  const selectedContactInSecureVault = useMemo(
    () =>
      selectedContact
        ? isContactInSecureVault(selectedContact, secureContacts)
        : false,
    [selectedContact, secureContacts]
  );

  const handleAddContact = (input: ContactInput): ContactRecord => {
    const record = createContactRecord(input);
    setContacts((prev) => [record, ...prev]);
    if (isNativeAndroid) {
      void saveContactToAndroidDevice(record);
    }
    logEvent(
      'info',
      `إضافة جهة اتصال: ${record.name}`,
      record.protectedFromDelete
        ? 'تم الحفظ في الخزنة وتفعيل الحماية ضد الحذف.'
        : 'تمت الإضافة إلى القائمة المحلية.',
      1
    );
    setStatusBanner({ tone: 'info', text: `تم حفظ "${record.name}" بنجاح.` });
    return record;
  };

  const handleAddContactWithMode = (
    input: ContactInput,
    saveMode: ContactSaveMode
  ): ContactRecord | undefined => {
    if (saveMode === 'phone_only') {
      lastSavedVaultOnlyRef.current = false;
      return handleAddContact({
        ...input,
        inVault: false,
        protectedFromDelete: false,
      });
    }

    if (saveMode === 'vault_only') {
      lastSavedVaultOnlyRef.current = true;
      const isolated = createIsolatedSecureContact(input, 'vault_only');
      setSecureContacts((prev) => [isolated, ...prev]);
      logEvent(
        'info',
        `حفظ معزول في الخزنة الآمنة: ${isolated.name}`,
        'تم حفظ نسخة مستقلة داخل قسم جهات الاتصال الآمنة دون كتابتها في دفتر الهاتف.',
        1
      );
      setStatusBanner({
        tone: 'info',
        text: `تم حفظ "${isolated.name}" داخل جهات الاتصال الآمنة (نسخة معزولة عن الهاتف والإنترنت).`,
      });
      return undefined;
    }

    // Dual-Save ('both'): create independent entries in phonebook AND isolated Secure Vault
    lastSavedVaultOnlyRef.current = false;
    const phoneRecord = createContactRecord({
      ...input,
      inVault: true,
      protectedFromDelete: true,
    });
    const isolatedCopy = createIsolatedSecureContact(input, 'dual_save');
    setContacts((prev) => [phoneRecord, ...prev]);
    setSecureContacts((prev) => [isolatedCopy, ...prev]);
    if (isNativeAndroid) {
      void saveContactToAndroidDevice(phoneRecord);
    }
    logEvent(
      'info',
      `حفظ مزدوج لـ "${phoneRecord.name}"`,
      'حُفظت نسخة في دفتر الهاتف ونسخة مستقلة ومعزولة في جهات الاتصال الآمنة.',
      1
    );
    setStatusBanner({
      tone: 'info',
      text: `تم الحفظ المزدوج لـ "${phoneRecord.name}" في الهاتف وفي الخزنة الآمنة المعزولة.`,
    });
    return phoneRecord;
  };

  const handleAddSecureOnly = (input: ContactInput) => {
    const isolated = createIsolatedSecureContact(input, 'vault_only');
    setSecureContacts((prev) => [isolated, ...prev]);
    setStatusBanner({
      tone: 'info',
      text: `تمت إضافة "${isolated.name}" إلى جهات الاتصال الآمنة المعزولة.`,
    });
  };

  const handleUpdateSecureContact = (id: string, patch: Partial<ContactInput>) => {
    setSecureContacts((prev) =>
      prev.map((sc) => {
        if (sc.id !== id) return sc;
        return {
          ...sc,
          name: patch.name !== undefined ? patch.name.trim() || 'بدون اسم' : sc.name,
          phones: patch.phones !== undefined ? patch.phones : sc.phones,
          email: patch.email !== undefined ? patch.email : sc.email,
          company: patch.company !== undefined ? patch.company : sc.company,
          category: patch.category !== undefined ? patch.category : sc.category,
          notes: patch.notes !== undefined ? patch.notes : sc.notes,
          favorite: patch.favorite !== undefined ? patch.favorite : sc.favorite,
          photoUrl: patch.photoUrl !== undefined ? patch.photoUrl : sc.photoUrl,
          updatedAt: new Date().toISOString(),
        };
      })
    );
    setStatusBanner({
      tone: 'info',
      text: 'تم تحديث النسخة المعزولة داخل جهات الاتصال الآمنة.',
    });
  };

  const handleDeleteSecureContact = (id: string) => {
    const target = secureContacts.find((sc) => sc.id === id);
    if (!target) return;
    setSecureContacts((prev) => prev.filter((sc) => sc.id !== id));
    setStatusBanner({
      tone: 'info',
      text: `تمت إزالة "${target.name}" من جهات الاتصال الآمنة بموافقتك الصريحة.`,
    });
  };

  const handleCopySingleToSecureVault = (contact: ContactRecord) => {
    const existingKeys = new Set(
      contact.phones.map((p) => getPhoneComparisonKey(p)).filter(Boolean)
    );
    const existingMatch = secureContacts.find((sc) => {
      if (existingKeys.size > 0) {
        return sc.phones.some((p) => existingKeys.has(getPhoneComparisonKey(p)));
      }
      return normalizeText(sc.name) === normalizeText(contact.name);
    });

    if (existingMatch) {
      setSecureContacts((prev) =>
        prev.map((sc) =>
          sc.id === existingMatch.id
            ? {
                ...sc,
                name: contact.name,
                phones: [...contact.phones],
                email: contact.email,
                company: contact.company,
                category: contact.category,
                notes: contact.notes,
                favorite: Boolean(contact.favorite),
                photoUrl: contact.photoUrl ?? sc.photoUrl,
                updatedAt: new Date().toISOString(),
              }
            : sc
        )
      );
      setStatusBanner({
        tone: 'info',
        text: `تم تحديث نسخة "${contact.name}" داخل جهات الاتصال الآمنة بموافقتك.`,
      });
      return;
    }

    const cloned = cloneContactToSecureVault(contact, 'copied_from_phone');
    setSecureContacts((prev) => [cloned, ...prev]);
    setStatusBanner({
      tone: 'info',
      text: `تم نسخ "${contact.name}" إلى جهات الاتصال الآمنة (نسخة معزولة).`,
    });
  };

  const handleCopySelectedToSecureVault = (selectedIds: Set<string>) => {
    const res = copyContactsToIsolatedVault({
      phoneContacts: contacts,
      existingSecure: secureContacts,
      selectedIds,
      origin: 'copied_from_phone',
    });
    if (res.addedCount === 0) {
      setStatusBanner({
        tone: 'info',
        text: 'جميع جهات الاتصال المحددة محفوظة مسبقاً في الخزنة الآمنة.',
      });
      return;
    }
    setSecureContacts(res.nextSecure);
    setStatusBanner({
      tone: 'info',
      text: `تم نسخ ${res.addedCount} جهة اتصال إلى الخزنة الآمنة المعزولة.`,
    });
  };

  const handleCopyAllToSecureVault = () => {
    const res = copyContactsToIsolatedVault({
      phoneContacts: contacts,
      existingSecure: secureContacts,
      origin: 'copied_from_phone',
    });
    if (res.addedCount === 0) {
      setStatusBanner({
        tone: 'info',
        text: 'كافة جهات الاتصال في دفتر الهاتف موجودة بالفعل في جهات الاتصال الآمنة.',
      });
      return;
    }
    setSecureContacts(res.nextSecure);
    logEvent(
      'info',
      `نسخ احتياطي للخزنة المعزولة (${res.addedCount})`,
      'تم أخذ نسخة مستقلة ومعزولة عن المزامنة والإنترنت.',
      res.addedCount
    );
    setStatusBanner({
      tone: 'info',
      text: `تم نسخ ${res.addedCount} جهة اتصال جديدة إلى جهات الاتصال الآمنة.`,
    });
  };

  const handleRestoreFromSecureVault = (sc: SecureContactRecord) => {
    const restoredRecord = createContactRecord({
      name: sc.name,
      phones: [...sc.phones],
      email: sc.email,
      company: sc.company,
      category: sc.category,
      notes: sc.notes,
      favorite: Boolean(sc.favorite),
      photoUrl: sc.photoUrl,
      inVault: true,
      protectedFromDelete: true,
      source: 'vault',
    });
    setContacts((prev) => [restoredRecord, ...prev]);
    if (isNativeAndroid) {
      void saveContactToAndroidDevice(restoredRecord);
    }
    logEvent(
      'info',
      `استعادة من الخزنة الآمنة: ${sc.name}`,
      'أُعيدت جهة الاتصال إلى دفتر الهاتف مع بقاء النسخة الأصلية داخل الخزنة المعزولة.',
      1
    );
    setStatusBanner({
      tone: 'info',
      text: `تمت استعادة "${sc.name}" إلى دفتر الهاتف (ونسختها الآمنة باقية داخل الخزنة).`,
    });
  };

  const handleRestoreAllMissingFromSecureVault = (
    missing: SecureContactRecord[]
  ) => {
    if (missing.length === 0) return;
    const restoredList = missing.map((sc) =>
      createContactRecord({
        name: sc.name,
        phones: [...sc.phones],
        email: sc.email,
        company: sc.company,
        category: sc.category,
        notes: sc.notes,
        favorite: Boolean(sc.favorite),
        photoUrl: sc.photoUrl,
        inVault: true,
        protectedFromDelete: true,
        source: 'vault',
      })
    );
    setContacts((prev) => [...restoredList, ...prev]);
    if (isNativeAndroid) {
      for (const rec of restoredList) {
        void saveContactToAndroidDevice(rec);
      }
    }
    logEvent(
      'info',
      `إنقاذ جماعي من الخزنة الآمنة (${restoredList.length})`,
      'تمت استعادة الأسماء المفقودة إلى دفتر الهاتف دون مساس بالنسخ المعزولة.',
      restoredList.length
    );
    setStatusBanner({
      tone: 'info',
      text: `تمت استعادة ${restoredList.length} جهة اتصال مفقودة إلى دفتر الهاتف بنجاح.`,
    });
  };

  const handleRestoreSelectedFromSecureVault = (
    selected: SecureContactRecord[]
  ) => {
    if (selected.length === 0) return;
    handleRestoreAllMissingFromSecureVault(selected);
  };

  const handleDeleteMultipleSecureContacts = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setSecureContacts((prev) => prev.filter((sc) => !idSet.has(sc.id)));
    logEvent(
      'info',
      `حذف ${ids.length} جهة اتصال من الخزنة الآمنة`,
      'تم الحذف بموافقة المستخدم الصريحة من وضع التحديد المتعدد.',
      ids.length
    );
    setStatusBanner({
      tone: 'info',
      text: `تم حذف ${ids.length} جهة اتصال من خزنة «جهات الاتصال الآمنة».`,
    });
  };

  const handleUpdateContact = (id: string, patch: Partial<ContactInput>) => {
    const existing = contacts.find((c) => c.id === id);
    const updated = existing ? updateContactRecord(existing, patch) : null;
    setContacts((prev) =>
      prev.map((c) => (c.id === id ? updateContactRecord(c, patch) : c))
    );
    if (isNativeAndroid && updated) {
      void saveContactToAndroidDevice(updated);
    }
    logEvent('info', 'تعديل بيانات جهة اتصال', 'تم تحديث البيانات وحفظها محلياً.', 1);
    setStatusBanner({ tone: 'info', text: 'تم تحديث بيانات جهة الاتصال وحفظها.' });
  };

  const handleToggleFavorite = (id: string) => {
    setContacts((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, favorite: !c.favorite, updatedAt: new Date().toISOString() }
          : c
      )
    );
  };

  const handleToggleProtection = (id: string) => {
    const target = contacts.find((c) => c.id === id);
    if (!target) return;
    const nextProtected = !target.protectedFromDelete;
    setContacts((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
              ...c,
              protectedFromDelete: nextProtected,
              inVault: nextProtected ? true : c.inVault,
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
    setStatusBanner({
      tone: 'info',
      text: nextProtected
        ? `تم تأمين "${target.name}" داخل الخزنة ضد الحذف.`
        : `تم فك الحماية عن "${target.name}".`,
    });
  };

  const handleAddPhoneToContact = (id: string, phoneNumber: string) => {
    const target = contacts.find((c) => c.id === id);
    if (!target) return;
    handleUpdateContact(id, {
      phones: [...target.phones, phoneNumber],
    });
    setStatusBanner({
      tone: 'info',
      text: `تم إرفاق الرقم ${phoneNumber} إلى بطاقة "${target.name}".`,
    });
  };

  const handleUpdateContactNotes = (id: string, notes: string) => {
    handleUpdateContact(id, { notes });
  };

  const handleDeleteContact = (id: string, force = false) => {
    const target = contacts.find((c) => c.id === id);
    if (!target) return;

    if (target.protectedFromDelete && autoRestore && !force) {
      logEvent(
        'warning',
        `منع حذف بطاقة محمية: ${target.name}`,
        'اعترضت الحماية المحاكاة محاولة الحذف لأن الاستعادة التلقائية مفعّلة.',
        1
      );
      setStatusBanner({
        tone: 'warning',
        text: `البطاقة "${target.name}" محمية والاستعادة التلقائية مفعّلة. أزل قفل الحماية أولاً.`,
      });
      return;
    }

    const nextContacts = contacts.filter((c) => c.id !== id);
    setContacts(nextContacts);
    if (isNativeAndroid) {
      void (async () => {
        await syncNativeProtectedVault(nextContacts, autoRestoreRef.current);
        await deleteContactFromAndroidDevice(target);
      })();
    }
    setDeletedBin((prev) => [
      {
        contact: target,
        deletedAt: new Date().toISOString(),
        detectedSource: 'حذف يدوي بموافقة المستخدم',
        reason: 'نقل إلى سلة الحماية',
        restored: false,
      },
      ...prev.filter((d) => d.contact.id !== id),
    ]);
    if (selectedContactId === id) {
      setSelectedContactId(null);
      setActiveTab(detailsReturnTab);
    }
    logEvent('info', `نقل "${target.name}" إلى سلة الحماية`, 'يمكن استعادتها في أي وقت.', 1);
    setStatusBanner({
      tone: 'info',
      text: `تم نقل "${target.name}" إلى سلة الحماية داخل الخزنة.`,
    });
  };

  const handleDeleteMultipleContacts = (ids: string[]) => {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const targets = contacts.filter((c) => idSet.has(c.id));
    if (targets.length === 0) return;

    const nextContacts = contacts.filter((c) => !idSet.has(c.id));
    setContacts(nextContacts);

    if (isNativeAndroid) {
      void (async () => {
        // Update native vault FIRST so background Watchdog never re-adds user-deleted contacts
        await syncNativeProtectedVault(nextContacts, autoRestoreRef.current);
        for (const t of targets) {
          await deleteContactFromAndroidDevice(t);
        }
      })();
    }

    const now = new Date().toISOString();
    setDeletedBin((prev) => [
      ...targets.map((target) => ({
        contact: target,
        deletedAt: now,
        detectedSource: 'حذف جماعي بموافقة المستخدم',
        reason: 'نقل إلى سلة الحماية',
        restored: false,
      })),
      ...prev.filter((d) => !idSet.has(d.contact.id)),
    ]);

    if (selectedContactId && idSet.has(selectedContactId)) {
      setSelectedContactId(null);
      setActiveTab(detailsReturnTab);
    }

    logEvent(
      'info',
      `حذف محدد لـ ${targets.length} جهة اتصال`,
      'تم نقلها لسلة الحماية دون مساس بنسخ «جهات الاتصال الآمنة».',
      targets.length
    );
    setStatusBanner({
      tone: 'info',
      text: `تم حذف ${targets.length} جهة اتصال ونقلها لسلة الحماية (النسخ في «الآمنة» بقيت سليمة).`,
    });
  };

  const handleMergeGroup = (group: DuplicateGroup) => {
    const { nextContacts, undoSnapshot } = applyMergeGroup(contacts, group);
    setContacts(nextContacts);
    setLastUndoSnapshot(undoSnapshot);
    logEvent(
      'info',
      undoSnapshot.label,
      'تم الدمج الآمن مع الاحتفاظ بكافة الأرقام والبيانات وإمكانية التراجع.',
      group.contacts.length
    );
    setStatusBanner({
      tone: 'info',
      text: `تم دمج ${group.contacts.length} بطاقات بنجاح. يمكنك التراجع عن الدمج إذا أردت.`,
    });
  };

  const handleMergeAllSafe = (groups: DuplicateGroup[]) => {
    const { nextContacts, undoSnapshot, mergedCount } = applyMergeAllSafe(
      contacts,
      groups
    );
    if (mergedCount === 0) return;
    setContacts(nextContacts);
    setLastUndoSnapshot(undoSnapshot);
    logEvent(
      'info',
      undoSnapshot.label,
      'تم دمج كافة المجموعات المكررة مع الاحتفاظ بجميع الأرقام والبيانات.',
      mergedCount
    );
    setStatusBanner({
      tone: 'info',
      text: `تم دمج ${mergedCount} مجموعات مكررة مع حفظ نقطة تراجع.`,
    });
  };

  const handleUndoLastMerge = () => {
    if (!lastUndoSnapshot) return;
    const restored = restoreMergeUndo(lastUndoSnapshot);
    setContacts(restored);
    logEvent(
      'warning',
      `التراجع عن: ${lastUndoSnapshot.label}`,
      'تمت استعادة البطاقات كما كانت قبل عملية الدمج.',
      restored.length
    );
    setLastUndoSnapshot(null);
    setStatusBanner({
      tone: 'info',
      text: 'تم التراجع عن آخر عملية دمج واستعادة البطاقات الأصلية.',
    });
  };

  const handleRemoveBrokenEntry = (contactId: string) => {
    const target = contacts.find((c) => c.id === contactId);
    if (!target) return;
    setContacts((prev) => prev.filter((c) => c.id !== contactId));
    setDeletedBin((prev) => [
      {
        contact: target,
        deletedAt: new Date().toISOString(),
        detectedSource: 'تنظيف البطاقات الفارغة بموافقة المستخدم',
        reason: 'بطاقة بدون رقم هاتف صالح',
        restored: false,
      },
      ...prev.filter((d) => d.contact.id !== contactId),
    ]);
    logEvent('info', `نقل بطاقة فارغة/ناقصة: ${target.name}`, 'نُقلت لسلة الحماية.', 1);
    setStatusBanner({
      tone: 'info',
      text: `تم نقل البطاقة "${target.name}" إلى سلة الحماية.`,
    });
  };

  const handleNormalizeAllPhones = () => {
    const res = normalizeAllContactPhones(contacts);
    setContacts(res.contacts);
    logEvent(
      'info',
      'توحيد تنسيق أرقام الهواتف',
      `تم توحيد تنسيق أرقام ${res.changedCount} جهة اتصال.`,
      res.changedCount
    );
    setStatusBanner({
      tone: 'info',
      text:
        res.changedCount > 0
          ? `تم توحيد تنسيق أرقام ${res.changedCount} جهة اتصال.`
          : 'جميع أرقام الهواتف منسقة وموحدة مسبقاً.',
    });
  };

  const handleSimulateExternalDelete = (count: number) => {
    const res = simulateExternalDeletion({ contacts, apps, autoRestore, count });
    setContacts(res.nextContacts);
    if (res.newDeletedEntries.length > 0) {
      const ids = new Set(res.newDeletedEntries.map((d) => d.contact.id));
      setDeletedBin((prev) => [
        ...res.newDeletedEntries,
        ...prev.filter((d) => !ids.has(d.contact.id)),
      ]);
    }
    setEvents((prev) => [res.event, ...prev].slice(0, 60));
    setStatusBanner({ tone: res.bannerTone, text: res.bannerText });
  };

  const handleRestoreDeleted = (contactId: string) => {
    const entry = deletedBin.find((d) => d.contact.id === contactId && !d.restored);
    if (!entry) return;
    const restoredContact: ContactRecord = {
      ...entry.contact,
      inVault: true,
      protectedFromDelete: true,
      updatedAt: new Date().toISOString(),
    };
    setContacts((prev) =>
      prev.some((c) => c.id === restoredContact.id)
        ? prev
        : [restoredContact, ...prev]
    );
    setDeletedBin((prev) =>
      prev.map((d) => (d.contact.id === contactId ? { ...d, restored: true } : d))
    );
    logEvent('info', `استعادة "${restoredContact.name}"`, 'تمت الاستعادة إلى الخزنة.', 1);
    setStatusBanner({
      tone: 'info',
      text: `تمت استعادة "${restoredContact.name}" وتأمينها في الخزنة.`,
    });
  };

  const handleRestoreAllDeleted = () => {
    const pending = deletedBin.filter((d) => !d.restored);
    if (pending.length === 0) return;
    setContacts((prev) => {
      const existingIds = new Set(prev.map((c) => c.id));
      const toAdd = pending
        .map((d) => ({
          ...d.contact,
          inVault: true,
          protectedFromDelete: true,
          updatedAt: new Date().toISOString(),
        }))
        .filter((c) => !existingIds.has(c.id));
      return [...toAdd, ...prev];
    });
    setDeletedBin((prev) => prev.map((d) => ({ ...d, restored: true })));
    logEvent(
      'info',
      `استعادة جماعية لـ ${pending.length} جهات اتصال`,
      'تمت استعادة جميع البطاقات المحتجزة.',
      pending.length
    );
    setStatusBanner({
      tone: 'info',
      text: `تمت استعادة ${pending.length} جهات اتصال إلى الخزنة.`,
    });
  };

  const handleCreateBackup = async (passphrase: string) => {
    const entry = await createEncryptedLocalBackup({
      contacts,
      passphrase,
      trigger: 'manual',
    });
    setBackups((prev) => [entry, ...prev].slice(0, 20));
    logEvent(
      'info',
      'إنشاء نسخة احتياطية مشفرة',
      `تم حفظ نسخة محلية مشفرة تضم ${entry.contactCount} جهة اتصال.`,
      entry.contactCount
    );
    return entry;
  };

  const handleUpdateAutoBackupScheduleChannel = (
    channelId: AutoBackupChannelId,
    patch: Partial<AutoBackupChannelConfig>
  ) => {
    setAutoBackupSchedule((prev) => updateChannelSchedule(prev, channelId, patch));
  };

  const handleRunScheduledBackupChannel = async (
    channelId: AutoBackupChannelId,
    recipientOverride?: string
  ) => {
    if (channelId === 'googleDrive') {
      throw new Error(
        'ربط Google Drive لم يكتمل بعد على مشروع السحابة المحدد.'
      );
    }

    const entry = await createEncryptedLocalBackup({
      contacts,
      passphrase: 'auto_local_vault_key',
      trigger: 'auto',
      label:
        channelId === 'localStorageDevice'
          ? `نسخة مجدولة للتخزين الداخلي (${contacts.length} جهة)`
          : `نسخة مجدولة للبريد الإلكتروني (${contacts.length} جهة)`,
    });
    setBackups((prev) => [entry, ...prev.slice(0, 19)]);

    if (channelId === 'localStorageDevice') {
      await exportEncryptedBackupToDevice(entry);
    } else if (channelId === 'email') {
      await shareEncryptedBackupByEmail({
        entry,
        recipientEmail: recipientOverride,
      });
    }

    const completedAt = new Date().toISOString();
    setAutoBackupSchedule((prev) =>
      markChannelRunCompleted(prev, channelId, completedAt)
    );
    logEvent(
      'info',
      channelId === 'localStorageDevice'
        ? 'تنفيذ النسخة المجدولة للتخزين الداخلي'
        : 'تجهيز النسخة المجدولة للبريد الإلكتروني',
      `تم إنشاء ملف النسخة المشفرة لـ ${entry.contactCount} جهة اتصال وتحديث الموعد القادم.`,
      entry.contactCount
    );
  };

  const handleSaveVaultSnapshot = () => {
    const snap = {
      savedAt: new Date().toISOString(),
      contacts: contacts.map((c) => ({ ...c, phones: [...c.phones] })),
    };
    setVaultSnapshot(snap);
    logEvent(
      'info',
      'حفظ لقطة مرجعية للخزنة',
      `تم تثبيت اللقطة المرجعية لـ ${contacts.length} جهة اتصال لكشف أي تغيير لاحق.`,
      contacts.length
    );
    setStatusBanner({
      tone: 'info',
      text: 'تم حفظ اللقطة المرجعية للخزنة لاكتشاف الاختلافات المستقبلية.',
    });
  };

  const handleImportVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await readVcfOrBackupFile(file);
      const parsed = parseVcf(content);
      if (parsed.length === 0) {
        setStatusBanner({
          tone: 'warning',
          text: 'لم يتم العثور على جهات اتصال صالحة في الملف. إذا كان ملفاً مشفراً (.pbvault.json)، استرده من الضبط ← النسخ الاحتياطي.',
        });
        return;
      }
      setContacts((prev) => [...parsed, ...prev]);
      if (isNativeAndroid) {
        void (async () => {
          for (const rec of parsed.slice(0, 120)) {
            await saveContactToAndroidDevice(rec);
          }
        })();
      }
      logEvent(
        'info',
        `استيراد ملف من الذاكرة (${parsed.length} جهة)`,
        `تمت قراءة "${file.name}" وحفظ البطاقات في جهات الاتصال.`,
        parsed.length
      );
      setStatusBanner({
        tone: 'info',
        text: `تم استيراد ${parsed.length} جهة اتصال من "${file.name}" بنجاح.`,
      });
      setActiveTab('home');
    } catch {
      setStatusBanner({
        tone: 'warning',
        text: 'تعذر قراءة الملف من الذاكرة الداخلية. تأكد أن الملف بصيغة .vcf صالحة.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleImportVcfToSecureVault = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await readVcfOrBackupFile(file);
      const parsed = parseVcf(content);
      if (parsed.length === 0) {
        setStatusBanner({
          tone: 'warning',
          text: 'لم يتم العثور على جهات اتصال صالحة داخل الملف المحدد (.vcf).',
        });
        return;
      }
      const res = copyContactsToIsolatedVault({
        phoneContacts: parsed,
        existingSecure: secureContacts,
        origin: 'copied_from_phone',
      });
      if (res.addedCount === 0) {
        setStatusBanner({
          tone: 'info',
          text: 'كافة الأسماء الموجودة في الملف محفوظة مسبقاً داخل الخزنة الآمنة.',
        });
        return;
      }
      setSecureContacts(res.nextSecure);
      logEvent(
        'info',
        `استيراد ملف للخزنة الآمنة (${res.addedCount} جهة)`,
        `تم استيراد الأسماء مباشرة إلى الخزنة المعزولة من "${file.name}".`,
        res.addedCount
      );
      setStatusBanner({
        tone: 'info',
        text: `تم استيراد ${res.addedCount} جهة اتصال من "${file.name}" إلى جهات الاتصال الآمنة مباشرة.`,
      });
      setActiveTab('secure');
    } catch {
      setStatusBanner({
        tone: 'warning',
        text: 'تعذر قراءة الملف من الذاكرة الداخلية. تأكد من اختيار ملف .vcf صالح.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleExportVcf = () => {
    const vcfText = exportToVcf(contacts);
    const blob = new Blob([vcfText], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `AdnanCall_${new Date().toISOString().slice(0, 10)}.vcf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusBanner({
      tone: 'info',
      text: `تم تصدير ${contacts.length} جهة اتصال بصيغة vCard 3.0.`,
    });
  };

  const handleSetAppTrustPolicy = (packageId: string, policy: AppTrustPolicy) => {
    const { nextApps, target } = setAppTrustPolicy(apps, packageId, policy);
    if (!target) return;
    setApps(nextApps);

    if (policy === 'trusted') {
      logEvent(
        'info',
        `منح ثقة لتطبيق: ${target.appName}`,
        'تم اعتماد التطبيق كمصدر موثوق ومسموح له بالوصول إلى جهات الاتصال.',
        1
      );
      setStatusBanner({
        tone: 'info',
        text: `تم منح الثقة لتطبيق "${target.appName}" بنجاح.`,
      });
    } else if (policy === 'restricted') {
      logEvent(
        'warning',
        `تقييد وحجب تطبيق: ${target.appName}`,
        'تم تقييد التطبيق وحجبه عن المزامنة؛ يمكنك إغلاق إذن جهات الاتصال نهائياً من إعدادات أندرويد.',
        1
      );
      setStatusBanner({
        tone: 'warning',
        text: isNativeAndroid
          ? `تم تقييد "${target.appName}". اضغط «إغلاق الإذن في أندرويد» لسحب صلاحية النظام نهائياً.`
          : `تم تقييد وحجب "${target.appName}" في سياسة الخزنة الأمنية.`,
      });
    } else {
      logEvent(
        'info',
        `إعادة "${target.appName}" لقائمة المراجعة`,
        'تمت إزالة التصنيف السابق لإعادة تقييم صلاحيات التطبيق.',
        1
      );
      setStatusBanner({
        tone: 'info',
        text: `تمت إعادة "${target.appName}" إلى قائمة المراجعة.`,
      });
    }
  };

  const handleOpenAndroidAppSettings = async (packageId: string) => {
    if (isNativeAndroid) {
      const opened = await openAppPermissionSettingsNative(packageId);
      if (!opened) {
        setStatusBanner({
          tone: 'warning',
          text: 'تعذر فتح شاشة إعدادات التطبيق تلقائياً. افتح الإعدادات ← التطبيقات ← الأذونات.',
        });
      }
      return;
    }
    const targetApp = apps.find((a) => a.packageId === packageId);
    setStatusBanner({
      tone: 'info',
      text: `في نسخة APK على هاتف أندرويد، يفتح هذا الزر مباشرة صفحة أذونات "${targetApp?.appName ?? packageId}" لإغلاق إذن جهات الاتصال فوراً.`,
    });
  };

  const handleLogCall = (
    phoneNumber: string,
    direction: CallLogDirection = 'outgoing'
  ) => {
    const clean = phoneNumber.trim();
    if (!clean) return;
    const entry: CallLogEntry = {
      id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      phoneNumber: clean,
      direction,
      timestamp: new Date().toISOString(),
      durationSeconds: 0,
    };
    setCallLogs((prev) => [entry, ...prev].slice(0, 120));
  };

  const handleDeleteCallLogEntry = (id: string) => {
    setCallLogs((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAllCallLogs = () => {
    setCallLogs([]);
    setStatusBanner({
      tone: 'info',
      text: 'تم مسح سجل المكالمات بنجاح.',
    });
  };

  const [downloadingZip, setDownloadingZip] = useState(false);

  const handleDownloadProjectZip = async () => {
    if (downloadingZip) return;
    setDownloadingZip(true);
    try {
      const response = await fetch('/AdnanCall_Project.zip', {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('ZIP archive unavailable');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'AdnanCall_Project.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatusBanner({
        tone: 'info',
        text: 'تم تجهيز وبدء تحميل نسخة المشروع الكاملة (AdnanCall_Project.zip).',
      });
    } catch {
      setStatusBanner({
        tone: 'warning',
        text: 'تعذر تحميل ملف المشروع حالياً. حاول مرة أخرى.',
      });
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleLoadDemoData = () => {
    setContacts(INITIAL_CONTACTS);
    setCallLogs(INITIAL_CALL_LOGS);
    setEvents(INITIAL_WATCHDOG_EVENTS);
    setDeletedBin([]);
    setActiveTab('home');
    setSelectedContactId(null);
    setStatusBanner({
      tone: 'info',
      text: 'تم تحميل 1,000 جهة اتصال تجريبية وسجل مكالمات للاختبار.',
    });
  };

  const handleResetDemoData = () => {
    clearAllPhantomStorage(storage);
    setContacts([]);
    setSecureContacts([]);
    setCallLogs([]);
    setDeletedBin([]);
    setEvents([]);
    setApps(INITIAL_APPS_AUDIT);
    setAutoRestore(true);
    setAutoBackup(false);
    setBackups([]);
    setLastUndoSnapshot(null);
    setPinLock(null);
    setVaultUnlocked(true);
    setVaultSnapshot(null);
    setSortMode('alpha_asc');
    setFavoritesOnly(false);
    setWithPhotoOnly(false);
    setStatusBanner({
      tone: 'info',
      text: 'تم مسح البيانات المحلية والعودة إلى بداية نظيفة.',
    });
  };

  const switchTab = (tab: AppNavigationTarget) => {
    setSelectedContactId(null);
    setReturnToDetailsId(null);
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openContactDetails = (
    contactId: string,
    fromTab: AppNavigationTarget
  ) => {
    setPendingEditId(null);
    setPendingOpenAdd(false);
    setPendingPrefillPhone(null);
    setReturnToDetailsId(null);
    setDetailsReturnTab(fromTab);
    setSelectedContactId(contactId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAddContactScreen = () => {
    setSelectedContactId(null);
    setReturnToDetailsId(null);
    setPendingEditId(null);
    setPendingOpenAdd(true);
    setActiveTab('contacts');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const isContactsView = activeTab === 'home' || activeTab === 'contacts';
  const isSettingsSection = activeTab === 'settings' && !selectedContact;
  const isPrimaryMobileScreen =
    !selectedContact &&
    (activeTab === 'home' ||
      activeTab === 'secure' ||
      activeTab === 'favorites' ||
      activeTab === 'call_log' ||
      activeTab === 'dialer');
  const showDialerFab =
    !selectedContact &&
    activeTab !== 'dialer' &&
    activeTab !== 'settings' &&
    activeTab !== 'contacts';

  const openMoreSettingsHub = () => {
    if (
      activeTab === 'settings' &&
      settingsSubScreen === 'menu' &&
      !selectedContact
    ) {
      switchTab('home');
      return;
    }
    setSelectedContactId(null);
    setReturnToDetailsId(null);
    setSettingsSubScreen('menu');
    setActiveTab('settings');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* Hidden VCF file inputs for internal storage import (Phonebook & Isolated Secure Vault) */}
      <input
        ref={vcfInputRef}
        type="file"
        accept=".vcf,.pbvault,.json,text/x-vcard,text/vcard,application/vcard,application/json,text/plain,*/*"
        onChange={handleImportVcf}
        className="hidden"
      />
      <input
        ref={secureVcfInputRef}
        type="file"
        accept=".vcf,text/x-vcard,text/vcard,application/vcard,text/plain,*/*"
        onChange={handleImportVcfToSecureVault}
        className="hidden"
      />

      {/* Top Bar — Shown on Desktop (md+) or on Sub-Screens (Settings / Contact Detail / Form) so Mobile Primary Screens stay ultra-clean */}
      <header
        className={`bg-[#0B2C78] text-white sticky top-0 z-30 border-b border-[#09235E] ${
          isPrimaryMobileScreen ? 'hidden md:block' : ''
        }`}
      >
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-6">
          {/* Top-Right Corner (RTL Start): الضبط + Brand */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={openMoreSettingsHub}
              title="الضبط"
              aria-label="الضبط"
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSettingsSection
                  ? 'bg-white text-[#0B2C78]'
                  : 'bg-white/12 hover:bg-white/20 text-white border border-white/15'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>الضبط</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('home')}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-400" />
              <span className="text-xs sm:text-base font-bold tracking-tight text-white">
                Adnan Call
              </span>
            </button>
          </div>

          {/* Center Desktop Navigation: Contacts, Secure Vault, Favorites, Call Log, DialPad */}
          <nav
            className="hidden md:flex items-center gap-1"
            aria-label="التنقل الرئيسي"
          >
            <button
              type="button"
              onClick={() => switchTab('home')}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isContactsView && !selectedContact
                  ? 'bg-white text-[#0B2C78] font-semibold'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
            >
              جهات الاتصال
            </button>

            <button
              type="button"
              onClick={() => switchTab('secure')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'secure' && !selectedContact
                  ? 'bg-white text-[#0B2C78] font-semibold'
                  : 'text-emerald-200 hover:bg-white/10'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>الآمنة</span>
            </button>

            <button
              type="button"
              onClick={() => switchTab('favorites')}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'favorites' && !selectedContact
                  ? 'bg-white text-[#0B2C78] font-semibold'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
            >
              المفضلة
            </button>

            <button
              type="button"
              onClick={() => switchTab('call_log')}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'call_log' && !selectedContact
                  ? 'bg-white text-[#0B2C78] font-semibold'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
            >
              سجل المكالمات
            </button>

            <button
              type="button"
              onClick={() => switchTab('dialer')}
              className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'dialer' && !selectedContact
                  ? 'bg-white text-[#0B2C78] font-semibold'
                  : 'text-slate-100 hover:bg-white/10'
              }`}
            >
              لوحة المفاتيح
            </button>
          </nav>

          {/* Top-Left Corner (RTL End): Project ZIP Download + Add Contact */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadProjectZip}
              disabled={downloadingZip}
              title="تحميل نسخة المشروع كاملة (ZIP)"
              aria-label="تحميل نسخة المشروع كاملة ZIP"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <FolderArchive className="w-4 h-4 text-amber-300" />
              <span className="sm:hidden">ZIP</span>
              <span className="hidden sm:inline">
                {downloadingZip ? 'جاري التحميل...' : 'تحميل المشروع ZIP'}
              </span>
            </button>

            <button
              type="button"
              onClick={openAddContactScreen}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="sm:hidden">إضافة</span>
              <span className="hidden sm:inline">إضافة جهة اتصال</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-3 sm:py-5 pb-28 md:pb-8 space-y-3">
        {/* Status Toast Banner (only when triggered by an action) */}
        {statusBanner && (
          <div
            className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border text-xs font-medium ${
              statusBanner.tone === 'warning'
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Back link when viewing Contacts Directory / Form directly */}
        {!selectedContact && activeTab === 'contacts' && (
          <div className="flex items-center">
            <button
              type="button"
              onClick={() => {
                if (returnToDetailsId) {
                  setSelectedContactId(returnToDetailsId);
                  setReturnToDetailsId(null);
                } else {
                  switchTab('home');
                }
              }}
              className="min-h-[38px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>
                {returnToDetailsId
                  ? 'الرجوع إلى بطاقة التفاصيل'
                  : 'الرجوع إلى جهات الاتصال'}
              </span>
            </button>
          </div>
        )}

        {/* Dedicated Contact Details Card View OR Active Screen */}
        {selectedContact ? (
          <ContactDetailsCard
            contact={selectedContact}
            autoRestoreEnabled={autoRestore}
            isInSecureVault={selectedContactInSecureVault}
            onCopyToSecureVault={handleCopySingleToSecureVault}
            onBack={() => {
              setSelectedContactId(null);
              setActiveTab(detailsReturnTab);
            }}
            onEdit={(contactId) => {
              setSelectedContactId(null);
              setReturnToDetailsId(contactId);
              setPendingEditId(contactId);
              setActiveTab('contacts');
            }}
            onToggleFavorite={handleToggleFavorite}
            onToggleProtection={handleToggleProtection}
            onDelete={handleDeleteContact}
            onAddPhone={handleAddPhoneToContact}
            onUpdateNotes={handleUpdateContactNotes}
            onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
          />
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeOverview
                contacts={contacts}
                sortMode={sortMode}
                favoritesOnly={favoritesOnly}
                withPhotoOnly={withPhotoOnly}
                isNativeAndroid={isNativeAndroid}
                syncingNative={syncingNative}
                downloadingZip={downloadingZip}
                onSyncNativeDevice={() => void syncWithAndroidDevice(true)}
                onTriggerImportVcf={() => vcfInputRef.current?.click()}
                onExportVcf={handleExportVcf}
                onDownloadProjectZip={handleDownloadProjectZip}
                onOpenSettings={openMoreSettingsHub}
                onLoadDemoData={handleLoadDemoData}
                onOpenAddContact={openAddContactScreen}
                onOpenSortModal={() => setSortModalOpen(true)}
                onSelectContactForEdit={(contactId) =>
                  openContactDetails(contactId, 'home')
                }
                onEditContact={(contactId) => {
                  setSelectedContactId(null);
                  setReturnToDetailsId(null);
                  setPendingEditId(contactId);
                  setActiveTab('contacts');
                }}
                onDeleteContacts={handleDeleteMultipleContacts}
                onCopySelectedToSecureVault={handleCopySelectedToSecureVault}
                onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
                onNotify={(text) => setStatusBanner({ tone: 'info', text })}
              />
            )}

            {activeTab === 'contacts' && (
              <ContactsDirectory
                contacts={contacts}
                initialEditId={pendingEditId}
                initialOpenAdd={pendingOpenAdd}
                initialPrefillPhone={pendingPrefillPhone}
                defaultFavoritesOnly={favoritesOnly}
                defaultWithPhotoOnly={withPhotoOnly}
                defaultSortMode={sortMode}
                onClearInitialEdit={() => setPendingEditId(null)}
                onClearInitialOpenAdd={() => setPendingOpenAdd(false)}
                onClearInitialPrefillPhone={() => setPendingPrefillPhone(null)}
                onSelectContact={(contactId) =>
                  openContactDetails(contactId, 'contacts')
                }
                onCancelForm={() => {
                  if (returnToDetailsId) {
                    setSelectedContactId(returnToDetailsId);
                    setReturnToDetailsId(null);
                  } else {
                    switchTab('home');
                  }
                }}
                onFormSaved={(savedId) => {
                  if (savedId) {
                    setReturnToDetailsId(null);
                    setSelectedContactId(savedId);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  } else if (lastSavedVaultOnlyRef.current) {
                    lastSavedVaultOnlyRef.current = false;
                    switchTab('secure');
                  } else {
                    switchTab('home');
                  }
                }}
                onAddContact={handleAddContact}
                onAddContactWithMode={handleAddContactWithMode}
                onUpdateContact={handleUpdateContact}
                onDeleteContact={handleDeleteContact}
                onDeleteMultipleContacts={handleDeleteMultipleContacts}
                onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
              />
            )}

            {activeTab === 'secure' && (
              <SecureContactsScreen
                secureContacts={secureContacts}
                phoneContacts={contacts}
                pinLock={pinLock}
                vaultUnlocked={vaultUnlocked}
                onUnlockVault={() => setVaultUnlocked(true)}
                onLockVault={() => setVaultUnlocked(false)}
                onAddSecureOnly={handleAddSecureOnly}
                onUpdateSecureContact={handleUpdateSecureContact}
                onDeleteSecureContact={handleDeleteSecureContact}
                onDeleteMultipleSecureContacts={handleDeleteMultipleSecureContacts}
                onRestoreToPhonebook={handleRestoreFromSecureVault}
                onRestoreSelectedToPhonebook={handleRestoreSelectedFromSecureVault}
                onRestoreAllMissingToPhonebook={handleRestoreAllMissingFromSecureVault}
                onCopySelectedFromPhonebook={handleCopySelectedToSecureVault}
                onCopyAllFromPhonebook={handleCopyAllToSecureVault}
                onTriggerImportSecureVcf={() => secureVcfInputRef.current?.click()}
                onOpenEncryptedBackup={() => {
                  setSettingsSubScreen('backup');
                  setActiveTab('settings');
                }}
                onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
              />
            )}

            {activeTab === 'favorites' && (
              <FavoritesScreen
                contacts={contacts}
                onToggleFavorite={handleToggleFavorite}
                onSelectContactForEdit={(contactId) =>
                  openContactDetails(contactId, 'favorites')
                }
                onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
              />
            )}

            {activeTab === 'call_log' && (
              <CallLogScreen
                callLogs={callLogs}
                contacts={contacts}
                onLogCall={handleLogCall}
                onDeleteLogEntry={handleDeleteCallLogEntry}
                onClearAllLogs={handleClearAllCallLogs}
                onSelectContactForEdit={(contactId) =>
                  openContactDetails(contactId, 'call_log')
                }
                onSaveNewNumber={(phone) => {
                  setReturnToDetailsId(null);
                  setPendingPrefillPhone(phone);
                  setPendingOpenAdd(true);
                  setActiveTab('contacts');
                }}
              />
            )}

            {activeTab === 'dialer' && (
              <DialPadScreen
                contacts={contacts}
                callLogs={callLogs}
                onLogCall={(phone) => handleLogCall(phone, 'outgoing')}
                onClearCallLogs={handleClearAllCallLogs}
                onSaveNewNumber={(phone) => {
                  setReturnToDetailsId(null);
                  setPendingPrefillPhone(phone);
                  setPendingOpenAdd(true);
                  setActiveTab('contacts');
                }}
                onQuickCreateContact={(contact, saveMode) =>
                  handleAddContactWithMode(contact, saveMode ?? 'both')
                }
                onAppendNumberToContact={handleAddPhoneToContact}
                onSelectContactForEdit={(contactId) =>
                  openContactDetails(contactId, 'dialer')
                }
              />
            )}
            {activeTab === 'settings' && (
              <SettingsScreen
                activeSubScreen={settingsSubScreen}
                onSelectSubScreen={setSettingsSubScreen}
                onBackToContacts={() => switchTab('home')}
                contacts={contacts}
                protectedCount={protectedCount}
                duplicateCount={duplicateGroups.length}
                highRiskAppsCount={highRiskAppsCount}
                lastBackupDate={lastBackupDate}
                sortMode={sortMode}
                favoritesOnly={favoritesOnly}
                withPhotoOnly={withPhotoOnly}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((prev) => !prev)}
                onOpenSortModal={() => setSortModalOpen(true)}
                onTriggerImportVcf={() => vcfInputRef.current?.click()}
                onExportVcf={handleExportVcf}
                onResetDemoData={handleResetDemoData}
                onLoadDemoData={handleLoadDemoData}
                isNativeAndroid={isNativeAndroid}
                syncingNative={syncingNative}
                nativePermissions={nativePermissions}
                onSyncNativeDevice={() => void syncWithAndroidDevice(true)}
                onRequestNativePermissions={() => void syncWithAndroidDevice(true)}
                lastUndoSnapshot={lastUndoSnapshot}
                onMergeGroup={handleMergeGroup}
                onMergeAllSafe={handleMergeAllSafe}
                onUndoLastMerge={handleUndoLastMerge}
                onRemoveBrokenEntry={handleRemoveBrokenEntry}
                onNormalizeAllPhones={handleNormalizeAllPhones}
                deletedBin={deletedBin}
                events={events}
                autoRestore={autoRestore}
                pinLock={pinLock}
                vaultUnlocked={vaultUnlocked}
                vaultSnapshot={vaultSnapshot}
                onSavePinLock={setPinLock}
                onSetVaultUnlocked={setVaultUnlocked}
                onSaveVaultSnapshot={handleSaveVaultSnapshot}
                onToggleAutoRestore={() => {
                  const next = !autoRestore;
                  setAutoRestore(next);
                  if (isNativeAndroid) {
                    if (next) {
                      void startAndroidWatchdog(true);
                    } else {
                      void stopAndroidWatchdog();
                    }
                  }
                  logEvent(
                    'info',
                    next
                      ? isNativeAndroid
                        ? 'تفعيل حماية الخلفية والاستعادة التلقائية'
                        : 'تفعيل خيار الاستعادة التلقائية (محاكاة)'
                      : 'إيقاف الاستعادة التلقائية',
                    'تحديث إعدادات مراقبة الحذف.',
                    0
                  );
                }}
                onSimulateExternalDelete={handleSimulateExternalDelete}
                onRestoreDeleted={handleRestoreDeleted}
                onRestoreAllDeleted={handleRestoreAllDeleted}
                backups={backups}
                autoBackup={autoBackup}
                onToggleAutoBackup={() => setAutoBackup((prev) => !prev)}
                autoBackupSchedule={autoBackupSchedule}
                onUpdateAutoBackupScheduleChannel={handleUpdateAutoBackupScheduleChannel}
                onRunScheduledBackupChannel={handleRunScheduledBackupChannel}
                onCreateBackup={handleCreateBackup}
                onDeleteBackup={(backupId) =>
                  setBackups((prev) => prev.filter((b) => b.id !== backupId))
                }
                onRestoreContacts={(nextContacts, summaryText) => {
                  setContacts(nextContacts);
                  logEvent('info', 'استعادة نسخة احتياطية', summaryText, nextContacts.length);
                  setStatusBanner({ tone: 'info', text: summaryText });
                }}
                apps={apps}
                scanningApps={scanningApps}
                onSetAppTrustPolicy={handleSetAppTrustPolicy}
                onOpenAndroidAppSettings={(pkg) => void handleOpenAndroidAppSettings(pkg)}
                onScanInstalledApps={() => void scanNativeContactsApps(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Sort & Filter Sheet */}
      <SortFilterModal
        open={sortModalOpen}
        sortMode={sortMode}
        favoritesOnly={favoritesOnly}
        withPhotoOnly={withPhotoOnly}
        onClose={() => setSortModalOpen(false)}
        onApply={(next) => {
          setSortMode(next.sortMode);
          setFavoritesOnly(next.favoritesOnly);
          setWithPhotoOnly(next.withPhotoOnly);
          setStatusBanner({
            tone: 'info',
            text: 'تم تطبيق إعدادات الترتيب والتصفية على القائمة.',
          });
        }}
      />

      {/* Floating Green Circular Dialer Button (Screenshot 4 Style) */}
      {showDialerFab && (
        <button
          type="button"
          onClick={() => switchTab('dialer')}
          aria-label="فتح لوحة المفاتيح"
          title="لوحة المفاتيح"
          className="md:hidden fixed bottom-[70px] left-1/2 -translate-x-1/2 z-30 w-14 h-14 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-xl shadow-emerald-600/35 flex items-center justify-center transition-transform cursor-pointer"
        >
          <Grip className="w-6 h-6" />
        </button>
      )}

      {/* Mobile Bottom Navigation Bar — 4 Crisp Tabs (Contacts, Secure Vault, Favorites, Call Log) */}
      <nav
        aria-label="التنقل على الجوال"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 h-14 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => switchTab('home')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            isContactsView && !selectedContact
              ? 'text-[#0070F3] dark:text-blue-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Users className="w-5 h-5" />
          <span>الأسماء</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('secure')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeTab === 'secure' && !selectedContact
              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Lock className="w-5 h-5" />
          <span>الآمنة</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('favorites')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeTab === 'favorites' && !selectedContact
              ? 'text-[#0070F3] dark:text-blue-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Star className="w-5 h-5" />
          <span>المفضلة</span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('call_log')}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
            activeTab === 'call_log' && !selectedContact
              ? 'text-[#0070F3] dark:text-blue-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Clock className="w-5 h-5" />
          <span>المكالمات</span>
        </button>
      </nav>
    </div>
  );
}
