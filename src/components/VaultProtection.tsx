import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  GitCompare,
  Info,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import {
  ContactRecord,
  DeletedContactEntry,
  PinLockConfig,
  WatchdogEvent,
} from '../types/contacts';
import {
  computeVaultDiff,
  createPinLockConfig,
  verifyPinCode,
} from '../modules/vault/vaultCrypto';
import {
  WATCHDOG_BROWSER_DISCLOSURE,
  WATCHDOG_NATIVE_ACTIVE_DESCRIPTION,
} from '../modules/protection/watchdogService';
import { NativePermissionStatus } from '../modules/native/androidContactsBridge';

interface VaultProtectionProps {
  contacts: ContactRecord[];
  deletedBin: DeletedContactEntry[];
  events: WatchdogEvent[];
  autoRestore: boolean;
  pinLock: PinLockConfig | null;
  vaultUnlocked: boolean;
  vaultSnapshot: { savedAt: string; contacts: ContactRecord[] } | null;
  isNativeAndroid?: boolean;
  nativePermissions?: NativePermissionStatus | null;
  onRequestNativePermissions?: () => void;
  onSyncNativeDevice?: () => void;
  onSavePinLock: (config: PinLockConfig | null) => void;
  onSetVaultUnlocked: (unlocked: boolean) => void;
  onSaveVaultSnapshot: () => void;
  onToggleAutoRestore: () => void;
  onSimulateExternalDelete: (count: number) => void;
  onRestoreDeleted: (contactId: string) => void;
  onRestoreAllDeleted: () => void;
}

