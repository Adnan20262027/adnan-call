import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Delete,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { ContactInput } from '../contacts/contactService';
import { CallLogEntry, ContactRecord, ContactSaveMode } from '../../types/contacts';
import {
  areSamePhoneNumber,
  normalizePhoneDigits,
  normalizeText,
  toAsciiDigits,
} from '../../utils/arabicNormalize';
import { ContactAvatar } from './ContactAvatar';

interface DialPadScreenProps {
  contacts: ContactRecord[];
  callLogs?: CallLogEntry[];
  onLogCall?: (phoneNumber: string) => void;
  onClearCallLogs?: () => void;
  onSaveNewNumber: (phoneNumber: string) => void;
  onQuickCreateContact?: (contact: ContactInput, saveMode?: ContactSaveMode) => void;
  onAppendNumberToContact?: (contactId: string, phoneNumber: string) => void;
  onSelectContactForEdit: (contactId: string) => void;
}

interface RecentDialEntry {
  number: string;
  dialedAt: string;
}

const RECENT_DIALS_STORAGE_KEY = 'phantom_contacts_recent_dials_v1';

const KEYPAD_BUTTONS: Array<{ digit: string; sub: string }> = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'أ ب ت' },
  { digit: '3', sub: 'ث ج ح' },
  { digit: '4', sub: 'د ذ ر' },
  { digit: '5', sub: 'س ش ص' },
  { digit: '6', sub: 'ع غ ف' },
  { digit: '7', sub: 'ق ك ل' },
  { digit: '8', sub: 'م ن هـ' },
  { digit: '9', sub: 'و ي' },
  { digit: '*', sub: '' },
  { digit: '0', sub: '+' },
  { digit: '#', sub: '' },
];

const DTMF_FREQS: Record<string, [number, number]> = {
  '1': [697, 1209],
  '2': [697, 1336],
  '3': [697, 1477],
  '4': [770, 1209],
  '5': [770, 1336],
  '6': [770, 1477],
  '7': [852, 1209],
  '8': [852, 1336],
  '9': [852, 1477],
  '*': [941, 1209],
  '0': [941, 1336],
  '#': [941, 1477],
};

const T9_DIGIT_CHAR_MAP: Record<string, string> = {
  '2': 'abcابت',
  '3': 'defثجحخ',
  '4': 'ghiدذرز',
  '5': 'jklسشصضطظ',
  '6': 'mnoعغفق',
  '7': 'pqrsكل',
  '8': 'tuvمنه',
  '9': 'wxyzوي',
};

/**
 * Sanitizes typed/pasted dial input:
 * - Converts Arabic-Indic numerals (٠-٩ / ۰-۹) to ASCII 0-9
 * - Keeps only numeric dial characters [0-9+*#]
 * - Ensures '+' only appears as the leading international prefix
 */
export function sanitizeDialInput(raw: string): string {
  const ascii = toAsciiDigits(raw);
  const filtered = ascii.replace(/[^0-9+*#]/g, '');
  if (!filtered) return '';
  const startsWithPlus = filtered.startsWith('+');
  const withoutPlus = filtered.replace(/\+/g, '');
  const result = startsWithPlus ? `+${withoutPlus}` : withoutPlus;
  return result.slice(0, 24);
}

function nameToT9Digits(name: string): string {
  const norm = normalizeText(name).replace(/\s+/g, '');
  let out = '';
  for (const ch of norm) {
    let matched = '';
    for (const [digit, chars] of Object.entries(T9_DIGIT_CHAR_MAP)) {
      if (chars.includes(ch)) {
        matched = digit;
        break;
      }
    }
    out += matched;
  }
  return out;
}

function loadRecentDials(): RecentDialEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_DIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function playDtmfTone(digit: string, ctxRef: React.MutableRefObject<AudioContext | null>) {
  const freqs = DTMF_FREQS[digit];
  if (!freqs) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    gain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.frequency.setValueAtTime(freqs[0], now);
    osc2.frequency.setValueAtTime(freqs[1], now);
    osc1.connect(gain);
    osc2.connect(gain);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.08);
    osc2.stop(now + 0.08);
  } catch {
    // Audio playback unavailable
  }
}

