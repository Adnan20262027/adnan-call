import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ContactSortMode } from '../contacts/contactService';

interface SortFilterModalProps {
  open: boolean;
  sortMode: ContactSortMode;
  favoritesOnly: boolean;
  withPhotoOnly: boolean;
  onClose: () => void;
  onApply: (next: {
    sortMode: ContactSortMode;
    favoritesOnly: boolean;
    withPhotoOnly: boolean;
  }) => void;
}

export const SortFilterModal: React.FC<SortFilterModalProps> = ({
  open,
  sortMode,
  favoritesOnly,
  withPhotoOnly,
  onClose,
  onApply,
}) => {
  const [draftSort, setDraftSort] = useState<ContactSortMode>(sortMode);
  const [draftFav, setDraftFav] = useState<boolean>(favoritesOnly);
  const [draftPhoto, setDraftPhoto] = useState<boolean>(withPhotoOnly);

  useEffect(() => {
    if (open) {
      setDraftSort(sortMode);
      setDraftFav(favoritesOnly);
      setDraftPhoto(withPhotoOnly);
    }
  }, [open, sortMode, favoritesOnly, withPhotoOnly]);

  if (!open) return null;

  const sortOptions: Array<{ value: ContactSortMode; label: string }> = [
    { value: 'alpha_asc', label: 'حسب الاسم (أبجدي)' },
    { value: 'first_name', label: 'حسب الاسم الأول' },
    { value: 'date_added', label: 'حسب تاريخ الإضافة (الأحدث أولاً)' },
    { value: 'vault_first', label: 'المحمية في الخزنة أولاً' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sort-modal-title"
    >
      <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
        {/* Dark Blue Modal Header */}
        <div className="bg-[#0B2C78] text-white px-5 py-4 flex items-center justify-between">
          <h2 id="sort-modal-title" className="text-base font-bold">
            ترتيب وفرز الأسماء
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Sort Method */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">طريقة الترتيب</div>
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-700/70">
              {sortOptions.map((opt) => (
                <label
                  key={opt.value}
                  className="px-4 py-3 flex items-center justify-between gap-3 text-sm text-slate-900 dark:text-slate-100 cursor-pointer hover:bg-white dark:hover:bg-slate-800 transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <span className="font-medium">{opt.label}</span>
                  <input
                    type="radio"
                    name="phantom_sort_mode"
                    checked={draftSort === opt.value}
                    onChange={() => setDraftSort(opt.value)}
                    className="w-4 h-4 text-[#0070F3] border-slate-300 dark:border-slate-600 focus:ring-[#0070F3]"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Extra Filters */}
          <div className="space-y-2.5">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300">تصفية إضافية</div>
            <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl divide-y divide-slate-200/70 dark:divide-slate-700/70">
              <label className="px-4 py-3 flex items-center justify-between gap-3 text-sm text-slate-900 dark:text-slate-100 cursor-pointer hover:bg-white dark:hover:bg-slate-800 rounded-t-2xl">
                <span className="font-medium">عرض جهات الاتصال المفضلة</span>
                <input
                  type="checkbox"
                  checked={draftFav}
                  onChange={(e) => setDraftFav(e.target.checked)}
                  className="w-4 h-4 rounded text-[#0070F3] border-slate-300 dark:border-slate-600 focus:ring-[#0070F3]"
                />
              </label>

              <label className="px-4 py-3 flex items-center justify-between gap-3 text-sm text-slate-900 dark:text-slate-100 cursor-pointer hover:bg-white dark:hover:bg-slate-800 rounded-b-2xl">
                <span className="font-medium">عرض جهات اتصال مع صورة فقط</span>
                <input
                  type="checkbox"
                  checked={draftPhoto}
                  onChange={(e) => setDraftPhoto(e.target.checked)}
                  className="w-4 h-4 rounded text-[#0070F3] border-slate-300 dark:border-slate-600 focus:ring-[#0070F3]"
                />
              </label>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onApply({
                sortMode: draftSort,
                favoritesOnly: draftFav,
                withPhotoOnly: draftPhoto,
              });
              onClose();
            }}
            className="w-full min-h-[46px] bg-[#0070F3] hover:bg-[#005DD1] text-white text-sm font-bold rounded-2xl transition-colors cursor-pointer"
          >
            تطبيق
          </button>
        </div>
      </div>
    </div>
  );
};
