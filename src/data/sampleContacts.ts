import {
  AppPermissionAudit,
  CallLogEntry,
  ContactRecord,
  WatchdogEvent,
} from '../types/contacts';

const BASE_INITIAL_CONTACTS: ContactRecord[] = [
  {
    id: 'c_1',
    name: 'أحمد محمد العتيبي',
    phones: ['+966501234567'],
    email: 'ahmed.otaibi@example.com',
    company: 'شركة المدار الهندسية',
    category: 'العمل',
    notes: 'مدير المشاريع — المقر الرئيسي',
    favorite: true,
    photoUrl: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' rx='40' fill='%230B2C78'/%3E%3Ctext x='40' y='48' font-size='30' font-family='sans-serif' font-weight='bold' text-anchor='middle' fill='%23ffffff'%3E%D8%A3%3C/text%3E%3C/svg%3E",
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-28T09:15:00Z',
    updatedAt: '2026-11-28T09:15:00Z',
    source: 'vault',
  },
  {
    id: 'c_2',
    name: 'احمد محمد العتيبى',
    phones: ['0501234567', '050 998 1122'],
    company: 'المدار الهندسية',
    category: 'العمل',
    notes: 'الرقم الثاني للطوارئ',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-21T11:30:00Z',
    updatedAt: '2026-11-21T11:30:00Z',
    source: 'system',
  },
  {
    id: 'c_3',
    name: 'خالد بن سلمان الدوسري',
    phones: ['+966554433221'],
    email: 'khaled.d@example.com',
    category: 'العائلة',
    notes: 'أبو فيصل',
    favorite: true,
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-29T14:20:00Z',
    updatedAt: '2026-11-29T14:20:00Z',
    source: 'vault',
  },
  {
    id: 'c_4',
    name: 'سارة عبد الله القحطاني',
    phones: ['0548765432'],
    email: 'sara.q@clinic-care.sa',
    company: 'عيادات الرعاية الشاملة',
    category: 'الصحة',
    notes: 'تنسيق المواعيد الطبية',
    favorite: true,
    photoUrl: "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' rx='40' fill='%230F766E'/%3E%3Ctext x='40' y='48' font-size='30' font-family='sans-serif' font-weight='bold' text-anchor='middle' fill='%23ffffff'%3E%D8%B3%3C/text%3E%3C/svg%3E",
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-27T16:10:00Z',
    updatedAt: '2026-11-27T16:10:00Z',
    source: 'vault',
  },
  {
    id: 'c_5',
    name: 'د. فهد الحربي',
    phones: ['+966561112233'],
    company: 'المستشفى التخصصي',
    category: 'الصحة',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-17T08:00:00Z',
    updatedAt: '2026-11-17T08:00:00Z',
    source: 'vault',
  },
  {
    id: 'c_6',
    name: 'فهد الحربي',
    phones: ['0561112233'],
    notes: 'عيادة الباطنية',
    category: 'الصحة',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-22T10:05:00Z',
    updatedAt: '2026-11-22T10:05:00Z',
    source: 'system',
  },
  {
    id: 'c_7',
    name: 'عبدالرحمن ناصر الشهري',
    phones: ['+966532224466'],
    email: 'a.shahri@logistics.sa',
    company: 'نقل الخليج السريع',
    category: 'العمل',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-16T12:45:00Z',
    updatedAt: '2026-11-16T12:45:00Z',
    source: 'vault',
  },
  {
    id: 'c_8',
    name: 'عبد الرحمن ناصر الشهري',
    phones: ['053 222 4466'],
    category: 'العمل',
    notes: 'مكرر من مزامنة واتساب',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-23T07:50:00Z',
    updatedAt: '2026-11-23T07:50:00Z',
    source: 'system',
  },
  {
    id: 'c_9',
    name: 'ياسر الغامدي - صيانة',
    phones: ['0597778899'],
    category: 'خدمات',
    notes: 'كهرباء وتكييف',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-15T18:30:00Z',
    updatedAt: '2026-11-15T18:30:00Z',
    source: 'vault',
  },
  {
    id: 'c_10',
    name: 'ياسر الغامدي',
    phones: ['059 777 8899'],
    category: 'خدمات',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-24T13:15:00Z',
    updatedAt: '2026-11-24T13:15:00Z',
    source: 'system',
  },
  {
    id: 'c_11',
    name: 'مكتب المحامي طارق الزهراني',
    phones: ['+966114567890', '+966509876543'],
    email: 'legal@zahrani-law.sa',
    company: 'مكتب الزهراني للاستشارات',
    category: 'قانوني',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-12T10:00:00Z',
    updatedAt: '2026-11-12T10:00:00Z',
    source: 'vault',
  },
  {
    id: 'c_12',
    name: 'نورة سعد السبيعي',
    phones: ['0553339911'],
    category: 'العائلة',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-30T08:10:00Z',
    updatedAt: '2026-11-30T08:10:00Z',
    source: 'vault',
  },
  {
    id: 'c_13',
    name: 'عمر حسن البكري',
    phones: [],
    category: 'غير مصنف',
    notes: 'جهة اتصال ناقصة بدون رقم هاتف',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-05T15:00:00Z',
    updatedAt: '2026-11-05T15:00:00Z',
    source: 'system',
  },
  {
    id: 'c_14',
    name: 'محمد سالم المطيري',
    phones: ['0505556677'],
    company: 'بنك الرياض — فرع العليا',
    category: 'مالي',
    inVault: true,
    protectedFromDelete: true,
    createdAt: '2026-11-14T11:20:00Z',
    updatedAt: '2026-11-14T11:20:00Z',
    source: 'vault',
  },
  {
    id: 'c_15',
    name: 'محمد سالم المطيرى',
    phones: ['+966505556677'],
    category: 'مالي',
    inVault: false,
    protectedFromDelete: false,
    createdAt: '2026-11-25T09:05:00Z',
    updatedAt: '2026-11-25T09:05:00Z',
    source: 'system',
  },
];

