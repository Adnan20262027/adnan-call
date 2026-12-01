import React from 'react';
import { CheckCircle2, Info, Lock, ShieldAlert } from 'lucide-react';
import { AppPermissionAudit } from '../types/contacts';
import { SECURITY_SIMULATION_DISCLOSURE } from '../modules/security/permissionAuditService';

interface SecurityAuditorProps {
  apps: AppPermissionAudit[];
  onToggleRevoke: (packageId: string) => void;
}

export const SecurityAuditor: React.FC<SecurityAuditorProps> = ({
  apps,
  onToggleRevoke,
}) => {
  const highRiskActive = apps.filter(
    (a) => a.riskLevel === 'high' && !a.revoked
  ).length;

  return (
    <div className="space-y-6">
      {/* Architecture & Simulation Disclosure Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#0B2C78] dark:text-blue-300">
            فحص صلاحيات التطبيقات (محاكاة)
          </h2>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 tabular-nums">
            تطبيقات عالية الخطورة نشطة (محاكاة):{' '}
            <strong
              className={
                highRiskActive > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }
            >
              {highRiskActive}
            </strong>
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#0B2C78] dark:text-blue-300 shrink-0 mt-0.5" />
          <span>{SECURITY_SIMULATION_DISCLOSURE}</span>
        </div>
      </div>

      {/* App Permissions Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 font-medium">
              <tr>
                <th className="py-3 px-4">التطبيق</th>
                <th className="py-3 px-4">الصلاحيات الممنوحة</th>
                <th className="py-3 px-4">مستوى الخطورة</th>
                <th className="py-3 px-4">آخر وصول</th>
                <th className="py-3 px-4 text-left">محاكاة الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {apps.map((app) => (
                <tr
                  key={app.packageId}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-3.5 px-4 align-top">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {app.appName}
                    </div>
                    <div className="font-mono text-xs text-slate-400 dark:text-slate-500 mt-0.5">
                      {app.packageId}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">{app.note}</div>
                  </td>

                  <td className="py-3.5 px-4 align-top">
                    <div className="font-mono text-xs text-slate-700 dark:text-slate-300 space-y-0.5">
                      {app.revoked ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-sans font-medium">
                          مقيد في المحاكاة (توجيه لإعدادات النظام)
                        </span>
                      ) : (
                        app.permissions.map((perm) => (
                          <div key={perm}>{perm}</div>
                        ))
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-4 align-top text-xs">
                    {app.revoked ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>تمت المراجعة</span>
                      </span>
                    ) : app.riskLevel === 'high' ? (
                      <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-semibold">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>خطر مرتفع (قراءة مع إنترنت)</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                        <Lock className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                        <span>موثوق / اعتيادي</span>
                      </span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 align-top text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {app.lastAccessed}
                  </td>

                  <td className="py-3.5 px-4 align-top text-left">
                    <button
                      type="button"
                      onClick={() => onToggleRevoke(app.packageId)}
                      className={`min-h-[38px] px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                        app.revoked
                          ? 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                          : 'bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900'
                      }`}
                    >
                      {app.revoked
                        ? 'إعادة الحالة (تجربة)'
                        : 'محاكاة مراجعة الصلاحية'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
