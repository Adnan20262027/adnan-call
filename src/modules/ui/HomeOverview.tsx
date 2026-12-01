import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ContactRecord } from '../../types/contacts';
import {
  ContactSortMode,
  groupContactsAlphabetically,
  sortContacts,
} from '../contacts/contactService';
import { runPrecisionSearch } from '../search/searchService';
import { ContactAvatar } from './ContactAvatar';

interface HomeOverviewProps {
  contacts: ContactRecord[];
  sortMode: ContactSortMode;
  favoritesOnly: boolean;
  withPhotoOnly: boolean;
  isNativeAndroid?: boolean;
  syncingNative?: boolean;
  onSyncNativeDevice?: () => void;
  onTriggerImportVcf?: () => void;
  onLoadDemoData?: () => void;
  onOpenAddContact: () => void;
  onOpenSortModal: () => void;
  onSelectContactForEdit: (contactId: string) => void;
  onLogCall?: (phoneNumber: string) => void;
}

const PAGE_SIZE = 80;

function formatSortShortLabel(mode: ContactSortMode): string {
  switch (mode) {
    case 'first_name':
      return 'الاسم الأول';
    case 'date_added':
      return 'تاريخ الإضافة';
    case 'vault_first':
      return 'المحمية أولاً';
    case 'alpha_desc':
      return 'أبجدي تنازلي';
    case 'recent':
      return 'الأحدث تعديلاً';
    case 'alpha_asc':
    default:
      return 'حسب الاسم';
  }
}

