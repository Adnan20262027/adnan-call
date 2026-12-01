import React, { useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  FolderOutput,
  HardDrive,
  Lock,
  Mail,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AutoBackupChannelConfig,
  AutoBackupChannelId,
  AutoBackupScheduleState,
  ContactRecord,
  LocalBackupEntry,
} from '../../types/contacts';
import {
  countEnabledAutoBackupChannels,
  formatIntervalLabelArabic,
} from '../backup/autoBackupScheduler';
import {
  exportEncryptedBackupToDevice,
  formatBytesArabic,
  GOOGLE_DRIVE_DISABLED_NOTICE,
  shareEncryptedBackupByEmail,
} from '../backup/backupService';
import {
  mergeRecoveredContacts,
  recoverContactsFromFileContent,
} from '../recovery/recoveryService';
import { decryptVaultPayload } from '../vault/vaultCrypto';
import { readVcfOrBackupFile } from '../../utils/vcfCodec';
import { AutoBackupSchedulePanel } from './AutoBackupSchedulePanel';

interface BackupRestoreScreenProps {
  contacts: ContactRecord[];
  backups: LocalBackupEntry[];
  autoBackup: boolean;
  onToggleAutoBackup: () => void;
  autoBackupSchedule: AutoBackupScheduleState;
  onUpdateAutoBackupScheduleChannel: (
    channelId: AutoBackupChannelId,
    patch: Partial<AutoBackupChannelConfig>
  ) => void;
  onRunScheduledBackupChannel: (
    channelId: AutoBackupChannelId,
    recipientOverride?: string
  ) => Promise<void>;
  onCreateBackup: (passphrase: string) => Promise<LocalBackupEntry>;
  onDeleteBackup: (backupId: string) => void;
  onRestoreContacts: (
    nextContacts: ContactRecord[],
    summaryText: string
  ) => void;
}

