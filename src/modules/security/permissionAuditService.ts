import { AppPermissionAudit, AppTrustPolicy } from '../../types/contacts';

export const SECURITY_SIMULATION_DISCLOSURE =
  'درع حماية الصلاحيات: على هاتف أندرويد، يفحص Adnan Call التطبيقات المثبتة التي تملك إذن قراءة أو حذف جهات الاتصال. يمكنك منح الثقة للتطبيقات الضرورية مثل واتساب، أو تقييد وحجب التطبيقات المشبوهة وإغلاق إذنها مباشرة من إعدادات النظام، بينما تبقى «جهات الاتصال الآمنة» معزولة تماماً عن جميع التطبيقات.';

const DEFAULT_TRUSTED_PACKAGES = new Set<string>([
  'com.whatsapp',
  'com.whatsapp.messenger',
  'com.whatsapp.w4b',
  'org.telegram.messenger',
  'org.thoughtcrime.securesms',
  'com.google.android.dialer',
  'com.android.dialer',
  'com.android.contacts',
  'com.google.android.contacts',
  'com.samsung.android.dialer',
  'com.samsung.android.app.contacts',
]);

export function resolveAppTrustStatus(app: AppPermissionAudit): AppTrustPolicy {
  if (
    app.trustStatus === 'trusted' ||
    app.trustStatus === 'restricted' ||
    app.trustStatus === 'unreviewed'
  ) {
    return app.trustStatus;
  }
  if (app.revoked) return 'restricted';
  if (app.riskLevel === 'low' || DEFAULT_TRUSTED_PACKAGES.has(app.packageId)) {
    return 'trusted';
  }
  return 'unreviewed';
}

export function setAppTrustPolicy(
  apps: AppPermissionAudit[],
  packageId: string,
  policy: AppTrustPolicy
): { nextApps: AppPermissionAudit[]; target: AppPermissionAudit | null } {
  let updatedTarget: AppPermissionAudit | null = null;
  const nextApps = apps.map((app) => {
    if (app.packageId !== packageId) return app;
    const nextItem: AppPermissionAudit = {
      ...app,
      trustStatus: policy,
      revoked: policy === 'restricted',
    };
    updatedTarget = nextItem;
    return nextItem;
  });
  return { nextApps, target: updatedTarget };
}

export function toggleSimulatedAppRevoke(
  apps: AppPermissionAudit[],
  packageId: string
): { nextApps: AppPermissionAudit[]; target: AppPermissionAudit | null } {
  const target = apps.find((a) => a.packageId === packageId) ?? null;
  if (!target) return { nextApps: apps, target: null };
  const current = resolveAppTrustStatus(target);
  const nextPolicy: AppTrustPolicy =
    current === 'restricted' ? 'unreviewed' : 'restricted';
  return setAppTrustPolicy(apps, packageId, nextPolicy);
}

export function mergeNativeInstalledAppsAudit(
  existingApps: AppPermissionAudit[],
  nativeApps: AppPermissionAudit[]
): AppPermissionAudit[] {
  if (!Array.isArray(nativeApps) || nativeApps.length === 0) {
    return existingApps;
  }
  const savedByPkg = new Map<string, AppPermissionAudit>();
  for (const item of existingApps) {
    savedByPkg.set(item.packageId, item);
  }

  return nativeApps.map((nativeItem) => {
    const prev = savedByPkg.get(nativeItem.packageId);
    const osGranted = nativeItem.osContactsGranted !== false;
    const savedPolicy = prev?.trustStatus;

    let resolvedPolicy: AppTrustPolicy;
    if (savedPolicy) {
      resolvedPolicy = savedPolicy;
    } else if (!osGranted) {
      resolvedPolicy = 'restricted';
    } else if (DEFAULT_TRUSTED_PACKAGES.has(nativeItem.packageId)) {
      resolvedPolicy = 'trusted';
    } else {
      resolvedPolicy = 'unreviewed';
    }

    return {
      ...nativeItem,
      trustStatus: resolvedPolicy,
      revoked: resolvedPolicy === 'restricted' || !osGranted,
    };
  });
}

export function summarizeDeletionThreatApps(
  apps: AppPermissionAudit[]
): AppPermissionAudit[] {
  return apps.filter((app) => {
    const policy = resolveAppTrustStatus(app);
    const hasWrite = app.permissions.includes('WRITE_CONTACTS');
    const osGranted = app.osContactsGranted !== false;
    return hasWrite && policy !== 'trusted' && !app.revoked && osGranted;
  });
}