export const VaultProtection: React.FC<VaultProtectionProps> = ({
  contacts,
  deletedBin,
  events,
  autoRestore,
  pinLock,
  vaultUnlocked,
  vaultSnapshot,
  isNativeAndroid = false,
  nativePermissions,
  onRequestNativePermissions,
  onSyncNativeDevice,
  onSavePinLock,
  onSetVaultUnlocked,
  onSaveVaultSnapshot,
  onToggleAutoRestore,
  onSimulateExternalDelete,
  onRestoreDeleted,
  onRestoreAllDeleted,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');
  const [shieldBlockedModal, setShieldBlockedModal] = useState(false);

  const protectedCount = contacts.filter((c) => c.protectedFromDelete).length;
  const pendingDeleted = deletedBin.filter((d) => !d.restored);
  const diff = useMemo(
    () => computeVaultDiff(contacts, vaultSnapshot),
    [contacts, vaultSnapshot]
  );

  const isLocked = Boolean(pinLock?.enabled && !vaultUnlocked);

  const handleUnlockWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinMessage('');
    if (!pinLock) return;
    const valid = await verifyPinCode(pinInput, pinLock);
    if (!valid) {
      setPinError('رمز PIN غير صحيح. حاول مرة أخرى.');
      return;
    }
    onSetVaultUnlocked(true);
    setPinInput('');
    setPinMessage('تم فتح قفل الخزنة بنجاح.');
  };

  const handleEnableOrUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinMessage('');
    try {
      const cfg = await createPinLockConfig(newPinInput);
      onSavePinLock(cfg);
      onSetVaultUnlocked(true);
      setNewPinInput('');
      setPinMessage('تم تعيين وحفظ رمز PIN للخزنة (تجزئة PBKDF2-SHA256).');
    } catch (err) {
      setPinError(
        err instanceof Error ? err.message : 'تعذر حفظ رمز PIN.'
      );
    }
  };

  const handleDisablePin = () => {
    onSavePinLock(null);
    onSetVaultUnlocked(true);
    setPinMessage('تم إلغاء قفل رمز PIN عن الخزنة.');
    setPinError('');
  };

  return (
    <div className="space-y-6">
      {/* PIN Gate Banner if Locked */}
      {isLocked ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-lg mx-auto text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#0B2C78]/10 dark:bg-blue-950/60 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              الخزنة مقفلة برمز PIN
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              أدخل رمز PIN المكون من 4 إلى 8 أرقام للوصول إلى أدوات الحماية وفحص الاختلافات واستعادة المحذوفات.
            </p>
          </div>

          {pinError && (
            <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
              {pinError}
            </p>
          )}

          <form onSubmit={handleUnlockWithPin} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              dir="ltr"
              placeholder="••••"
              className="w-full min-h-[44px] px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center text-base font-mono text-slate-900 dark:text-slate-100 tracking-widest focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              فتح قفل الخزنة
            </button>
          </form>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
            <Fingerprint className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            <span>يتوفر فتح الخزنة بالبصمة في تطبيق أندرويد الأصلي.</span>
          </div>
        </section>
      ) : (
        <>
          {/* Top Grid: Watchdog Shield (Simulated) + PIN & Snapshot Diff */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* Watchdog Anti-Deletion Engine */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#0B2C78] dark:text-blue-300 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <span>مراقبة الحذف والاستعادة</span>
                  </h2>
                  <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                    {protectedCount} محمية
                  </span>
                </div>

                <div
                  className={`p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${
                    isNativeAndroid
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Info className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0 mt-0.5" />
                  <div className="space-y-2 flex-1">
                    <p>
                      {isNativeAndroid
                        ? WATCHDOG_NATIVE_ACTIVE_DESCRIPTION
                        : WATCHDOG_BROWSER_DISCLOSURE}
                    </p>
                    {isNativeAndroid && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {(!nativePermissions?.contacts || !nativePermissions?.callLog) &&
                          onRequestNativePermissions && (
                            <button
                              type="button"
                              onClick={onRequestNativePermissions}
                              className="min-h-[34px] px-3 py-1 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              منح صلاحيات أندرويد المطلوبة
                            </button>
                          )}
                        {onSyncNativeDevice && (
                          <button
                            type="button"
                            onClick={onSyncNativeDevice}
                            className="min-h-[34px] px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            مزامنة وتحديث الخزنة
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="flex items-center justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer">
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      الاستعادة التلقائية (Auto-Restore)
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      خيار لتفعيل الاستعادة التلقائية عند رصد حذف جهة محمية في أندرويد بعد اختبارات السلامة.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoRestore}
                    onChange={onToggleAutoRestore}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-700"
                  />
                </label>

                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    اختبار منطق المراقبة (محاكاة حذف خارجي):
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSimulateExternalDelete(1);
                        if (autoRestore) setShieldBlockedModal(true);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                      <span>محاكاة حذف اسم بواسطة تطبيق آخر</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSimulateExternalDelete(3);
                        if (autoRestore) setShieldBlockedModal(true);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 text-red-900 dark:text-red-200 border border-red-200 dark:border-red-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-red-700 dark:text-red-400" />
                      <span>محاكاة حذف جماعي (3 أسماء)</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* PIN Lock + Biometric Note + Snapshot Diff */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#0B2C78] dark:text-blue-300 flex items-center gap-2">
                    <KeyRound className="w-5 h-5" />
                    <span>قفل الخزنة برمز PIN واللقطة المرجعية</span>
                  </h2>
                  {pinLock?.enabled && (
                    <button
                      type="button"
                      onClick={() => onSetVaultUnlocked(false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>قفل الآن</span>
                    </button>
                  )}
                </div>

                {pinMessage && (
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3 py-2">
                    {pinMessage}
                  </p>
                )}
                {pinError && (
                  <p className="text-xs text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
                    {pinError}
                  </p>
                )}

                <form
                  onSubmit={handleEnableOrUpdatePin}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="password"
                    inputMode="numeric"
                    value={newPinInput}
                    onChange={(e) => setNewPinInput(e.target.value)}
                    dir="ltr"
                    placeholder={
                      pinLock?.enabled
                        ? 'أدخل رمز PIN جديد (4-8 أرقام)'
                        : 'عيّن رمز PIN لقفل الخزنة (4-8 أرقام)'
                    }
                    className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {pinLock?.enabled ? 'تحديث PIN' : 'تفعيل قفل PIN'}
                  </button>
                  {pinLock?.enabled && (
                    <button
                      type="button"
                      onClick={handleDisablePin}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-xl cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>إلغاء القفل</span>
                    </button>
                  )}
                </form>

                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Fingerprint className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                  <span>
                    دعم البصمة يتوفر تلقائياً عند توفر مستشعر الجهاز في تطبيق أندرويد الأصلي.
                  </span>
                </div>
              </div>

              {/* Vault Diff vs Previous Snapshot */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <GitCompare className="w-4 h-4 text-[#0B2C78] dark:text-blue-300" />
                    <span>اكتشاف الاختلافات مقارنة باللقطة المرجعية</span>
                  </div>
                  <button
                    type="button"
                    onClick={onSaveVaultSnapshot}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    حفظ لقطة مرجعية الآن
                  </button>
                </div>

                {!diff.hasSnapshot ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    لم تُحفظ لقطة مرجعية بعد. اضغط &quot;حفظ لقطة مرجعية الآن&quot; لمراقبة أي إضافات أو تعديلات أو حذف لاحق.
                  </p>
                ) : (
                  <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1 tabular-nums">
                    <div>
                      تاريخ اللقطة:{' '}
                      <span className="font-mono">
                        {diff.snapshotDate
                          ? new Date(diff.snapshotDate).toLocaleString('ar-SA')
                          : '—'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        مضافة: {diff.added.length}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#0B2C78] dark:text-blue-300 font-semibold">
                        معدّلة: {diff.modified.length}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-red-700 dark:text-red-400 font-semibold">
                        محذوفة/مفقودة: {diff.removed.length}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quarantined / Detected Deletions Recycle Bin */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  سلة الحماية ورصد المحذوفات ({pendingDeleted.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  تسجيل كل جهة اتصال محذوفة ووقت الاكتشاف مع إتاحة الاستعادة الفورية.
                </p>
              </div>
              {pendingDeleted.length > 0 && (
                <button
                  type="button"
                  onClick={onRestoreAllDeleted}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الكل ({pendingDeleted.length})</span>
                </button>
              )}
            </div>

            {pendingDeleted.length === 0 ? (
              <div className="py-8 px-5 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد عمليات حذف معلقة حالياً.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingDeleted.map((entry) => (
                  <div
                    key={entry.contact.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {entry.contact.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                        <span className="font-mono tabular-nums" dir="ltr">
                          {entry.contact.phones.join(', ') || 'بدون رقم'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-red-700 dark:text-red-400 font-medium">
                          {entry.detectedSource}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {new Date(entry.deletedAt).toLocaleTimeString('ar-SA')}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRestoreDeleted(entry.contact.id)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>استعادة للخزنة</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Watchdog Event History */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                سجل أحداث الحماية والاستعادة
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="px-5 py-3 flex items-start justify-between gap-4 text-xs"
                >
                  <div className="space-y-0.5">
                    <div
                      className={`font-semibold ${
                        ev.severity === 'critical'
                          ? 'text-red-800 dark:text-red-300'
                          : ev.severity === 'warning'
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">{ev.details}</div>
                  </div>
                  <div className="font-mono text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString('ar-SA', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {shieldBlockedModal && (
            <div
              className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-xl">
                <div className="w-16 h-16 rounded-2xl bg-red-600 text-white flex items-center justify-center mx-auto">
                  <Lock className="w-8 h-8" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-lg font-bold text-red-700 dark:text-red-400">
                    تم منع الحذف التلقائي (محاكاة)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    اعترضت محاكاة الحماية محاولة الحذف وحافظت على الجهات المحمية داخل الخزنة المحلية.
                  </p>
                </div>
                <div className="inline-flex items-center justify-center gap-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>بياناتك في أمان</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShieldBlockedModal(false)}
                  className="w-full min-h-[46px] bg-[#0070F3] hover:bg-[#005DD1] text-white text-sm font-bold rounded-2xl transition-colors cursor-pointer"
                >
                  ممتاز
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
