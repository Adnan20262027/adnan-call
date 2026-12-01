import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  CallLogDirection,
  CallLogEntry,
  ContactRecord,
} from '../../types/contacts';
import {
  areSamePhoneNumber,
  normalizePhoneDigits,
  normalizeText,
} from '../../utils/arabicNormalize';
import { ContactAvatar } from './ContactAvatar';
import { MoreOverflowMenu, OverflowMenuItem } from './MoreOverflowMenu';
import { SwipeableContactRow } from './SwipeableContactRow';

interface CallLogScreenProps {
  callLogs: CallLogEntry[];
  contacts: ContactRecord[];
  onLogCall: (phoneNumber: string, direction?: CallLogDirection) => void;
  onDeleteLogEntry: (id: string) => void;
  onClearAllLogs: () => void;
  onSelectContactForEdit: (contactId: string) => void;
  onSaveNewNumber: (phoneNumber: string) => void;
}

type DirectionFilter = 'all' | CallLogDirection;

function formatCallDuration(seconds: number, direction: CallLogDirection): string {
  if (direction === 'missed') return 'لم يُرد عليها';
  if (seconds <= 0) return 'تم الاتصال';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} ث`;
  return `${mins}:${String(secs).padStart(2, '0')} د`;
}

function formatCallTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
  const dayDiff = Math.round((todayStart - targetStart) / 86_400_000);
  const timeStr = date.toLocaleTimeString('ar-SA', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (dayDiff === 0) return `اليوم · ${timeStr}`;
  if (dayDiff === 1) return `أمس · ${timeStr}`;
  return (
    date.toLocaleDateString('ar-SA', {
      month: 'short',
      day: 'numeric',
    }) + ` · ${timeStr}`
  );
}

export const CallLogScreen: React.FC<CallLogScreenProps> = ({
  callLogs,
  contacts,
  onLogCall,
  onDeleteLogEntry,
  onClearAllLogs,
  onSelectContactForEdit,
  onSaveNewNumber,
}) => {
  const [filter, setFilter] = useState<DirectionFilter>('all');
  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchActive) {
      window.setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [searchActive]);

  const enrichedLogs = useMemo(() => {
    return callLogs.map((entry) => {
      const matchedContact =
        contacts.find((c) =>
          c.phones.some((p) => areSamePhoneNumber(p, entry.phoneNumber))
        ) ?? null;
      return { entry, matchedContact };
    });
  }, [callLogs, contacts]);

  const counts = useMemo(() => {
    let missed = 0;
    let outgoing = 0;
    let incoming = 0;
    for (const entry of callLogs) {
      if (entry.direction === 'missed') missed++;
      else if (entry.direction === 'outgoing') outgoing++;
      else incoming++;
    }
    return {
      all: callLogs.length,
      missed,
      outgoing,
      incoming,
    };
  }, [callLogs]);

  const filteredLogs = useMemo(() => {
    const qNorm = normalizeText(query);
    const qDigits = normalizePhoneDigits(query);

    return enrichedLogs.filter(({ entry, matchedContact }) => {
      if (filter !== 'all' && entry.direction !== filter) return false;
      if (!query.trim()) return true;

      const phoneDigits = normalizePhoneDigits(entry.phoneNumber);
      const phoneMatch =
        (qDigits.length > 0 && phoneDigits.includes(qDigits)) ||
        entry.phoneNumber.includes(query.trim());
      const nameMatch =
        matchedContact && qNorm
          ? normalizeText(matchedContact.name).includes(qNorm)
          : false;
      return phoneMatch || nameMatch;
    });
  }, [enrichedLogs, filter, query]);

  const filterTabs: Array<{ id: DirectionFilter; label: string; count: number }> = [
    { id: 'all', label: 'الكل', count: counts.all },
    { id: 'missed', label: 'فائتة', count: counts.missed },
    { id: 'outgoing', label: 'صادرة', count: counts.outgoing },
    { id: 'incoming', label: 'واردة', count: counts.incoming },
  ];

  const overflowItems = useMemo<OverflowMenuItem[]>(() => {
    return [
      {
        id: 'clear_logs',
        label: 'مسح سجل المكالمات بالكامل',
        icon: <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />,
        danger: true,
        disabled: callLogs.length === 0,
        onSelect: () => setConfirmClearOpen(true),
      },
    ];
  }, [callLogs.length]);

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
              placeholder={`بحث في ${counts.all} مكالمة`}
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
                سجل المكالمات
              </h1>
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                {counts.all}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setSearchActive(true)}
                aria-label="بحث في السجل"
                title="بحث"
                className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Search className="w-5 h-5" />
              </button>

              <MoreOverflowMenu items={overflowItems} />
            </div>
          </div>
        )}
      </header>

      {/* Inline Clear Confirmation */}
      {confirmClearOpen && (
        <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs font-medium text-red-900 dark:text-red-200">
            هل تريد مسح جميع سجلات المكالمات الحالية نهائياً؟
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClearAllLogs();
                setConfirmClearOpen(false);
              }}
              className="min-h-[36px] px-3.5 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              تأكيد المسح
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="min-h-[36px] px-3.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Clean Underline Tabs + Flat Hairline List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div
          role="tablist"
          aria-label="تصفية سجل المكالمات"
          className="grid grid-cols-4 border-b border-slate-100 dark:border-slate-800"
        >
          {filterTabs.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[42px] px-2 py-2 text-xs font-bold transition-colors flex items-center justify-center gap-1 border-b-2 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#0B2C78] dark:border-blue-400 text-[#0B2C78] dark:text-blue-300'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] opacity-75 tabular-nums">({tab.count})</span>
              </button>
            );
          })}
        </div>

        {filteredLogs.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <Clock className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              لا توجد مكالمات مطابقة
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              ستظهر هنا جميع المكالمات الصادرة والواردة والفائتة تلقائياً.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredLogs.map(({ entry, matchedContact }) => {
              const isMissed = entry.direction === 'missed';
              const isOutgoing = entry.direction === 'outgoing';
              const directionLabel = isMissed
                ? 'فائتة'
                : isOutgoing
                ? 'صادرة'
                : 'واردة';

              return (
                <SwipeableContactRow
                  key={entry.id}
                  phoneNumber={entry.phoneNumber}
                  contactName={matchedContact ? matchedContact.name : entry.phoneNumber}
                  onSwipeCall={(phone) => onLogCall(phone, 'outgoing')}
                >
                  <div
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (matchedContact) {
                          onSelectContactForEdit(matchedContact.id);
                        } else {
                          onSaveNewNumber(entry.phoneNumber);
                        }
                      }}
                      className="flex items-center gap-3 text-right min-w-0 flex-1 cursor-pointer"
                    >
                    <ContactAvatar
                      name={matchedContact ? matchedContact.name : '#'}
                      photoUrl={matchedContact?.photoUrl}
                      size="md"
                    />

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div
                        dir={matchedContact ? undefined : 'ltr'}
                        className={`text-sm font-semibold truncate ${
                          isMissed
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-900 dark:text-slate-100'
                        } ${matchedContact ? '' : 'font-mono text-right'}`}
                      >
                        {matchedContact ? matchedContact.name : entry.phoneNumber}
                      </div>

                      {matchedContact && (
                        <div
                          dir="ltr"
                          className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums text-right truncate"
                        >
                          {entry.phoneNumber}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isMissed
                              ? 'text-red-600 dark:text-red-400'
                              : isOutgoing
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#0B2C78] dark:text-blue-300'
                          }`}
                        >
                          {isMissed ? (
                            <PhoneMissed className="w-3 h-3" />
                          ) : isOutgoing ? (
                            <PhoneOutgoing className="w-3 h-3" />
                          ) : (
                            <PhoneIncoming className="w-3 h-3" />
                          )}
                          <span>{directionLabel}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatCallDuration(entry.durationSeconds, entry.direction)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatCallTimestamp(entry.timestamp)}
                        </span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {!matchedContact && (
                      <button
                        type="button"
                        onClick={() => onSaveNewNumber(entry.phoneNumber)}
                        title="حفظ الرقم كجهة اتصال"
                        aria-label={`حفظ ${entry.phoneNumber}`}
                        className="w-9 h-9 flex items-center justify-center rounded-full text-[#0B2C78] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                      </button>
                    )}

                    <a
                      href={`tel:${entry.phoneNumber}`}
                      onClick={() => onLogCall(entry.phoneNumber, 'outgoing')}
                      title={`اتصال بـ ${matchedContact ? matchedContact.name : entry.phoneNumber}`}
                      aria-label={`اتصال بـ ${entry.phoneNumber}`}
                      className="w-9 h-9 flex items-center justify-center rounded-full text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                    </a>

                    <button
                      type="button"
                      onClick={() => onDeleteLogEntry(entry.id)}
                      title="حذف من السجل"
                      aria-label="حذف السجل"
                      className="w-9 h-9 flex items-center justify-center rounded-full text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </SwipeableContactRow>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
