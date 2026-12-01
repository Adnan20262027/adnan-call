import test from 'node:test';
import assert from 'node:assert/strict';
import { ContactRecord } from '../src/types/contacts';
import { decodeVcfBuffer, exportToVcf, parseVcf } from '../src/utils/vcfCodec';
import { runPrecisionSearch } from '../src/modules/search/searchService';
import {
  analyzeDuplicates,
  applyMergeAllSafe,
  applyMergeGroup,
  buildProposedMerge,
  deduplicateSingleContactPhones,
  mergeContactRecords,
  restoreMergeUndo,
} from '../src/modules/duplicates/duplicateService';
import {
  computeVaultDiff,
  createPinLockConfig,
  decryptVaultPayload,
  encryptVaultPayload,
  verifyPinCode,
} from '../src/modules/vault/vaultCrypto';
import {
  loadContactsState,
  MemoryStorageAdapter,
  safeReadJson,
  saveContactsState,
  STORAGE_KEYS,
} from '../src/modules/storage/localStore';
import { recoverContactsFromFileContent } from '../src/modules/recovery/recoveryService';

const SAMPLE_SET: ContactRecord[] = [
  {
    id: 't1',
    name: 'أَحْمَدُ محمد العتيبي',
    phones: ['+966501234567'],
    email: 'ahmed@example.com',
    company: 'شركة المدار',
    category: 'العمل',
    notes: 'مدير المشاريع',
    favorite: true,
    photoUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    inVault: true,
    protectedFromDelete: true,
    updatedAt: '2026-11-26T10:00:00Z',
    source: 'vault',
  },
  {
    id: 't2',
    name: 'احمد محمد العتيبى',
    phones: ['0501234567', '050 998 1122'],
    email: 'alt@example.com',
    notes: 'الرقم الثاني',
    inVault: false,
    protectedFromDelete: false,
    category: 'العمل',
    updatedAt: '2026-11-26T10:05:00Z',
    source: 'system',
  },
  {
    id: 't3',
    name: 'سارة عبد الله القحطاني',
    phones: ['0548765432', '+966 54 876 5432'],
    category: 'الصحة',
    inVault: true,
    protectedFromDelete: true,
    updatedAt: '2026-11-26T10:10:00Z',
    source: 'vault',
  },
  {
    id: 't4',
    name: 'فهد الحربي',
    phones: ['0561112233'],
    category: 'الصحة',
    inVault: false,
    protectedFromDelete: false,
    updatedAt: '2026-11-26T10:11:00Z',
    source: 'system',
  },
  {
    id: 't5',
    name: 'د. فهد الحربي',
    phones: ['+966561112233'],
    notes: 'عيادة الباطنية',
    category: 'الصحة',
    inVault: true,
    protectedFromDelete: true,
    updatedAt: '2026-11-26T10:12:00Z',
    source: 'vault',
  },
  {
    id: 't6',
    name: 'بطاقة فارغة للتنظيف',
    phones: [],
    category: 'غير مصنف',
    inVault: false,
    protectedFromDelete: false,
    updatedAt: '2026-11-26T10:13:00Z',
    source: 'system',
  },
];

test('1-3. VCF export and import preserves all contact fields cleanly', () => {
  const original = SAMPLE_SET[0];
  const vcf = exportToVcf([original]);
  assert.ok(vcf.includes('BEGIN:VCARD'));
  assert.ok(vcf.includes('X-PHANTOM-FAVORITE:true'));

  const imported = parseVcf(vcf);
  assert.equal(imported.length, 1);
  const c = imported[0];
  assert.equal(c.name, original.name);
  assert.deepEqual(c.phones, original.phones);
  assert.equal(c.email, original.email);
  assert.equal(c.company, original.company);
  assert.equal(c.category, original.category);
  assert.equal(c.notes, original.notes);
  assert.equal(c.favorite, true);
  assert.ok(c.photoUrl?.startsWith('data:image/png;base64,'));
});