// Deterministic realistic Arabic name pools sized with coprime lengths so
// all 985 generated records have unique names and zero false duplicate floods.
const FIRST_NAMES = [
  'بندر',
  'تركي',
  'سعود',
  'سلطان',
  'نايف',
  'ماجد',
  'وليد',
  'فيصل',
  'عبدالعزيز',
  'مشاري',
  'طلال',
  'زياد',
  'بدر',
  'مازن',
  'عادل',
  'يوسف',
  'رامي',
  'أسامة',
  'كريم',
  'مهند',
  'هاني',
  'سامي',
  'نواف',
  'عمران',
  'جاسم',
  'مروان',
  'هيثم',
  'أميرة',
  'ريم',
  'لمياء',
  'شهد',
  'خلود',
  'مها',
  'عبير',
  'هدى',
  'دلال',
  'منيرة',
  'هند',
  'غادة',
  'نجلاء',
  'سلمى',
];

const MIDDLE_NAMES = [
  'إبراهيم',
  'صالح',
  'حمد',
  'عبدالله',
  'محمد',
  'ناصر',
  'راشد',
  'علي',
  'سعد',
  'حسين',
  'سليمان',
  'فهد',
  'عيسى',
  'حسن',
  'مبارك',
  'زيد',
  'عوض',
  'منصور',
  'مساعد',
  'رشيد',
  'فلاح',
  'سعيد',
  'خليفة',
  'يحيى',
  'غالب',
  'ثامر',
  'صقر',
  'جابر',
  'عقيل',
  'حمزة',
  'ضاري',
];

const LAST_NAMES = [
  'العنزي',
  'الشمري',
  'الحازمي',
  'المالكي',
  'الجهني',
  'العسيري',
  'البلوي',
  'الخالد',
  'السلمان',
  'المنصور',
  'الفهيد',
  'الرشيد',
  'العقيل',
  'السالم',
  'الجابر',
  'العمري',
  'الحميد',
  'التركي',
  'الشريف',
  'البقمي',
  'الأحمري',
  'الفيفي',
  'الوادعي',
  'اليامي',
  'الخثعمي',
  'المغربي',
  'السعيدي',
  'الرفاعي',
  'العجمي',
  'المري',
  'الكواري',
  'النعيمي',
  'المهندي',
  'السويدي',
  'الفلاحي',
  'الظاهري',
  'الكعبي',
];

