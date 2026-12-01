import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Brush,
  CalendarClock,
  ChevronLeft,
  CloudUpload,
  Download,
  Info,
  Lock,
  Moon,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  ShieldQuestion,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import { DuplicateCleaner } from '../../components/DuplicateCleaner';
import { SecurityAuditor } from '../../components/SecurityAuditor';
import { VaultProtection } from '../../components/VaultProtection';
import {
  countEnabledAutoBackupChannels,
  formatIntervalLabelArabic,
} from '../backup/autoBackupScheduler';
import { NativePermissionStatus } from '../native/androidContactsBridge';
import {
  resolveAppTrustStatus,
  summarizeDeletionThreatApps,
} from '../security/permissionAuditService';
import {
  AppPermissionAudit,
  AppTrustPolicy,
  AutoBackupChannelConfig,
  AutoBackupChannelId,
  AutoBackupScheduleState,
  ContactRecord,
  DeletedContactEntry,
  DuplicateGroup,
  LocalBackupEntry,
  MergeUndoSnapshot,
  PinLockConfig,
  SettingsSubScreen,
  WatchdogEvent,
} from '../../types/contacts';
import { ContactSortMode } from '../contacts/contactService';
import { AutoBackupSchedulePanel } from './AutoBackupSchedulePanel';
import { BackupRestoreScreen } from './BackupRestoreScreen';

interface SettingsScreenProps {
  activeSubScreen: SettingsSubScreen;
  onSelectSubScreen: (sub: SettingsSubScreen) => void;
  onBackToContacts: () => void;

  // Overview stats & preferences
  contacts: ContactRecord[];
  protectedCount: number;
  duplicateCount: number;
  highRiskAppsCount: number;
  lastBackupDate: string | null;
  sortMode: ContactSortMode;
  favoritesOnly: boolean;
  withPhotoOnly: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenSortModal: () => void;
  onTriggerImportVcf: () => void;
  onExportVcf: () => void;
  onResetDemoData: () => void;
  onLoadDemoData?: () => void;
  isNativeAndroid?: boolean;
  syncingNative?: boolean;
  nativePermissions?: NativePermissionStatus | null;
  onSyncNativeDevice?: () => void;
  onRequestNativePermissions?: () => void;

  // Duplicate Cleaner handlers
  lastUndoSnapshot: MergeUndoSnapshot | null;
  onMergeGroup: (group: DuplicateGroup) => void;
  onMergeAllSafe: (groups: DuplicateGroup[]) => void;
  onUndoLastMerge: () => void;
  onRemoveBrokenEntry: (contactId: string) => void;
  onNormalizeAllPhones: () => void;

  // Vault & Protection handlers
  deletedBin: DeletedContactEntry[];
  events: WatchdogEvent[];
  autoRestore: boolean;
  pinLock: PinLockConfig | null;
  vaultUnlocked: boolean;
  vaultSnapshot: { savedAt: string; contacts: ContactRecord[] } | null;
  onSavePinLock: (config: PinLockConfig | null) => void;
  onSetVaultUnlocked: (unlocked: boolean) => void;
  onSaveVaultSnapshot: () => void;
  onToggleAutoRestore: () => void;
  onSimulateExternalDelete: (count: number) => void;
  onRestoreDeleted: (contactId: string) => void;
  onRestoreAllDeleted: () => void;

  // Backup & Restore handlers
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
  onRestoreContacts: (nextContacts: ContactRecord[], summaryText: string) => void;

  // Security Auditor & Trust Controls
  apps: AppPermissionAudit[];
  scanningApps?: boolean;
  onSetAppTrustPolicy: (packageId: string, policy: AppTrustPolicy) => void;
  onOpenAndroidAppSettings?: (packageId: string) => void;
  onScanInstalledApps?: () => void;
}

function formatArabicDateShort(iso: string | null): string {
  if (!iso) return 'لا توجد بعد';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'لا توجد بعد';
  return date.toLocaleDateString('ar-EG', {
    month: 'short',
    day: 'numeric',
  });
}

