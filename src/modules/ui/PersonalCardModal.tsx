import React, { useState } from 'react';
import { Check, Copy, Download, User, X } from 'lucide-react';
import { exportToVcf } from '../../utils/vcfCodec';

export interface PersonalProfile {
  name: string;
  phone: string;
  company: string;
  emergencyNote: string;
}

const PROFILE_STORAGE_KEY = 'adnan_call_my_profile_v1';

export function loadPersonalProfile(): PersonalProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      return { name: '', phone: '', company: '', emergencyNote: '' };
    }
    const parsed = JSON.parse(raw) as Partial<PersonalProfile>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      company: typeof parsed.company === 'string' ? parsed.company : '',
      emergencyNote:
        typeof parsed.emergencyNote === 'string' ? parsed.emergencyNote : '',
    };
  } catch {
    return { name: '', phone: '', company: '', emergencyNote: '' };
  }
}

export function savePersonalProfile(profile: PersonalProfile): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

interface PersonalCardModalProps {
  open: boolean;
  profile: PersonalProfile;
  onClose: () => void;
  onSave: (next: PersonalProfile) => void;
}

export const PersonalCardModal: React.FC<PersonalCardModalProps> = ({
  open,
  profile,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState(profile.phone);
  const [company, setCompany] = useState(profile.company);
  const [emergencyNote, setEmergencyNote] = useState(profile.emergencyNote);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const next: PersonalProfile = {
      name: name.trim(),
      phone: phone.trim(),
      company: company.trim(),
      emergencyNote: emergencyNote.trim(),
    };
    savePersonalProfile(next);
    onSave(next);
    onClose();
  };

  const handleCopyCard = async () => {
    const summary = [
      name.trim() || 'بطاقتي الشخصية',
      phone.trim(),
      company.trim(),
      emergencyNote.trim() ? `الطوارئ: ${emergencyNote.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleExportMyVcf = () => {
    const vcf = exportToVcf([
      {
        id: 'my_profile',
        name: name.trim() || 'بطاقتي الشخصية',
        phones: phone.trim() ? [phone.trim()] : [],
        company: company.trim() || undefined,
        notes: emergencyNote.trim() || undefined,
        category: 'بطاقة الأعمال',
        inVault: true,
        protectedFromDelete: true,
        updatedAt: new Date().toISOString(),
        source: 'vault',
      },
    ]);
    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MyCard_AdnanCall.vcf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إعداد الملف الشخصي وبطاقة الأعمال"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <User className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                بطاقة الأعمال ومعلومات الطوارئ
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                تحفظ محلياً في هاتفك لنسخها أو مشاركتها سريعاً
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              الاسم الكامل
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثال: عدنان ..."
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              رقمي الشخصي
            </label>
            <input
              type="tel"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+967..."
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono text-left text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              العمل / المسمى الوظيفي
            </label>
            <input
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="اختياري"
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              معلومات الطوارئ (فصيلة الدم / رقم الطوارئ)
            </label>
            <input
              type="text"
              value={emergencyNote}
              onChange={(e) => setEmergencyNote(e.target.value)}
              placeholder="اختياري — تظهر للطوارئ فقط"
              className="w-full min-h-[42px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopyCard()}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'نُسخت' : 'نسخ'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportMyVcf}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>بطاقة VCF</span>
              </button>
            </div>

            <button
              type="submit"
              className="min-h-[40px] px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl cursor-pointer"
            >
              حفظ البطاقة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
