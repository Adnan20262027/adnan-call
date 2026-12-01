import React, { useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  ExternalLink,
  Info,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AppPermissionAudit,
  AppTrustPolicy,
  WatchdogEvent,
} from '../types/contacts';
import {
  resolveAppTrustStatus,
  SECURITY_SIMULATION_DISCLOSURE,
  summarizeDeletionThreatApps,
} from '../modules/security/permissionAuditService';

interface SecurityAuditorProps {
  apps: AppPermissionAudit[];
  events: WatchdogEvent[];
  autoRestore: boolean;
  protectedCount: number;
  pendingDeletedCount: number;
  isNativeAndroid?: boolean;
  scanningApps?: boolean;
  onSetAppTrustPolicy: (packageId: string, policy: AppTrustPolicy) => void;
  onOpenAndroidAppSettings?: (packageId: string) => void;
  onScanInstalledApps?: () => void;
  onToggleAutoRestore: () => void;
  onTestDeletionMonitor?: () => void;
  onOpenVaultScreen?: () => void;
}

type AppFilterTab = 'all' | 'unreviewed' | 'restricted' | 'trusted';

export const SecurityAuditor: React.FC<SecurityAuditorProps> = ({
  apps,
  events,
  autoRestore,
  protectedCount,
  pendingDeletedCount,
  isNativeAndroid = false,
  scanningApps = false,
  onSetAppTrustPolicy,
  onOpenAndroidAppSettings,
  onScanInstalledApps,
  onToggleAutoRestore,
  onTestDeletionMonitor,
  onOpenVaultScreen,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<AppFilterTab>('all');

  const counts = useMemo(() => {
    let trusted = 0;
    let restricted = 0;
    let unreviewed = 0;
    for (const app of apps) {
      const policy = resolveAppTrustStatus(app);
      if (policy === 'trusted') trusted++;
      else if (policy === 'restricted') restricted++;
      else unreviewed++;
    }
    return { trusted, restricted, unreviewed };
  }, [apps]);

  const deletionThreats = useMemo(() => summarizeDeletionThreatApps(apps), [apps]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      const policy = resolveAppTrustStatus(app);
      if (filterTab !== 'all' && policy !== filterTab) return false;
      if (!q) return true;
      return (
        app.appName.toLowerCase().includes(q) ||
        app.packageId.toLowerCase().includes(q)
      );
    });
  }, [apps, filterTab, searchQuery]);

  const monitorEvents = useMemo(() => events.slice(0, 10), [events]);

  return (
    <div className="space-y-5">
      {/* 1. Shield Header & Live Deletion Monitor Control */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[#0B2C78] dark:text-blue-300 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>صلاحيات التطبيقات وحجب الوصول ورصد الحذف</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              امنح الثقة للتطبيقات الضرورية مثل واتساب، وقيّد أو احجب التطبيقات غير المصرح لها مع مراقبة محاولات الحذف الفورية.
            </p>
          </div>

          {isNativeAndroid && onScanInstalledApps && (
            <button
              type="button"
              onClick={onScanInstalledApps}
              disabled={scanningApps}
              className="min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${scanningApps ? 'animate-spin' : ''}`}
              />
              <span>
                {scanningApps ? 'جاري فحص التطبيقات...' : 'فحص تطبيقات الهاتف'}
              </span>
            </button>
          )}
        </div>

        {/* Summary Metrics Strip (Unboxed Tabular Numerals) */}
        <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              تطبيقات موثوقة
            </div>
            <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400 tabular-nums mt-0.5">
              {counts.trusted}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              مقيدة / محجوبة
            </div>
            <div className="text-lg font-bold text-[#0B2C78] dark:text-blue-300 tabular-nums mt-0.5">
              {counts.restricted}
            </div>
          </div>
          <div className="bg-slate-50 dark:bg-slate-800/70 rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              صلاحية حذف بدون ثقة
            </div>
            <div
              className={`text-lg font-bold tabular-nums mt-0.5 ${
                deletionThreats.length > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {deletionThreats.length}
            </div>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0 mt-0.5" />
          <span>{SECURITY_SIMULATION_DISCLOSURE}</span>
        </div>
      </section>

      {/* 2. Real-time Deletion & Tampering Monitor Radar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
          <div className="space-y-0.5">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>أداة رصد ومراقبة محاولات حذف جهات الاتصال</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {protectedCount} جهة محمية تحت المراقبة · {pendingDeletedCount} بانتظار المراجعة في سلة الحماية
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={autoRestore}
            onClick={onToggleAutoRestore}
            className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer self-start sm:self-auto"
          >
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
              {autoRestore ? 'الرصد والاستعادة نشطان' : 'الرصد متوقف'}
            </span>
            <span
              aria-hidden="true"
              dir="ltr"
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                autoRestore
                  ? 'bg-emerald-600 justify-end'
                  : 'bg-slate-300 dark:bg-slate-600 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        </div>

        {/* Apps capable of deleting contacts (WRITE_CONTACTS) without Trusted status */}
        {deletionThreats.length > 0 ? (
          <div className="bg-red-50/70 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-red-800 dark:text-red-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>
                تحذير الرصد: {deletionThreats.length} تطبيق يملك صلاحية تعديل وحذف جهات اتصالك ولم تمنحه الثقة
              </span>
            </div>
            <div className="divide-y divide-red-200/70 dark:divide-red-900/50">
              {deletionThreats.slice(0, 4).map((app) => (
                <div
                  key={app.packageId}
                  className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {app.appName}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {app.packageId}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSetAppTrustPolicy(app.packageId, 'restricted')}
                      className="min-h-[34px] px-3 py-1 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      تقييد وحجب الآن
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetAppTrustPolicy(app.packageId, 'trusted')}
                      className="min-h-[34px] px-3 py-1 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      منح ثقة
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 rounded-xl px-3.5 py-3 flex items-center gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              ممتاز: جميع التطبيقات التي تملك صلاحية تعديل أو حذف جهات الاتصال إما موثوقة أو مقيدة.
            </span>
          </div>
        )}

        {/* Recent Deletion & Security Event Log + Quick Actions */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
              سجل الرصد والتنبيهات الأخيرة ({monitorEvents.length})
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {onTestDeletionMonitor && (
                <button
                  type="button"
                  onClick={onTestDeletionMonitor}
                  className="min-h-[36px] px-3 py-1.5 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  اختبار رصد محاولة حذف
                </button>
              )}
              {onOpenVaultScreen && (
                <button
                  type="button"
                  onClick={onOpenVaultScreen}
                  className="min-h-[36px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  فتح سلة الحماية والخزنة
                </button>
              )}
            </div>
          </div>

          {monitorEvents.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
              لم تُرصد أي محاولات حذف خارجية حتى الآن.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-52 overflow-y-auto">
              {monitorEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div
                      className={`font-semibold ${
                        ev.severity === 'critical'
                          ? 'text-red-700 dark:text-red-400'
                          : ev.severity === 'warning'
                          ? 'text-amber-800 dark:text-amber-300'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {ev.title}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      {ev.details}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(ev.timestamp).toLocaleTimeString('ar-SA', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. Apps Trust & Access Firewall List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#0B2C78] dark:text-blue-300" />
              <span>التحكم بثقة التطبيقات وحجب الوصول ({apps.length})</span>
            </h3>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم التطبيق (مثل WhatsApp)..."
                className="w-full min-h-[40px] pr-9 pl-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
              {(
                [
                  { id: 'all', label: `الكل (${apps.length})` },
                  { id: 'unreviewed', label: `تحتاج مراجعة (${counts.unreviewed})` },
                  { id: 'restricted', label: `مقيدة (${counts.restricted})` },
                  { id: 'trusted', label: `موثوقة (${counts.trusted})` },
                ] as const
              ).map((tab) => {
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-[#0B2C78] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {filteredApps.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            لا توجد تطبيقات مطابقة للتصفية الحالية.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredApps.map((app) => {
              const policy = resolveAppTrustStatus(app);
              const isTrusted = policy === 'trusted';
              const isRestricted = policy === 'restricted';
              const hasWrite = app.permissions.includes('WRITE_CONTACTS');
              const osStillGranted = app.osContactsGranted !== false;

              return (
                <article
                  key={app.packageId}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {app.appName}
                      </h4>
                      <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        {app.packageId}
                      </span>
                    </div>

                    {/* Explicit Status Line (Color + Icon + Text, Zero Pills) */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      {isTrusted ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>تطبيق موثوق ومسموح له</span>
                        </span>
                      ) : isRestricted ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-red-700 dark:text-red-400">
                          <Ban className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isNativeAndroid && !osStillGranted
                              ? 'محجوب ومغلق في النظام'
                              : 'مقيد ومحجوب في الخزنة'}
                          </span>
                        </span>
                      ) : app.riskLevel === 'high' || hasWrite ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>يملك صلاحية حذف/تعديل — بانتظار قرارك</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>قيد المراجعة</span>
                        </span>
                      )}

                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {app.permissions.join(' · ')}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {app.lastAccessed}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {app.note}
                    </p>
                  </div>

                  {/* Interactive Trust / Block Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isTrusted && (
                      <button
                        type="button"
                        onClick={() => onSetAppTrustPolicy(app.packageId, 'trusted')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>منح ثقة</span>
                      </button>
                    )}

                    {!isRestricted && (
                      <button
                        type="button"
                        onClick={() => onSetAppTrustPolicy(app.packageId, 'restricted')}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-950 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ShieldOff className="w-3.5 h-3.5" />
                        <span>تقييد وحجب</span>
                      </button>
                    )}

                    {isRestricted && onOpenAndroidAppSettings && (
                      <button
                        type="button"
                        onClick={() => onOpenAndroidAppSettings(app.packageId)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>
                          {isNativeAndroid
                            ? osStillGranted
                              ? 'إغلاق الإذن في أندرويد'
                              : 'إعدادات التطبيق'
                            : 'توجيه إعدادات أندرويد'}
                        </span>
                      </button>
                    )}

                    {(isTrusted || isRestricted) && (
                      <button
                        type="button"
                        onClick={() => onSetAppTrustPolicy(app.packageId, 'unreviewed')}
                        className="min-h-[40px] px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                      >
                        إلغاء التصنيف
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
