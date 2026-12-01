import {
  AppPermissionAudit,
  ContactRecord,
  DeletedContactEntry,
  WatchdogEvent,
} from '../../types/contacts';

export const WATCHDOG_BROWSER_DISCLOSURE =
  'ملاحظة تقنية: يعمل المتصفح في بيئة معزولة ولا يستطيع مراقبة قاعدة جهات اتصال أندرويد الحقيقية. تُحاكي هذه الأداة سلوك المراقبة لاختبار الواجهة ومنطق الاستعادة، بينما يعمل الرصد الفعلي تلقائياً عند تثبيت ملف APK في هاتفك عبر ContactsContract وContentObserver وخدمة الخلفية.';

export const WATCHDOG_NATIVE_ACTIVE_DESCRIPTION =
  'الحماية الأصلية لأندرويد نشطة: يتم حفظ نسخة معزولة من الأسماء المحمية داخل مساحة التطبيق الخاصة (adnan_call_vault.json)، وتراقب خدمة الخلفية (ContactWatchdogService) قاعدة جهات الاتصال عبر ContentObserver لاستعادة أي جهة محمية تُحذف خارجياً.';

export function createWatchdogEvent(
  severity: WatchdogEvent['severity'],
  title: string,
  details: string,
  affectedCount: number
): WatchdogEvent {
  return {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    severity,
    title,
    details,
    affectedCount,
  };
}

export function simulateExternalDeletion(params: {
  contacts: ContactRecord[];
  apps: AppPermissionAudit[];
  autoRestore: boolean;
  count: number;
}): {
  nextContacts: ContactRecord[];
  newDeletedEntries: DeletedContactEntry[];
  event: WatchdogEvent;
  bannerTone: 'info' | 'warning';
  bannerText: string;
} {
  const { contacts, apps, autoRestore, count } = params;
  if (contacts.length === 0) {
    return {
      nextContacts: contacts,
      newDeletedEntries: [],
      event: createWatchdogEvent(
        'info',
        'تعذر محاكاة الحذف',
        'لا توجد جهات اتصال متاحة لاختبار الحذف.',
        0
      ),
      bannerTone: 'warning',
      bannerText: 'لا توجد جهات اتصال متاحة لاختبار الحذف.',
    };
  }

  const sortedCandidates = [...contacts].sort(
    (a, b) => Number(b.protectedFromDelete) - Number(a.protectedFromDelete)
  );
  const targeted = sortedCandidates.slice(0, Math.min(count, sortedCandidates.length));
  const activeSuspect = apps.find((a) => a.riskLevel === 'high' && !a.revoked);
  const sourceLabel = activeSuspect
    ? activeSuspect.appName
    : 'حذف تلقائي عبر مزامنة الحسابات (محاكاة)';

  if (autoRestore) {
    const protectedOnes = targeted.filter((c) => c.protectedFromDelete);
    const unprotectedOnes = targeted.filter((c) => !c.protectedFromDelete);
    const unprotIds = new Set(unprotectedOnes.map((c) => c.id));
    const nextContacts =
      unprotectedOnes.length > 0
        ? contacts.filter((c) => !unprotIds.has(c.id))
        : contacts;

    const newDeletedEntries: DeletedContactEntry[] = unprotectedOnes.map((c) => ({
      contact: c,
      deletedAt: new Date().toISOString(),
      detectedSource: sourceLabel,
      reason: 'حذف خارجي لبطاقة غير مؤمّنة (محاكاة)',
      restored: false,
    }));

    if (protectedOnes.length > 0) {
      return {
        nextContacts,
        newDeletedEntries,
        event: createWatchdogEvent(
          'warning',
          `منع حذف تلقائي (${protectedOnes.length} أسماء) بواسطة ${sourceLabel}`,
          `رصدت المحاكاة حذف ${protectedOnes
            .map((c) => c.name)
            .join('، ')} وتمت الاستعادة التلقائية الفورية من الخزنة المشفرة.`,
          protectedOnes.length
        ),
        bannerTone: 'info',
        bannerText: `تم منع الحذف التلقائي لـ ${protectedOnes.length} جهة اتصال محمية وإعادتها فوراً (محاكاة).`,
      };
    }

    return {
      nextContacts,
      newDeletedEntries,
      event: createWatchdogEvent(
        'critical',
        `رصد حذف ${unprotectedOnes.length} بطاقات غير محمية`,
        'تم تسجيلها في سلة المحذوفات لإمكانية الاستعادة.',
        unprotectedOnes.length
      ),
      bannerTone: 'warning',
      bannerText: `تم حذف ${unprotectedOnes.length} بطاقات غير محمية ونقلها لسلة الاستعادة.`,
    };
  }

  const targetIds = new Set(targeted.map((c) => c.id));
  const nextContacts = contacts.filter((c) => !targetIds.has(c.id));
  const newDeletedEntries: DeletedContactEntry[] = targeted.map((c) => ({
    contact: c,
    deletedAt: new Date().toISOString(),
    detectedSource: sourceLabel,
    reason: 'حذف خارجي / تلقائي مرصود (محاكاة)',
    restored: false,
  }));

  return {
    nextContacts,
    newDeletedEntries,
    event: createWatchdogEvent(
      'critical',
      `تنبيه: رصد حذف ${targeted.length} جهات اتصال بواسطة ${sourceLabel}`,
      'تم تسجيل الحذف ووقت الاكتشاف وإتاحتها للاستعادة الفورية.',
      targeted.length
    ),
    bannerTone: 'warning',
    bannerText: `تم رصد حذف ${targeted.length} جهات اتصال (محاكاة) وإضافتها لسلة الاستعادة.`,
  };
}