function formatAddedDateLabel(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const HomeOverview: React.FC<HomeOverviewProps> = ({
  contacts,
  sortMode,
  favoritesOnly,
  withPhotoOnly,
  isNativeAndroid = false,
  syncingNative = false,
  onSyncNativeDevice,
  onTriggerImportVcf,
  onLoadDemoData,
  onOpenAddContact,
  onOpenSortModal,
  onSelectContactForEdit,
  onLogCall,
}) => {
  const [quickQuery, setQuickQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [sortMode, favoritesOnly, withPhotoOnly, quickQuery]);

  const visibleContacts = useMemo(() => {
    let list = contacts;
    if (favoritesOnly) {
      list = list.filter((c) => Boolean(c.favorite));
    }
    if (withPhotoOnly) {
      list = list.filter((c) => Boolean(c.photoUrl));
    }
    return list;
  }, [contacts, favoritesOnly, withPhotoOnly]);

  const searchMatches = useMemo(() => {
    if (!quickQuery.trim()) return [];
    return runPrecisionSearch(visibleContacts, quickQuery);
  }, [visibleContacts, quickQuery]);

  const orderedEntries = useMemo(() => {
    if (sortMode === 'alpha_asc') {
      return groupContactsAlphabetically(visibleContacts);
    }
    const sorted = sortContacts(visibleContacts, sortMode);
    const headerLabel =
      sortMode === 'date_added'
        ? 'مرتبة حسب تاريخ الإضافة (الأحدث أولاً)'
        : sortMode === 'first_name'
        ? 'مرتبة حسب الاسم الأول'
        : sortMode === 'vault_first'
        ? 'المحمية في الخزنة أولاً'
        : 'الأسماء';
    return sorted.length > 0 ? [{ letter: headerLabel, items: sorted }] : [];
  }, [visibleContacts, sortMode]);

  // Slice displayed items across groups so 1,000 contacts stay responsive
  const { slicedGroups, totalListCount, shownListCount } = useMemo(() => {
    let total = 0;
    for (const g of orderedEntries) {
      total += g.items.length;
    }

    let remaining = visibleLimit;
    const out: Array<{ letter: string; items: ContactRecord[] }> = [];
    let shown = 0;

    for (const g of orderedEntries) {
      if (remaining <= 0) break;
      const take = g.items.slice(0, remaining);
      if (take.length > 0) {
        out.push({ letter: g.letter, items: take });
        shown += take.length;
        remaining -= take.length;
      }
    }

    return {
      slicedGroups: out,
      totalListCount: total,
      shownListCount: shown,
    };
  }, [orderedEntries, visibleLimit]);

  const slicedSearchMatches = useMemo(
    () => searchMatches.slice(0, visibleLimit),
    [searchMatches, visibleLimit]
  );

  const renderContactCard = (c: ContactRecord) => {
    const addedDateText =
      sortMode === 'date_added'
        ? formatAddedDateLabel(c.createdAt ?? c.updatedAt)
        : '';

    return (
      <div
        key={c.id}
        className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl px-4 py-3 flex items-start justify-between gap-3 hover:border-[#0B2C78]/30 dark:hover:border-blue-500/40 transition-colors"
      >
        <button
          type="button"
          onClick={() => onSelectContactForEdit(c.id)}
          className="flex items-start gap-3 text-right min-w-0 flex-1 cursor-pointer"
        >
          <div className="pt-0.5 shrink-0">
            <ContactAvatar name={c.name} photoUrl={c.photoUrl} size="md" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {c.name}
            </div>
            {c.phones.length > 0 ? (
              <div className="space-y-0.5">
                {c.phones.map((phone, idx) => (
                  <div
                    key={`${c.id}_home_p_${idx}`}
                    dir="ltr"
                    className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums text-right truncate"
                  >
                    {phone}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-slate-400 dark:text-slate-500">
                بدون رقم مسجل
              </div>
            )}
            {addedDateText && (
              <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                أُضيف: {addedDateText}
              </div>
            )}
          </div>
        </button>

        {c.phones.length > 0 && (
          <div className="flex flex-col items-center gap-1 shrink-0">
            {c.phones.map((phone, idx) => (
              <a
                key={`${c.id}_home_call_${idx}`}
                href={`tel:${phone}`}
                onClick={() => onLogCall?.(phone)}
                title={`اتصال بـ ${c.name} (${phone})`}
                className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors"
              >
                <Phone className="w-4 h-4" />
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Dark Blue Search & Sort Header Block */}
      <section className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                جهات الاتصال
              </h1>
              <p className="text-xs text-blue-100/90 tabular-nums">
                {visibleContacts.length} اسم مسجّل
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isNativeAndroid && onSyncNativeDevice && (
              <button
                type="button"
                onClick={onSyncNativeDevice}
                disabled={syncingNative}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncingNative ? 'animate-spin' : ''}`} />
                <span>{syncingNative ? 'جاري المزامنة...' : 'مزامنة الهاتف'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSortModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-emerald-300" />
              <span>الترتيب: {formatSortShortLabel(sortMode)}</span>
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="البحث بالاسم أو الرقم..."
            className="w-full min-h-[48px] pr-11 pl-11 py-3 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-2xl text-sm shadow-xs focus:outline-none focus:ring-2 focus:ring-emerald-400"
          />
          {quickQuery && (
            <button
              type="button"
              onClick={() => setQuickQuery('')}
              className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="مسح البحث"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Search Results OR Sorted/Alphabetical Names & Numbers List */}
      {quickQuery.trim().length > 0 ? (
        <section className="space-y-3">
          <div className="bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 rounded-2xl px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-[#0B2C78] dark:text-blue-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="tabular-nums">
              تم العثور على {searchMatches.length} نتائج
            </span>
          </div>

          {searchMatches.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-10 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد نتائج مطابقة لـ &quot;{quickQuery.trim()}&quot;.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {slicedSearchMatches.map(({ contact }) =>
                  renderContactCard(contact)
                )}
              </div>

              {slicedSearchMatches.length < searchMatches.length && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer tabular-nums"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      عرض المزيد ({slicedSearchMatches.length} من{' '}
                      {searchMatches.length})
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-4">
          {slicedGroups.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl py-10 px-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0B2C78]/10 dark:bg-blue-950/60 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center mx-auto">
                {isNativeAndroid ? (
                  <Smartphone className="w-6 h-6" />
                ) : (
                  <Users className="w-6 h-6" />
                )}
              </div>

              <div className="space-y-1.5 max-w-md mx-auto">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  ابدأ بجهات اتصالك الحقيقية في Adnan Call
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isNativeAndroid
                    ? 'امنح التطبيق صلاحية الوصول لجهات الاتصال ليقوم بسحب أسمائك الحقيقية فوراً وحمايتها في الخزنة المعزولة ضد الحذف التلقائي.'
                    : 'تطبيقك جاهز لاستقبال أرقامك الحقيقية. استورد ملف VCF من هاتفك مباشرة أو أضف جهات اتصالك يدوياً، أو استخدم أرقاماً تجريبية للاختبار.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {isNativeAndroid && onSyncNativeDevice ? (
                  <button
                    type="button"
                    onClick={onSyncNativeDevice}
                    disabled={syncingNative}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${syncingNative ? 'animate-spin' : ''}`} />
                    <span>منح الصلاحيات ومزامنة جهات اتصال الهاتف</span>
                  </button>
                ) : (
                  onTriggerImportVcf && (
                    <button
                      type="button"
                      onClick={onTriggerImportVcf}
                      className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>استيراد جهات اتصالك (ملف VCF)</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  onClick={onOpenAddContact}
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة جهة اتصال</span>
                </button>
              </div>

              {onLoadDemoData && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={onLoadDemoData}
                    className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B2C78] dark:hover:text-blue-300 underline cursor-pointer"
                  >
                    تحميل 1,000 اسم تجريبي لاختبار الترتيب والبحث
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {slicedGroups.map((group) => (
                <div key={group.letter} className="space-y-2">
                  <div className="px-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                    {group.letter}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {group.items.map((c) => renderContactCard(c))}
                  </div>
                </div>
              ))}

              {shownListCount < totalListCount && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer tabular-nums"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      عرض {Math.min(PAGE_SIZE, totalListCount - shownListCount)} اسم إضافي ({shownListCount} من {totalListCount})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setVisibleLimit(totalListCount)}
                    className="min-h-[44px] px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    عرض جميع الأسماء
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