test('4-5. Search supports Arabic normalization, partial names, and no random unmatched results', () => {
  // Query without diacritics/hamza matches diacritized contact
  const res1 = runPrecisionSearch(SAMPLE_SET, 'احمد العتيبي');
  assert.ok(res1.length >= 1);
  assert.ok(res1.some((r) => r.contact.id === 't1'));

  // Partial first/last name
  const res2 = runPrecisionSearch(SAMPLE_SET, 'قحطاني');
  assert.equal(res2.length, 1);
  assert.equal(res2[0].contact.id, 't3');

  // Completely unrelated query must return 0 results (no random results)
  const resEmpty = runPrecisionSearch(SAMPLE_SET, 'اسم_غير_موجود_نهائيا_xyz');
  assert.equal(resEmpty.length, 0);
});

test('6. Search matches phone numbers across local, international, spaced, and Arabic-Indic formats', () => {
  const localMatches = runPrecisionSearch(SAMPLE_SET, '0501234567');
  assert.ok(localMatches.some((r) => r.contact.id === 't1'));
  assert.ok(localMatches.some((r) => r.contact.id === 't2'));

  const intlMatches = runPrecisionSearch(SAMPLE_SET, '00966548765432');
  assert.equal(intlMatches.length, 1);
  assert.equal(intlMatches[0].contact.id, 't3');

  const arabicDigitsMatches = runPrecisionSearch(SAMPLE_SET, '٠٥٦١١١٢٢٣٣');
  assert.ok(arabicDigitsMatches.some((r) => r.contact.id === 't4'));
  assert.ok(arabicDigitsMatches.some((r) => r.contact.id === 't5'));
});

test('7-8. Duplicate detector finds cross-card phone/name duplicates, internal single-card duplicate phones, and empty cards', () => {
  const groups = analyzeDuplicates(SAMPLE_SET);

  // t1+t2 phone match, t4+t5 phone match, t3 internal phone duplicate, t6 incomplete entry
  assert.ok(groups.some((g) => g.reason === 'PHONE_MATCH'));
  assert.ok(groups.some((g) => g.reason === 'INTERNAL_PHONE_DUPLICATE' && g.contacts[0].id === 't3'));
  assert.ok(groups.some((g) => g.reason === 'INCOMPLETE_ENTRY' && g.contacts[0].id === 't6'));

  // Similar Arabic name detection without shared phone
  const nameOnlySet: ContactRecord[] = [
    {
      id: 'n1',
      name: 'إبراهيم سالم الغامدي',
      phones: ['0511111111'],
      category: 'عام',
      inVault: false,
      protectedFromDelete: false,
      updatedAt: '2026-11-26T10:00:00Z',
      source: 'system',
    },
    {
      id: 'n2',
      name: 'ابراهيم سالم الغامدى',
      phones: ['0522222222'],
      category: 'عام',
      inVault: false,
      protectedFromDelete: false,
      updatedAt: '2026-11-26T10:00:00Z',
      source: 'system',
    },
  ];
  const nameGroups = analyzeDuplicates(nameOnlySet);
  assert.equal(nameGroups.length, 1);
  assert.equal(nameGroups[0].reason, 'EXACT_NAME_MATCH');
});

