import React from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Cloud,
  HardDrive,
  Mail,
  Play,
  X,
} from 'lucide-react';
import {
  AutoBackupChannelConfig,
  AutoBackupChannelId,
  AutoBackupScheduleState,
  BackupScheduleFrequency,
} from '../../types/contacts';
import {
  formatIntervalLabelArabic,
  formatScheduleDateArabic,
} from '../backup/autoBackupScheduler';
import { GOOGLE_DRIVE_DISABLED_NOTICE } from '../backup/backupService';

interface AutoBackupSchedulePanelProps {
  open: boolean;
  schedule: AutoBackupScheduleState;
  busy?: boolean;
  statusMessage?: string;
  errorMessage?: string;
  onClose: () => void;
  onUpdateChannel: (
    channelId: AutoBackupChannelId,
    patch: Partial<AutoBackupChannelConfig>
  ) => void;
  onRunChannelNow: (channelId: AutoBackupChannelId) => void;
}

const FREQUENCY_OPTIONS: Array<{
  id: BackupScheduleFrequency;
  label: string;
}> = [
  { id: 'every_24h', label: 'كل 24 ساعة' },
  { id: 'weekly', label: 'كل أسبوع' },
  { id: 'monthly', label: 'كل شهر' },
  { id: 'custom', label: 'مخصص (يوم/ساعة)' },
];

export const AutoBackupSchedulePanel: React.FC<AutoBackupSchedulePanelProps> = ({
  open,
  schedule,
  busy = false,
  statusMessage,
  errorMessage,
  onClose,
  onUpdateChannel,
  onRunChannelNow,
}) => {
  if (!open) return null;

  const renderDurationControls = (
    channelId: AutoBackupChannelId,
    config: AutoBackupChannelConfig
  ) => (
    <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-300">
          الجدول الزمني للتكرار:
        </span>
        <span className="font-bold text-[#0B2C78] dark:text-blue-300">
          {formatIntervalLabelArabic(config)}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        {FREQUENCY_OPTIONS.map((opt) => {
          const active = config.frequency === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() =>
                onUpdateChannel(channelId, {
                  frequency: opt.id,
                  customDays:
                    opt.id === 'every_24h'
                      ? 1
                      : opt.id === 'weekly'
                        ? 7
                        : opt.id === 'monthly'
                          ? 30
                          : config.customDays,
                  customHours: opt.id === 'custom' ? config.customHours : 0,
                })
              }
              className={`min-h-[38px] px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0B2C78] border-[#0B2C78] text-white'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {config.frequency === 'custom' && (
        <div className="grid grid-cols-2 gap-3 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              عدد الأيام (0 – 365)
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={config.customDays}
              onChange={(e) =>
                onUpdateChannel(channelId, {
                  frequency: 'custom',
                  customDays: Math.max(0, Math.min(365, Number(e.target.value) || 0)),
                })
              }
              dir="ltr"
              className="w-full min-h-[40px] px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 text-center"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              عدد الساعات (0 – 23)
            </label>
            <input
              type="number"
              min={0}
              max={23}
              value={config.customHours}
              onChange={(e) =>
                onUpdateChannel(channelId, {
                  frequency: 'custom',
                  customHours: Math.max(0, Math.min(23, Number(e.target.value) || 0)),
                })
              }
              dir="ltr"
              className="w-full min-h-[40px] px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-mono text-slate-900 dark:text-slate-100 text-center"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>آخر نسخة: {formatScheduleDateArabic(config.lastRunAt)}</span>
        <span>
          الموعد القادم:{' '}
          {config.enabled ? formatScheduleDateArabic(config.nextRunAt) : 'متوقف'}
        </span>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auto-backup-schedule-title"
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-l from-[#0B2C78] to-[#1342AC] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h2 id="auto-backup-schedule-title" className="text-base font-bold truncate">
                نسخة احتياطية تلقائية
              </h2>
              <p className="text-xs text-blue-100/90 mt-0.5 truncate">
                اختر وجهات النسخ الاحتياطي التلقائي والمدة الزمنية بالأيام والساعات
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة النسخ التلقائي"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4">
          {statusMessage && (
            <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-200 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Option 1: Automatic Backup to Phone Internal Storage */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    1. نسخة تلقائية للهاتف (التخزين الداخلي)
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    يحفظ نسخة احتياطية مشفرة تلقائياً حسب المدة المحددة مع إمكانية تصديرها لمجلد التخزين الداخلي.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={schedule.localStorageDevice.enabled}
                aria-label="تفعيل النسخ التلقائي للهاتف"
                onClick={() =>
                  onUpdateChannel('localStorageDevice', {
                    enabled: !schedule.localStorageDevice.enabled,
                  })
                }
                className="shrink-0 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  dir="ltr"
                  className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center ${
                    schedule.localStorageDevice.enabled
                      ? 'bg-emerald-600 justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>

            {renderDurationControls('localStorageDevice', schedule.localStorageDevice)}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => onRunChannelNow('localStorageDevice')}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>حفظ وتصدير للتخزين الداخلي الآن</span>
              </button>
            </div>
          </section>

          {/* Option 2: Automatic Backup to Google Drive */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center shrink-0">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    2. نسخة احتياطية تلقائية لجوجل درايف
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    يرفع نسخة مشفرة لجهات الاتصال إلى مساحة تخزين Google Drive لاسترجاعها عند فقدان الهاتف أو تغييره.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={schedule.googleDrive.enabled}
                aria-label="إعداد جدول النسخ التلقائي لجوجل درايف"
                onClick={() => onRunChannelNow('googleDrive')}
                className="shrink-0 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  dir="ltr"
                  className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center ${
                    schedule.googleDrive.enabled
                      ? 'bg-[#0B2C78] justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>

            {renderDurationControls('googleDrive', schedule.googleDrive)}

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-3 py-2.5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
              {GOOGLE_DRIVE_DISABLED_NOTICE}
            </div>
          </section>

          {/* Option 3: Automatic Backup to Email */}
          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    3. نسخة احتياطية تلقائية للبريد الإلكتروني
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    يذكّرك عند حلول الموعد ويجهز الملف المشفر لإرساله عبر تطبيق البريد الإلكتروني بموافقتك.
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={schedule.email.enabled}
                aria-label="تفعيل النسخ التلقائي للبريد الإلكتروني"
                onClick={() =>
                  onUpdateChannel('email', {
                    enabled: !schedule.email.enabled,
                  })
                }
                className="shrink-0 cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  dir="ltr"
                  className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center ${
                    schedule.email.enabled
                      ? 'bg-purple-700 justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                البريد المستلم للنسخة المجدولة
              </label>
              <input
                type="email"
                value={schedule.email.recipientEmail ?? ''}
                onChange={(e) =>
                  onUpdateChannel('email', { recipientEmail: e.target.value })
                }
                dir="ltr"
                placeholder="name@example.com"
                className="w-full min-h-[42px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            {renderDurationControls('email', schedule.email)}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => onRunChannelNow('email')}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>تجهيز وإرسال بالبريد الآن</span>
              </button>
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            جهات الاتصال الآمنة تبقى معزولة محلياً ولا تُرفع سحابياً إلا إذا اخترت تصديرها يدوياً.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl cursor-pointer shrink-0"
          >
            حفظ وإغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
