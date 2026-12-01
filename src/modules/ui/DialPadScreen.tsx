import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Delete,
  Eye,
  MessageSquare,
  PencilLine,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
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
import {
  CallLogDirection,
  CallLogEntry,
  ContactRecord,
  ContactSaveMode,
} from '../../types/contacts';
import {
  areSamePhoneNumber,
  normalizePhoneDigits,
  normalizeText,
  toAsciiDigits,
} from '../../utils/arabicNormalize';
import { ContactAvatar } from './ContactAvatar';
import { MoreOverflowMenu, OverflowMenuItem } from './MoreOverflowMenu';
import { SwipeableContactRow } from './SwipeableContactRow';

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
  direction?: CallLogDirection;
}

interface DialerRowItem {
  key: string;
  title: string;
  subtitle?: string;
  phone: string;
  contact: ContactRecord | null;
  direction?: CallLogDirection;
  dateLabel?: string;
}

interface DialerContextTarget {
  item: DialerRowItem;
  x: number;
  y: number;
}

const RECENT_DIALS_STORAGE_KEY = 'phantom_contacts_recent_dials_v1';

const KEYPAD_BUTTONS: Array<{ digit: string; sub: string }> = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'أ ب ت · ABC' },
  { digit: '3', sub: 'ث ج ح · DEF' },
  { digit: '4', sub: 'د ذ ر · GHI' },
  { digit: '5', sub: 'س ش ص · JKL' },
  { digit: '6', sub: 'ع غ ف · MNO' },
  { digit: '7', sub: 'ق ك ل · PQRS' },
  { digit: '8', sub: 'م ن هـ · TUV' },
  { digit: '9', sub: 'و ي · WXYZ' },
  { digit: '*', sub: '(P)' },
  { digit: '0', sub: '+' },
  { digit: '#', sub: '(W)' },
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

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (isToday) {
    return date.toLocaleTimeString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return date.toLocaleDateString('ar-SA', {
    month: 'short',
    day: 'numeric',
  });
}

