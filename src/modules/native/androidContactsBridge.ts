import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  AppPermissionAudit,
  CallLogEntry,
  ContactRecord,
  SecureContactRecord,
  WatchdogEvent,
} from '../../types/contacts';

export interface NativePermissionStatus {
  contacts: boolean;
  callLog: boolean;
  phone: boolean;
  notifications: boolean;
}

export interface AdnanCallNativePlugin {
  checkDevicePermissions(): Promise<NativePermissionStatus>;
  requestDevicePermissions(): Promise<NativePermissionStatus>;
  getDeviceContacts(): Promise<{ contacts: ContactRecord[] }>;
  getDeviceCallLogs(): Promise<{ callLogs: CallLogEntry[] }>;
  syncProtectedVault(options: {
    contacts: ContactRecord[];
    autoRestore: boolean;
  }): Promise<{ savedCount: number }>;
  saveContactToDevice(options: { contact: ContactRecord }): Promise<{ ok: boolean }>;
  deleteContactFromDevice(options: { phoneNumbers: string[]; name: string }): Promise<{ ok: boolean }>;
  placeDirectCall(options: { phoneNumber: string }): Promise<{ ok: boolean }>;
  startWatchdogService(options: { autoRestore: boolean }): Promise<{ active: boolean }>;
  stopWatchdogService(): Promise<{ active: boolean }>;
  getWatchdogEvents(): Promise<{ events: WatchdogEvent[] }>;
  saveIsolatedSecureVault(options: {
    contacts: SecureContactRecord[];
  }): Promise<{ savedCount: number }>;
  loadIsolatedSecureVault(): Promise<{ contacts: SecureContactRecord[] }>;
  getInstalledContactsApps(): Promise<{ apps: AppPermissionAudit[] }>;
  openAppPermissionSettings(options: { packageId?: string }): Promise<{ ok: boolean }>;
  addListener(
    eventName: 'watchdogContactsRestored',
    listenerFunc: (data: {
      restoredCount: number;
      names: string[];
      timestamp: string;
    }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const AdnanCallNative = registerPlugin<AdnanCallNativePlugin>('AdnanCallNative');

export function isAndroidNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function checkNativePermissions(): Promise<NativePermissionStatus> {
  if (!isAndroidNativeApp()) {
    return { contacts: false, callLog: false, phone: false, notifications: false };
  }
  return AdnanCallNative.checkDevicePermissions();
}

export async function requestNativePermissions(): Promise<NativePermissionStatus> {
  if (!isAndroidNativeApp()) {
    return { contacts: false, callLog: false, phone: false, notifications: false };
  }
  return AdnanCallNative.requestDevicePermissions();
}

export async function fetchRealDeviceContacts(): Promise<ContactRecord[]> {
  if (!isAndroidNativeApp()) return [];
  const res = await AdnanCallNative.getDeviceContacts();
  return Array.isArray(res.contacts) ? res.contacts : [];
}

export async function fetchRealDeviceCallLogs(): Promise<CallLogEntry[]> {
  if (!isAndroidNativeApp()) return [];
  const res = await AdnanCallNative.getDeviceCallLogs();
  return Array.isArray(res.callLogs) ? res.callLogs : [];
}

export async function syncNativeProtectedVault(
  contacts: ContactRecord[],
  autoRestore: boolean
): Promise<number> {
  if (!isAndroidNativeApp()) return 0;
  const res = await AdnanCallNative.syncProtectedVault({ contacts, autoRestore });
  return res.savedCount ?? 0;
}

export async function saveContactToAndroidDevice(
  contact: ContactRecord
): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  const res = await AdnanCallNative.saveContactToDevice({ contact });
  return Boolean(res.ok);
}

export async function deleteContactFromAndroidDevice(
  contact: ContactRecord
): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  const res = await AdnanCallNative.deleteContactFromDevice({
    phoneNumbers: contact.phones,
    name: contact.name,
  });
  return Boolean(res.ok);
}

export async function startAndroidWatchdog(autoRestore: boolean): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  const res = await AdnanCallNative.startWatchdogService({ autoRestore });
  return Boolean(res.active);
}

export async function stopAndroidWatchdog(): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  const res = await AdnanCallNative.stopWatchdogService();
  return Boolean(res.active);
}

export async function placeAndroidCall(phoneNumber: string): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  const res = await AdnanCallNative.placeDirectCall({ phoneNumber });
  return Boolean(res.ok);
}

export function subscribeWatchdogRestored(
  cb: (data: { restoredCount: number; names: string[]; timestamp: string }) => void
): Promise<{ remove: () => Promise<void> }> | null {
  if (!isAndroidNativeApp()) return null;
  return AdnanCallNative.addListener('watchdogContactsRestored', cb);
}

export async function saveIsolatedSecureVaultNative(
  contacts: SecureContactRecord[]
): Promise<number> {
  if (!isAndroidNativeApp()) return 0;
  const res = await AdnanCallNative.saveIsolatedSecureVault({ contacts });
  return res.savedCount ?? 0;
}

export async function loadIsolatedSecureVaultNative(): Promise<SecureContactRecord[]> {
  if (!isAndroidNativeApp()) return [];
  const res = await AdnanCallNative.loadIsolatedSecureVault();
  return Array.isArray(res.contacts) ? res.contacts : [];
}

export async function getInstalledContactsAppsNative(): Promise<AppPermissionAudit[]> {
  if (!isAndroidNativeApp()) return [];
  try {
    const res = await AdnanCallNative.getInstalledContactsApps();
    return Array.isArray(res.apps) ? res.apps : [];
  } catch {
    return [];
  }
}

export async function openAppPermissionSettingsNative(
  packageId?: string
): Promise<boolean> {
  if (!isAndroidNativeApp()) return false;
  try {
    const res = await AdnanCallNative.openAppPermissionSettings({ packageId });
    return Boolean(res.ok);
  } catch {
    return false;
  }
}

export async function fetchNativeWatchdogEvents(): Promise<WatchdogEvent[]> {
  if (!isAndroidNativeApp()) return [];
  try {
    const res = await AdnanCallNative.getWatchdogEvents();
    return Array.isArray(res.events) ? res.events : [];
  } catch {
    return [];
  }
}
