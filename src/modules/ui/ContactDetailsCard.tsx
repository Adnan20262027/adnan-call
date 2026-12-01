import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Share2,
  Shield,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { ContactRecord } from '../../types/contacts';
import { areSamePhoneNumber, splitPhoneTokens } from '../../utils/arabicNormalize';
import { exportToVcf } from '../../utils/vcfCodec';
import { ContactAvatar } from './ContactAvatar';

interface ContactDetailsCardProps {
  contact: ContactRecord;
  autoRestoreEnabled: boolean;
  onBack: () => void;
  onEdit: (contactId: string) => void;
  onToggleFavorite: (contactId: string) => void;
  onToggleProtection: (contactId: string) => void;
  onDelete: (contactId: string, force?: boolean) => void;
  onAddPhone: (contactId: string, phoneNumber: string) => void;
  onUpdateNotes: (contactId: string, notes: string) => void;
  onLogCall?: (phoneNumber: string) => void;
  isInSecureVault?: boolean;
  onCopyToSecureVault?: (contact: ContactRecord) => void;
}

function formatDateArabic(iso?: string): string {
  if (!iso) return 'غير محدد';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'غير محدد';
  return date.toLocaleDateString('ar-SA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatSourceArabic(source: ContactRecord['source']): string {
  switch (source) {
    case 'vcf':
      return 'مستورد من ملف VCF';
    case 'system':
      return 'سجل الهاتف';
    case 'vault':
    default:
      return 'مضاف داخل التطبيق';
  }
}

export const ContactDetailsCard: React.FC<ContactDetailsCardProps> = ({
  contact,
  autoRestoreEnabled,
  onBack,
  onEdit,
  onToggleFavorite,
  onToggleProtection,
  onDelete,
  onAddPhone,
  onUpdateNotes,
  onLogCall,
  isInSecureVault = false,
  onCopyToSecureVault,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Quick inline phone addition
  const [addingPhone, setAddingPhone] = useState(false);
  const [newPhoneValue, setNewPhoneValue] = useState('');
  const [newPhoneError, setNewPhoneError] = useState('');

  // Quick inline notes editing
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(contact.notes ?? '');

  useEffect(() => {
    setDeleteConfirmOpen(false);
    setAddingPhone(false);
    setNewPhoneValue('');
    setNewPhoneError('');
    setEditingNotes(false);
    setNotesDraft(contact.notes ?? '');
    setShareFeedback('');
  }, [contact.id, contact.notes]);

  const primaryPhone = contact.phones[0] ?? '';

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard unavailable in restricted sandbox
    }
  };

  const handleShareContact = async () => {
    const lines = [
      contact.name,
      ...contact.phones,
      contact.email ? `البريد: ${contact.email}` : '',
      contact.company ? `الجهة: ${contact.company}` : '',
    ].filter(Boolean);
    const summary = lines.join('\n');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: contact.name,
          text: summary,
        });
        setShareFeedback('تمت مشاركة بطاقة الاتصال.');
        window.setTimeout(() => setShareFeedback(''), 2500);
        return;
      } catch {
        // User cancelled or native share unsupported; fallback to copy below
      }
    }

    await copyValue('share_card', summary);
    setShareFeedback('تم نسخ بيانات البطاقة للمشاركة.');
    window.setTimeout(() => setShareFeedback(''), 2500);
  };

  const handleExportSingleVcf = () => {
    const vcf = exportToVcf([contact]);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = contact.name.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'contact';
    link.download = `${safeName}.vcf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setShareFeedback(`تم تصدير بطاقة "${contact.name}" بصيغة VCF.`);
    window.setTimeout(() => setShareFeedback(''), 2500);
  };

  const handleSubmitNewPhone = (e: React.FormEvent) => {
    e.preventDefault();
    const tokens = splitPhoneTokens(newPhoneValue);
    const candidate = tokens[0]?.trim() ?? '';
    if (!candidate) {
      setNewPhoneError('أدخل رقم هاتف صالحاً أولاً.');
      return;
    }
    const alreadyExists = contact.phones.some((p) =>
      areSamePhoneNumber(p, candidate)
    );
    if (alreadyExists) {
      setNewPhoneError('هذا الرقم مضاف مسبقاً لهذه البطاقة.');
      return;
    }

    onAddPhone(contact.id, candidate);
    setNewPhoneValue('');
    setNewPhoneError('');
    setAddingPhone(false);
  };

  const handleSaveNotes = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateNotes(contact.id, notesDraft.trim());
    setEditingNotes(false);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      {/* Top Action Navigation Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-bold text-[#0B2C78] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowRight className="w-4 h-4" />
          <span>الرجوع إلى القائمة</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onToggleFavorite(contact.id)}
            title={contact.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
            aria-label={contact.favorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة'}
            className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              contact.favorite
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Star
              className={`w-4 h-4 ${
                contact.favorite ? 'fill-amber-400 text-amber-500 dark:text-amber-400' : ''
              }`}
            />
            <span className="hidden sm:inline">
              {contact.favorite ? 'مفضلة' : 'تفضيل'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onEdit(contact.id)}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>تعديل</span>
          </button>

          <button
            type="button"
            onClick={() => setDeleteConfirmOpen((prev) => !prev)}
            title="حذف جهة الاتصال"
            aria-label="حذف جهة الاتصال"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">حذف</span>
          </button>
        </div>
      </div>

      {/* Inline Safe Delete Confirmation */}
      {deleteConfirmOpen && (
        <section className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-2xl p-4 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-red-900 dark:text-red-200">
              {contact.protectedFromDelete && autoRestoreEnabled
                ? `البطاقة "${contact.name}" محمية ضد الحذف التلقائي`
                : `تأكيد نقل "${contact.name}" إلى سلة الحماية`}
            </h3>
            <p className="text-xs text-red-800 dark:text-red-300 leading-relaxed">
              {contact.protectedFromDelete && autoRestoreEnabled
                ? 'تم تفعيل الحماية والاستعادة التلقائية لهذه البطاقة. يمكنك فك الحماية ونقلها لسلة المحذوفات القابلة للاستعادة أو إلغاء الأمر.'
                : 'لن يتم مسح البيانات نهائياً؛ سيتم نقلها إلى سلة الحماية داخل الخزنة ويمكنك استعادتها في أي وقت.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDelete(contact.id, true)}
              className="min-h-[42px] px-4 py-2 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              {contact.protectedFromDelete && autoRestoreEnabled
                ? 'فك الحماية ونقل لسلة الحماية'
                : 'تأكيد الحذف'}
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmOpen(false)}
              className="min-h-[42px] px-4 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </section>
      )}

      {/* Hero Profile Banner */}
      <section className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="shrink-0 self-start sm:self-center">
            <ContactAvatar
              name={contact.name}
              photoUrl={contact.photoUrl}
              size="xl"
            />
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white text-balance">
              {contact.name}
            </h1>

            {/* Clean Zero-Pill Unboxed Metadata */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-blue-100/90">
              {contact.company && (
                <>
                  <span>{contact.company}</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{contact.category || 'عام'}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-300 font-medium">
                {contact.protectedFromDelete ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>محمية في الخزنة</span>
                  </>
                ) : (
                  <>
                    <Shield className="w-3.5 h-3.5 text-blue-200" />
                    <span className="text-blue-200">غير محمية</span>
                  </>
                )}
              </span>
            </div>

            {primaryPhone && (
              <div
                dir="ltr"
                className="font-mono text-sm sm:text-base font-semibold text-white/95 tabular-nums text-right pt-0.5"
              >
                {primaryPhone}
              </div>
            )}
          </div>
        </div>

        {/* Share / Export Feedback */}
        {shareFeedback && (
          <div className="px-3.5 py-2 bg-emerald-500/20 border border-emerald-300/40 rounded-xl text-xs font-medium text-emerald-100 flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{shareFeedback}</span>
          </div>
        )}

        {/* Primary 4 Quick Actions Bar */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3 pt-4 border-t border-white/15">
          {primaryPhone ? (
            <a
              href={`tel:${primaryPhone}`}
              onClick={() => onLogCall?.(primaryPhone)}
              className="min-h-[58px] bg-emerald-600 hover:bg-emerald-500 text-white rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-bold transition-colors"
            >
              <Phone className="w-4 h-4" />
              <span className="whitespace-nowrap">اتصال</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-[58px] bg-white/10 text-white/40 rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold cursor-not-allowed"
            >
              <Phone className="w-4 h-4" />
              <span className="whitespace-nowrap">اتصال</span>
            </button>
          )}

          {primaryPhone ? (
            <a
              href={`sms:${primaryPhone}`}
              className="min-h-[58px] bg-white/12 hover:bg-white/20 text-white rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="whitespace-nowrap">رسالة</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="min-h-[58px] bg-white/10 text-white/40 rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold cursor-not-allowed"
            >
              <MessageSquare className="w-4 h-4" />
              <span className="whitespace-nowrap">رسالة</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleShareContact}
            className="min-h-[58px] bg-white/12 hover:bg-white/20 text-white rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span className="whitespace-nowrap">مشاركة</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleProtection(contact.id)}
            className={`min-h-[58px] rounded-2xl flex flex-col items-center justify-center gap-1 px-2 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              contact.protectedFromDelete
                ? 'bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 border border-emerald-300/35'
                : 'bg-white/12 hover:bg-white/20 text-white'
            }`}
          >
            {contact.protectedFromDelete ? (
              <ShieldCheck className="w-4 h-4 text-emerald-300" />
            ) : (
              <Shield className="w-4 h-4" />
            )}
            <span className="whitespace-nowrap">
              {contact.protectedFromDelete ? 'محمية' : 'تأمين'}
            </span>
          </button>
        </div>
      </section>

      {/* Main Details Content — 2 balanced columns on desktop, stacked on mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Phone Numbers Card */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h2 className="text-sm sm:text-base font-bold text-[#0B2C78] dark:text-blue-300 tabular-nums">
                أرقام الهاتف ({contact.phones.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setNewPhoneError('');
                  setAddingPhone((prev) => !prev);
                }}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B2C78] dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-950 rounded-xl transition-colors cursor-pointer"
              >
                {addingPhone ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>إلغاء</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة رقم</span>
                  </>
                )}
              </button>
            </div>

            {addingPhone && (
              <form
                onSubmit={handleSubmitNewPhone}
                className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-3.5 space-y-2.5"
              >
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  إضافة رقم هاتف جديد لبطاقة {contact.name}
                </label>
                {newPhoneError && (
                  <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-1.5">
                    {newPhoneError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    value={newPhoneValue}
                    onChange={(e) => setNewPhoneValue(e.target.value)}
                    placeholder="+966501234567"
                    className="flex-1 min-h-[42px] px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-left focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                  />
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl cursor-pointer shrink-0"
                  >
                    حفظ الرقم
                  </button>
                </div>
              </form>
            )}

            {contact.phones.length === 0 ? (
              <div className="py-8 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  لا توجد أرقام هاتف مسجلة لهذه الجهة.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {contact.phones.map((phone, idx) => {
                  const copyKey = `phone_${idx}`;
                  const isCopied = copiedKey === copyKey;
                  return (
                    <div
                      key={`${contact.id}_detail_phone_${idx}`}
                      className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {idx === 0 ? 'الرقم الأساسي' : `رقم إضافي ${idx + 1}`}
                        </div>
                        <div
                          dir="ltr"
                          className="font-mono text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums text-right truncate"
                        >
                          {phone}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyValue(copyKey, phone)}
                          title="نسخ الرقم"
                          aria-label={`نسخ ${phone}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>

                        <a
                          href={`sms:${phone}`}
                          title={`إرسال رسالة إلى ${phone}`}
                          aria-label={`إرسال رسالة إلى ${phone}`}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-950 text-[#0B2C78] dark:text-blue-300 transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </a>

                        <a
                          href={`tel:${phone}`}
                          onClick={() => onLogCall?.(phone)}
                          title={`اتصال بـ ${phone}`}
                          aria-label={`اتصال بـ ${phone}`}
                          className="min-w-[44px] min-h-[40px] flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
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

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{formatSourceArabic(contact.source)}</span>
            <span className="tabular-nums">
              أُضيف: {formatDateArabic(contact.createdAt ?? contact.updatedAt)} · آخر تحديث:{' '}
              {formatDateArabic(contact.updatedAt)}
            </span>
          </div>
        </section>

        {/* Additional Info, Notes & VCF Card Export */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <h2 className="text-sm sm:text-base font-bold text-[#0B2C78] dark:text-blue-300 border-b border-slate-100 dark:border-slate-800 pb-3">
              معلومات الاتصال والملاحظات
            </h2>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {/* Email Row */}
              <div className="py-2.5 first:pt-0 flex items-center justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Mail className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-slate-500 dark:text-slate-400 mb-0.5">البريد الإلكتروني</div>
                    {contact.email ? (
                      <a
                        href={`mailto:${contact.email}`}
                        dir="ltr"
                        className="font-mono text-xs font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline block truncate text-right"
                      >
                        {contact.email}
                      </a>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-500">غير مضاف</span>
                    )}
                  </div>
                </div>
                {contact.email && (
                  <button
                    type="button"
                    onClick={() => copyValue('email', contact.email!)}
                    aria-label="نسخ البريد الإلكتروني"
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                  >
                    {copiedKey === 'email' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              {/* Company Row */}
              <div className="py-2.5 flex items-start gap-2.5">
                <Building2 className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400 mb-0.5">الشركة أو الجهة</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {contact.company || (
                      <span className="font-normal text-slate-400 dark:text-slate-500">غير مضافة</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Category Row */}
              <div className="py-2.5 flex items-start gap-2.5">
                <Tag className="w-4 h-4 text-slate-400 dark:text-slate-500 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-slate-500 dark:text-slate-400 mb-0.5">التصنيف</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {contact.category || 'عام'}
                  </div>
                </div>
              </div>

              {/* Notes Row (Inline Editable!) */}
              <div className="py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span>الملاحظات</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNotesDraft(contact.notes ?? '');
                      setEditingNotes((prev) => !prev);
                    }}
                    className="text-[11px] font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    {editingNotes
                      ? 'إلغاء'
                      : contact.notes
                      ? 'تعديل الملاحظة'
                      : 'إضافة ملاحظة'}
                  </button>
                </div>

                {editingNotes ? (
                  <form onSubmit={handleSaveNotes} className="space-y-2">
                    <textarea
                      rows={3}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="اكتب أي ملاحظة متعلقة بجهة الاتصال..."
                      className="w-full p-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        className="min-h-[36px] px-4 py-1.5 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl cursor-pointer"
                      >
                        حفظ الملاحظة
                      </button>
                    </div>
                  </form>
                ) : (
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line pr-6">
                    {contact.notes || (
                      <span className="text-slate-400 dark:text-slate-500">لا توجد ملاحظات مسجلة</span>
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {onCopyToSecureVault && (
              <button
                type="button"
                onClick={() => onCopyToSecureVault(contact)}
                className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                  isInSecureVault
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-[#0B2C78] hover:bg-[#09235E] text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {isInSecureVault
                    ? 'تحديث النسخة في جهات الاتصال الآمنة'
                    : 'نسخ إلى جهات الاتصال الآمنة (الخزنة)'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleExportSingleVcf}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#0B2C78] dark:text-blue-300" />
              <span>تصدير بطاقة الاتصال (VCF)</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