function loadRecentDials(): RecentDialEntry[] {
  try {
    const raw = window.localStorage.getItem(RECENT_DIALS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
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

  // Add-to-contact modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addMode, setAddMode] = useState<'new' | 'existing'>('new');
  const [quickName, setQuickName] = useState('');
  const [quickSaveMode, setQuickSaveMode] = useState<ContactSaveMode>('both');
  const [quickCreateError, setQuickCreateError] = useState('');
  const [existingQuery, setExistingQuery] = useState('');
  const [quickSuccessMsg, setQuickSuccessMsg] = useState('');

  // Vertical long-press dialer menu (Screenshot 1 style)
  const [contextTarget, setContextTarget] = useState<DialerContextTarget | null>(null);
  const [copiedNotice, setCopiedNotice] = useState('');

  const dialInputRef = useRef<HTMLInputElement | null>(null);
  const callLinkRef = useRef<HTMLAnchorElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const contextPopupRef = useRef<HTMLDivElement | null>(null);
  const contextOpenedAtRef = useRef<number>(0);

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

  useEffect(() => {
    if (!contextTarget) return;
    contextOpenedAtRef.current = Date.now();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextTarget]);

  useLayoutEffect(() => {
    if (!contextTarget || !contextPopupRef.current) return;
    const el = contextPopupRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = el.offsetWidth || 224;
    const height = el.offsetHeight || 240;
    const margin = 12;

    const rawLeft = contextTarget.x > 0 ? contextTarget.x - width / 2 : (vw - width) / 2;
    const rawTop = contextTarget.y > 0 ? contextTarget.y - 24 : (vh - height) / 2;

    el.style.left = `${Math.round(Math.max(margin, Math.min(rawLeft, vw - width - margin)))}px`;
    el.style.top = `${Math.round(Math.max(margin, Math.min(rawTop, vh - height - margin)))}px`;
  }, [contextTarget]);

  const persistRecentDials = (next: RecentDialEntry[]) => {
    setRecentDials(next);
    try {
      window.localStorage.setItem(RECENT_DIALS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const displayedRecentDials = useMemo<RecentDialEntry[]>(() => {
    if (callLogs && callLogs.length > 0) {
      const seen = new Set<string>();
      const items: RecentDialEntry[] = [];
      for (const entry of callLogs) {
        const key = normalizePhoneDigits(entry.phoneNumber) || entry.phoneNumber;
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          number: entry.phoneNumber,
          dialedAt: entry.timestamp,
          direction: entry.direction,
        });
        if (items.length >= 12) break;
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
      {
        number: clean,
        dialedAt: new Date().toISOString(),
        direction: 'outgoing' as const,
      },
      ...recentDials.filter((r) => r.number !== clean),
    ].slice(0, 12);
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

  const openContextForRow = (item: DialerRowItem, x: number, y: number) => {
    setContextTarget({ item, x, y });
  };

  const handleOpenAddModal = (targetNumber?: string) => {
    const val = (targetNumber ?? dialed).trim();
    if (!val) return;
    if (targetNumber) setDialed(sanitizeDialInput(targetNumber));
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

  // Live matched contacts + matching recent call entries ABOVE keypad
  const topFeedItems = useMemo<DialerRowItem[]>(() => {
    const cleanInput = dialed.trim();
    const digitsOnly = normalizePhoneDigits(cleanInput);
    const localDigits = digitsOnly.replace(/^0+/, '');

    if (!cleanInput) {
      return displayedRecentDials.map((entry, idx) => {
        const matched =
          contacts.find((c) =>
            c.phones.some((p) => areSamePhoneNumber(p, entry.number))
          ) ?? null;
        return {
          key: `recent_${entry.number}_${idx}`,
          title: matched ? matched.name : entry.number,
          subtitle: matched ? entry.number : undefined,
          phone: entry.number,
          contact: matched,
          direction: entry.direction,
          dateLabel: formatShortDate(entry.dialedAt),
        };
      });
    }

    if (digitsOnly.length === 0) return [];

    const matchedContacts: Array<{ item: DialerRowItem; score: number }> = [];
    const seenPhones = new Set<string>();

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

      if (bestScore === 0 && digitsOnly.length >= 2 && /^[2-9]+$/.test(digitsOnly)) {
        const t9 = nameToT9Digits(c.name);
        if (t9.includes(digitsOnly)) {
          bestScore = t9.startsWith(digitsOnly) ? 65 : 50;
        }
      }

      if (bestScore > 0 && matchedPhone) {
        seenPhones.add(normalizePhoneDigits(matchedPhone) || matchedPhone);
        matchedContacts.push({
          score: bestScore,
          item: {
            key: `match_${c.id}_${matchedPhone}`,
            title: c.name,
            subtitle: matchedPhone,
            phone: matchedPhone,
            contact: c,
          },
        });
      }
    }

    matchedContacts.sort((a, b) => b.score - a.score);
    const results: DialerRowItem[] = matchedContacts.slice(0, 8).map((m) => m.item);

    // Also include matching recent unsaved call logs
    for (let i = 0; i < displayedRecentDials.length; i++) {
      const rec = displayedRecentDials[i];
      const recDigits = normalizePhoneDigits(rec.number);
      if (seenPhones.has(recDigits)) continue;
      if (recDigits.includes(digitsOnly) || rec.number.includes(cleanInput)) {
        const matched =
          contacts.find((c) =>
            c.phones.some((p) => areSamePhoneNumber(p, rec.number))
          ) ?? null;
        results.push({
          key: `match_rec_${rec.number}_${i}`,
          title: matched ? matched.name : rec.number,
          subtitle: matched ? rec.number : undefined,
          phone: rec.number,
          contact: matched,
          direction: rec.direction,
          dateLabel: formatShortDate(rec.dialedAt),
        });
      }
    }

    return results.slice(0, 10);
  }, [contacts, dialed, displayedRecentDials]);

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

  const dialerOverflowItems = useMemo<OverflowMenuItem[]>(() => {
    const items: OverflowMenuItem[] = [
      {
        id: 'toggle_tone',
        label: toneEnabled ? 'كتم نغمة لوحة المفاتيح' : 'تفعيل نغمة لوحة المفاتيح',
        icon: toneEnabled ? (
          <VolumeX className="w-4 h-4 text-slate-600 dark:text-slate-300" />
        ) : (
          <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        ),
        onSelect: () => setToneEnabled((prev) => !prev),
      },
    ];
    if (displayedRecentDials.length > 0) {
      items.push({
        id: 'clear_recent',
        label: 'مسح آخر المكالمات',
        icon: <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />,
        danger: true,
        onSelect: () => {
          persistRecentDials([]);
          onClearCallLogs?.();
        },
      });
    }
    return items;
  }, [toneEnabled, displayedRecentDials.length, onClearCallLogs]);

  const canDial = dialed.trim().length > 0;
  const hasRealNumber =
    normalizePhoneDigits(dialed).length >= 3 || /[*#]/.test(dialed);

  const handleCopyNumber = async (num: string) => {
    let ok = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(num);
        ok = true;
      } catch {
        ok = copyTextFallback(num);
      }
    } else {
      ok = copyTextFallback(num);
    }
    if (ok) {
      setCopiedNotice(`تم نسخ الرقم ${num}`);
      window.setTimeout(() => setCopiedNotice(''), 2000);
    }
  };

  return (
    <div className="max-w-lg mx-auto flex flex-col gap-2">
      {/* Compact Top Bar */}
      <header className="bg-white dark:bg-slate-950 border-b border-slate-200/80 dark:border-slate-800/80 rounded-2xl px-3 py-1.5 flex items-center justify-between gap-2 min-h-[48px]">
        <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white px-1">
          لوحة المفاتيح
        </h1>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setToneEnabled((prev) => !prev)}
            title={toneEnabled ? 'كتم نغمة المفاتيح' : 'تفعيل نغمة المفاتيح'}
            aria-label={toneEnabled ? 'كتم نغمة المفاتيح' : 'تفعيل نغمة المفاتيح'}
            className="w-10 h-10 rounded-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {toneEnabled ? (
              <Volume2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <VolumeX className="w-5 h-5" />
            )}
          </button>

          <MoreOverflowMenu items={dialerOverflowItems} />
        </div>
      </header>

      {/* Matches & Recent Calls ABOVE Keypad — FIXED height so keypad never shifts */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="h-[184px] sm:h-[212px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
          {topFeedItems.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5">
              <Clock className="w-5 h-5 text-slate-300 dark:text-slate-600" />
              <p className="text-xs text-slate-400 dark:text-slate-500">
                {canDial
                  ? 'لا توجد أسماء مطابقة لهذا الرقم — يمكنك حفظه مباشرة بالأسفل'
                  : 'أدخل الأرقام للبحث السريع بالرقم أو الحروف، أو ستظهر آخر مكالماتك هنا'}
              </p>
            </div>
          ) : (
            topFeedItems.map((item) => (
              <SwipeableContactRow
                key={item.key}
                phoneNumber={item.phone}
                contactName={item.title}
                onSwipeCall={(phone) => recordDialCall(phone)}
                onLongPress={(x, y) => openContextForRow(item, x, y)}
              >
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                  <button
                    type="button"
                    onClick={() => setDialed(sanitizeDialInput(item.phone))}
                    className="flex items-center gap-3 text-right min-w-0 flex-1 cursor-pointer"
                  >
                    <ContactAvatar
                      name={item.contact ? item.contact.name : '#'}
                      photoUrl={item.contact?.photoUrl}
                      size="sm"
                    />

                    <div className="min-w-0 flex-1">
                      <div
                        dir={item.contact ? undefined : 'ltr'}
                        className={`text-sm font-bold truncate ${
                          item.direction === 'missed'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-slate-900 dark:text-slate-100'
                        } ${item.contact ? '' : 'font-mono text-right'}`}
                      >
                        {item.title}
                      </div>

                      <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {item.direction === 'missed' && (
                          <PhoneMissed className="w-3 h-3 text-red-500 shrink-0" />
                        )}
                        {item.direction === 'outgoing' && (
                          <PhoneOutgoing className="w-3 h-3 text-emerald-600 shrink-0" />
                        )}
                        {item.direction === 'incoming' && (
                          <PhoneIncoming className="w-3 h-3 text-[#0070F3] shrink-0" />
                        )}

                        {item.subtitle ? (
                          <span dir="ltr" className="font-mono tabular-nums truncate">
                            {item.subtitle}
                          </span>
                        ) : item.dateLabel ? (
                          <span className="tabular-nums truncate">{item.dateLabel}</span>
                        ) : null}

                        {item.subtitle && item.dateLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums truncate">{item.dateLabel}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <a
                    href={`tel:${item.phone}`}
                    onClick={() => recordDialCall(item.phone)}
                    title={`اتصال بـ ${item.title}`}
                    aria-label={`اتصال بـ ${item.title}`}
                    className="w-9 h-9 rounded-full flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 shrink-0"
                  >
                    <Phone className="w-4 h-4" />
                  </a>
                </div>
              </SwipeableContactRow>
            ))
          )}
        </div>

        {/* Fixed-Height "إضافة إلى جهة اتصال" Row Above Number Bar (Always occupies 40px so keypad NEVER shifts!) */}
        <button
          type="button"
          disabled={!canDial}
          onClick={() => handleOpenAddModal()}
          className={`w-full h-[40px] px-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 flex items-center justify-center gap-2 text-xs font-bold transition-colors ${
            canDial
              ? 'text-[#0B2C78] dark:text-blue-300 hover:bg-slate-100/80 dark:hover:bg-slate-800 cursor-pointer'
              : 'text-slate-400/55 dark:text-slate-600 cursor-default'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة إلى جهة اتصال</span>
        </button>

        {/* Typed Phone Display + Backspace Row (Fixed 56px Height) */}
        <div className="h-[56px] px-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={handleClear}
            disabled={!canDial}
            aria-label="مسح الكل"
            className={`w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0 transition-opacity ${
              canDial ? 'opacity-100 cursor-pointer' : 'opacity-0 pointer-events-none'
            }`}
          >
            <X className="w-4 h-4" />
          </button>

          <input
            ref={dialInputRef}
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
            placeholder="أدخل الرقم..."
            aria-label="رقم الهاتف للاتصال"
            className="flex-1 min-w-0 h-full leading-none bg-transparent text-center font-mono text-2xl sm:text-[28px] font-bold tracking-wider text-slate-900 dark:text-white tabular-nums placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:text-sm placeholder:tracking-normal focus:outline-none"
          />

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
            className="w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 shrink-0 cursor-pointer disabled:cursor-default"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>

        {/* Clean Open 3x4 T9 Keypad + Green Circular Call Button */}
        <div className="px-4 pt-2 pb-5 space-y-3 border-t border-slate-100 dark:border-slate-800/80">
          <div
            dir="ltr"
            className="max-w-[310px] mx-auto grid grid-cols-3 gap-x-4 gap-y-1.5"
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
                  className="h-[60px] rounded-full hover:bg-slate-100 dark:hover:bg-slate-800/80 active:scale-95 flex flex-col items-center justify-center transition-all cursor-pointer select-none"
                >
                  <span className="font-mono text-[26px] font-medium text-slate-900 dark:text-white leading-none tabular-nums">
                    {btn.digit}
                  </span>
                  {btn.sub && (
                    <span className="text-[9px] tracking-wide text-slate-400 dark:text-slate-400 mt-1 font-medium leading-none">
                      {btn.sub}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div
            dir="ltr"
            className="max-w-[310px] mx-auto grid grid-cols-3 items-center gap-x-4 pt-1"
          >
            <button
              type="button"
              onClick={handleToggleLeadingPlus}
              title="إضافة رمز دولي +"
              aria-label="إضافة علامة الزائد +"
              className="w-12 h-12 mx-auto rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-xl font-mono font-semibold transition-colors cursor-pointer"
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
                className="w-16 h-16 mx-auto rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-lg shadow-emerald-600/25 flex items-center justify-center transition-all"
              >
                <Phone className="w-7 h-7" />
              </a>
            ) : (
              <button
                type="button"
                disabled
                aria-label="إجراء الاتصال"
                className="w-16 h-16 mx-auto rounded-full bg-emerald-600/40 dark:bg-emerald-700/35 text-white/80 flex items-center justify-center cursor-not-allowed"
              >
                <Phone className="w-7 h-7" />
              </button>
            )}

            <div className="w-12 h-12 mx-auto" aria-hidden="true" />
          </div>
        </div>
      </section>

      {/* Feedback Banner BELOW Keypad (never shifts keypad!) */}
      {(quickSuccessMsg || copiedNotice) && (
        <div className="px-3.5 py-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-2xl text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{quickSuccessMsg || copiedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setQuickSuccessMsg('');
              setCopiedNotice('');
            }}
            className="text-emerald-700 dark:text-emerald-300 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Long-Press Vertical Context Menu on Dialer Suggestions/Recent Calls (Screenshot 1) */}
      {contextTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`خيارات ${contextTarget.item.title}`}
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (Date.now() - contextOpenedAtRef.current < 350) return;
            setContextTarget(null);
          }}
        >
          <div
            ref={contextPopupRef}
            className="fixed w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden py-1 divide-y divide-slate-100 dark:divide-slate-800/70"
          >
            {/* 1. عرض جهة الاتصال */}
            <button
              type="button"
              onClick={() => {
                const target = contextTarget.item;
                setContextTarget(null);
                if (target.contact) {
                  onSelectContactForEdit(target.contact.id);
                } else {
                  handleOpenAddModal(target.phone);
                }
              }}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#0B2C78] dark:text-blue-400 shrink-0" />
              <span>
                {contextTarget.item.contact ? 'عرض جهة الاتصال' : 'حفظ كجهة اتصال'}
              </span>
            </button>

            {/* 2. إرسال SMS */}
            <a
              href={`sms:${contextTarget.item.phone}`}
              onClick={() => setContextTarget(null)}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>إرسال SMS</span>
            </a>

            {/* 3. مكالمة */}
            <a
              href={`tel:${contextTarget.item.phone}`}
              onClick={() => {
                recordDialCall(contextTarget.item.phone);
                setContextTarget(null);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <Phone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>مكالمة</span>
            </a>

            {/* 4. نسخ الرقم */}
            <button
              type="button"
              onClick={() => {
                const phone = contextTarget.item.phone;
                setContextTarget(null);
                void handleCopyNumber(phone);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <Copy className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
              <span>نسخ الرقم</span>
            </button>

            {/* 5. تعديل الرقم قبل الاتصال */}
            <button
              type="button"
              onClick={() => {
                const clean = sanitizeDialInput(contextTarget.item.phone);
                setContextTarget(null);
                setDialed(clean);
                window.setTimeout(() => dialInputRef.current?.focus(), 30);
              }}
              className="w-full min-h-[44px] px-4 py-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-right cursor-pointer"
            >
              <PencilLine className="w-4 h-4 text-[#0B2C78] dark:text-blue-400 shrink-0" />
              <span>تعديل الرقم قبل الاتصال</span>
            </button>
          </div>
        </div>
      )}

      {/* Floating Modal for "إضافة إلى جهة اتصال" */}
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