test('9-10. Merge preserves all fields/phones and undo restores original pre-merge cards', () => {
  const groups = analyzeDuplicates(SAMPLE_SET);
  const phoneGroup = groups.find(
    (g) => g.reason === 'PHONE_MATCH' && g.contacts.some((c) => c.id === 't1')
  );
  assert.ok(phoneGroup && phoneGroup.proposedMerge);

  // Both phone numbers from t1 and t2 must be kept in merged record
  assert.equal(phoneGroup.proposedMerge.phones.length, 2);
  assert.ok(phoneGroup.proposedMerge.notes?.includes('مدير المشاريع'));
  assert.ok(phoneGroup.proposedMerge.notes?.includes('الرقم الثاني'));
  assert.equal(phoneGroup.proposedMerge.favorite, true);

  const { nextContacts, undoSnapshot } = applyMergeGroup(SAMPLE_SET, phoneGroup);
  assert.equal(nextContacts.length, SAMPLE_SET.length - 1);

  const restored = restoreMergeUndo(undoSnapshot);
  assert.equal(restored.length, SAMPLE_SET.length);
  assert.ok(restored.some((c) => c.id === 't1'));
  assert.ok(restored.some((c) => c.id === 't2'));

  // Batch merge + undo
  const batch = applyMergeAllSafe(SAMPLE_SET, groups);
  assert.ok(batch.mergedCount >= 2);
  assert.ok(batch.nextContacts.length < SAMPLE_SET.length);
  assert.equal(restoreMergeUndo(batch.undoSnapshot).length, SAMPLE_SET.length);

  // Two phone numbers stored in one string must split into separate array slots instead of concatenating
  const gluedMerge = buildProposedMerge([
    {
      id: 'g1',
      name: 'يوسف الحربي',
      phones: ['0501112233 / 0554445566'],
      category: 'عام',
      inVault: true,
      protectedFromDelete: true,
      updatedAt: '2026-11-26T10:00:00Z',
      source: 'vault',
    },
    {
      id: 'g2',
      name: 'يوسف الحربى',
      phones: ['+966501112233'],
      category: 'عام',
      inVault: false,
      protectedFromDelete: false,
      updatedAt: '2026-11-26T10:05:00Z',
      source: 'system',
    },
  ]);
  assert.equal(gluedMerge.phones.length, 2);
  assert.equal(gluedMerge.phones[0], '+966501112233');
  assert.equal(gluedMerge.phones[1], '0554445566');

  // Regional 8-digit + Arabic-Indic + 00-prefix + distinct country codes deduplication
  const regionalMerge = mergeContactRecords([
    {
      id: 'k1',
      name: 'طلال العنزي',
      phones: ['55123456', '050-123-4567', '+971501234567'],
      category: 'عام',
      inVault: true,
      protectedFromDelete: true,
      updatedAt: '2026-11-26T10:00:00Z',
      source: 'vault',
    },
    {
      id: 'k2',
      name: 'طلال العنزى',
      phones: ['+965 5512 3456', '٠٠٩٦٦٥٠١٢٣٤٥٦٧', '0501234567'],
      category: 'عام',
      inVault: false,
      protectedFromDelete: false,
      updatedAt: '2026-11-26T10:05:00Z',
      source: 'system',
    },
  ]);
  assert.deepEqual(regionalMerge.phones, [
    '+96555123456',
    '+971501234567',
    '+966501234567',
  ]);

  // applyMergeGroup must deduplicate phones even if group.proposedMerge contains duplicate variants
  const dirtyContact: ContactRecord = {
    ...regionalMerge,
    id: 'dirty_1',
    phones: ['0501234567', '+966 50 123 4567', '00966501234567'],
  };
  const dirtyGroupResult = applyMergeGroup([dirtyContact], {
    id: 'dirty_test',
    reason: 'INTERNAL_PHONE_DUPLICATE',
    reasonLabel: 'تنظيف أرقام مكررة',
    similarityScore: 1,
    contacts: [dirtyContact],
    proposedMerge: {
      ...dirtyContact,
      phones: ['0501234567', '+966501234567', '050-123-4567'],
    },
  });
  assert.deepEqual(dirtyGroupResult.nextContacts[0].phones, ['+966501234567']);

  // Single contact internal phone deduplication helper
  const cleanedSingle = deduplicateSingleContactPhones({
    ...dirtyContact,
    phones: ['0559988776', '+966 55 998 8776', '٠٥٥٩٩٨٨٧٧٦'],
  });
  assert.deepEqual(cleanedSingle.phones, ['+966559988776']);
});

