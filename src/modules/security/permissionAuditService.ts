import { AppPermissionAudit } from '../../types/contacts';

export const SECURITY_SIMULATION_DISCLOSURE =
  'توضيح مهم: هذا القسم محاكاة لواجهة فحص صلاحيات التطبيقات لأغراض التخطيط والاختبار. في تطبيق أندرويد الأصلي، سيتم فحص الحزم المصرح لها بالوصول إلى جهات الاتصال وفق قيود ظهور الحزم (Package Visibility)، مع توجيه المستخدم لإعدادات النظام، دون ادعاء القدرة على منع تطبيق آخر يملك صلاحية النظام من قراءة قاعدة جهات الاتصال المشتركة.';

export function toggleSimulatedAppRevoke(
  apps: AppPermissionAudit[],
  packageId: string
): { nextApps: AppPermissionAudit[]; target: AppPermissionAudit | null } {
  const target = apps.find((a) => a.packageId === packageId) ?? null;
  if (!target) return { nextApps: apps, target: null };
  const nextApps = apps.map((a) =>
    a.packageId === packageId ? { ...a, revoked: !a.revoked } : a
  );
  return { nextApps, target: { ...target, revoked: !target.revoked } };
}
