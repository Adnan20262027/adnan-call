import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Phone, Plus, Search, Star, X } from 'lucide-react';
import { ContactRecord } from '../../types/contacts';
import { sortContacts } from '../contacts/contactService';
import { runPrecisionSearch } from '../search/searchService';
import { ContactAvatar } from './ContactAvatar';
import { MoreOverflowMenu, OverflowMenuItem } from './MoreOverflowMenu';
import { SwipeableContactRow } from './SwipeableContactRow';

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
  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchActive) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [searchActive]);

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

  const overflowItems = useMemo<OverflowMenuItem[]>(() => {
    return [
      {
        id: 'toggle_picker',
        label: showAddPicker ? 'إخفاء قائمة الاختيار' : 'اختيار جهات لإضافتها للمفضلة',
        icon: <Star className="w-4 h-4 text-amber-500" />,
        onSelect: () => setShowAddPicker((prev) => !prev),
      },
    ];
  }, [showAddPicker]);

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
              placeholder={`بحث في ${favorites.length} مفضلة`}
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
            <div className="flex items-baseline gap-2 min-w-0 px-1">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                المفضلة
              </h1>
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                {favorites.length}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSearchActive(true)}
                aria-label="بحث في المفضلة"
                title="بحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowAddPicker((prev) => !prev)}
                aria-label="إضافة للمفضلة"
                title={showAddPicker ? 'إخفاء القائمة' : 'إضافة للمفضلة'}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                  showAddPicker
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Plus className="w-5 h-5" />
              </button>

              <MoreOverflowMenu items={overflowItems} />
            </div>
          </div>
        )}
      </header>

      {/* Favorites Flat List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        {favorites.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-3">
            <Star className="w-8 h-8 text-amber-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {query.trim()
                  ? 'لا توجد نتائج مطابقة في المفضلة.'
                  : 'قائمة المفضلة فارغة حالياً'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                اضغط على (+) بالأعلى لاختيار الأشخاص الأكثر تواصلاً.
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
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {favorites.map((c) => {
              const primaryPhone = c.phones[0] ?? '';
              return (
                <SwipeableContactRow
                  key={c.id}
                  phoneNumber={primaryPhone || undefined}
                  contactName={c.name}
                  onSwipeCall={(phone) => onLogCall?.(phone)}
                >
                  <div
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectContactForEdit(c.id)}
                      className="flex items-center gap-3 text-right min-w-0 flex-1 cursor-pointer"
                    >
                      <ContactAvatar name={c.name} photoUrl={c.photoUrl} size="md" />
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
                      </div>
                    </button>

                    <div className="flex items-center gap-0.5 shrink-0">
                      {primaryPhone && (
                        <a
                          href={`tel:${primaryPhone}`}
                          onClick={() => onLogCall?.(primaryPhone)}
                          title={`اتصال بـ ${c.name}`}
                          aria-label={`اتصال بـ ${c.name}`}
                          className="w-10 h-10 flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors"
                        >
                          <Phone className="w-4 h-4" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(c.id)}
                        title="إزالة من المفضلة"
                        aria-label={`إزالة ${c.name} من المفضلة`}
                        className="w-10 h-10 flex items-center justify-center rounded-full text-amber-500 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 transition-colors cursor-pointer"
                      >
                        <Star className="w-4 h-4 fill-amber-400" />
                      </button>
                    </div>
                  </div>
                </SwipeableContactRow>
              );
            })}
          </div>
        )}
      </div>

      {/* Quick Picker to Add Other Contacts into Favorites */}
      {showAddPicker && nonFavorites.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900">
            <h2 className="text-xs font-bold text-[#0B2C78] dark:text-blue-300">
              إضافة من قائمة الأسماء إلى المفضلة
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {nonFavorites.length} متاحة
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-80 overflow-y-auto">
            {nonFavorites.slice(0, 40).map((c) => (
              <button
                key={`pick_${c.id}`}
                type="button"
                onClick={() => onToggleFavorite(c.id)}
                className="w-full min-h-[48px] px-3.5 py-2 hover:bg-amber-50/50 dark:hover:bg-amber-950/30 flex items-center justify-between gap-2.5 text-right transition-colors cursor-pointer"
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
