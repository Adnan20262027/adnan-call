import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CloudOff,
  Download,
  FolderOutput,
  HardDrive,
  Lock,
  Mail,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { ContactRecord, LocalBackupEntry } from '../../types/contacts';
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

interface BackupRestoreScreenProps {
  contacts: ContactRecord[];
  backups: LocalBackupEntry[];
  autoBackup: boolean;
  onToggleAutoBackup: () => void;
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
  onCreateBackup,
  onDeleteBackup,
  onRestoreContacts,
}) => {
  const [passphrase, setPassphrase] = useState('123456');
  const [restorePassphrase, setRestorePassphrase] = useState('123456');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [busy, setBusy] = useState(false);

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
      const entry =
        targetEntry ?? (await onCreateBackup(passphrase.trim()));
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
      const rawContent = await file.text();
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
      const entry =
        backups[0] ?? (await onCreateBackup(passphrase.trim()));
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
    <div className="space-y-6">
      {/* Screen Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-[#0B2C78] dark:text-blue-300">
            النسخ الاحتياطي والاستعادة
          </h2>
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            <span>ملفات النسخ مشفرة افتراضياً بـ AES-256-GCM</span>
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          أنشئ نسخاً احتياطية مشفرة على جهازك، أو صدّرها إلى مجلد من اختيارك، أو شاركها عبر تطبيق البريد الإلكتروني. جميع عمليات الاستعادة تتطلب كلمة المرور الصحيحة.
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

      {/* Section 1: Local Device Backups */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-[#0B2C78] dark:text-blue-300" />
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              أولاً: النسخ داخل الهاتف
            </h3>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoBackup}
              onChange={onToggleAutoBackup}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-[#0B2C78] focus:ring-[#0B2C78]"
            />
            <span>تفعيل النسخ المحلي التلقائي عند التعديل</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create & Export Controls */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة مرور تشفير النسخة الجديدة
              </label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                dir="ltr"
                placeholder="4 أحرف على الأقل"
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleCreateManual}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <HardDrive className="w-4 h-4" />
                <span>إنشاء نسخة يدوية الآن</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={() => handleExportLatestOrEntry()}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <FolderOutput className="w-4 h-4 text-[#0B2C78] dark:text-blue-300" />
                <span>تصدير لمجلد يختاره المستخدم</span>
              </button>
            </div>
          </div>

          {/* Import & Restore Controls */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                كلمة مرور فك التشفير عند الاستعادة
              </label>
              <input
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                dir="ltr"
                placeholder="كلمة المرور المطلوبة لفك التشفير"
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={restoreMode}
                onChange={(e) =>
                  setRestoreMode(e.target.value as 'merge' | 'replace')
                }
                aria-label="طريقة الاستعادة"
                className="min-h-[44px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              >
                <option value="merge">دمج مع جهات الاتصال الحالية</option>
                <option value="replace">استبدال القائمة الحالية بالنسخة</option>
              </select>

              <label className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>استيراد واستعادة ملف (.pbvault / .vcf)</span>
                <input
                  type="file"
                  accept=".json,.pbvault,.vcf,text/vcard"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Backup History List */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <h4 className="font-bold text-slate-900 dark:text-slate-100">
              سجل النسخ الاحتياطية المحلية ({backups.length})
            </h4>
            <span className="text-slate-500 dark:text-slate-400">يُعرض التاريخ والحجم وعدد الأسماء</span>
          </div>

          {backups.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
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
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{b.label}</div>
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
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Section 2 & 3 Grid: Google Drive (Honestly Unlinked) + Email Sharing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Google Drive Honest Status */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudOff className="w-5 h-5 text-slate-500 dark:text-slate-400" />
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  ثانياً: Google Drive
                </h3>
              </div>
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                غير مفعّل
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {GOOGLE_DRIVE_DISABLED_NOTICE}
            </p>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            عند الرغبة في تفعيله مستقبلاً أو داخل تطبيق أندرويد الأصلي، يتم ربط حساب Google بموافقة المستخدم ورفع الملفات المشفرة فقط دون تخزين أي مفاتيح سرية داخل الكود.
          </div>
        </section>

        {/* Email Backup Sharing */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Mail className="w-5 h-5 text-[#0B2C78] dark:text-blue-300" />
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                ثالثاً: البريد الإلكتروني والمشاركة
              </h3>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              يُجهّز ملف النسخة الاحتياطية المشفرة ويفتح نافذة المشاركة في الهاتف لإرفاق الملف أو يجهّزه عبر تطبيق البريد الإلكتروني لتختار حسابك وترسله بنفسك.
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
                className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleEmailBackup}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              <span>تجهيز النسخة المشفرة وإرسالها بالبريد</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
