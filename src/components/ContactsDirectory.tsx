import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Image as ImageIcon,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ContactRecord, ContactSaveMode } from '../types/contacts';
import {
  ContactInput,
  ContactSortMode,
  sortContacts,
} from '../modules/contacts/contactService';
import { runPrecisionSearch } from '../modules/search/searchService';
import {
  ContactActionPopup,
  ContactActionTarget,
} from '../modules/ui/ContactActionPopup';
import { ContactAvatar } from '../modules/ui/ContactAvatar';
import { splitPhoneTokens } from '../utils/arabicNormalize';

interface ContactsDirectoryProps {
  contacts: ContactRecord[];
  initialEditId?: string | null;
  initialOpenAdd?: boolean;
  initialPrefillPhone?: string | null;
  defaultFavoritesOnly?: boolean;
  defaultWithPhotoOnly?: boolean;
  defaultSortMode?: ContactSortMode;
  onClearInitialEdit?: () => void;
  onClearInitialOpenAdd?: () => void;
  onClearInitialPrefillPhone?: () => void;
  onSelectContact?: (contactId: string) => void;
  onCancelForm?: () => void;
  onFormSaved?: (contactId?: string) => void;
  onAddContact: (contact: ContactInput) => ContactRecord | void;
  onAddContactWithMode?: (
    contact: ContactInput,
    saveMode: ContactSaveMode
  ) => ContactRecord | void;
  onUpdateContact: (id: string, patch: Partial<ContactInput>) => void;
  onDeleteContact: (id: string, force?: boolean) => void;
  onDeleteMultipleContacts?: (ids: string[]) => void;
  onLogCall?: (phoneNumber: string) => void;
}

const DIRECTORY_PAGE_SIZE = 80;