export const BackupRestoreScreen: React.FC<BackupRestoreScreenProps> = ({
  contacts,
  backups,
  autoBackup,
  onToggleAutoBackup,
  autoBackupSchedule,
  onUpdateAutoBackupScheduleChannel,
  onRunScheduledBackupChannel,
  onCreateBackup,
  onDeleteBackup,
  onRestoreContacts,
}) => {
  const [passphrase, setPassphrase] = useState('123456');
  const [showCreatePass, setShowCreatePass] = useState(false);
  const [restorePassphrase, setRestorePassphrase] = useState('123456');
  const [showRestorePass, setShowRestorePass] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleStatus, setScheduleStatus] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const enabledScheduleCount = countEnabledAutoBackupChannels(autoBackupSchedule);

  const handleCreateManual = async () => {
    setErrorMsg('');
    setStatusMsg('');
    if (passphrase.trim().length < 4) {
      setErrorMsg('أدخل كلمة مرور من 4 أحرف على الأقل لحماية النسخة المشفرة.');
      return;
    }
    setBusy(true);
    try {
      const entry = await onCreateBackup(passphrase.trim());
      setStatusMsg(
        `تم إنشاء نسخة احتياطية مشفرة (${entry.contactCount} جهة اتصال · ${formatBytesArabic(entry.sizeBytes)}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر إنشاء النسخة الاحتياطية.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportLatestOrEntry = async (targetEntry?: LocalBackupEntry) => {
    setErrorMsg('');
    setStatusMsg('');
    if (!targetEntry && passphrase.trim().length < 4) {
      setErrorMsg('أدخل كلمة مرور من 4 أحرف على الأقل لتصدير نسخة مشفرة.');
      return;
    }
    setBusy(true);
    try {
      const entry = targetEntry ?? (await onCreateBackup(passphrase.trim()));
      const res = await exportEncryptedBackupToDevice(entry);
      setStatusMsg(
        res.method === 'picker'
          ? `تم حفظ النسخة المشفرة في المجلد الذي اخترته (${res.filename}).`
          : `تم تنزيل النسخة المشفرة إلى مجلد التنزيلات (${res.filename}).`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFromHistory = async (entry: LocalBackupEntry) => {
    setErrorMsg('');
    setStatusMsg('');
    if (entry.trigger !== 'auto' && restorePassphrase.trim().length < 4) {
      setErrorMsg('أدخل كلمة مرور فك التشفير لاستعادة هذه النسخة.');
      return;
    }
    setBusy(true);
    try {
      let decrypted;
      if (entry.trigger === 'auto') {
        try {
          decrypted = await decryptVaultPayload(
            entry.encryptedPayload,
            'auto_local_vault_key'
          );
        } catch {
          decrypted = await decryptVaultPayload(
            entry.encryptedPayload,
            restorePassphrase.trim()
          );
        }
      } else {
        decrypted = await decryptVaultPayload(
          entry.encryptedPayload,
          restorePassphrase.trim()
        );
      }
      const merged = mergeRecoveredContacts(contacts, decrypted, restoreMode);
      onRestoreContacts(
        merged.nextContacts,
        restoreMode === 'replace'
          ? `تمت استعادة النسخة واستبدال القائمة بـ ${merged.addedCount} جهة اتصال.`
          : `تمت استعادة النسخة ودمجها (${merged.addedCount} جديدة، ${merged.updatedCount} محدثة).`
      );
      setStatusMsg('تم فك التشفير واستعادة جهات الاتصال بنجاح.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'فشلت الاستعادة: تأكد من صحة كلمة المرور.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setStatusMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const rawContent = await readVcfOrBackupFile(file);
      const result = await recoverContactsFromFileContent({
        rawContent,
        filename: file.name,
        passphrase: restorePassphrase,
      });
      const merged = mergeRecoveredContacts(
        contacts,
        result.contacts,
        restoreMode
      );
      onRestoreContacts(
        merged.nextContacts,
        `تم استيراد ${result.contacts.length} جهة اتصال من "${file.name}".`
      );
      setStatusMsg(
        `تم استيراد واستعادة ${result.contacts.length} جهة اتصال من "${file.name}".`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'تعذر استيراد الملف: تأكد من سلامة الملف وكلمة المرور.'
      );
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleEmailBackup = async () => {
    setErrorMsg('');
    setStatusMsg('');
    if (passphrase.trim().length < 4) {
      setErrorMsg('أدخل كلمة مرور من 4 أحرف على الأقل قبل تجهيز ملف البريد.');
      return;
    }
    setBusy(true);
    try {
      const entry = backups[0] ?? (await onCreateBackup(passphrase.trim()));
      const res = await shareEncryptedBackupByEmail({
        entry,
        recipientEmail,
      });
      setStatusMsg(
        res.mode === 'web_share'
          ? `تم فتح نافذة المشاركة لإرفاق النسخة المشفرة (${res.filename}).`
          : `تم تنزيل الملف المشفر (${res.filename}) وفتح تطبيق البريد لإرفاقه وإرساله بنفسك.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تجهيز النسخة للبريد.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {/* Header Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-[#0B2C78] dark:text-blue-300">
            النسخ الاحتياطي المشفر والاستعادة
          </h2>
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>تشفير محلي AES-256-GCM · {contacts.length} جهة حالية</span>
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          أنشئ نسخاً مشفرة داخل جهازك، صدّرها إلى أي مجلد، استعد من ملفات سابقة، أو جهّز نسخة للمشاركة بالبريد الإلكتروني.
        </p>

        {statusMsg && (
          <div className="mt-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mt-2 px-3.5 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-700 dark:text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>

      {/* 1 & 2 Grid: Create Backup + Restore From File */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Section 1: Auto Backup & Create / Export */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <HardDrive className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                01. إنشاء نسخة احتياطية وتصديرها
              </h3>
            </div>

            {/* Clean Auto-Backup Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={autoBackup}
              onClick={onToggleAutoBackup}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-right cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  النسخ المحلي التلقائي عند التعديل
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {autoBackup ? 'مفعّل تلقائياً' : 'معطّل — النسخ يدوي فقط'}
                </div>
              </div>
              <span
                aria-hidden="true"
                dir="ltr"
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  autoBackup
                    ? 'bg-emerald-600 justify-end'
                    : 'bg-slate-300 dark:bg-slate-600 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setScheduleStatus('');
                setScheduleError('');
                setScheduleOpen(true);
              }}
              className="w-full px-3.5 py-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarClock className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0B2C78] dark:text-blue-200">
                    نسخة احتياطية تلقائية (3 خيارات وجدولة زمنية)
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                    {enabledScheduleCount > 0
                      ? `${enabledScheduleCount} قناة مفعلة · الهاتف: ${formatIntervalLabelArabic(autoBackupSchedule.localStorageDevice)}`
                      : 'التخزين الداخلي · جوجل درايف · البريد الإلكتروني'}
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold text-[#0B2C78] dark:text-blue-300 shrink-0">
                ضبط الجدول
              </span>
            </button>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة مرور تشفير النسخة الجديدة
              </label>
              <div className="relative">
                <input
                  type={showCreatePass ? 'text' : 'password'}
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  dir="ltr"
                  placeholder="4 أحرف على الأقل"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePass((p) => !p)}
                  aria-label={showCreatePass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute left-1 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showCreatePass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateManual}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>إنشاء نسخة يدوية الآن</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleExportLatestOrEntry()}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderOutput className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0" />
              <span>تصدير لمجلد يختاره المستخدم</span>
            </button>
          </div>
        </section>

        {/* Section 2: Import & Restore */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Upload className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                02. استيراد واستعادة من ملف
              </h3>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة مرور فك التشفير عند الاستعادة
              </label>
              <div className="relative">
                <input
                  type={showRestorePass ? 'text' : 'password'}
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  dir="ltr"
                  placeholder="كلمة المرور المطلوبة لفك التشفير"
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                />
                <button
                  type="button"
                  onClick={() => setShowRestorePass((p) => !p)}
                  aria-label={showRestorePass ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute left-1 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  {showRestorePass ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                طريقة الاستعادة
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    restoreMode === 'merge'
                      ? 'bg-white dark:bg-slate-900 text-[#0B2C78] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  دمج مع الحالية
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    restoreMode === 'replace'
                      ? 'bg-white dark:bg-slate-900 text-[#0B2C78] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  استبدال القائمة
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer">
              <Upload className="w-4 h-4 shrink-0" />
              <span>استيراد واستعادة ملف (.pbvault / .vcf)</span>
              <input
                type="file"
                accept=".vcf,.pbvault,.json,text/x-vcard,text/vcard,application/vcard,application/json,text/plain,*/*"
                onChange={handleImportFile}
                className="hidden"
              />
            </label>
          </div>
        </section>
      </div>

      {/* Section 3: Local Backup History List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            03. سجل النسخ الاحتياطية المحلية ({backups.length})
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            التاريخ · الحجم · عدد الأسماء · النوع
          </span>
        </div>

        {backups.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
            لا توجد نسخ محلية محفوظة بعد. اضغط &quot;إنشاء نسخة يدوية الآن&quot; لحفظ أول نسخة مشفرة.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {backups.map((b) => (
              <div
                key={b.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/60"
              >
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {b.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 tabular-nums">
                    <span>
                      {new Date(b.createdAt).toLocaleDateString('ar-SA', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{formatBytesArabic(b.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{b.trigger === 'auto' ? 'تلقائية' : 'يدوية'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRestoreFromHistory(b)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>استعادة</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleExportLatestOrEntry(b)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تصدير</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteBackup(b.id)}
                    title="حذف من السجل المحلي"
                    aria-label="حذف النسخة الاحتياطية"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 4 & 5 Grid: Email Sharing + Google Drive Honest Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                04. البريد الإلكتروني والمشاركة
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              يُجهّز ملف النسخة الاحتياطية المشفرة ويفتح نافذة المشاركة في الهاتف أو تطبيق البريد الإلكتروني لتختار حسابك وترسله بنفسك.
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                عنوان البريد المستلم (اختياري)
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                dir="ltr"
                placeholder="backup@example.com"
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleEmailBackup}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>تجهيز النسخة المشفرة وإرسالها بالبريد</span>
            </button>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  05. تفعيل ربط جوجل درايف والاستعادة السحابية
                </h3>
              </div>
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                بانتظار الربط السحابي
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {GOOGLE_DRIVE_DISABLED_NOTICE}
            </p>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() =>
                setErrorMsg(
                  'تعذر إكمال تفعيل ربط Google Drive على مشروع السحابة الحالي (gen-lang-client-0276754925) بسبب رفض الخادم لوسيطات الإعداد. حدد مشروع سحابة آخر أو عدّل اسم العلامة إلى الإنجليزية ثم أعد المحاولة.'
                )
              }
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>تفعيل ربط جوجل درايف</span>
            </button>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              بعد إتمام صلاحية السحابة، ستتمكن من رفع النسخة الاحتياطية لـ Google Drive وجلب آخر نسخة لاستعادتها عند فقدان الهاتف أو تلفه.
            </p>
          </div>
        </section>
      </div>

      <AutoBackupSchedulePanel
        open={scheduleOpen}
        schedule={autoBackupSchedule}
        busy={busy}
        statusMessage={scheduleStatus}
        errorMessage={scheduleError}
        onClose={() => setScheduleOpen(false)}
        onUpdateChannel={(channelId, patch) => {
          setScheduleError('');
          onUpdateAutoBackupScheduleChannel(channelId, patch);
        }}
        onRunChannelNow={async (channelId) => {
          setScheduleStatus('');
          setScheduleError('');
          if (channelId === 'googleDrive') {
            setScheduleError(
              'يجب إكمال تفعيل ربط Google Drive على مشروع سحابة صالح أولاً قبل تفعيل الرفع السحابي التلقائي.'
            );
            return;
          }
          setBusy(true);
          try {
            await onRunScheduledBackupChannel(
              channelId,
              channelId === 'email' ? autoBackupSchedule.email.recipientEmail : undefined
            );
            setScheduleStatus(
              channelId === 'localStorageDevice'
                ? 'تم حفظ وتصدير النسخة المشفرة للتخزين الداخلي وتحديث موعد الجدول التالي.'
                : 'تم تجهيز النسخة المشفرة للبريد الإلكتروني وتحديث موعد الجدول التالي.'
            );
          } catch (err) {
            setScheduleError(
              err instanceof Error ? err.message : 'تعذر تنفيذ النسخة المجدولة.'
            );
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
};