const MOBILE_PREFIXES = ['50', '53', '54', '55', '56', '58', '59'];
const CATEGORIES = ['العمل', 'العائلة', 'الصحة', 'خدمات', 'قانوني', 'مالي', 'عام'];
const COMPANIES = [
  'مجموعة النخبة التجارية',
  'شركة آفاق التقنية',
  'مؤسسة الرواد للمقاولات',
  'عيادات التخصص الطبي',
  'مصرف الإنماء — الأعمال',
  'شركة المسار اللوجستية',
  'دار الاستشارات الهندسية',
  'مركز الإبداع الرقمي',
];

function buildGeneratedContacts(targetExtraCount: number): ContactRecord[] {
  const anchorMs = Date.parse('2026-11-30T11:55:00Z');
  const result: ContactRecord[] = [];
  const usedBaseDigits = new Set<string>(
    BASE_INITIAL_CONTACTS.flatMap((c) =>
      c.phones.map((p) => p.replace(/\D/g, '').slice(-9))
    )
  );

  for (let i = 0; i < targetExtraCount; i++) {
    const mid = MIDDLE_NAMES[i % MIDDLE_NAMES.length];
    const last = LAST_NAMES[Math.floor(i / MIDDLE_NAMES.length) % LAST_NAMES.length];
    let firstIdx = (i * 11 + Math.floor(i / MIDDLE_NAMES.length)) % FIRST_NAMES.length;
    if (FIRST_NAMES[firstIdx] === mid) {
      firstIdx = (firstIdx + 1) % FIRST_NAMES.length;
    }
    const fullName = `${FIRST_NAMES[firstIdx]} ${mid} ${last}`;

    const prefix = MOBILE_PREFIXES[i % MOBILE_PREFIXES.length];
    let suffixNum = 2000100 + i * 6733;
    while (usedBaseDigits.has(`${prefix}${suffixNum}`)) {
      suffixNum += 1;
    }
    usedBaseDigits.add(`${prefix}${suffixNum}`);

    const useIntl = i % 3 === 0;
    const primaryPhone = useIntl
      ? `+966${prefix}${suffixNum}`
      : `0${prefix}${suffixNum}`;

    // Deterministic non-linear spread across 365 days so date_added sort reorders richly
    const minutesAgo = ((i * 521 + 17) % (365 * 24 * 60)) + (i % 13) + 1;
    const createdIso = new Date(anchorMs - minutesAgo * 60_000).toISOString();
    const isVault = i % 4 !== 0;

    result.push({
      id: `c_gen_${i + 16}`,
      name: fullName,
      phones: [primaryPhone],
      company: i % 3 === 1 ? COMPANIES[i % COMPANIES.length] : undefined,
      category: CATEGORIES[i % CATEGORIES.length],
      favorite: i < 8,
      inVault: isVault,
      protectedFromDelete: isVault,
      createdAt: createdIso,
      updatedAt: createdIso,
      source: isVault ? 'vault' : 'system',
    });
  }

  return result;
}

export const INITIAL_CONTACTS: ContactRecord[] = [
  ...BASE_INITIAL_CONTACTS,
  ...buildGeneratedContacts(1000 - BASE_INITIAL_CONTACTS.length),
];

export const INITIAL_CALL_LOGS: CallLogEntry[] = [
  {
    id: 'call_1',
    phoneNumber: '+966501234567',
    direction: 'outgoing',
    timestamp: '2026-11-30T11:42:00Z',
    durationSeconds: 184,
  },
  {
    id: 'call_2',
    phoneNumber: '0548765432',
    direction: 'incoming',
    timestamp: '2026-11-30T10:15:00Z',
    durationSeconds: 92,
  },
  {
    id: 'call_3',
    phoneNumber: '+966509112233',
    direction: 'missed',
    timestamp: '2026-11-30T09:05:00Z',
    durationSeconds: 0,
  },
  {
    id: 'call_4',
    phoneNumber: '+966554433221',
    direction: 'outgoing',
    timestamp: '2026-11-29T21:30:00Z',
    durationSeconds: 412,
  },
  {
    id: 'call_5',
    phoneNumber: '+966561112233',
    direction: 'missed',
    timestamp: '2026-11-29T18:12:00Z',
    durationSeconds: 0,
  },
  {
    id: 'call_6',
    phoneNumber: '0553339911',
    direction: 'incoming',
    timestamp: '2026-11-29T15:40:00Z',
    durationSeconds: 265,
  },
  {
    id: 'call_7',
    phoneNumber: '+966509876543',
    direction: 'outgoing',
    timestamp: '2026-11-28T13:20:00Z',
    durationSeconds: 147,
  },
  {
    id: 'call_8',
    phoneNumber: '0558844221',
    direction: 'missed',
    timestamp: '2026-11-28T11:08:00Z',
    durationSeconds: 0,
  },
  {
    id: 'call_9',
    phoneNumber: '0505556677',
    direction: 'incoming',
    timestamp: '2026-11-27T16:50:00Z',
    durationSeconds: 78,
  },
  {
    id: 'call_10',
    phoneNumber: '+966532224466',
    direction: 'outgoing',
    timestamp: '2026-11-27T09:35:00Z',
    durationSeconds: 210,
  },
  {
    id: 'call_11',
    phoneNumber: '0597778899',
    direction: 'incoming',
    timestamp: '2026-11-26T17:15:00Z',
    durationSeconds: 64,
  },
  {
    id: 'call_12',
    phoneNumber: '+966114567890',
    direction: 'outgoing',
    timestamp: '2026-11-26T10:00:00Z',
    durationSeconds: 318,
  },
];