export const ContactsDirectory: React.FC<ContactsDirectoryProps> = ({
  contacts,
  initialEditId,
  initialOpenAdd,
  initialPrefillPhone,
  defaultFavoritesOnly = false,
  defaultWithPhotoOnly = false,
  defaultSortMode = 'alpha_asc',
  onClearInitialEdit,
  onClearInitialOpenAdd,
  onClearInitialPrefillPhone,
  onSelectContact,
  onCancelForm,
  onFormSaved,
  onAddContact,
  onAddContactWithMode,
  onUpdateContact,
  onDeleteContact,
  onDeleteMultipleContacts,
  onLogCall,
}) => {
  const [query, setQuery] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(DIRECTORY_PAGE_SIZE);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmBatchDeleteOpen, setConfirmBatchDeleteOpen] = useState(false);
  const [popupTarget, setPopupTarget] = useState<ContactActionTarget | null>(null);

  const longPressTimerRef = useRef<number | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    pointerStartRef.current = null;
  };

  const openActionMenuForContact = (
    contact: ContactRecord,
    x: number,
    y: number
  ) => {
    suppressNextClickRef.current = true;
    setPopupTarget({ contact, x, y });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(25);
      } catch {
        // Ignore vibrate block
      }
    }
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

  // Add/Edit form state — each phone has its own dedicated input box
  const [formName, setFormName] = useState('');
  const [formPhones, setFormPhones] = useState<string[]>(['']);
  const [formEmail, setFormEmail] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formCategory, setFormCategory] = useState('العمل');
  const [formNotes, setFormNotes] = useState('');
  const [formFavorite, setFormFavorite] = useState(false);
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formProtected, setFormProtected] = useState(true);
  const [formSaveMode, setFormSaveMode] = useState<ContactSaveMode>('both');
  const [formError, setFormError] = useState('');

  const openAddForm = (prefillPhone = '') => {
    setEditingId(null);
    setFormName('');
    setFormPhones([prefillPhone]);
    setFormEmail('');
    setFormCompany('');
    setFormCategory('العمل');
    setFormNotes('');
    setFormFavorite(false);
    setFormPhotoUrl('');
    setFormProtected(true);
    setFormSaveMode('both');
    setFormError('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEditForm = (contact: ContactRecord) => {
    setEditingId(contact.id);
    setFormName(contact.name);
    const expandedPhones = contact.phones.flatMap((p) => splitPhoneTokens(p));
    setFormPhones(expandedPhones.length > 0 ? expandedPhones : ['']);
    setFormEmail(contact.email ?? '');
    setFormCompany(contact.company ?? '');
    setFormCategory(contact.category || 'عام');
    setFormNotes(contact.notes ?? '');
    setFormFavorite(Boolean(contact.favorite));
    setFormPhotoUrl(contact.photoUrl ?? '');
    setFormProtected(contact.protectedFromDelete);
    setFormError('');
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!initialOpenAdd && !initialPrefillPhone) return;
    openAddForm(initialPrefillPhone ?? '');
    onClearInitialOpenAdd?.();
    onClearInitialPrefillPhone?.();
  }, [
    initialOpenAdd,
    initialPrefillPhone,
    onClearInitialOpenAdd,
    onClearInitialPrefillPhone,
  ]);

  useEffect(() => {
    if (!initialEditId) return;
    const found = contacts.find((c) => c.id === initialEditId);
    if (found) {
      openEditForm(found);
    }
    onClearInitialEdit?.();
  }, [initialEditId, contacts, onClearInitialEdit]);

  useEffect(() => {
    setVisibleLimit(DIRECTORY_PAGE_SIZE);
  }, [query, defaultSortMode, defaultFavoritesOnly, defaultWithPhotoOnly]);

  const searchResults = useMemo(() => {
    let filtered = contacts;
    if (defaultFavoritesOnly) {
      filtered = filtered.filter((c) => Boolean(c.favorite));
    }
    if (defaultWithPhotoOnly) {
      filtered = filtered.filter((c) => Boolean(c.photoUrl));
    }

    if (query.trim().length > 0) {
      return runPrecisionSearch(filtered, query).map((r) => r.contact);
    }

    return sortContacts(filtered, defaultSortMode);
  }, [contacts, defaultFavoritesOnly, defaultWithPhotoOnly, defaultSortMode, query]);

  const visibleResults = useMemo(
    () => searchResults.slice(0, visibleLimit),
    [searchResults, visibleLimit]
  );

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setFormError('حجم الصورة يجب أن يكون أقل من 1 ميجابايت.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePhoneFieldChange = (index: number, value: string) => {
    setFormPhones((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const handleAddPhoneField = () => {
    setFormPhones((prev) => [...prev, '']);
  };

  const handleRemovePhoneField = (index: number) => {
    setFormPhones((prev) => {
      const filtered = prev.filter((_, i) => i !== index);
      return filtered.length > 0 ? filtered : [''];
    });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPhones = formPhones
      .flatMap((entry) => splitPhoneTokens(entry))
      .map((s) => s.trim())
      .filter(Boolean);

    if (!formName.trim() && parsedPhones.length === 0) {
      setFormError('أدخل الاسم أو رقم هاتف واحد على الأقل.');
      return;
    }

    const isVaultSaved = editingId ? formProtected : formSaveMode !== 'phone_only';
    const payload: ContactInput = {
      name: formName.trim() || 'بدون اسم',
      phones: parsedPhones,
      email: formEmail.trim() || undefined,
      company: formCompany.trim() || undefined,
      category: formCategory,
      notes: formNotes.trim() || undefined,
      favorite: formFavorite,
      photoUrl: formPhotoUrl || undefined,
      inVault: isVaultSaved,
      protectedFromDelete: isVaultSaved,
      source: 'vault',
    };

    let savedId = editingId ?? undefined;
    if (editingId) {
      onUpdateContact(editingId, payload);
    } else if (onAddContactWithMode) {
      const created = onAddContactWithMode(payload, formSaveMode);
      if (created && typeof created === 'object' && 'id' in created) {
        savedId = created.id;
      }
    } else {
      const created = onAddContact(payload);
      if (created && typeof created === 'object' && 'id' in created) {
        savedId = created.id;
      }
    }

    setFormOpen(false);
    setEditingId(null);
    setFormError('');
    onFormSaved?.(savedId);
  };

  const handleCloseForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setFormError('');
    onCancelForm?.();
  };

  return (
    <div className="space-y-4">
      {/* Focused Add / Edit Contact Form (hides directory list underneath) */}
      {formOpen ? (
        <form
          onSubmit={handleSubmitForm}
          className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="text-base font-bold text-[#0B2C78] dark:text-blue-300 flex items-center gap-2">
              <UserPlus className="w-4 h-4" />
              <span>
                {editingId ? 'تعديل جهة الاتصال' : 'إضافة جهة اتصال جديدة'}
              </span>
            </h3>
            <button
              type="button"
              onClick={handleCloseForm}
              className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
            >
              إلغاء
            </button>
          </div>

          {formError && (
            <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2">
              {formError}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                الاسم الكامل
              </label>
              <input
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="مثال: عبد الله السبيعي"
                className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  أرقام الهاتف (كل رقم في خانة مستقلة)
                </label>
                <button
                  type="button"
                  onClick={handleAddPhoneField}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة رقم آخر</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {formPhones.map((phoneVal, idx) => (
                  <div key={`phone_input_${idx}`} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={phoneVal}
                      onChange={(e) => handlePhoneFieldChange(idx, e.target.value)}
                      placeholder={`رقم الهاتف ${idx + 1} (مثال: +966501234567)`}
                      dir="ltr"
                      className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400 text-left"
                    />
                    {formPhones.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemovePhoneField(idx)}
                        title="إزالة هذا الرقم"
                        aria-label={`إزالة الرقم ${idx + 1}`}
                        className="min-w-[38px] min-h-[42px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/60 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                التصنيف
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              >
                <option value="العمل">العمل</option>
                <option value="العائلة">العائلة</option>
                <option value="الصحة">الصحة</option>
                <option value="خدمات">خدمات</option>
                <option value="قانوني">قانوني</option>
                <option value="مالي">مالي</option>
                <option value="عام">عام</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                الشركة أو الجهة
              </label>
              <input
                type="text"
                value={formCompany}
                onChange={(e) => setFormCompany(e.target.value)}
                placeholder="اختياري"
                className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                البريد الإلكتروني
              </label>
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="name@example.com"
                dir="ltr"
                className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400 text-left"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ملاحظات
              </label>
              <input
                type="text"
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="اختياري"
                className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
              />
            </div>
          </div>

          {/* Dual-Save Destination Selector (when creating new contact) */}
          {!editingId && (
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                أين تريد حفظ جهة الاتصال؟
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setFormSaveMode('both')}
                  className={`min-h-[60px] p-3 rounded-2xl border text-right transition-colors cursor-pointer space-y-0.5 ${
                    formSaveMode === 'both'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-950 dark:text-emerald-100'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-bold">
                    <span>حفظ في الاثنين</span>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  </div>
                  <div className="text-[11px] opacity-80">
                    موصى به · دفتر الهاتف + الخزنة الآمنة
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFormSaveMode('vault_only')}
                  className={`min-h-[60px] p-3 rounded-2xl border text-right transition-colors cursor-pointer space-y-0.5 ${
                    formSaveMode === 'vault_only'
                      ? 'bg-[#0B2C78]/10 dark:bg-blue-950/60 border-[#0B2C78] dark:border-blue-400 text-[#0B2C78] dark:text-blue-100'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-bold">
                    <span>الآمنة فقط</span>
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="text-[11px] opacity-80">
                    معزولة بالخزنة الخاصة ولا تظهر للهاتف
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setFormSaveMode('phone_only')}
                  className={`min-h-[60px] p-3 rounded-2xl border text-right transition-colors cursor-pointer space-y-0.5 ${
                    formSaveMode === 'phone_only'
                      ? 'bg-slate-200/80 dark:bg-slate-700 border-slate-500 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-bold">
                    <span>العادية فقط</span>
                    <Smartphone className="w-4 h-4 shrink-0" />
                  </div>
                  <div className="text-[11px] opacity-80">
                    حفظ في دفتر الهاتف العادي فقط
                  </div>
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-4">
              {editingId && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formProtected}
                    onChange={(e) => setFormProtected(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-700"
                  />
                  <span>حماية من الحذف التلقائي</span>
                </label>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formFavorite}
                  onChange={(e) => setFormFavorite(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-amber-600 focus:ring-amber-600"
                />
                <span>المفضلة</span>
              </label>

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{formPhotoUrl ? 'تغيير الصورة' : 'صورة'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              {formPhotoUrl && (
                <button
                  type="button"
                  onClick={() => setFormPhotoUrl('')}
                  className="text-xs font-medium text-red-700 dark:text-red-400 hover:underline cursor-pointer"
                >
                  إزالة الصورة
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteContact(editingId, true);
                    setFormOpen(false);
                    setEditingId(null);
                  }}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف</span>
                </button>
              )}

              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
              >
                {editingId ? 'حفظ التعديلات' : 'حفظ جهة الاتصال'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <>
          {/* Search & Top-of-List Circular Select All Dot */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="البحث بالاسم أو الرقم..."
                className="w-full min-h-[44px] pr-10 pl-10 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400 focus:bg-white dark:focus:bg-slate-900 transition-colors"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {searchResults.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                {(() => {
                  const allSelected =
                    searchResults.length > 0 &&
                    searchResults.every((c) => selectedIds.has(c.id));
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
                            setSelectedIds(new Set(searchResults.map((c) => c.id)));
                          }
                        }}
                        className="inline-flex items-center gap-2.5 min-h-[34px] text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                        aria-label="تحديد جميع جهات الاتصال"
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${
                            allSelected
                              ? 'bg-[#0B2C78] dark:bg-blue-500 border-[#0B2C78] dark:border-blue-500 text-white'
                              : selectedIds.size > 0
                              ? 'border-[#0B2C78] dark:border-blue-400 bg-white dark:bg-slate-900'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {allSelected ? (
                            <Check className="w-3 h-3 stroke-[3]" />
                          ) : selectedIds.size > 0 ? (
                            <span className="w-2.5 h-2.5 rounded-full bg-[#0B2C78] dark:bg-blue-400" />
                          ) : null}
                        </span>
                        <span>
                          {allSelected
                            ? `إلغاء تحديد الكل (${searchResults.length})`
                            : `تحديد الكل (${searchResults.length})`}
                        </span>
                      </button>

                      {(selectionMode || selectedIds.size > 0) && (
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedIds.size > 0 && (
                            <span className="text-xs font-bold text-[#0B2C78] dark:text-blue-300 tabular-nums">
                              المحدد: {selectedIds.size}
                            </span>
                          )}

                          {selectedIds.size > 0 && (
                            <button
                              type="button"
                              onClick={() => setConfirmBatchDeleteOpen((prev) => !prev)}
                              className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف ({selectedIds.size})</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={exitSelectionMode}
                            className="min-h-[34px] px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold rounded-xl cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {confirmBatchDeleteOpen && selectedIds.size > 0 && (
                  <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs text-red-900 dark:text-red-200 font-medium">
                      تأكيد حذف {selectedIds.size} جهة اتصال؟
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const ids = Array.from(selectedIds);
                          if (onDeleteMultipleContacts) {
                            onDeleteMultipleContacts(ids);
                          } else {
                            ids.forEach((id) => onDeleteContact(id, true));
                          }
                          exitSelectionMode();
                        }}
                        className="min-h-[36px] px-3.5 py-1 bg-red-700 hover:bg-red-800 text-white text-xs font-bold rounded-xl cursor-pointer"
                      >
                        نعم، احذف
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBatchDeleteOpen(false)}
                        className="min-h-[36px] px-3 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        تراجع
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Clean Names & Numbers Cards with Separate Phone Rows */}
          {searchResults.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 px-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                لا توجد جهات اتصال مطابقة.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {visibleResults.map((contact) => {
                  const isSelected = selectedIds.has(contact.id);
                  return (
                    <div
                      key={contact.id}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        openActionMenuForContact(contact, e.clientX, e.clientY);
                      }}
                      className={`rounded-2xl px-4 py-3 flex items-start justify-between gap-3 border transition-colors no-touch-callout touch-pan-y ${
                        selectionMode && isSelected
                          ? 'bg-blue-50/90 dark:bg-blue-950/60 border-[#0B2C78] dark:border-blue-400'
                          : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 hover:border-[#0B2C78]/30 dark:hover:border-blue-500/40'
                      }`}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          if (e.button !== 0 && e.pointerType === 'mouse') return;
                          clearLongPress();
                          const startX = e.clientX;
                          const startY = e.clientY;
                          pointerStartRef.current = { x: startX, y: startY };
                          longPressTimerRef.current = window.setTimeout(() => {
                            openActionMenuForContact(contact, startX, startY);
                            clearLongPress();
                          }, 360);
                        }}
                        onPointerMove={(e) => {
                          if (!pointerStartRef.current) return;
                          const dx = Math.abs(e.clientX - pointerStartRef.current.x);
                          const dy = Math.abs(e.clientY - pointerStartRef.current.y);
                          if (dx > 14 || dy > 14) {
                            clearLongPress();
                          }
                        }}
                        onPointerUp={clearLongPress}
                        onPointerCancel={clearLongPress}
                        onClick={() => {
                          if (suppressNextClickRef.current) {
                            suppressNextClickRef.current = false;
                            return;
                          }
                          if (selectionMode) {
                            toggleSelectId(contact.id);
                          } else if (onSelectContact) {
                            onSelectContact(contact.id);
                          } else {
                            openEditForm(contact);
                          }
                        }}
                        className="flex items-start gap-3 text-right min-w-0 flex-1 cursor-pointer"
                      >
                        {selectionMode && (
                          <div className="pt-2 shrink-0">
                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                                isSelected
                                  ? 'bg-[#0B2C78] dark:bg-blue-500 border-[#0B2C78] dark:border-blue-500 text-white'
                                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                            </span>
                          </div>
                        )}

                        <div className="pt-0.5 shrink-0">
                          <ContactAvatar
                            name={contact.name}
                            photoUrl={contact.photoUrl}
                            size="md"
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {contact.name}
                          </div>
                          {contact.phones.length > 0 ? (
                            <div className="space-y-0.5">
                              {contact.phones.map((phone, idx) => (
                                <div
                                  key={`${contact.id}_dir_p_${idx}`}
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
                          {defaultSortMode === 'date_added' && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                              أُضيف:{' '}
                              {new Date(
                                contact.createdAt ?? contact.updatedAt
                              ).toLocaleDateString('ar-SA', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                              })}
                            </div>
                          )}
                        </div>
                      </button>

                      {!selectionMode && contact.phones.length > 0 && (
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          {contact.phones.map((phone, idx) => (
                            <a
                              key={`${contact.id}_dir_call_${idx}`}
                              href={`tel:${phone}`}
                              onClick={() => onLogCall?.(phone)}
                              title={`اتصال بـ ${contact.name} (${phone})`}
                              className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors"
                            >
                              <Phone className="w-4 h-4" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {visibleResults.length < searchResults.length && (
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setVisibleLimit((prev) => prev + DIRECTORY_PAGE_SIZE)
                    }
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl cursor-pointer tabular-nums"
                  >
                    <ChevronDown className="w-4 h-4" />
                    <span>
                      عرض المزيد ({visibleResults.length} من {searchResults.length})
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ContactActionPopup
        target={popupTarget}
        deleteConfirmLabel="حذف جهة الاتصال من دفتر الهاتف؟"
        onClose={() => setPopupTarget(null)}
        onSelect={enterSelectionWithId}
        onDelete={(id) => onDeleteContact(id, true)}
        onEdit={(id) => {
          const found = contacts.find((c) => c.id === id);
          if (found) openEditForm(found);
        }}
      />
    </div>
  );
};