test('11. AES-256-GCM vault encryption, PIN hashing, and snapshot diff work end-to-end', async () => {
  const encrypted = await encryptVaultPayload(SAMPLE_SET, 'StrongPass#2026');
  const decrypted = await decryptVaultPayload(encrypted, 'StrongPass#2026');
  assert.equal(decrypted.length, SAMPLE_SET.length);
  assert.equal(decrypted[0].name, SAMPLE_SET[0].name);

  // PIN lock verification
  const pinConfig = await createPinLockConfig('2580');
  assert.equal(await verifyPinCode('2580', pinConfig), true);
  assert.equal(await verifyPinCode('9999', pinConfig), false);

  // Snapshot diff detection
  const modifiedList: ContactRecord[] = [
    ...SAMPLE_SET.slice(0, 4),
    {
      ...SAMPLE_SET[4],
      notes: 'تحديث الملاحظات',
    },
    {
      id: 't_new',
      name: 'جهة مضافة حديثاً',
      phones: ['0590001111'],
      category: 'عام',
      inVault: true,
      protectedFromDelete: true,
      updatedAt: '2026-11-26T12:00:00Z',
      source: 'vault',
    },
  ];
  const diff = computeVaultDiff(modifiedList, {
    savedAt: '2026-11-26T10:00:00Z',
    contacts: SAMPLE_SET,
  });
  assert.equal(diff.added.length, 1);
  assert.equal(diff.modified.length, 1);
  assert.equal(diff.removed.length, 1);
});

test('12. Data persists cleanly across storage reload cycles', () => {
  const adapter = new MemoryStorageAdapter();
  const saved = saveContactsState(adapter, SAMPLE_SET);
  assert.equal(saved, true);

  const reloaded = loadContactsState(adapter, []);
  assert.equal(reloaded.length, SAMPLE_SET.length);
  assert.equal(reloaded[0].email, SAMPLE_SET[0].email);
});

test('13-14. Corrupted files, malformed backups, and wrong decryption passwords fail safely', async () => {
  const adapter = new MemoryStorageAdapter();
  adapter.setItem(STORAGE_KEYS.contacts, '{corrupted json');
  const safeLoaded = safeReadJson<ContactRecord[]>(
    adapter,
    STORAGE_KEYS.contacts,
    [],
    Array.isArray
  );
  assert.deepEqual(safeLoaded, []);

  // Empty file
  await assert.rejects(
    recoverContactsFromFileContent({
      rawContent: '   ',
      filename: 'empty.pbvault.json',
      passphrase: '1234',
    })
  );

  // Malformed VCF
  await assert.rejects(
    recoverContactsFromFileContent({
      rawContent: 'NOT A VALID VCARD CONTENT',
      filename: 'broken.vcf',
      passphrase: '',
    })
  );

  // Wrong backup structure
  await assert.rejects(
    recoverContactsFromFileContent({
      rawContent: JSON.stringify({ format: 'UNKNOWN', payload: 'abc' }),
      filename: 'bad.pbvault.json',
      passphrase: '1234',
    })
  );

  // Valid encrypted backup with wrong password
  const encrypted = await encryptVaultPayload(SAMPLE_SET, 'RightPassword1');
  await assert.rejects(
    recoverContactsFromFileContent({
      rawContent: encrypted,
      filename: 'vault.pbvault.json',
      passphrase: 'WrongPassword2',
    })
  );
});

test('15-16. Seeded dataset contains 1000 contacts, date_added sort orders newest first, and deduplicator runs fast', async () => {
  const { INITIAL_CALL_LOGS, INITIAL_CONTACTS } = await import(
    '../src/data/sampleContacts'
  );
  const { sortContacts } = await import('../src/modules/contacts/contactService');

  assert.equal(INITIAL_CONTACTS.length, 1000);
  assert.ok(INITIAL_CALL_LOGS.length >= 10);

  // Generated names (index 15..999) must all be unique
  const generatedNames = new Set(INITIAL_CONTACTS.slice(15).map((c) => c.name));
  assert.equal(generatedNames.size, 985);

  // date_added sorts strictly descending by createdAt / updatedAt
  const sortedByDate = sortContacts(INITIAL_CONTACTS, 'date_added');
  assert.equal(sortedByDate.length, 1000);
  for (let i = 1; i < sortedByDate.length; i++) {
    const prevTime = new Date(
      sortedByDate[i - 1].createdAt ?? sortedByDate[i - 1].updatedAt
    ).getTime();
    const currTime = new Date(
      sortedByDate[i].createdAt ?? sortedByDate[i].updatedAt
    ).getTime();
    assert.ok(prevTime >= currTime);
  }

  // Duplicate analysis across 1000 contacts completes well under 250ms with zero false spam
  const t0 = performance.now();
  const groups = analyzeDuplicates(INITIAL_CONTACTS);
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 250, `Expected <250ms for 1000 contacts, got ${elapsedMs}ms`);
  assert.ok(groups.length >= 5 && groups.length <= 15);
});

