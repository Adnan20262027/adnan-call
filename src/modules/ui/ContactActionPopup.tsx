import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  MessageSquare,
  Pencil,
  Trash2,
} from 'lucide-react';
import { ContactRecord } from '../../types/contacts';

export type PopupContactSummary = Pick<ContactRecord, 'id' | 'name' | 'phones'>;

export interface ContactActionTarget {
  contact: PopupContactSummary;
  x: number;
  y: number;
}

interface ContactActionPopupProps {
  target: ContactActionTarget | null;
  deleteConfirmLabel?: string;
  onClose: () => void;
  onSelect: (contactId: string) => void;
  onDelete: (contactId: string) => void;
  onEdit: (contactId: string) => void;
  onCopied?: (contact: PopupContactSummary) => void;
}

function copyTextFallback(value: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed opacity-0 pointer-events-none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const ContactActionPopup: React.FC<ContactActionPopupProps> = ({
  target,
  deleteConfirmLabel = 'حذف جهة الاتصال نهائياً؟',
  onClose,
  onSelect,
  onDelete,
  onEdit,
  onCopied,
}) => {
  const popupRef = useRef<HTMLDivElement | null>(null);
  const openedAtRef = useRef<number>(0);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copiedDone, setCopiedDone] = useState(false);

  useEffect(() => {
    if (!target) return;
    openedAtRef.current = Date.now();
    setConfirmingDelete(false);
    setCopiedDone(false);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  useLayoutEffect(() => {
    if (!target || !popupRef.current) return;
    const el = popupRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = el.offsetWidth || 224;
    const height = el.offsetHeight || 280;
    const margin = 12;

    const rawLeft = target.x > 0 ? target.x - width / 2 : (vw - width) / 2;
    const rawTop = target.y > 0 ? target.y - 24 : (vh - height) / 2;

    const clampedLeft = Math.max(margin, Math.min(rawLeft, vw - width - margin));
    const clampedTop = Math.max(margin, Math.min(rawTop, vh - height - margin));

    el.style.left = `${Math.round(clampedLeft)}px`;
    el.style.top = `${Math.round(clampedTop)}px`;
  }, [target, confirmingDelete]);

  if (!target) return null;

  const { contact } = target;
  const primaryPhone = contact.phones[0] ?? '';

  const handleCopyContact = async () => {
    const textToCopy =
      contact.phones.length > 0
        ? `${contact.name}\n${contact.phones.join('\n')}`
        : contact.name;
    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(textToCopy);
        copied = true;
      } catch {
        copied = copyTextFallback(textToCopy);
      }
    } else {
      copied = copyTextFallback(textToCopy);
    }

    if (copied) {
      setCopiedDone(true);
      onCopied?.(contact);
      window.setTimeout(() => {
        onClose();
      }, 450);
    } else {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`خيارات ${contact.name}`}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        // Guard against immediate close when finger lifts right after long-press
        if (Date.now() - openedAtRef.current < 350) return;
        onClose();
      }}
    >
      <div
        ref={popupRef}
        className="fixed w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        {/* Compact Header */}
        <div className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-800">
          <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {contact.name}
          </div>
          {primaryPhone && (
            <div
              dir="ltr"
              className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate text-right"
            >
              {primaryPhone}
            </div>
          )}
        </div>

        {confirmingDelete ? (
          <div className="p-3 space-y-2.5">
            <p className="text-xs font-semibold text-red-800 dark:text-red-300 leading-relaxed">
              {deleteConfirmLabel}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onDelete(contact.id);
                  onClose();
                }}
                className="flex-1 min-h-[38px] px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                نعم، حذف
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="flex-1 min-h-[38px] px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                تراجع
              </button>
            </div>
          </div>
        ) : (
          <div className="py-1 divide-y divide-slate-100 dark:divide-slate-800/70">
            {/* 1. تحديد */}
            <button
              type="button"
              onClick={() => {
                onSelect(contact.id);
                onClose();
              }}
              className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-[#0B2C78] dark:text-blue-400 shrink-0" />
              <span>تحديد</span>
            </button>

            {/* 2. حذف */}
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 text-right cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>حذف</span>
            </button>

            {/* 3. تعديل */}
            <button
              type="button"
              onClick={() => {
                onEdit(contact.id);
                onClose();
              }}
              className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
              <span>تعديل</span>
            </button>

            {/* 4. إرسال رسالة */}
            {primaryPhone ? (
              <a
                href={`sms:${primaryPhone}`}
                onClick={() => onClose()}
                className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>إرسال رسالة</span>
              </a>
            ) : (
              <div className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-medium text-slate-400 dark:text-slate-500 text-right">
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>إرسال رسالة (بدون رقم)</span>
              </div>
            )}

            {/* 5. نسخ */}
            <button
              type="button"
              onClick={() => void handleCopyContact()}
              className="w-full min-h-[42px] px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              {copiedDone ? (
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Copy className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
              )}
              <span>{copiedDone ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