export const DialPadScreen: React.FC<DialPadScreenProps> = ({
  contacts,
  callLogs,
  onLogCall,
  onClearCallLogs,
  onSaveNewNumber,
  onQuickCreateContact,
  onAppendNumberToContact,
  onSelectContactForEdit,
}) => {
  const [dialed, setDialed] = useState('');
  const [toneEnabled, setToneEnabled] = useState(true);
  const [recentDials, setRecentDials] = useState<RecentDialEntry[]>(() =>
    loadRecentDials()
  );

  // Single modal overlay for adding number to contacts (NEVER shifts keypad!)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'new' | 'existing'>('new');
  const [quickName, setQuickName] = useState('');
  const [quickSaveMode, setQuickSaveMode] = useState<ContactSaveMode>('both');
  const [quickCreateError, setQuickCreateError] = useState('');
  const [existingQuery, setExistingQuery] = useState('');
  const [quickSuccessMsg, setQuickSuccessMsg] = useState('');

  const callLinkRef = useRef<HTMLAnchorElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const zeroHoldTimerRef = useRef<number | null>(null);
  const zeroHoldTriggeredRef = useRef(false);
  const backspaceHoldTimerRef = useRef<number | null>(null);
  const backspaceRepeatRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (zeroHoldTimerRef.current) window.clearTimeout(zeroHoldTimerRef.current);
      if (backspaceHoldTimerRef.current)
        window.clearTimeout(backspaceHoldTimerRef.current);
      if (backspaceRepeatRef.current)
        window.clearInterval(backspaceRepeatRef.current);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const persistRecentDials = (next: RecentDialEntry[]) => {
    setRecentDials(next);
    try {
      window.localStorage.setItem(RECENT_DIALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const displayedRecentDials = useMemo<RecentDialEntry[]>(() => {
    if (callLogs) {
      const seen = new Set<string>();
      const items: RecentDialEntry[] = [];
      for (const entry of callLogs) {
        const key = normalizePhoneDigits(entry.phoneNumber) || entry.phoneNumber;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({ number: entry.phoneNumber, dialedAt: entry.timestamp });
        if (items.length >= 6) break;
      }
      return items;
    }
    return recentDials;
  }, [callLogs, recentDials]);

  const recordDialCall = (num: string) => {
    const clean = num.trim();
    if (!clean) return;
    onLogCall?.(clean);
    const next: RecentDialEntry[] = [
      { number: clean, dialedAt: new Date().toISOString() },
      ...recentDials.filter((r) => r.number !== clean),
    ].slice(0, 10);
    persistRecentDials(next);
  };

  const appendKey = (val: string) => {
    setQuickSuccessMsg('');
    if (toneEnabled) {
      playDtmfTone(val, audioCtxRef);
    }
    setDialed((prev) => {
      if (prev.length >= 24) return prev;
      return sanitizeDialInput(prev + val);
    });
  };

  const handleToggleLeadingPlus = () => {
    setQuickSuccessMsg('');
    setDialed((prev) => {
      if (prev.startsWith('+')) return prev;
      if (prev.startsWith('00')) {
        return sanitizeDialInput(`+${prev.slice(2)}`);
      }
      return sanitizeDialInput(`+${prev}`);
    });
  };

  const handleDialInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuickSuccessMsg('');
    setDialed(sanitizeDialInput(e.target.value));
  };

  const handleBackspace = () => {
    setDialed((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setDialed('');
    setQuickCreateError('');
    setQuickSuccessMsg('');
  };

  const handleZeroPointerDown = () => {
    zeroHoldTriggeredRef.current = false;
    if (zeroHoldTimerRef.current) {
      window.clearTimeout(zeroHoldTimerRef.current);
    }
    zeroHoldTimerRef.current = window.setTimeout(() => {
      zeroHoldTriggeredRef.current = true;
      handleToggleLeadingPlus();
    }, 450);
  };

  const handleZeroPointerUp = () => {
    if (zeroHoldTimerRef.current) {
      window.clearTimeout(zeroHoldTimerRef.current);
      zeroHoldTimerRef.current = null;
    }
  };

  const handleBackspacePointerDown = () => {
    if (backspaceHoldTimerRef.current)
      window.clearTimeout(backspaceHoldTimerRef.current);
    if (backspaceRepeatRef.current)
      window.clearInterval(backspaceRepeatRef.current);

    backspaceHoldTimerRef.current = window.setTimeout(() => {
      backspaceRepeatRef.current = window.setInterval(() => {
        setDialed((prev) => prev.slice(0, -1));
      }, 90);
    }, 420);
  };

  const handleBackspacePointerUp = () => {
    if (backspaceHoldTimerRef.current) {
      window.clearTimeout(backspaceHoldTimerRef.current);
      backspaceHoldTimerRef.current = null;
    }
    if (backspaceRepeatRef.current) {
      window.clearInterval(backspaceRepeatRef.current);
      backspaceRepeatRef.current = null;
    }
  };

  const handleOpenAddModal = () => {
    if (!dialed.trim()) return;
    setAddMode('new');
    setQuickName('');
    setQuickSaveMode('both');
    setQuickCreateError('');
    setExistingQuery('');
    setAddModalOpen(true);
  };

  const handleSubmitQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickName.trim()) {
      setQuickCreateError('أدخل اسم جهة الاتصال أولاً.');
      return;
    }
    const cleanPhone = dialed.trim();
    if (!cleanPhone) {
      setQuickCreateError('أدخل رقم الهاتف أولاً.');
      return;
    }

    if (onQuickCreateContact) {
      const protectedFlag = quickSaveMode !== 'phone_only';
      onQuickCreateContact(
        {
          name: quickName.trim(),
          phones: [cleanPhone],
          category: 'عام',
          inVault: protectedFlag,
          protectedFromDelete: protectedFlag,
          source: 'vault',
        },
        quickSaveMode
      );
      setAddModalOpen(false);
      setQuickName('');
      setQuickCreateError('');
      setQuickSuccessMsg(`تم حفظ "${quickName.trim()}" (${cleanPhone}) بنجاح.`);
    } else {
      setAddModalOpen(false);
      onSaveNewNumber(cleanPhone);
    }
  };

  const matchingContacts = useMemo(() => {
    const cleanInput = dialed.trim();
    if (!cleanInput) return [];
    const digitsOnly = normalizePhoneDigits(cleanInput);
    const localDigits = digitsOnly.replace(/^0+/, '');
    if (digitsOnly.length < 2) return [];

    const results: Array<{
      contact: ContactRecord;
      matchedPhone: string;
      score: number;
    }> = [];

    for (const c of contacts) {
      let bestScore = 0;
      let matchedPhone = c.phones[0] ?? '';

      for (const p of c.phones) {
        const normPhone = normalizePhoneDigits(p);
        if (!normPhone) continue;
        if (areSamePhoneNumber(p, cleanInput) || normPhone === digitsOnly) {
          bestScore = 100;
          matchedPhone = p;
          break;
        }
        if (
          normPhone.includes(digitsOnly) ||
          (localDigits.length >= 2 && normPhone.includes(localDigits)) ||
          p.includes(cleanInput)
        ) {
          const nextScore = normPhone.startsWith(digitsOnly) ? 85 : 70;
          if (nextScore > bestScore) {
            bestScore = nextScore;
            matchedPhone = p;
          }
        }
      }

      if (bestScore === 0 && /^[2-9]+$/.test(digitsOnly)) {
        const t9 = nameToT9Digits(c.name);
        if (t9.includes(digitsOnly)) {
          bestScore = t9.startsWith(digitsOnly) ? 65 : 50;
        }
      }

      if (bestScore > 0 && matchedPhone) {
        results.push({ contact: c, matchedPhone, score: bestScore });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 6);
  }, [contacts, dialed]);

  const pickerContacts = useMemo(() => {
    const qText = normalizeText(existingQuery);
    const qDigits = normalizePhoneDigits(existingQuery);
    const list = existingQuery.trim()
      ? contacts.filter((c) => {
          const nameHit = qText ? normalizeText(c.name).includes(qText) : false;
          const phoneHit =
            qDigits.length >= 2
              ? c.phones.some((p) => normalizePhoneDigits(p).includes(qDigits))
              : false;
          return nameHit || phoneHit;
        })
      : contacts;
    return list.slice(0, 15);
  }, [contacts, existingQuery]);

  const canDial = dialed.trim().length > 0;
  const hasRealNumber =
    normalizePhoneDigits(dialed).length >= 3 || /[*#]/.test(dialed);

  return (
    <div className="max-w-lg mx-auto space-y-4">
      {/* Main Fixed-Geometry Dialer Card — ZERO dynamic mounts above keypad */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
        {/* Top Action Header Bar (Single Add-to-Contacts CTA on Top + Sound Toggle) */}
        <div className="bg-gradient-to-b from-[#0B2C78] to-[#1342AC] text-white px-4 py-3.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-sm sm:text-base font-bold tracking-tight truncate">
              لوحة المفاتيح
            </h1>
            <button
              type="button"
              onClick={() => setToneEnabled((prev) => !prev)}
              title={toneEnabled ? 'كتم نغمة المفاتيح' : 'تفعيل نغمة المفاتيح'}
              aria-label={toneEnabled ? 'كتم نغمة المفاتيح' : 'تفعيل نغمة المفاتيح'}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {toneEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-300" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-300" />
              )}
            </button>
          </div>

          <button
            type="button"
            disabled={!canDial}
            onClick={handleOpenAddModal}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              canDial
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                : 'bg-white/10 text-white/45 cursor-not-allowed'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>إضافة لجهة اتصال</span>
          </button>
        </div>

        {/* Fixed-Height Display Area & Tactile Sculpted Keypad */}
        <div className="p-4 sm:p-6 space-y-5">
          {/* Fixed 68px Display Bar (Never shifts height!) */}
          <div className="h-[68px] bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl px-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleClear}
              disabled={!canDial}
              aria-label="مسح الرقم"
              className={`w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 transition-opacity ${
                canDial
                  ? 'opacity-100 cursor-pointer'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              <X className="w-4 h-4" />
            </button>

            <input
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              value={dialed}
              onChange={handleDialInputChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && canDial) {
                  e.preventDefault();
                  recordDialCall(dialed);
                  callLinkRef.current?.click();
                }
              }}
              placeholder="أدخل رقم الهاتف..."
              aria-label="رقم الهاتف للاتصال"
              className="flex-1 min-w-0 bg-transparent text-center font-mono text-2xl sm:text-[28px] font-bold tracking-wider text-[#0B2C78] dark:text-white tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:text-sm placeholder:tracking-normal focus:outline-none"
            />

            <div className="w-10 h-10 shrink-0" aria-hidden="true" />
          </div>

          {/* Sculpted 3x4 Circular Phone Keypad (Always fixed at same vertical offset!) */}
          <div
            dir="ltr"
            className="max-w-[300px] sm:max-w-[324px] mx-auto grid grid-cols-3 gap-x-4 gap-y-3.5"
          >
            {KEYPAD_BUTTONS.map((btn) => {
              const isZero = btn.digit === '0';
              return (
                <button
                  key={btn.digit}
                  type="button"
                  onPointerDown={isZero ? handleZeroPointerDown : undefined}
                  onPointerUp={isZero ? handleZeroPointerUp : undefined}
                  onPointerLeave={isZero ? handleZeroPointerUp : undefined}
                  onPointerCancel={isZero ? handleZeroPointerUp : undefined}
                  onClick={() => {
                    if (isZero && zeroHoldTriggeredRef.current) {
                      zeroHoldTriggeredRef.current = false;
                      return;
                    }
                    appendKey(btn.digit);
                  }}
                  aria-label={isZero ? '0 أو اضغط مطولاً لـ +' : btn.digit}
                  className="w-[74px] h-[74px] sm:w-[78px] sm:h-[78px] mx-auto rounded-full bg-gradient-to-b from-slate-50 to-slate-100 hover:from-blue-50 hover:to-blue-100/70 active:scale-95 dark:from-slate-800 dark:to-slate-800/70 dark:hover:from-slate-700 dark:hover:to-slate-700 border border-slate-200/90 dark:border-slate-700 shadow-xs flex flex-col items-center justify-center transition-all cursor-pointer select-none"
                >
                  <span className="font-mono text-[26px] font-bold text-slate-900 dark:text-white leading-none tabular-nums">
                    {btn.digit}
                  </span>
                  {btn.sub && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-400 mt-1 font-medium leading-none">
                      {btn.sub}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Primary Call & Quick Controls Row (Fixed Height) */}
          <div
            dir="ltr"
            className="max-w-[300px] sm:max-w-[324px] mx-auto grid grid-cols-3 items-center gap-x-4 pt-1"
          >
            <button
              type="button"
              onClick={handleToggleLeadingPlus}
              title="إضافة رمز دولي +"
              aria-label="إضافة علامة الزائد +"
              className="w-14 h-14 mx-auto rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center text-xl font-mono font-bold transition-colors cursor-pointer"
            >
              +
            </button>

            {canDial ? (
              <a
                ref={callLinkRef}
                href={`tel:${dialed.trim()}`}
                onClick={() => recordDialCall(dialed)}
                aria-label="إجراء الاتصال"
                title="اتصال"
                className="w-[74px] h-[74px] mx-auto rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/25 flex items-center justify-center transition-all"
              >
                <Phone className="w-7 h-7" />
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-label="إجراء الاتصال"
                className="w-[74px] h-[74px] mx-auto rounded-full bg-emerald-600/35 dark:bg-emerald-700/30 text-white/70 flex items-center justify-center cursor-not-allowed"
              >
                <Phone className="w-7 h-7" />
              </button>
            )}

            <button
              type="button"
              onClick={handleBackspace}
              onPointerDown={handleBackspacePointerDown}
              onPointerUp={handleBackspacePointerUp}
              onPointerLeave={handleBackspacePointerUp}
              onPointerCancel={handleBackspacePointerUp}
              disabled={!canDial}
              aria-label="حذف آخر رقم"
              title="حذف آخر رقم"
              className="w-14 h-14 mx-auto rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 disabled:opacity-30 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
            >
              <Delete className="w-5 h-5" />
            </button>
          </div>
        </div>
      </section>

      {/* Save Feedback Banner BELOW Keypad (never shifts keypad!) */}
      {quickSuccessMsg && (
        <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{quickSuccessMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setQuickSuccessMsg('')}
            className="text-emerald-700 dark:text-emerald-300 hover:opacity-80 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Suggested Matching Contacts BELOW Keypad (never shifts keypad!) */}
      {matchingContacts.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-[#0B2C78] dark:text-blue-300 tabular-nums">
              مطابقات مقترحة ({matchingContacts.length})
            </span>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {matchingContacts.map(({ contact, matchedPhone }) => (
              <div
                key={`${contact.id}_${matchedPhone}`}
                className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
              >
                <button
                  type="button"
                  onClick={() => setDialed(sanitizeDialInput(matchedPhone))}
                  className="flex items-center gap-2.5 text-right min-w-0 flex-1 cursor-pointer"
                >
                  <ContactAvatar
                    name={contact.name}
                    photoUrl={contact.photoUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {contact.name}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums text-right truncate"
                    >
                      {matchedPhone}
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectContactForEdit(contact.id)}
                    className="px-2.5 py-1.5 text-[11px] text-[#0B2C78] dark:text-blue-300 font-medium hover:bg-blue-50 dark:hover:bg-slate-700 rounded-lg cursor-pointer"
                  >
                    عرض
                  </button>
                  <a
                    href={`tel:${matchedPhone}`}
                    onClick={() => recordDialCall(matchedPhone)}
                    title={`اتصال بـ ${contact.name}`}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Dialed Numbers BELOW Keypad */}
      {!canDial && displayedRecentDials.length > 0 && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#0B2C78] dark:text-blue-400" />
              <span>آخر الأرقام المطلوبة</span>
            </span>
            <button
              type="button"
              onClick={() => {
                persistRecentDials([]);
                onClearCallLogs?.();
              }}
              className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>مسح السجل</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {displayedRecentDials.map((entry) => {
              const matched = contacts.find((c) =>
                c.phones.some((p) => areSamePhoneNumber(p, entry.number))
              );
              return (
                <div
                  key={`${entry.number}_${entry.dialedAt}`}
                  className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 rounded-xl px-3 py-2 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setDialed(sanitizeDialInput(entry.number))}
                    className="text-right min-w-0 flex-1 cursor-pointer"
                  >
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {matched ? matched.name : 'رقم غير محفوظ'}
                    </div>
                    <div
                      dir="ltr"
                      className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums text-right truncate"
                    >
                      {entry.number}
                    </div>
                  </button>

                  <a
                    href={`tel:${entry.number}`}
                    onClick={() => recordDialCall(entry.number)}
                    title={`إعادة الاتصال بـ ${entry.number}`}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shrink-0"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Floating Modal for Single "إضافة لجهة اتصال" Button */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dialpad-add-title"
        >
          <div className="bg-white dark:bg-slate-900 w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl">
            <div className="bg-[#0B2C78] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 id="dialpad-add-title" className="text-sm sm:text-base font-bold">
                  إضافة الرقم إلى جهات الاتصال
                </h2>
                <p
                  dir="ltr"
                  className="text-xs text-blue-100 font-mono tabular-nums text-right mt-0.5"
                >
                  {dialed}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Segmented Mode Switch: New vs Existing */}
              {onAppendNumberToContact && contacts.length > 0 && (
                <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAddMode('new')}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      addMode === 'new'
                        ? 'bg-white dark:bg-slate-900 text-[#0B2C78] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>جهة اتصال جديدة</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasRealNumber}
                    onClick={() => setAddMode('existing')}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 ${
                      addMode === 'existing'
                        ? 'bg-white dark:bg-slate-900 text-[#0B2C78] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>جهة موجودة</span>
                  </button>
                </div>
              )}

              {addMode === 'new' ? (
                <form onSubmit={handleSubmitQuickCreate} className="space-y-3.5">
                  {quickCreateError && (
                    <p className="text-xs font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl px-3 py-2">
                      {quickCreateError}
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      الاسم الكامل
                    </label>
                    <input
                      type="text"
                      value={quickName}
                      onChange={(e) => setQuickName(e.target.value)}
                      placeholder="اكتب اسم جهة الاتصال..."
                      autoFocus
                      className="w-full min-h-[44px] px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78] dark:focus:border-blue-400"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      أين تريد حفظ الرقم؟
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQuickSaveMode('both')}
                        className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                          quickSaveMode === 'both'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        في الاثنين (موصى)
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickSaveMode('vault_only')}
                        className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                          quickSaveMode === 'vault_only'
                            ? 'bg-[#0B2C78]/10 dark:bg-blue-950/60 border-[#0B2C78] dark:border-blue-400 text-[#0B2C78] dark:text-blue-200'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        الآمنة فقط
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickSaveMode('phone_only')}
                        className={`min-h-[46px] px-2 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
                          quickSaveMode === 'phone_only'
                            ? 'bg-slate-200 dark:bg-slate-700 border-slate-500 text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        العادية فقط
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setAddModalOpen(false);
                        onSaveNewNumber(dialed);
                      }}
                      className="min-h-[40px] px-3 py-2 text-xs font-semibold text-[#0B2C78] dark:text-blue-300 hover:underline cursor-pointer"
                    >
                      إضافة بيانات أكثر
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] px-5 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      حفظ جهة الاتصال
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={existingQuery}
                      onChange={(e) => setExistingQuery(e.target.value)}
                      placeholder="ابحث بالاسم أو الرقم..."
                      className="w-full min-h-[40px] pr-9 pl-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0B2C78]"
                    />
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {pickerContacts.length === 0 ? (
                      <div className="text-xs text-slate-500 dark:text-slate-400 text-center py-4">
                        لا توجد جهات مطابقة.
                      </div>
                    ) : (
                      pickerContacts.map((c) => {
                        const alreadyHasNumber = c.phones.some((p) =>
                          areSamePhoneNumber(p, dialed)
                        );
                        return (
                          <button
                            key={`append_${c.id}`}
                            type="button"
                            disabled={alreadyHasNumber}
                            onClick={() => {
                              onAppendNumberToContact?.(c.id, dialed.trim());
                              setAddModalOpen(false);
                              setExistingQuery('');
                              setQuickSuccessMsg(`تم إرفاق الرقم بـ "${c.name}".`);
                            }}
                            className="w-full min-h-[46px] px-3 py-2 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 disabled:opacity-60 border border-slate-200/80 dark:border-slate-700 rounded-xl flex items-center justify-between gap-2 text-right cursor-pointer disabled:cursor-default"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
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
                            <span
                              className={`text-[11px] font-semibold shrink-0 ${
                                alreadyHasNumber
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#0070F3] dark:text-blue-400'
                              }`}
                            >
                              {alreadyHasNumber ? 'مضاف مسبقاً' : '+ إرفاق الرقم'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