test('17. Android native bridge degrades safely in non-Android environments and storage uses Adnan Call keys', async () => {
  const bridge = await import('../src/modules/native/androidContactsBridge');
  assert.equal(bridge.isAndroidNativeApp(), false);
  const perms = await bridge.checkNativePermissions();
  assert.equal(perms.contacts, false);
  assert.equal(perms.callLog, false);
  assert.deepEqual(await bridge.fetchRealDeviceContacts(), []);
  assert.deepEqual(await bridge.fetchRealDeviceCallLogs(), []);
  assert.equal(await bridge.syncNativeProtectedVault(SAMPLE_SET, true), 0);
  assert.deepEqual(await bridge.loadIsolatedSecureVaultNative(), []);
  assert.equal(await bridge.saveIsolatedSecureVaultNative([]), 0);
  assert.ok(STORAGE_KEYS.contacts.startsWith('adnan_call_'));
  assert.ok(STORAGE_KEYS.secureContacts.startsWith('adnan_call_'));
});

test('18. Isolated Secure Contacts Vault keeps independent copies safe from phonebook deletion/edits and persists', async () => {
  const {
    buildPhonebookMatchSets,
    copyContactsToIsolatedVault,
    createIsolatedSecureContact,
    isRecordPresentInSet,
  } = await import('../src/modules/contacts/secureVaultService');
  const { loadSecureContactsState, saveSecureContactsState } = await import(
    '../src/modules/storage/localStore'
  );

  // 1. Copy two distinct contacts (t1 and t3) from phonebook into isolated vault + create one vault-only entry
  const phoneSubset = [SAMPLE_SET[0], SAMPLE_SET[2]];
  const copied = copyContactsToIsolatedVault({
    phoneContacts: phoneSubset,
    existingSecure: [],
    origin: 'copied_from_phone',
  });
  assert.equal(copied.addedCount, 2);

  // Repeating same copy must not create duplicates
  const duplicateCopy = copyContactsToIsolatedVault({
    phoneContacts: phoneSubset,
    existingSecure: copied.nextSecure,
  });
  assert.equal(duplicateCopy.addedCount, 0);

  const vaultOnly = createIsolatedSecureContact(
    {
      name: 'رقم طوارئ معزول',
      phones: ['0598887766'],
      category: 'مهم',
      favorite: true,
      inVault: true,
      protectedFromDelete: true,
      source: 'vault',
    },
    'vault_only'
  );
  const fullVault = [vaultOnly, ...copied.nextSecure];

  // 2. Simulate deleting everything from regular phonebook: vault records stay intact and are detected as missing
  const wipedPhoneSets = buildPhonebookMatchSets([]);
  const missingAfterWipe = fullVault.filter(
    (sc) => !isRecordPresentInSet(sc, wipedPhoneSets)
  );
  assert.equal(missingAfterWipe.length, fullVault.length);

  // 3. Partial phonebook containing only first contact marks only the remaining entries missing
  const partialSets = buildPhonebookMatchSets([SAMPLE_SET[0]]);
  const t1VaultCopy = fullVault.find((sc) => sc.name === SAMPLE_SET[0].name);
  assert.ok(t1VaultCopy);
  assert.equal(isRecordPresentInSet(t1VaultCopy, partialSets), true);
  assert.equal(isRecordPresentInSet(vaultOnly, partialSets), false);

  // 4. Persistence round-trip on isolated storage key
  const adapter = new MemoryStorageAdapter();
  assert.equal(saveSecureContactsState(adapter, fullVault), true);
  const reloaded = loadSecureContactsState(adapter);
  assert.equal(reloaded.length, fullVault.length);
  assert.equal(reloaded[0].id, vaultOnly.id);
  assert.equal(reloaded[0].origin, 'vault_only');
});

