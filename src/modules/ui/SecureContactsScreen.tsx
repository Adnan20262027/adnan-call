import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Lock,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ContactRecord,
  PinLockConfig,
  SecureContactRecord,
} from '../../types/contacts';
import {
  getPhoneComparisonKey,
  normalizeText,
  splitPhoneTokens,
} from '../../utils/arabicNormalize';
import { ContactInput } from '../contacts/contactService';
import {
  buildPhonebookMatchSets,
  formatSecureContactClipboardText,
  isRecordPresentInSet,
} from '../contacts/secureVaultService';
import { verifyPinCode } from '../vault/vaultCrypto';
import { ContactActionPopup, ContactActionTarget } from './ContactActionPopup';
import { ContactAvatar } from './ContactAvatar';
import { MoreOverflowMenu, OverflowMenuItem } from './MoreOverflowMenu';
import { SwipeableContactRow } from './SwipeableContactRow';

interface SecureContactsScreenProps {
  secureContacts: SecureContactRecord[];
  phoneContacts: ContactRecord[];
  pinLock: PinLockConfig | null;
  vaultUnlocked: boolean;
  onUnlockVault: () => void;
  onLockVault: () => void;
  onAddSecureOnly: (input: ContactInput) => void;
  onUpdateSecureContact: (id: string, patch: Partial<ContactInput>) => void;
  onDeleteSecureContact: (id: string) => void;
  onDeleteMultipleSecureContacts?: (ids: string[]) => void;
  onRestoreToPhonebook: (secureContact: SecureContactRecord) => void;
  onRestoreSelectedToPhonebook?: (selected: SecureContactRecord[]) => void;
  onRestoreAllMissingToPhonebook: (missing: SecureContactRecord[]) => void;
  onCopySelectedFromPhonebook: (selectedIds: Set<string>) => void;
  onCopyAllFromPhonebook: () => void;
  onTriggerImportSecureVcf?: () => void;
  onOpenEncryptedBackup: () => void;
  onLogCall?: (phoneNumber: string) => void;
}

type SecureFilterMode = 'all' | 'missing_from_phone' | 'favorites';

