import React, { useMemo, useState } from 'react';
import {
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
  return date.toLocaleDateString('ar-SA', {
    month: 'short',
    day: 'numeric',
  }) + ` · ${timeStr}`;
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
  const [query, setQuery] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Pre-match call logs against saved contacts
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

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <section className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight">
                سجل المكالمات
              </h1>
              <p className="text-xs text-blue-100/90 tabular-nums">
                {counts.all} مكالمة مسجلة · {counts.missed} مكالمات فائتة
              </p>
            </div>
          </div>

          {callLogs.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen((prev) => !prev)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/12 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح السجل</span>
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="البحث في سجل المكالمات بالاسم أو الرقم..."
            className="w-full min-h-[46px] pr-11 pl-11 py-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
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
              className="min-h-[38px] px-3.5 py-1.5 bg-red-700 hover:bg-red-800 text-white text-xs font-semibold rounded-xl cursor-pointer"
            >
              تأكيد المسح
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(false)}
              className="min-h-[38px] px-3.5 py-1.5 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Segmented Direction Filter Bar */}
      <div
        role="tablist"
        aria-label="تصفية سجل المكالمات"
        className="grid grid-cols-4 gap-1.5 p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl"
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
              className={`min-h-[40px] px-2 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#0B2C78] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] tabular-nums ${
                  active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                ({tab.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Call Log Entries */}
      {filteredLogs.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 px-6 text-center space-y-2">
          <Clock className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            لا توجد مكالمات مطابقة
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            ستظهر هنا جميع المكالمات الصادرة والواردة والفائتة تلقائياً.
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filteredLogs.map(({ entry, matchedContact }) => {
            const isMissed = entry.direction === 'missed';
            const isOutgoing = entry.direction === 'outgoing';
            const directionLabel = isMissed
              ? 'مكالمة فائتة'
              : isOutgoing
              ? 'مكالمة صادرة'
              : 'مكالمة واردة';

            return (
              <div
                key={entry.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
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
                  <div className="shrink-0">
                    <ContactAvatar
                      name={matchedContact ? matchedContact.name : '#'}
                      photoUrl={matchedContact?.photoUrl}
                      size="md"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div
                      className={`text-sm font-bold truncate ${
                        isMissed
                          ? 'text-red-700 dark:text-red-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {matchedContact ? matchedContact.name : 'رقم غير محفوظ'}
                    </div>

                    <div
                      dir="ltr"
                      className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums text-right truncate"
                    >
                      {entry.phoneNumber}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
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

                <div className="flex items-center gap-1 shrink-0">
                  {!matchedContact && (
                    <button
                      type="button"
                      onClick={() => onSaveNewNumber(entry.phoneNumber)}
                      title="حفظ الرقم كجهة اتصال"
                      aria-label={`حفظ ${entry.phoneNumber}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#0B2C78] dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                    </button>
                  )}

                  <a
                    href={`tel:${entry.phoneNumber}`}
                    onClick={() => onLogCall(entry.phoneNumber, 'outgoing')}
                    title={`اتصال بـ ${matchedContact ? matchedContact.name : entry.phoneNumber}`}
                    aria-label={`اتصال بـ ${entry.phoneNumber}`}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </a>

                  <button
                    type="button"
                    onClick={() => onDeleteLogEntry(entry.id)}
                    title="حذف من السجل"
                    aria-label="حذف السجل"
                    className="min-w-[38px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