test('19. VCF decoder cleanly parses vCard 2.1 Quoted-Printable, Windows-1256, UTF-16, Base64 photos, and UTF-8 mojibake', () => {
  // A. vCard 2.1 Quoted-Printable with multi-line soft break (=) + Base64 photo ending in ==
  const qpVcf = [
    'BEGIN:VCARD',
    'VERSION:2.1',
    'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=A7=D9=84=D8=B9=D8=AA=D9=8A=D8=A8=D9=8A;=D8=B9=D8=A8=D8=AF=20=D8=A7=D9=84=D8=B1=',
    '=D8=AD=D9=85=D9=86;;;',
    'FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=B9=D8=A8=D8=AF=20=D8=A7=D9=84=D8=B1=',
    '=D8=AD=D9=85=D9=86=20=D8=A7=D9=84=D8=B9=D8=AA=D9=8A=D8=A8=D9=8A',
    'ORG;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=B4=D8=B1=D9=83=D8=A9=20=D8=A7=D9=84=D8=A3=D9=85=D9=84',
    'TEL;CELL:0501112233',
    'PHOTO;ENCODING=BASE64;PNG:iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'END:VCARD',
  ].join('\r\n');

  const qpParsed = parseVcf(qpVcf);
  assert.equal(qpParsed.length, 1);
  assert.equal(qpParsed[0].name, 'عبد الرحمن العتيبي');
  assert.equal(qpParsed[0].company, 'شركة الأمل');
  assert.deepEqual(qpParsed[0].phones, ['0501112233']);
  assert.ok(qpParsed[0].photoUrl?.startsWith('data:image/png;base64,'));

  // B. Quoted-Printable with CHARSET=WINDOWS-1256 ("أحمد" = C3 CD E3 CF)
  const cp1256QpVcf = [
    'BEGIN:VCARD',
    'VERSION:2.1',
    'FN;CHARSET=WINDOWS-1256;ENCODING=QUOTED-PRINTABLE:=C3=CD=E3=CF',
    'TEL;CELL:0552223344',
    'END:VCARD',
  ].join('\n');
  const cp1256QpParsed = parseVcf(cp1256QpVcf);
  assert.equal(cp1256QpParsed.length, 1);
  assert.equal(cp1256QpParsed[0].name, 'أحمد');

  // C. Raw Windows-1256 ANSI bytes (not UTF-8) via decodeVcfBuffer
  const prefix = Buffer.from('BEGIN:VCARD\nVERSION:2.1\nFN:', 'ascii');
  const arabicWin1256Bytes = Buffer.from([0xc3, 0xcd, 0xe3, 0xcf]); // أحمد
  const suffix = Buffer.from('\nTEL;CELL:0563334455\nEND:VCARD', 'ascii');
  const rawWin1256 = Buffer.concat([prefix, arabicWin1256Bytes, suffix]);
  const decodedWin1256Text = decodeVcfBuffer(rawWin1256);
  const decodedWin1256Parsed = parseVcf(decodedWin1256Text);
  assert.equal(decodedWin1256Parsed.length, 1);
  assert.equal(decodedWin1256Parsed[0].name, 'أحمد');

  // D. UTF-16LE with BOM
  const utf16Content = 'BEGIN:VCARD\nVERSION:3.0\nFN:سالم الغامدي\nTEL:0549998877\nEND:VCARD';
  const utf16Bom = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(utf16Content, 'utf16le')]);
  const utf16Parsed = parseVcf(decodeVcfBuffer(utf16Bom));
  assert.equal(utf16Parsed.length, 1);
  assert.equal(utf16Parsed[0].name, 'سالم الغامدي');

  // E. UTF-8-as-Windows-1252 mojibake ("أحمد" -> "Ø£Ø­Ù…Ø¯") + Apple item1 prefix + genuine Latin intact
  const mojibakeBytes = Buffer.from('أحمد', 'utf8');
  const win1252Decoder = new TextDecoder('windows-1252');
  const mojibakeName = win1252Decoder.decode(mojibakeBytes);
  const mojibakeVcf = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `item1.FN:${mojibakeName}`,
    'item1.TEL;VALUE=URI:tel:+966509876543',
    'END:VCARD',
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:José Café',
    'TEL:0500001111',
    'END:VCARD',
  ].join('\n');
  const mojibakeParsed = parseVcf(mojibakeVcf);
  assert.equal(mojibakeParsed.length, 2);
  assert.equal(mojibakeParsed[0].name, 'أحمد');
  assert.deepEqual(mojibakeParsed[0].phones, ['+966509876543']);
  assert.equal(mojibakeParsed[1].name, 'José Café');
});

