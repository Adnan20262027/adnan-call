import {
  AppPermissionAudit,
  ContactRecord,
  DeletedContactEntry,
  LocalBackupEntry,
  MergeUndoSnapshot,
  PinLockConfig,
  SecureContactRecord,
  WatchdogEvent,
} from '../../types/contacts';

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class BrowserLocalStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  removeItem(key: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors
    }
  }
}

export class MemoryStorageAdapter implements StorageAdapter {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

export const STORAGE_KEYS = {
  contacts: 'adnan_call_contacts_v4',
  secureContacts: 'adnan_call_secure_vault_v1',
  callLogs: 'adnan_call_call_logs_v2',
  deletedBin: 'adnan_call_deleted_bin_v2',
  events: 'adnan_call_events_v3',
  apps: 'adnan_call_apps_v2',
  autoRestore: 'adnan_call_auto_restore_v2',
  autoBackup: 'adnan_call_auto_backup_v2',
  autoBackupSchedule: 'adnan_call_auto_backup_schedule_v1',
  backups: 'adnan_call_backups_v2',
  mergeUndo: 'adnan_call_merge_undo_v2',
  pinLock: 'adnan_call_pin_lock_v2',
  vaultSnapshot: 'adnan_call_vault_snapshot_v2',
} as const;

export function safeReadJson<T>(
  adapter: StorageAdapter,
  key: string,
  fallback: T,
  validator?: (val: unknown) => val is T
): T {
  try {
    const raw = adapter.getItem(key);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) {
      return fallback;
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

export function safeWriteJson<T>(
  adapter: StorageAdapter,
  key: string,
  value: T
): boolean {
  try {
    adapter.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export interface PersistedAppState {
  contacts: ContactRecord[];
  deletedBin: DeletedContactEntry[];
  events: WatchdogEvent[];
  apps: AppPermissionAudit[];
  autoRestore: boolean;
  autoBackup: boolean;
  backups: LocalBackupEntry[];
  mergeUndo: MergeUndoSnapshot | null;
  pinLock: PinLockConfig | null;
  vaultSnapshot: { savedAt: string; contacts: ContactRecord[] } | null;
}

export function loadContactsState(
  adapter: StorageAdapter,
  fallbackContacts: ContactRecord[]
): ContactRecord[] {
  return safeReadJson<ContactRecord[]>(
    adapter,
    STORAGE_KEYS.contacts,
    fallbackContacts,
    (v): v is ContactRecord[] => Array.isArray(v)
  );
}

export function saveContactsState(
  adapter: StorageAdapter,
  contacts: ContactRecord[]
): boolean {
  return safeWriteJson(adapter, STORAGE_KEYS.contacts, contacts);
}

export function loadSecureContactsState(
  adapter: StorageAdapter
): SecureContactRecord[] {
  return safeReadJson<SecureContactRecord[]>(
    adapter,
    STORAGE_KEYS.secureContacts,
    [],
    (v): v is SecureContactRecord[] => Array.isArray(v)
  );
}

export function saveSecureContactsState(
  adapter: StorageAdapter,
  secureContacts: SecureContactRecord[]
): boolean {
  return safeWriteJson(adapter, STORAGE_KEYS.secureContacts, secureContacts);
}

export function clearAllPhantomStorage(adapter: StorageAdapter): void {
  Object.values(STORAGE_KEYS).forEach((key) => adapter.removeItem(key));
}