function formatSortModeLabel(mode: ContactSortMode): string {
  switch (mode) {
    case 'first_name':
      return 'حسب الاسم الأول';
    case 'date_added':
      return 'حسب تاريخ الإضافة';
    case 'alpha_desc':
      return 'أبجدي تنازلي (ي - أ)';
    case 'vault_first':
      return 'المحمية أولاً';
    case 'recent':
      return 'الأحدث تعديلاً';
    case 'alpha_asc':
    default:
      return 'أبجدي (أ - ي)';
  }
}

const SUBSCREEN_TABS: Array<{
  id: Exclude<SettingsSubScreen, 'menu'>;
  label: string;
}> = [
  { id: 'vault', label: 'الخزنة والحماية' },
  { id: 'security', label: 'صلاحيات التطبيقات' },
  { id: 'backup', label: 'النسخ الاحتياطي' },
  { id: 'duplicates', label: 'تنظيف المكرر' },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  activeSubScreen,
  onSelectSubScreen,
  onBackToContacts,
  contacts,
  protectedCount,
  duplicateCount,
  highRiskAppsCount,
  lastBackupDate,
  sortMode,
  favoritesOnly,
  withPhotoOnly,
  darkMode,
  onToggleDarkMode,
  onOpenSortModal,
  onTriggerImportVcf,
  onExportVcf,
  onResetDemoData,
  onLoadDemoData,
  isNativeAndroid = false,
  syncingNative = false,
  nativePermissions,
  onSyncNativeDevice,
  onRequestNativePermissions,
  lastUndoSnapshot,
  onMergeGroup,
  onMergeAllSafe,
  onUndoLastMerge,
  onRemoveBrokenEntry,
  onNormalizeAllPhones,
  deletedBin,
  events,
  autoRestore,
  pinLock,
  vaultUnlocked,
  vaultSnapshot,
  onSavePinLock,
  onSetVaultUnlocked,
  onSaveVaultSnapshot,
  onToggleAutoRestore,
  onSimulateExternalDelete,
  onRestoreDeleted,
  onRestoreAllDeleted,
  backups,
  autoBackup,
  onToggleAutoBackup,
  autoBackupSchedule,
  onUpdateAutoBackupScheduleChannel,
  onRunScheduledBackupChannel,
  onCreateBackup,
  onDeleteBackup,
  onRestoreContacts,
  apps,
  scanningApps = false,
  onSetAppTrustPolicy,
  onOpenAndroidAppSettings,
  onScanInstalledApps,
}) => {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [schedulePanelOpen, setSchedulePanelOpen] = useState(false);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleStatusMsg, setScheduleStatusMsg] = useState('');
  const [scheduleErrorMsg, setScheduleErrorMsg] = useState('');
  const enabledScheduleCount = countEnabledAutoBackupChannels(autoBackupSchedule);
  const totalCount = contacts.length;
  const pendingDeletedCount = useMemo(
    () => deletedBin.filter((d) => !d.restored).length,
    [deletedBin]
  );

  const appTrustSummary = useMemo(() => {
    let trusted = 0;
    let restricted = 0;
    for (const a of apps) {
      const p = resolveAppTrustStatus(a);
      if (p === 'trusted') trusted++;
      else if (p === 'restricted') restricted++;
    }
    const threatCount = summarizeDeletionThreatApps(apps).length;
    return { trusted, restricted, threatCount };
  }, [apps]);

  // Sub-screens inside Settings (vault | security | backup | duplicates)
  if (activeSubScreen !== 'menu') {
    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectSubScreen('menu')}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#0B2C78] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-xl transition-colors self-start sm:self-auto cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            <span>الرجوع إلى الضبط</span>
          </button>

          <nav
            aria-label="أقسام الضبط التفصيلية"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBSCREEN_TABS.map((tab) => {
              const active = activeSubScreen === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectSubScreen(tab.id)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0B2C78] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>

        {activeSubScreen === 'duplicates' && (
          <DuplicateCleaner
            contacts={contacts}
            lastUndoSnapshot={lastUndoSnapshot}
            onMergeGroup={onMergeGroup}
            onMergeAllSafe={onMergeAllSafe}
            onUndoLastMerge={onUndoLastMerge}
            onRemoveBrokenEntry={onRemoveBrokenEntry}
            onNormalizeAllPhones={onNormalizeAllPhones}
          />
        )}

        {activeSubScreen === 'vault' && (
          <VaultProtection
            contacts={contacts}
            deletedBin={deletedBin}
            events={events}
            autoRestore={autoRestore}
            pinLock={pinLock}
            vaultUnlocked={vaultUnlocked}
            vaultSnapshot={vaultSnapshot}
            isNativeAndroid={isNativeAndroid}
            nativePermissions={nativePermissions}
            onRequestNativePermissions={onRequestNativePermissions}
            onSyncNativeDevice={onSyncNativeDevice}
            onSavePinLock={onSavePinLock}
            onSetVaultUnlocked={onSetVaultUnlocked}
            onSaveVaultSnapshot={onSaveVaultSnapshot}
            onToggleAutoRestore={onToggleAutoRestore}
            onSimulateExternalDelete={onSimulateExternalDelete}
            onRestoreDeleted={onRestoreDeleted}
            onRestoreAllDeleted={onRestoreAllDeleted}
          />
        )}

        {activeSubScreen === 'backup' && (
          <BackupRestoreScreen
            contacts={contacts}
            backups={backups}
            autoBackup={autoBackup}
            onToggleAutoBackup={onToggleAutoBackup}
            autoBackupSchedule={autoBackupSchedule}
            onUpdateAutoBackupScheduleChannel={onUpdateAutoBackupScheduleChannel}
            onRunScheduledBackupChannel={onRunScheduledBackupChannel}
            onCreateBackup={onCreateBackup}
            onDeleteBackup={onDeleteBackup}
            onRestoreContacts={onRestoreContacts}
          />
        )}

        {activeSubScreen === 'security' && (
          <SecurityAuditor
            apps={apps}
            events={events}
            autoRestore={autoRestore}
            protectedCount={protectedCount}
            pendingDeletedCount={pendingDeletedCount}
            isNativeAndroid={isNativeAndroid}
            scanningApps={scanningApps}
            onSetAppTrustPolicy={onSetAppTrustPolicy}
            onOpenAndroidAppSettings={onOpenAndroidAppSettings}
            onScanInstalledApps={onScanInstalledApps}
            onToggleAutoRestore={onToggleAutoRestore}
            onTestDeletionMonitor={() => onSimulateExternalDelete(1)}
            onOpenVaultScreen={() => onSelectSubScreen('vault')}
          />
        )}
      </div>
    );
  }

  const activeFilterDetails = [
    formatSortModeLabel(sortMode),
    favoritesOnly ? 'المفضلة فقط' : null,
    withPhotoOnly ? 'بصورة فقط' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Top Hero & Quick Stats */}
      <div className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">الإعدادات والنسخ الاحتياطي</h1>
              <p className="text-xs text-blue-100/90 mt-0.5">
                العرض والتنظيم، الحماية وصلاحيات التطبيقات، والنسخ الاحتياطي
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToContacts}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
            <span>جهات الاتصال</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-white/15">
          <div className="bg-white/10 rounded-2xl p-3">
            <div className="text-[11px] text-blue-100/80">الأسماء المسجلة</div>
            <div className="text-lg font-bold text-white tabular-nums mt-0.5">
              {totalCount}
            </div>
          </div>
          <div className="bg-white/10 rounded-2xl p-3">
            <div className="text-[11px] text-blue-100/80">مؤمّنة في الخزنة</div>
            <div className="text-lg font-bold text-emerald-300 tabular-nums mt-0.5">
              {protectedCount}
            </div>
          </div>
          <div className="bg-white/10 rounded-2xl p-3">
            <div className="text-[11px] text-blue-100/80">مجموعات مكررة</div>
            <div className="text-lg font-bold text-amber-300 tabular-nums mt-0.5">
              {duplicateCount}
            </div>
          </div>
          <div className="bg-white/10 rounded-2xl p-3">
            <div className="text-[11px] text-blue-100/80">آخر نسخة احتياطية</div>
            <div className="text-sm font-bold text-white mt-1 tabular-nums">
              {formatArabicDateShort(lastBackupDate)}
            </div>
          </div>
        </div>
      </div>

      {/* Section 1: Appearance & Contacts Organization */}
      <section className="space-y-2">
        <div className="px-1 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#0B2C78] dark:text-blue-400" />
          <span>1. المظهر وتنظيم جهات الاتصال</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <button
            type="button"
            role="switch"
            aria-checked={darkMode}
            onClick={onToggleDarkMode}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  darkMode
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {darkMode ? (
                  <Moon className="w-5 h-5" />
                ) : (
                  <Sun className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  الوضع المظلم للتطبيق
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {darkMode
                    ? 'مفعّل — مظهر داكن مريح للعين'
                    : 'الوضع الفاتح مفعّل حالياً'}
                </div>
              </div>
            </div>

            <span
              aria-hidden="true"
              dir="ltr"
              className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center shrink-0 ${
                darkMode
                  ? 'bg-emerald-600 justify-end'
                  : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs transition-transform" />
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSortModal}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                <ArrowUpDown className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ترتيب وفرز جهات الاتصال
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  الحالي: {activeFilterDetails}
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onSelectSubScreen('duplicates')}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-[#0070F3] dark:text-sky-300 flex items-center justify-center shrink-0">
                <Brush className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  تنظيف المكرر والبطاقات الفارغة
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {duplicateCount > 0
                    ? `${duplicateCount} مجموعة بحاجة للمراجعة والدمج`
                    : 'القائمة نظيفة من التكرارات'}
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Section 2: Security, Vault & App Permissions */}
      <section className="space-y-2">
        <div className="px-1 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>2. الخصوصية، الخزنة، وصلاحيات التطبيقات</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => onSelectSubScreen('vault')}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  الخزنة المشفّرة ومراقبة الحذف
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {pinLock?.enabled ? 'رمز PIN مفعّل' : 'بدون رمز PIN'} ·{' '}
                  {autoRestore ? 'الاستعادة التلقائية مفعّلة' : 'الاستعادة اليدوية'} ·{' '}
                  {pendingDeletedCount} بسلة الحماية
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => onSelectSubScreen('security')}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 flex items-center justify-center shrink-0">
                <ShieldQuestion className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  صلاحيات التطبيقات وحجب الوصول ورصد الحذف
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {appTrustSummary.trusted} موثوقة · {appTrustSummary.restricted} مقيدة ·{' '}
                  {appTrustSummary.threatCount > 0 || highRiskAppsCount > 0
                    ? `${Math.max(appTrustSummary.threatCount, highRiskAppsCount)} تطبيق يتطلب المراجعة`
                    : 'لا توجد تنبيهات خطيرة'}
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>
        </div>
      </section>

      {/* Section 3: Backup & Data Exchange */}
      <section className="space-y-2">
        <div className="px-1 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
          <CloudUpload className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>3. النسخ الاحتياطي وتبادل البيانات</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => onSelectSubScreen('backup')}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <CloudUpload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  النسخ الاحتياطي المشفر والاستعادة
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {backups.length} نسخة محلية ·{' '}
                  {autoBackup ? 'النسخ التلقائي مفعل' : 'النسخ اليدوي'} · تصدير لمجلد ومشاركة بالبريد
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              setScheduleStatusMsg('');
              setScheduleErrorMsg('');
              setSchedulePanelOpen(true);
            }}
            className="w-full min-h-[60px] hover:bg-slate-50 dark:hover:bg-slate-800/60 px-4 py-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  نسخة احتياطية تلقائية
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {enabledScheduleCount > 0
                    ? `${enabledScheduleCount} قناة مجدولة · الهاتف: ${formatIntervalLabelArabic(autoBackupSchedule.localStorageDevice)}`
                    : 'جدولة للتخزين الداخلي أو جوجل درايف أو البريد (24 ساعة / أسبوع / شهر)'}
                </div>
              </div>
            </div>
            <ChevronLeft className="w-5 h-5 text-slate-400 shrink-0" />
          </button>

          {isNativeAndroid && onSyncNativeDevice && (
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    مزامنة جهات الاتصال وسجل الهاتف الحقيقية
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    قراءة الأسماء وسجل المكالمات من نظام أندرويد وتأمينها في الخزنة
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onSyncNativeDevice}
                disabled={syncingNative}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingNative ? 'animate-spin' : ''}`}
                />
                <span>{syncingNative ? 'جاري المزامنة...' : 'مزامنة الآن'}</span>
              </button>
            </div>
          )}

          <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  تبادل جهات الاتصال (ملفات VCF)
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  استيراد ملف vCard من الذاكرة الداخلية أو تصدير القائمة الحالية
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onTriggerImportVcf}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>استيراد</span>
              </button>

              <button
                type="button"
                onClick={onExportVcf}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: System & About */}
      <section className="space-y-2">
        <div className="px-1 flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
          <Info className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
          <span>4. النظام والمعلومات</span>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Info className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  حول Adnan Call
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  الإصدار 1.0.0 · تخزين محلي مشفر AES-256-GCM
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onLoadDemoData && (
                <button
                  type="button"
                  onClick={onLoadDemoData}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>تحميل بيانات تجريبية</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmResetOpen((prev) => !prev)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-700 dark:hover:text-red-300 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>مسح البيانات</span>
              </button>
            </div>
          </div>

          {confirmResetOpen && (
            <div className="bg-amber-50 dark:bg-amber-950/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs font-medium text-amber-950 dark:text-amber-200">
                هل تريد مسح جميع البيانات المحلية المحفوظة والبدء بقائمة نظيفة؟
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onResetDemoData();
                    setConfirmResetOpen(false);
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
                >
                  تأكيد الضبط
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(false)}
                  className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      <AutoBackupSchedulePanel
        open={schedulePanelOpen}
        schedule={autoBackupSchedule}
        busy={scheduleBusy}
        statusMessage={scheduleStatusMsg}
        errorMessage={scheduleErrorMsg}
        onClose={() => setSchedulePanelOpen(false)}
        onUpdateChannel={(channelId, patch) => {
          setScheduleErrorMsg('');
          onUpdateAutoBackupScheduleChannel(channelId, patch);
        }}
        onRunChannelNow={async (channelId) => {
          setScheduleStatusMsg('');
          setScheduleErrorMsg('');
          if (channelId === 'googleDrive') {
            setScheduleErrorMsg(
              'يجب إكمال تفعيل ربط Google Drive على مشروع سحابة صالح أولاً قبل تفعيل الرفع السحابي التلقائي.'
            );
            return;
          }
          setScheduleBusy(true);
          try {
            await onRunScheduledBackupChannel(
              channelId,
              channelId === 'email' ? autoBackupSchedule.email.recipientEmail : undefined
            );
            setScheduleStatusMsg(
              channelId === 'localStorageDevice'
                ? 'تم حفظ وتصدير النسخة المشفرة للتخزين الداخلي وتحديث موعد الجدول التالي.'
                : 'تم تجهيز النسخة المشفرة للبريد الإلكتروني وتحديث موعد الجدول التالي.'
            );
          } catch (err) {
            setScheduleErrorMsg(
              err instanceof Error ? err.message : 'تعذر تنفيذ النسخة المجدولة.'
            );
          } finally {
            setScheduleBusy(false);
          }
        }}
      />
    </div>
  );
};