test('20. App permissions firewall supports Trust/Restrict policies, native scan merging, and deletion-threat detection', async () => {
  const { INITIAL_APPS_AUDIT } = await import('../src/data/sampleContacts');
  const {
    mergeNativeInstalledAppsAudit,
    resolveAppTrustStatus,
    setAppTrustPolicy,
    summarizeDeletionThreatApps,
  } = await import('../src/modules/security/permissionAuditService');
  const bridge = await import('../src/modules/native/androidContactsBridge');

  // WhatsApp defaults to trusted
  const whatsapp = INITIAL_APPS_AUDIT.find((a) => a.packageId.includes('whatsapp'));
  assert.ok(whatsapp);
  assert.equal(resolveAppTrustStatus(whatsapp), 'trusted');

  // FlashClean starts unreviewed with WRITE_CONTACTS -> flagged in deletion threats
  const initialThreats = summarizeDeletionThreatApps(INITIAL_APPS_AUDIT);
  assert.ok(initialThreats.some((a) => a.packageId === 'com.flashclean.booster.app'));
  assert.equal(
    initialThreats.some((a) => a.packageId.includes('whatsapp')),
    false
  );

  // Restricting FlashClean removes it from unreviewed threats and marks revoked = true
  const restrictedRes = setAppTrustPolicy(
    INITIAL_APPS_AUDIT,
    'com.flashclean.booster.app',
    'restricted'
  );
  assert.equal(restrictedRes.target?.trustStatus, 'restricted');
  assert.equal(restrictedRes.target?.revoked, true);
  assert.equal(
    summarizeDeletionThreatApps(restrictedRes.nextApps).some(
      (a) => a.packageId === 'com.flashclean.booster.app'
    ),
    false
  );

  // Granting trust to CallerID keeps it trusted and out of threats
  const trustedRes = setAppTrustPolicy(
    restrictedRes.nextApps,
    'com.social.callerid.free',
    'trusted'
  );
  assert.equal(trustedRes.target?.trustStatus, 'trusted');
  assert.equal(trustedRes.target?.revoked, false);

  // Merging native scanned apps preserves prior user trust/restriction policies
  const merged = mergeNativeInstalledAppsAudit(trustedRes.nextApps, [
    {
      packageId: 'com.flashclean.booster.app',
      appName: 'FlashClean',
      permissions: ['READ_CONTACTS', 'WRITE_CONTACTS', 'INTERNET'],
      riskLevel: 'high',
      lastAccessed: '2026/12/01',
      revoked: false,
      osContactsGranted: true,
      note: 'native scan',
    },
    {
      packageId: 'com.whatsapp',
      appName: 'WhatsApp',
      permissions: ['READ_CONTACTS', 'WRITE_CONTACTS', 'INTERNET'],
      riskLevel: 'high',
      lastAccessed: '2026/12/01',
      revoked: false,
      osContactsGranted: true,
      note: 'native scan',
    },
  ]);
  assert.equal(merged[0].trustStatus, 'restricted');
  assert.equal(merged[1].trustStatus, 'trusted');

  // Safe non-Android bridge fallbacks
  assert.deepEqual(await bridge.getInstalledContactsAppsNative(), []);
  assert.equal(await bridge.openAppPermissionSettingsNative('com.whatsapp'), false);
  assert.deepEqual(await bridge.fetchNativeWatchdogEvents(), []);
});

