import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  Check,
  ChevronDown,
  Download,
  FolderArchive,
  Lock,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Upload,
  User,
  UserPlus,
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
import { ContactActionPopup, ContactActionTarget } from './ContactActionPopup';
import { ContactAvatar } from './ContactAvatar';
import { MoreOverflowMenu, OverflowMenuItem } from './MoreOverflowMenu';
import { SwipeableContactRow } from './SwipeableContactRow';
import {
  PersonalCardModal,
  PersonalProfile,
  loadPersonalProfile,
} from './PersonalCardModal';

interface HomeOverviewProps {
  contacts: ContactRecord[];
  sortMode: ContactSortMode;
  favoritesOnly: boolean;
  withPhotoOnly: boolean;
  isNativeAndroid?: boolean;
  syncingNative?: boolean;
  downloadingZip?: boolean;
  onSyncNativeDevice?: () => void;
  onTriggerImportVcf?: () => void;
  onExportVcf?: () => void;
  onDownloadProjectZip?: () => void;
  onOpenSettings?: () => void;
  onLoadDemoData?: () => void;
  onOpenAddContact: () => void;
  onOpenSortModal: () => void;
  onSelectContactForEdit: (contactId: string) => void;
  onEditContact?: (contactId: string) => void;
  onDeleteContacts?: (ids: string[]) => void;
  onCopySelectedToSecureVault?: (ids: Set<string>) => void;
  onLogCall?: (phoneNumber: string) => void;
  onNotify?: (text: string) => void;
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
  downloadingZip = false,
  onSyncNativeDevice,
  onTriggerImportVcf,
  onExportVcf,
  onDownloadProjectZip,
  onOpenSettings,
  onLoadDemoData,
  onOpenAddContact,
  onOpenSortModal,
  onSelectContactForEdit,
  onEditContact,
  onDeleteContacts,
  onCopySelectedToSecureVault,
  onLogCall,
  onNotify,
}) => {
  const [searchActive, setSearchActive] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [popupTarget, setPopupTarget] = useState<ContactActionTarget | null>(null);
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [personalProfile, setPersonalProfile] = useState<PersonalProfile>(() =>
    loadPersonalProfile()
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingJumpIndexRef = useRef<number | null>(null);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [sortMode, favoritesOnly, withPhotoOnly, quickQuery]);

  useEffect(() => {
    if (searchActive) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [searchActive]);

  useEffect(() => {
    const validIds = new Set(contacts.map((c) => c.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      if (next.size === 0 && prev.size > 0) {
        setConfirmDeleteOpen(false);
      }
      return changed ? next : prev;
    });
  }, [contacts]);

  const openActionMenuForContact = (contact: ContactRecord, x: number, y: number) => {
    setPopupTarget({ contact, x, y });
  };

  const enterSelectionWithId = (id: string) => {
    setSelectionMode(true);
    setConfirmDeleteOpen(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const toggleSelectId = (id: string) => {
    setConfirmDeleteOpen(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
  };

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

  const { slicedGroups, totalListCount, shownListCount } = useMemo(() => {
    let total = 0;
    for (const g of orderedEntries) {
      total += g.items.length;
    }

    let remaining = visibleLimit;
    const out: Array<{ letter: string; items: ContactRecord[]; groupIndex: number }> =
      [];
    let shown = 0;

    orderedEntries.forEach((g, idx) => {
      if (remaining <= 0) return;
      const take = g.items.slice(0, remaining);
      if (take.length > 0) {
        out.push({ letter: g.letter, items: take, groupIndex: idx });
        shown += take.length;
        remaining -= take.length;
      }
    });

    return {
      slicedGroups: out,
      totalListCount: total,
      shownListCount: shown,
    };
  }, [orderedEntries, visibleLimit]);

  useEffect(() => {
    if (pendingJumpIndexRef.current === null) return;
    const targetIdx = pendingJumpIndexRef.current;
    const el = document.getElementById(`alpha_group_${targetIdx}`);
    if (el) {
      pendingJumpIndexRef.current = null;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [slicedGroups]);

  const handleJumpToGroup = (groupIdx: number) => {
    const targetEl = document.getElementById(`alpha_group_${groupIdx}`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    pendingJumpIndexRef.current = groupIdx;
    setVisibleLimit(totalListCount);
  };

  const slicedSearchMatches = useMemo(
    () => searchMatches.slice(0, visibleLimit),
    [searchMatches, visibleLimit]
  );

  const activeSelectionPool = useMemo(
    () =>
      quickQuery.trim().length > 0
        ? searchMatches.map((m) => m.contact)
        : visibleContacts,
    [quickQuery, searchMatches, visibleContacts]
  );

  const allPoolSelected =
    activeSelectionPool.length > 0 &&
    activeSelectionPool.every((c) => selectedIds.has(c.id));

  const toggleSelectAllInPool = () => {
    setConfirmDeleteOpen(false);
    if (allPoolSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectionMode(true);
      setSelectedIds(new Set(activeSelectionPool.map((c) => c.id)));
    }
  };

  const handleConfirmBatchDelete = () => {
    if (!onDeleteContacts || selectedIds.size === 0) return;
    onDeleteContacts(Array.from(selectedIds));
    exitSelectionMode();
  };

  const overflowItems = useMemo<OverflowMenuItem[]>(() => {
    const items: OverflowMenuItem[] = [];
    if (isNativeAndroid && onSyncNativeDevice) {
      items.push({
        id: 'sync_native',
        label: syncingNative ? 'جاري مزامنة الهاتف...' : 'مزامنة الهاتف',
        subtitle: 'سحب وحفظ أحدث أسماء الهاتف',
        icon: (
          <RefreshCw
            className={`w-4 h-4 text-emerald-600 dark:text-emerald-400 ${
              syncingNative ? 'animate-spin' : ''
            }`}
          />
        ),
        disabled: syncingNative,
        onSelect: onSyncNativeDevice,
      });
    }
    if (onTriggerImportVcf) {
      items.push({
        id: 'import_vcf',
        label: 'استيراد من الذاكرة (.vcf)',
        subtitle: 'إضافة ملف جهات اتصال من جهازك',
        icon: <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        onSelect: onTriggerImportVcf,
      });
    }
    if (onExportVcf) {
      items.push({
        id: 'export_vcf',
        label: 'تصدير ملف (.vcf)',
        subtitle: 'حفظ نسخة قياسية قابلة للمشاركة',
        icon: <Download className="w-4 h-4 text-[#0B2C78] dark:text-blue-400" />,
        onSelect: onExportVcf,
      });
    }
    items.push({
      id: 'sort_filter',
      label: 'الترتيب والتصفية',
      subtitle: formatSortShortLabel(sortMode),
      icon: <ArrowUpDown className="w-4 h-4 text-[#0B2C78] dark:text-blue-400" />,
      onSelect: onOpenSortModal,
    });
    if (onDownloadProjectZip) {
      items.push({
        id: 'download_zip',
        label: downloadingZip ? 'جاري تجهيز ZIP...' : 'تحميل نسخة المشروع (ZIP)',
        icon: <FolderArchive className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        disabled: downloadingZip,
        onSelect: onDownloadProjectZip,
      });
    }
    if (onOpenSettings) {
      items.push({
        id: 'settings_hub',
        label: 'الإعدادات والنسخ الاحتياطي',
        subtitle: 'المراقبة، إزالة التكرار، والمظهر',
        icon: <Settings className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
        onSelect: onOpenSettings,
      });
    }
    return items;
  }, [
    isNativeAndroid,
    onSyncNativeDevice,
    syncingNative,
    onTriggerImportVcf,
    onExportVcf,
    sortMode,
    onOpenSortModal,
    onDownloadProjectZip,
    downloadingZip,
    onOpenSettings,
  ]);

  const showAlphaRail =
    !quickQuery.trim() && sortMode === 'alpha_asc' && orderedEntries.length > 1;

  const renderContactRow = (c: ContactRecord) => {
    const addedDateText =
      sortMode === 'date_added'
        ? formatAddedDateLabel(c.createdAt ?? c.updatedAt)
        : '';
    const isSelected = selectedIds.has(c.id);
    const primaryPhone = c.phones[0] ?? '';

    return (
      <SwipeableContactRow
        key={c.id}
        phoneNumber={primaryPhone || undefined}
        contactName={c.name}
        disabled={selectionMode}
        onSwipeCall={(phone) => onLogCall?.(phone)}
        onNoPhone={() => onNotify?.(`لا يوجد رقم هاتف مسجل لـ "${c.name}".`)}
        onLongPress={(x, y) => openActionMenuForContact(c, x, y)}
      >
        <div
          className={`px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
            selectionMode && isSelected
              ? 'bg-blue-50/85 dark:bg-blue-950/45'
              : 'hover:bg-slate-50/80 dark:hover:bg-slate-900/80'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (selectionMode) {
                toggleSelectId(c.id);
              } else {
                onSelectContactForEdit(c.id);
              }
            }}
            className="flex items-center gap-3 text-right min-w-0 flex-1 cursor-pointer"
          >
            {selectionMode && (
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${
                  isSelected
                    ? 'bg-[#0B2C78] dark:bg-blue-500 border-[#0B2C78] dark:border-blue-500 text-white'
                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                }`}
              >
                {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
            )}

            <div className="shrink-0">
              <ContactAvatar name={c.name} photoUrl={c.photoUrl} size="md" />
            </div>

            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {c.name}
              </div>
              {primaryPhone ? (
                <div
                  dir="ltr"
                  className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums text-right truncate"
                >
                  {primaryPhone}
                  {c.phones.length > 1 ? ` (+${c.phones.length - 1})` : ''}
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

          {!selectionMode && primaryPhone && (
            <a
              href={`tel:${primaryPhone}`}
              onClick={() => onLogCall?.(primaryPhone)}
              title={`اتصال بـ ${c.name}`}
              aria-label={`اتصال بـ ${c.name}`}
              className="w-10 h-10 flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors shrink-0"
            >
              <Phone className="w-4 h-4" />
            </a>
          )}
        </div>
      </SwipeableContactRow>
    );
  };

  return (
    <div className="space-y-2">
      {/* Crisp Minimal Header (Matches Native Phone/Contacts Layout) */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200/80 dark:border-slate-800/80 rounded-2xl px-3 py-2">
        {searchActive || quickQuery.trim().length > 0 ? (
          <div className="flex items-center gap-2 min-h-[44px]">
            <button
              type="button"
              onClick={() => {
                setQuickQuery('');
                setSearchActive(false);
              }}
              aria-label="الرجوع"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            <input
              ref={searchInputRef}
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder={`بحث في ${visibleContacts.length} جهة اتصال`}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />

            {quickQuery && (
              <button
                type="button"
                onClick={() => setQuickQuery('')}
                aria-label="مسح البحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 min-h-[44px]">
            <div className="flex items-baseline gap-2 min-w-0 px-1">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                جهات الاتصال
              </h1>
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                {visibleContacts.length}
              </span>
            </div>

            {/* Clean 3-Icon Action Cluster: Search · Add · More (⋮) */}
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSearchActive(true)}
                aria-label="بحث"
                title="بحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onOpenAddContact}
                aria-label="إضافة جهة اتصال"
                title="إضافة جهة اتصال"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <UserPlus className="w-5 h-5" />
              </button>

              <MoreOverflowMenu items={overflowItems} />
            </div>
          </div>
        )}
      </header>

      {/* Main Clean Flat List Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* "أنا" Personal Business & Emergency Card Row */}
        {!searchActive && !quickQuery.trim() && !selectionMode && (
          <button
            type="button"
            onClick={() => setPersonalModalOpen(true)}
            className="w-full px-3.5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-full bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
                  أنا
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {personalProfile.name || 'إعداد الملف الشخصي'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {personalProfile.phone
                  ? `${personalProfile.phone}${
                      personalProfile.emergencyNote
                        ? ` · ${personalProfile.emergencyNote}`
                        : ''
                    }`
                  : 'بطاقة الأعمال، معلومات الطوارئ'}
              </p>
            </div>
          </button>
        )}

        {/* Top-of-List Section Label + Circular Select-All Dot & Batch Bar */}
        {activeSelectionPool.length > 0 && (
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={toggleSelectAllInPool}
                className="inline-flex items-center gap-2.5 min-h-[32px] text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                aria-label="تحديد جميع جهات الاتصال"
              >
                <span
                  className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${
                    allPoolSelected
                      ? 'bg-[#0B2C78] dark:bg-blue-500 border-[#0B2C78] dark:border-blue-500 text-white'
                      : selectedIds.size > 0
                      ? 'border-[#0B2C78] dark:border-blue-400 bg-white dark:bg-slate-900'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                  }`}
                >
                  {allPoolSelected ? (
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  ) : selectedIds.size > 0 ? (
                    <span className="w-2 h-2 rounded-full bg-[#0B2C78] dark:bg-blue-400" />
                  ) : null}
                </span>
                <span>
                  {selectionMode
                    ? allPoolSelected
                      ? `إلغاء تحديد الكل (${activeSelectionPool.length})`
                      : `تحديد الكل (${activeSelectionPool.length})`
                    : quickQuery.trim()
                    ? `نتائج البحث (${searchMatches.length})`
                    : 'جميع جهات الاتصال'}
                </span>
              </button>

              {(selectionMode || selectedIds.size > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedIds.size > 0 && (
                    <span className="text-xs font-bold text-[#0B2C78] dark:text-blue-300 tabular-nums px-1">
                      {selectedIds.size} محدد
                    </span>
                  )}

                  {onCopySelectedToSecureVault && selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onCopySelectedToSecureVault(new Set(selectedIds));
                        exitSelectionMode();
                      }}
                      className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>للآمنة</span>
                    </button>
                  )}

                  {onDeleteContacts && selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen((prev) => !prev)}
                      className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف ({selectedIds.size})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={exitSelectionMode}
                    className="min-h-[32px] px-2.5 py-1 bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}
            </div>

            {confirmDeleteOpen && selectedIds.size > 0 && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs text-red-900 dark:text-red-200 leading-relaxed">
                  <strong>حذف {selectedIds.size} جهة اتصال</strong> من دفتر الهاتف العادي؟ (النسخ المحفوظة في الخزنة الآمنة ستبقى معزولة وآمنة).
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleConfirmBatchDelete}
                    className="min-h-[34px] px-3.5 py-1 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    نعم، احذف
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="min-h-[34px] px-3 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    تراجع
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Search Results OR Flat Single-Column Alphabetical List + Side Quick-Jump Strip */}
        {quickQuery.trim().length > 0 ? (
          searchMatches.length === 0 ? (
            <div className="py-12 px-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا توجد نتائج مطابقة لـ &quot;{quickQuery.trim()}&quot;.
            </div>
          ) : (
            <div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {slicedSearchMatches.map(({ contact }) => renderContactRow(contact))}
              </div>

              {slicedSearchMatches.length < searchMatches.length && (
                <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer tabular-nums"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      عرض المزيد ({slicedSearchMatches.length} من {searchMatches.length})
                    </span>
                  </button>
                </div>
              )}
            </div>
          )
        ) : slicedGroups.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#0B2C78]/10 dark:bg-blue-950/60 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center mx-auto">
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
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isNativeAndroid
                  ? 'امنح التطبيق صلاحية الوصول لجهات الاتصال ليقوم بسحب أسمائك الحقيقية فوراً وحمايتها في الخزنة المعزولة ضد الحذف التلقائي.'
                  : 'استورد ملف VCF من ذاكرة هاتفك أو أضف جهات اتصالك يدوياً، أو جرّب البيانات التجريبية.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {isNativeAndroid && onSyncNativeDevice && (
                <button
                  type="button"
                  onClick={onSyncNativeDevice}
                  disabled={syncingNative}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingNative ? 'animate-spin' : ''}`} />
                  <span>مزامنة جهات اتصال الهاتف</span>
                </button>
              )}

              {onTriggerImportVcf && (
                <button
                  type="button"
                  onClick={onTriggerImportVcf}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>استيراد ملف (.vcf)</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenAddContact}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة جهة اتصال</span>
              </button>
            </div>

            {onLoadDemoData && (
              <div>
                <button
                  type="button"
                  onClick={onLoadDemoData}
                  className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B2C78] dark:hover:text-blue-300 underline cursor-pointer"
                >
                  تحميل 1,000 اسم تجريبي لاختبار البحث والترتيب
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="relative flex">
            {/* Contacts Column */}
            <div className="flex-1 min-w-0">
              {slicedGroups.map((group) => (
                <div
                  key={group.letter}
                  id={`alpha_group_${group.groupIndex}`}
                  className="scroll-mt-16"
                >
                  <div className="px-3.5 py-1.5 bg-slate-50/90 dark:bg-slate-900/95 border-y border-slate-100 dark:border-slate-800/80 text-[11px] font-bold text-[#0070F3] dark:text-blue-400">
                    {group.letter}
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {group.items.map((c) => renderContactRow(c))}
                  </div>
                </div>
              ))}

              {shownListCount < totalListCount && (
                <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer tabular-nums"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      عرض {Math.min(PAGE_SIZE, totalListCount - shownListCount)} اسم إضافي ({shownListCount} من {totalListCount})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setVisibleLimit(totalListCount)}
                    className="min-h-[40px] px-3.5 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    عرض الكل
                  </button>
                </div>
              )}
            </div>

            {/* Sticky Side Alphabetical Quick-Jump Index Strip */}
            {showAlphaRail && (
              <nav
                aria-label="فهرس الحروف الأبجدي"
                className="w-6 shrink-0 border-r border-slate-100 dark:border-slate-800/80 py-2 flex flex-col items-center justify-start gap-0.5 select-none bg-slate-50/40 dark:bg-slate-950/30"
              >
                {orderedEntries.slice(0, 28).map((group, idx) => (
                  <button
                    key={`rail_${group.letter}_${idx}`}
                    type="button"
                    onClick={() => handleJumpToGroup(idx)}
                    title={`الانتقال إلى ${group.letter}`}
                    className="w-5 h-5 flex items-center justify-center text-[10px] font-bold text-slate-500 dark:text-slate-400 hover:text-[#0070F3] dark:hover:text-blue-400 cursor-pointer"
                  >
                    {group.letter.slice(0, 1)}
                  </button>
                ))}
              </nav>
            )}
          </div>
        )}
      </div>

      <ContactActionPopup
        target={popupTarget}
        deleteConfirmLabel="حذف جهة الاتصال من دفتر الهاتف؟"
        onClose={() => setPopupTarget(null)}
        onSelect={enterSelectionWithId}
        onDelete={(id) => onDeleteContacts?.([id])}
        onEdit={(id) => (onEditContact ?? onSelectContactForEdit)(id)}
        onCopied={(contact) => onNotify?.(`تم نسخ "${contact.name}" إلى الحافظة.`)}
      />

      <PersonalCardModal
        open={personalModalOpen}
        profile={personalProfile}
        onClose={() => setPersonalModalOpen(false)}
        onSave={(next) => {
          setPersonalProfile(next);
          onNotify?.('تم حفظ بطاقتك الشخصية ومعلومات الطوارئ محلياً.');
        }}
      />
    </div>
  );
};
