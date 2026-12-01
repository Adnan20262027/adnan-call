import React, { useMemo, useState } from 'react';
import { Phone, Plus, Search, Star, X } from 'lucide-react';
import { ContactRecord } from '../../types/contacts';
import { sortContacts } from '../contacts/contactService';
import { runPrecisionSearch } from '../search/searchService';
import { ContactAvatar } from './ContactAvatar';

interface FavoritesScreenProps {
  contacts: ContactRecord[];
  onToggleFavorite: (contactId: string) => void;
  onSelectContactForEdit: (contactId: string) => void;
  onLogCall?: (phoneNumber: string) => void;
}

export const FavoritesScreen: React.FC<FavoritesScreenProps> = ({
  contacts,
  onToggleFavorite,
  onSelectContactForEdit,
  onLogCall,
}) => {
  const [query, setQuery] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);

  const favorites = useMemo(() => {
    const onlyFavs = contacts.filter((c) => Boolean(c.favorite));
    if (query.trim()) {
      return runPrecisionSearch(onlyFavs, query).map((r) => r.contact);
    }
    return sortContacts(onlyFavs, 'alpha_asc');
  }, [contacts, query]);

  const nonFavorites = useMemo(() => {
    const others = contacts.filter((c) => !c.favorite);
    if (query.trim()) {
      return runPrecisionSearch(others, query).map((r) => r.contact);
    }
    return sortContacts(others, 'alpha_asc');
  }, [contacts, query]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Star className="w-5 h-5 text-amber-300 fill-amber-300" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                المفضلة
              </h1>
              <p className="text-xs text-blue-100/90 tabular-nums">
                {favorites.length} جهة اتصال مفضلة للوصول السريع
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddPicker((prev) => !prev)}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{showAddPicker ? 'إخفاء القائمة' : 'إضافة للمفضلة'}</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="البحث في المفضلة بالاسم أو الرقم..."
            className="w-full min-h-[46px] pr-11 pl-11 py-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-300"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute left-3 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              aria-label="مسح البحث"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </section>

      {/* Favorites Grid */}
      {favorites.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-10 px-6 text-center space-y-3">
          <Star className="w-8 h-8 text-amber-400 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {query.trim()
                ? 'لا توجد نتائج مطابقة في المفضلة.'
                : 'قائمة المفضلة فارغة حالياً'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              اضغط على &quot;إضافة للمفضلة&quot; لاختيار الأشخاص الأكثر تواصلاً.
            </p>
          </div>
          {!showAddPicker && nonFavorites.length > 0 && (
            <button
              type="button"
              onClick={() => setShowAddPicker(true)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>اختيار جهات للمفضلة</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {favorites.map((c) => (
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
                          key={`${c.id}_fav_p_${idx}`}
                          dir="ltr"
                          className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums text-right truncate"
                        >
                          {phone}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 dark:text-slate-500">بدون رقم مسجل</div>
                  )}
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                {c.phones.length > 0 && (
                  <div className="flex flex-col items-center gap-1">
                    {c.phones.map((phone, idx) => (
                      <a
                        key={`${c.id}_fav_call_${idx}`}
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

                <button
                  type="button"
                  onClick={() => onToggleFavorite(c.id)}
                  title="إزالة من المفضلة"
                  aria-label={`إزالة ${c.name} من المفضلة`}
                  className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-amber-500 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors cursor-pointer"
                >
                  <Star className="w-4 h-4 fill-amber-400" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Picker to Add Other Contacts into Favorites */}
      {showAddPicker && nonFavorites.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-[#0B2C78] dark:text-blue-300">
              إضافة من قائمة الأسماء إلى المفضلة
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {nonFavorites.length} متاحة
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {nonFavorites.slice(0, 40).map((c) => (
              <button
                key={`pick_${c.id}`}
                type="button"
                onClick={() => onToggleFavorite(c.id)}
                className="min-h-[48px] px-3 py-2 bg-slate-50 dark:bg-slate-800/80 hover:bg-amber-50/60 dark:hover:bg-amber-950/40 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center justify-between gap-2.5 text-right transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ContactAvatar name={c.name} photoUrl={c.photoUrl} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {c.name}
                    </div>
                    {c.phones[0] && (
                      <div
                        dir="ltr"
                        className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums text-right truncate"
                      >
                        {c.phones[0]}
                      </div>
                    )}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                  <Star className="w-3.5 h-3.5" />
                  <span>إضافة</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