test('21. Auto-backup scheduler handles 3 channels, day/hour durations, due checks, and persistence', async () => {
  const {
    computeNextRunIso,
    countEnabledAutoBackupChannels,
    createDefaultAutoBackupSchedule,
    formatIntervalLabelArabic,
    getScheduleIntervalMs,
    isChannelBackupDue,
    isValidAutoBackupScheduleState,
    markChannelRunCompleted,
    updateChannelSchedule,
  } = await import('../src/modules/backup/autoBackupScheduler');
  const { safeReadJson, safeWriteJson } = await import(
    '../src/modules/storage/localStore'
  );

  const initial = createDefaultAutoBackupSchedule();
  assert.equal(countEnabledAutoBackupChannels(initial), 0);
  assert.equal(getScheduleIntervalMs(initial.localStorageDevice), 24 * 3600 * 1000);
  assert.equal(getScheduleIntervalMs(initial.googleDrive), 7 * 24 * 3600 * 1000);
  assert.equal(getScheduleIntervalMs(initial.email), 30 * 24 * 3600 * 1000);

  // Enable local device backup every 24h and email backup with custom 2 days + 6 hours
  const startIso = '2026-12-01T10:00:00.000Z';
  let updated = updateChannelSchedule(
    initial,
    'localStorageDevice',
    { enabled: true, frequency: 'every_24h' },
    startIso
  );
  updated = updateChannelSchedule(
    updated,
    'email',
    { enabled: true, frequency: 'custom', customDays: 2, customHours: 6, recipientEmail: 'user@example.com' },
    startIso
  );

  assert.equal(countEnabledAutoBackupChannels(updated), 2);
  assert.equal(formatIntervalLabelArabic(updated.localStorageDevice), 'كل 24 ساعة');
  assert.equal(formatIntervalLabelArabic(updated.email), 'كل 2 يوم و 6 ساعة');
  assert.equal(getScheduleIntervalMs(updated.email), (2 * 24 + 6) * 3600 * 1000);

  // Not due immediately after scheduling when nextRunAt is in the future
  const startMs = Date.parse(startIso);
  assert.equal(isChannelBackupDue(updated.localStorageDevice, startMs + 1000), false);
  assert.equal(
    isChannelBackupDue(updated.localStorageDevice, startMs + 24 * 3600 * 1000 + 1),
    true
  );

  // Completing run advances lastRunAt and nextRunAt cleanly
  const completedIso = computeNextRunIso(startIso, updated.localStorageDevice);
  const afterRun = markChannelRunCompleted(updated, 'localStorageDevice', completedIso);
  assert.equal(afterRun.localStorageDevice.lastRunAt, completedIso);
  assert.ok(afterRun.localStorageDevice.nextRunAt);
  assert.equal(
    isChannelBackupDue(afterRun.localStorageDevice, Date.parse(completedIso) + 1000),
    false
  );

  // Storage round-trip check
  const adapter = new MemoryStorageAdapter();
  safeWriteJson(adapter, STORAGE_KEYS.autoBackupSchedule, afterRun);
  const reloaded = safeReadJson(
    adapter,
    STORAGE_KEYS.autoBackupSchedule,
    createDefaultAutoBackupSchedule(),
    isValidAutoBackupScheduleState
  );
  assert.equal(reloaded.email.recipientEmail, 'user@example.com');
  assert.equal(reloaded.localStorageDevice.enabled, true);
});