export const INITIAL_APPS_AUDIT: AppPermissionAudit[] = [
  {
    packageId: 'com.flashclean.booster.app',
    appName: 'منظف الذاكرة السريع (FlashClean)',
    permissions: ['READ_CONTACTS', 'WRITE_CONTACTS', 'INTERNET'],
    riskLevel: 'high',
    lastAccessed: 'منذ 14 دقيقة',
    revoked: false,
    trustStatus: 'unreviewed',
    note: 'تطبيق تنظيف يملك صلاحية تعديل وحذف جهات الاتصال مع اتصال بالإنترنت دون مبرر وظيفي.',
  },
  {
    packageId: 'com.megashop.deals.android',
    appName: 'متجر العروض اليومية (MegaShop)',
    permissions: ['READ_CONTACTS', 'INTERNET'],
    riskLevel: 'high',
    lastAccessed: 'منذ ساعتين',
    revoked: false,
    trustStatus: 'unreviewed',
    note: 'صلاحية قراءة قائمة الأسماء والأرقام كاملة ورفعها لخوادم خارجية.',
  },
  {
    packageId: 'com.whatsapp.messenger',
    appName: 'واتساب (WhatsApp)',
    permissions: ['READ_CONTACTS', 'WRITE_CONTACTS', 'INTERNET'],
    riskLevel: 'low',
    lastAccessed: 'منذ 5 دقائق',
    revoked: false,
    trustStatus: 'trusted',
    note: 'تطبيق مراسلة موثوق ومسموح له بالوصول إلى جهات الاتصال للمحادثات والمكالمات.',
  },
  {
    packageId: 'com.social.callerid.free',
    appName: 'كاشف الأرقام المجاني (CallerID Free)',
    permissions: ['READ_CONTACTS', 'WRITE_CONTACTS', 'INTERNET', 'BOOT_COMPLETED'],
    riskLevel: 'high',
    lastAccessed: 'منذ 38 دقيقة',
    revoked: false,
    trustStatus: 'unreviewed',
    note: 'يعمل في الخلفية عند الإقلاع ويملك صلاحية القراءة والتعديل مع اتصال بالإنترنت.',
  },
  {
    packageId: 'com.google.android.dialer',
    appName: 'تطبيق الهاتف الرسمي (Phone)',
    permissions: ['READ_CONTACTS', 'WRITE_CONTACTS'],
    riskLevel: 'low',
    lastAccessed: 'الآن',
    revoked: false,
    trustStatus: 'trusted',
    note: 'تطبيق نظام أساسي لإجراء المكالمات وإدارة سجل الهاتف.',
  },
];

export const INITIAL_WATCHDOG_EVENTS: WatchdogEvent[] = [
  {
    id: 'evt_init_1',
    timestamp: new Date(Date.now() - 3600 * 1000).toISOString(),
    severity: 'info',
    title: 'تأمين اللقطة المرجعية للخزنة المشفرة',
    details: 'تمت فهرسة وحفظ جهات الاتصال المحمية داخل الخزنة المعزولة بنجاح.',
    affectedCount: INITIAL_CONTACTS.filter((c) => c.protectedFromDelete).length,
  },
];