export const SecureContactsScreen: React.FC<SecureContactsScreenProps> = ({
  secureContacts,
  phoneContacts,
  pinLock,
  vaultUnlocked,
  onUnlockVault,
  onLockVault,
  onAddSecureOnly,
  onUpdateSecureContact,
  onDeleteSecureContact,
  onDeleteMultipleSecureContacts,
  onRestoreToPhonebook,
  onRestoreSelectedToPhonebook,
  onRestoreAllMissingToPhonebook,
  onCopySelectedFromPhonebook,
  onCopyAllFromPhonebook,
  onTriggerImportSecureVcf,
  onOpenEncryptedBackup,
  onLogCall,
}) => {
  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<SecureFilterMode>('all');
  const [copiedFeedbackKey, setCopiedFeedbackKey] = useState<string | null>(null);
  const [selectedDetailId, setSelectedDetailId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBatchDeleteOpen, setConfirmBatchDeleteOpen] = useState(false);
  const [popupTarget, setPopupTarget] = useState<ContactActionTarget | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchActive) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [searchActive]);

  const openActionMenuForContact = (
    contact: SecureContactRecord,
    x: number,
    y: number
  ) => {
    setPopupTarget({ contact, x, y });
  };

  const enterSelectionWithId = (id: string) => {
    setSelectionMode(true);
    setConfirmBatchDeleteOpen(false);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const toggleSelectId = (id: string) => {
    setConfirmBatchDeleteOpen(false);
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
    setConfirmBatchDeleteOpen(false);
  };

  // PIN unlock form state
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // Add / Edit inside Secure Vault modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhones, setFormPhones] = useState<string[]>(['']);
  const [formEmail, setFormEmail] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formCategory, setFormCategory] = useState('العمل');
  const [formNotes, setFormNotes] = useState('');
  const [formFavorite, setFormFavorite] = useState(false);
  const [formError, setFormError] = useState('');

  // Copy from Phonebook picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');
  const [selectedPickerIds, setSelectedPickerIds] = useState<Set<string>>(new Set());

  const isLocked = Boolean(pinLock?.enabled && !vaultUnlocked);

  const phoneSets = useMemo(
    () => buildPhonebookMatchSets(phoneContacts),
    [phoneContacts]
  );

  const enrichedEntries = useMemo(() => {
    return secureContacts.map((sc) => ({
      contact: sc,
      inPhonebook: isRecordPresentInSet(sc, phoneSets),
    }));
  }, [secureContacts, phoneSets]);

  const missingEntries = useMemo(
    () => enrichedEntries.filter((item) => !item.inPhonebook).map((item) => item.contact),
    [enrichedEntries]
  );

  const filteredEntries = useMemo(() => {
    let list = enrichedEntries;
    if (filterMode === 'missing_from_phone') {
      list = list.filter((item) => !item.inPhonebook);
    } else if (filterMode === 'favorites') {
      list = list.filter((item) => Boolean(item.contact.favorite));
    }

    const trimmed = query.trim();
    if (!trimmed) return list;

    const qNorm = normalizeText(trimmed);
    const qPhoneKey = getPhoneComparisonKey(trimmed);

    return list.filter(({ contact }) => {
      const nameMatch = normalizeText(contact.name).includes(qNorm);
      const metaMatch =
        (contact.company && normalizeText(contact.company).includes(qNorm)) ||
        (contact.notes && normalizeText(contact.notes).includes(qNorm)) ||
        (contact.email && contact.email.toLowerCase().includes(trimmed.toLowerCase()));
      const phoneMatch =
        qPhoneKey.length > 0 &&
        contact.phones.some((p) => {
          const pk = getPhoneComparisonKey(p);
          return pk.includes(qPhoneKey) || qPhoneKey.includes(pk);
        });
      return nameMatch || metaMatch || phoneMatch;
    });
  }, [enrichedEntries, filterMode, query]);

  const selectedEntry = useMemo(
    () =>
      selectedDetailId
        ? enrichedEntries.find((e) => e.contact.id === selectedDetailId) ?? null
        : null,
    [enrichedEntries, selectedDetailId]
  );

  const pickerFilteredContacts = useMemo(() => {
    const trimmed = pickerQuery.trim();
    if (!trimmed) return phoneContacts.slice(0, 60);
    const qNorm = normalizeText(trimmed);
    const qPhone = getPhoneComparisonKey(trimmed);
    return phoneContacts
      .filter((c) => {
        if (normalizeText(c.name).includes(qNorm)) return true;
        if (qPhone && c.phones.some((p) => getPhoneComparisonKey(p).includes(qPhone))) {
          return true;
        }
        return false;
      })
      .slice(0, 60);
  }, [phoneContacts, pickerQuery]);

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedFeedbackKey(key);
      window.setTimeout(() => {
        setCopiedFeedbackKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked in restricted sandbox
    }
  };

  const handleUnlockPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    if (!pinLock) return;
    const ok = await verifyPinCode(pinInput, pinLock);
    if (!ok) {
      setPinError('رمز PIN غير صحيح. حاول مرة أخرى.');
      return;
    }
    setPinInput('');
    onUnlockVault();
  };

  const openAddModal = () => {
    setEditingId(null);
    setFormName('');
    setFormPhones(['']);
    setFormEmail('');
    setFormCompany('');
    setFormCategory('العمل');
    setFormNotes('');
    setFormFavorite(false);
    setFormError('');
    setFormOpen(true);
  };

  const openEditModal = (sc: SecureContactRecord) => {
    setEditingId(sc.id);
    setFormName(sc.name);
    setFormPhones(sc.phones.length > 0 ? [...sc.phones] : ['']);
    setFormEmail(sc.email ?? '');
    setFormCompany(sc.company ?? '');
    setFormCategory(sc.category || 'العمل');
    setFormNotes(sc.notes ?? '');
    setFormFavorite(Boolean(sc.favorite));
    setFormError('');
    setSelectedDetailId(null);
    setFormOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const phones = formPhones
      .flatMap((p) => splitPhoneTokens(p))
      .map((s) => s.trim())
      .filter(Boolean);

    if (!formName.trim() && phones.length === 0) {
      setFormError('أدخل الاسم أو رقم هاتف واحد على الأقل.');
      return;
    }

    const payload: ContactInput = {
      name: formName.trim() || 'بدون اسم',
      phones,
      email: formEmail.trim() || undefined,
      company: formCompany.trim() || undefined,
      category: formCategory,
      notes: formNotes.trim() || undefined,
      favorite: formFavorite,
      inVault: true,
      protectedFromDelete: true,
      source: 'vault',
    };

    if (editingId) {
      onUpdateSecureContact(editingId, payload);
    } else {
      onAddSecureOnly(payload);
    }
    setFormOpen(false);
    setEditingId(null);
  };

  const overflowItems = useMemo<OverflowMenuItem[]>(() => {
    const items: OverflowMenuItem[] = [];
    if (onTriggerImportSecureVcf) {
      items.push({
        id: 'import_secure_vcf',
        label: 'استيراد من الذاكرة (.vcf)',
        subtitle: 'إضافة مباشرة إلى الخزنة المعزولة',
        icon: <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        onSelect: onTriggerImportSecureVcf,
      });
    }
    if (phoneContacts.length > 0) {
      items.push({
        id: 'import_phonebook',
        label: 'استيراد من دفتر الهاتف',
        subtitle: `نسخ من ${phoneContacts.length} اسم محفوظ`,
        icon: <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
        onSelect: () => {
          setPickerQuery('');
          setSelectedPickerIds(new Set());
          setPickerOpen(true);
        },
      });
    }
    items.push({
      id: 'encrypted_backup',
      label: 'تصدير مشفر منفصل',
      subtitle: 'ملف خزنة محمي بكلمة مرور',
      icon: <Download className="w-4 h-4 text-[#0B2C78] dark:text-blue-400" />,
      onSelect: onOpenEncryptedBackup,
    });
    if (pinLock?.enabled) {
      items.push({
        id: 'lock_vault',
        label: 'قفل الخزنة الآن',
        icon: <Lock className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
        onSelect: onLockVault,
      });
    }
    return items;
  }, [
    onTriggerImportSecureVcf,
    phoneContacts.length,
    onOpenEncryptedBackup,
    pinLock?.enabled,
    onLockVault,
  ]);

  if (isLocked) {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md mx-auto text-center space-y-4 mt-4">
        <div className="w-12 h-12 rounded-2xl bg-[#0B2C78]/10 dark:bg-blue-950/60 text-[#0B2C78] dark:text-blue-300 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
            جهات الاتصال الآمنة مقفلة
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            أدخل رمز PIN للوصول إلى خزنة الأسماء والأرقام المعزولة.
          </p>
        </div>

        {pinError && (
          <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
            {pinError}
          </p>
        )}

        <form onSubmit={handleUnlockPin} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            dir="ltr"
            placeholder="••••"
            className="w-full min-h-[44px] px-4 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-center text-base font-mono text-slate-900 dark:text-slate-100 tracking-widest focus:outline-none focus:border-[#0B2C78]"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            فتح الخزنة الآمنة
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-2">
      {/* Clean Minimal Header */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200/80 dark:border-slate-800/80 rounded-2xl px-3 py-2">
        {searchActive || query.trim().length > 0 ? (
          <div className="flex items-center gap-2 min-h-[44px]">
            <button
              type="button"
              onClick={() => {
                setQuery('');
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
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`بحث في ${secureContacts.length} جهة آمنة`}
              className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />

            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="مسح البحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 min-h-[44px]">
            <div className="flex items-center gap-2 min-w-0 px-1">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                    جهات الاتصال الآمنة
                  </h1>
                  <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                    {secureContacts.length}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  معزولة عن الإنترنت والمزامنة
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSearchActive(true)}
                aria-label="بحث في الخزنة"
                title="بحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={openAddModal}
                aria-label="إضافة للخزنة"
                title="إضافة للخزنة"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>

              <MoreOverflowMenu items={overflowItems} />
            </div>
          </div>
        )}
      </header>

      {/* Rescue Alert Banner if contacts were wiped from regular phonebook */}
      {missingEntries.length > 0 && (
        <section className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <h2 className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200 tabular-nums">
              {missingEntries.length} جهة اتصال مفقودة من دفتر الهاتف — محفوظة بأمان هنا
            </h2>
            <p className="text-[11px] text-amber-800 dark:text-amber-300">
              يمكنك نسخ الرقم أو استعادتها لدفتر الهاتف بضغطة واحدة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRestoreAllMissingToPhonebook(missingEntries)}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة المفقودة ({missingEntries.length})</span>
          </button>
        </section>
      )}

      {/* Main Flat Secure List Container */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Clean Underline Filter Tabs */}
        <div
          role="tablist"
          aria-label="تصفية جهات الخزنة"
          className="grid grid-cols-3 border-b border-slate-100 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'all'}
            onClick={() => setFilterMode('all')}
            className={`min-h-[40px] px-2 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              filterMode === 'all'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            الكل ({secureContacts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'missing_from_phone'}
            onClick={() => setFilterMode('missing_from_phone')}
            className={`min-h-[40px] px-2 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              filterMode === 'missing_from_phone'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            مفقودة ({missingEntries.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === 'favorites'}
            onClick={() => setFilterMode('favorites')}
            className={`min-h-[40px] px-2 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              filterMode === 'favorites'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-300'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            المفضلة
          </button>
        </div>

        {/* Circular Select-All Dot Bar */}
        {filteredEntries.length > 0 && (
          <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 space-y-2">
            {(() => {
              const allSelected =
                filteredEntries.length > 0 &&
                filteredEntries.every((e) => selectedIds.has(e.contact.id));
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmBatchDeleteOpen(false);
                      if (allSelected) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectionMode(true);
                        setSelectedIds(new Set(filteredEntries.map((e) => e.contact.id)));
                      }
                    }}
                    className="inline-flex items-center gap-2.5 min-h-[32px] text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                    aria-label="تحديد جميع جهات الاتصال الآمنة"
                  >
                    <span
                      className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${
                        allSelected
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : selectedIds.size > 0
                          ? 'border-emerald-600 dark:border-emerald-400 bg-white dark:bg-slate-900'
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                      }`}
                    >
                      {allSelected ? (
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      ) : selectedIds.size > 0 ? (
                        <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                      ) : null}
                    </span>
                    <span>
                      {selectionMode
                        ? allSelected
                          ? `إلغاء تحديد الكل (${filteredEntries.length})`
                          : `تحديد الكل (${filteredEntries.length})`
                        : `تحديد الكل (${filteredEntries.length})`}
                    </span>
                  </button>

                  {(selectionMode || selectedIds.size > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedIds.size > 0 && (
                        <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums px-1">
                          {selectedIds.size} محدد
                        </span>
                      )}

                      {onRestoreSelectedToPhonebook && selectedIds.size > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const selectedRecords = filteredEntries
                              .map((e) => e.contact)
                              .filter((c) => selectedIds.has(c.id));
                            onRestoreSelectedToPhonebook(selectedRecords);
                            exitSelectionMode();
                          }}
                          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>استعادة</span>
                        </button>
                      )}

                      {selectedIds.size > 0 && (
                        <button
                          type="button"
                          onClick={() => setConfirmBatchDeleteOpen((prev) => !prev)}
                          className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف ({selectedIds.size})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={exitSelectionMode}
                        className="min-h-[32px] px-2.5 py-1 bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {confirmBatchDeleteOpen && selectedIds.size > 0 && (
              <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs text-red-900 dark:text-red-200 font-medium">
                  حذف {selectedIds.size} جهة اتصال نهائياً من خزنة «جهات الاتصال الآمنة»؟
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const ids = Array.from(selectedIds);
                      if (onDeleteMultipleSecureContacts) {
                        onDeleteMultipleSecureContacts(ids);
                      } else {
                        ids.forEach((id) => onDeleteSecureContact(id));
                      }
                      exitSelectionMode();
                    }}
                    className="min-h-[34px] px-3.5 py-1 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    نعم، احذف
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBatchDeleteOpen(false)}
                    className="min-h-[34px] px-3 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    تراجع
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Isolated Secure Contacts Flat List */}
        {filteredEntries.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {query.trim()
                  ? 'لا توجد نتائج مطابقة داخل الخزنة'
                  : filterMode === 'missing_from_phone'
                  ? 'جميع الأسماء الآمنة موجودة حالياً في دفتر الهاتف'
                  : 'خزنة جهات الاتصال الآمنة فارغة'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                هذا القسم معزول كلياً عن الإنترنت وعن تطبيقات الهاتف الأخرى؛ أي اسم تحفظه هنا لن يُحذف أو يتعدل عند حذف دفتر الهاتف العادي.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة للخزنة</span>
              </button>

              {onTriggerImportSecureVcf && (
                <button
                  type="button"
                  onClick={onTriggerImportSecureVcf}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>استيراد ملف (.vcf)</span>
                </button>
              )}

              {phoneContacts.length > 0 && (
                <button
                  type="button"
                  onClick={onCopyAllFromPhonebook}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>نسخ أسماء الهاتف</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredEntries.map(({ contact, inPhonebook }) => {
              const primaryPhone = contact.phones[0] ?? '';
              const phoneCopied = copiedFeedbackKey === `phone_${contact.id}`;
              const isSelected = selectedIds.has(contact.id);

              return (
                <SwipeableContactRow
                  key={contact.id}
                  phoneNumber={primaryPhone || undefined}
                  contactName={contact.name}
                  disabled={selectionMode}
                  onSwipeCall={(phone) => onLogCall?.(phone)}
                  onLongPress={(x, y) => openActionMenuForContact(contact, x, y)}
                >
                  <article
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                      selectionMode && isSelected
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/45'
                        : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selectionMode) {
                          toggleSelectId(contact.id);
                        } else {
                          setSelectedDetailId(contact.id);
                        }
                      }}
                      className="flex items-center gap-3 text-right min-w-0 flex-1 cursor-pointer"
                    >
                    {selectionMode && (
                      <span
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${
                          isSelected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    )}

                    <ContactAvatar
                      name={contact.name}
                      photoUrl={contact.photoUrl}
                      size="md"
                    />

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {contact.name}
                      </div>

                      {primaryPhone ? (
                        <div
                          dir="ltr"
                          className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums text-right truncate"
                        >
                          {primaryPhone}
                          {contact.phones.length > 1 ? ` (+${contact.phones.length - 1})` : ''}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 dark:text-slate-500">
                          بدون رقم هاتف
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{contact.category || 'عام'}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            inPhonebook
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-semibold'
                          }
                        >
                          {inPhonebook ? 'متزامنة بالخزنة' : 'مفقودة من الهاتف'}
                        </span>
                      </div>
                    </div>
                  </button>

                  {!selectionMode && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {!inPhonebook && (
                        <button
                          type="button"
                          onClick={() => onRestoreToPhonebook(contact)}
                          title="استعادة لدفتر الهاتف"
                          aria-label={`استعادة ${contact.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-full text-[#0B2C78] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}

                      {primaryPhone && (
                        <button
                          type="button"
                          onClick={() => copyText(`phone_${contact.id}`, primaryPhone)}
                          title="نسخ الرقم"
                          aria-label={`نسخ رقم ${contact.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {phoneCopied ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                      )}

                      {primaryPhone && (
                        <a
                          href={`tel:${primaryPhone}`}
                          onClick={() => onLogCall?.(primaryPhone)}
                          title={`اتصال بـ ${contact.name}`}
                          aria-label={`اتصال بـ ${contact.name}`}
                          className="w-9 h-9 flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  )}
                </article>
              </SwipeableContactRow>
              );
            })}
          </div>
        )}
      </div>

      {/* Quiet Policy Footer Note */}
      <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center leading-relaxed px-2">
        الخزنة الآمنة معزولة تماماً عن الشبكة ومزامنة Google: لا تُحذف بياناتها عند حذف الأسماء من دفتر الهاتف العادي.
      </p>

      {/* Secure Contact Detail & Full Rescue Modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl max-h-[90vh] flex flex-col">
            <div className="bg-[#0B2C78] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ContactAvatar
                  name={selectedEntry.contact.name}
                  photoUrl={selectedEntry.contact.photoUrl}
                  size="md"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-bold truncate">
                    {selectedEntry.contact.name}
                  </h2>
                  <p className="text-xs text-blue-100/90">
                    {selectedEntry.inPhonebook
                      ? 'نسخة مستقلة محمية · موجودة بالهاتف'
                      : 'مفقودة من دفتر الهاتف · محفوظة بالخزنة'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedDetailId(null);
                  setConfirmDeleteId(null);
                }}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {/* All Phone Numbers with individual copy/call */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  أرقام الهاتف ({selectedEntry.contact.phones.length})
                </div>
                {selectedEntry.contact.phones.length === 0 ? (
                  <p className="text-xs text-slate-400">لا توجد أرقام مسجلة.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                    {selectedEntry.contact.phones.map((phone, idx) => {
                      const k = `modal_phone_${idx}`;
                      return (
                        <div
                          key={k}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/50"
                        >
                          <span
                            dir="ltr"
                            className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums"
                          >
                            {phone}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => copyText(k, phone)}
                              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 rounded-lg cursor-pointer"
                            >
                              {copiedFeedbackKey === k ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedFeedbackKey === k ? 'نُسخ' : 'نسخ الرقم'}</span>
                            </button>
                            <a
                              href={`tel:${phone}`}
                              onClick={() => onLogCall?.(phone)}
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
                              aria-label={`اتصال بـ ${phone}`}
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Extra Saved Data */}
              {(selectedEntry.contact.email ||
                selectedEntry.contact.company ||
                selectedEntry.contact.notes) && (
                <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
                  {selectedEntry.contact.company && (
                    <div>الجهة: {selectedEntry.contact.company}</div>
                  )}
                  {selectedEntry.contact.email && (
                    <div dir="ltr" className="text-right font-mono">
                      {selectedEntry.contact.email}
                    </div>
                  )}
                  {selectedEntry.contact.notes && (
                    <div>ملاحظات: {selectedEntry.contact.notes}</div>
                  )}
                </div>
              )}

              {/* Copy Buttons + Restore to Phonebook */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    copyText('modal_name', selectedEntry.contact.name)
                  }
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {copiedFeedbackKey === 'modal_name' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copiedFeedbackKey === 'modal_name' ? 'تم نسخ الاسم' : 'نسخ الاسم'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'modal_all',
                      formatSecureContactClipboardText(selectedEntry.contact)
                    )
                  }
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  {copiedFeedbackKey === 'modal_all' ? (
                    <Check className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copiedFeedbackKey === 'modal_all'
                      ? 'تم نسخ جميع البيانات'
                      : 'نسخ جميع البيانات'}
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onRestoreToPhonebook(selectedEntry.contact);
                  setSelectedDetailId(null);
                }}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>استعادة وحفظ نسخة في دفتر الهاتف العادي</span>
              </button>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedEntry.contact)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78]/10 dark:bg-blue-950/60 text-[#0B2C78] dark:text-blue-300 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>تعديل داخل الخزنة</span>
                </button>

                {confirmDeleteId === selectedEntry.contact.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteSecureContact(selectedEntry.contact.id);
                        setConfirmDeleteId(null);
                        setSelectedDetailId(null);
                      }}
                      className="min-h-[38px] px-3 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      تأكيد الحذف من الخزنة
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(selectedEntry.contact.id)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-semibold rounded-xl cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف من الخزنة</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit inside Isolated Secure Vault Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitForm}
            className="bg-white dark:bg-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl max-h-[92vh] flex flex-col"
          >
            <div className="bg-[#0B2C78] text-white px-5 py-4 flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-emerald-300" />
                <span>
                  {editingId
                    ? 'تعديل جهة اتصال داخل الخزنة الآمنة'
                    : 'حفظ جهة اتصال جديدة في الخزنة الآمنة فقط'}
                </span>
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-white/10 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 overflow-y-auto">
              {formError && (
                <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
                  {formError}
                </p>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  الاسم الكامل
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="مثال: أحمد محمد"
                  className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    أرقام الهاتف
                  </label>
                  <button
                    type="button"
                    onClick={() => setFormPhones((prev) => [...prev, ''])}
                    className="text-xs font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    + إضافة رقم آخر
                  </button>
                </div>
                {formPhones.map((val, idx) => (
                  <div key={`sec_form_p_${idx}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      dir="ltr"
                      value={val}
                      onChange={(e) =>
                        setFormPhones((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      placeholder="777 123 456"
                      className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 text-left focus:outline-none focus:border-[#0B2C78]"
                    />
                    {formPhones.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormPhones((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="min-w-[38px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-pointer"
                        aria-label="حذف الرقم"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    الشركة / الجهة
                  </label>
                  <input
                    type="text"
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                    placeholder="اختياري"
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    التصنيف
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="العمل">العمل</option>
                    <option value="العائلة">العائلة</option>
                    <option value="الصحة">الصحة</option>
                    <option value="قانوني">قانوني</option>
                    <option value="مالي">مالي</option>
                    <option value="عام">عام</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  ملاحظات
                </label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="اختياري"
                  className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formFavorite}
                  onChange={(e) => setFormFavorite(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-600"
                />
                <Star className="w-3.5 h-3.5 text-amber-500" />
                <span>تمييز كمفضلة داخل الخزنة</span>
              </label>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[42px] px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  {editingId ? 'حفظ التعديل بالخزنة' : 'حفظ في الخزنة الآمنة'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Import from Phonebook to Isolated Vault Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-slate-900 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl max-h-[88vh] flex flex-col">
            <div className="bg-[#0B2C78] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm sm:text-base font-bold">
                  نسخ جهات اتصال إلى الخزنة الآمنة
                </h2>
                <p className="text-xs text-blue-100/90 mt-0.5">
                  تبقى نسخة مستقلة في الخزنة حتى لو حُذفت لاحقاً من الهاتف.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-white/10 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3 flex-1 overflow-y-auto">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="ابحث للاختيار..."
                  className="w-full min-h-[42px] pr-9 pl-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {pickerFilteredContacts.map((c) => {
                  const checked = selectedPickerIds.has(c.id);
                  return (
                    <label
                      key={`pick_${c.id}`}
                      className="min-h-[48px] px-3 py-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedPickerIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(c.id)) next.delete(c.id);
                              else next.add(c.id);
                              return next;
                            });
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {c.name}
                          </div>
                          {c.phones[0] && (
                            <div
                              dir="ltr"
                              className="font-mono text-[11px] text-slate-500 dark:text-slate-400 text-right truncate"
                            >
                              {c.phones[0]}
                            </div>
                          )}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  onCopyAllFromPhonebook();
                  setPickerOpen(false);
                }}
                className="min-h-[42px] px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                نسخ الكل ({phoneContacts.length})
              </button>

              <button
                type="button"
                disabled={selectedPickerIds.size === 0}
                onClick={() => {
                  onCopySelectedFromPhonebook(selectedPickerIds);
                  setPickerOpen(false);
                }}
                className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                نسخ المحدد ({selectedPickerIds.size})
              </button>
            </div>
          </div>
        </div>
      )}

      <ContactActionPopup
        target={popupTarget}
        deleteConfirmLabel="حذف جهة الاتصال نهائياً من الخزنة الآمنة؟"
        onClose={() => setPopupTarget(null)}
        onSelect={enterSelectionWithId}
        onDelete={(id) => onDeleteSecureContact(id)}
        onEdit={(id) => {
          const found = secureContacts.find((c) => c.id === id);
          if (found) openEditModal(found);
        }}
      />
    </div>
  );
};
