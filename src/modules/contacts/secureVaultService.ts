import {
  ContactRecord,
  SecureContactOrigin,
  SecureContactRecord,
} from '../../types/contacts';
import { getPhoneComparisonKey, normalizeText } from '../../utils/arabicNormalize';
import { ContactInput, deduplicatePhoneList } from './contactService';

export function createIsolatedSecureContact(
  input: ContactInput,
  origin: SecureContactOrigin = 'vault_only'
): SecureContactRecord {
  const now = new Date().toISOString();
  return {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: input.name.trim() || 'بدون اسم',
    phones: deduplicatePhoneList(input.phones),
    email: input.email?.trim() || undefined,
    company: input.company?.trim() || undefined,
    category: input.category || 'عام',
    notes: input.notes?.trim() || undefined,
    favorite: Boolean(input.favorite),
    photoUrl: input.photoUrl || undefined,
    savedAt: now,
    updatedAt: now,
    origin,
  };
}

export function cloneContactToSecureVault(
  contact: ContactRecord,
  origin: SecureContactOrigin = 'copied_from_phone'
): SecureContactRecord {
  const now = new Date().toISOString();
  return {
    id: `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: contact.name.trim() || 'بدون اسم',
    phones: deduplicatePhoneList([...contact.phones]),
    email: contact.email?.trim() || undefined,
    company: contact.company?.trim() || undefined,
    category: contact.category || 'عام',
    notes: contact.notes?.trim() || undefined,
    favorite: Boolean(contact.favorite),
    photoUrl: contact.photoUrl || undefined,
    savedAt: now,
    updatedAt: now,
    origin,
  };
}

export function buildPhonebookMatchSets(
  phoneContacts: ContactRecord[]
): { phoneKeys: Set<string>; nameKeys: Set<string> } {
  const phoneKeys = new Set<string>();
  const nameKeys = new Set<string>();
  for (const c of phoneContacts) {
    for (const p of c.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk) phoneKeys.add(pk);
    }
    const nk = normalizeText(c.name);
    if (nk) nameKeys.add(nk);
  }
  return { phoneKeys, nameKeys };
}

export function isRecordPresentInSet(
  record: { name: string; phones: string[] },
  sets: { phoneKeys: Set<string>; nameKeys: Set<string> }
): boolean {
  if (record.phones.length > 0) {
    for (const p of record.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk && sets.phoneKeys.has(pk)) {
        return true;
      }
    }
  }
  const nk = normalizeText(record.name);
  return record.phones.length === 0 && nk.length > 0 && sets.nameKeys.has(nk);
}

export function isContactInSecureVault(
  contact: ContactRecord,
  secureContacts: SecureContactRecord[]
): boolean {
  const vaultSets = buildSecureMatchSets(secureContacts);
  return isRecordPresentInSet(contact, vaultSets);
}

export function buildSecureMatchSets(
  secureContacts: SecureContactRecord[]
): { phoneKeys: Set<string>; nameKeys: Set<string> } {
  const phoneKeys = new Set<string>();
  const nameKeys = new Set<string>();
  for (const sc of secureContacts) {
    for (const p of sc.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk) phoneKeys.add(pk);
    }
    const nk = normalizeText(sc.name);
    if (nk) nameKeys.add(nk);
  }
  return { phoneKeys, nameKeys };
}

export function copyContactsToIsolatedVault(params: {
  phoneContacts: ContactRecord[];
  existingSecure: SecureContactRecord[];
  selectedIds?: Set<string>;
  origin?: SecureContactOrigin;
}): {
  nextSecure: SecureContactRecord[];
  addedCount: number;
} {
  const {
    phoneContacts,
    existingSecure,
    selectedIds,
    origin = 'copied_from_phone',
  } = params;
  const vaultSets = buildSecureMatchSets(existingSecure);
  const toAdd: SecureContactRecord[] = [];

  for (const c of phoneContacts) {
    if (selectedIds && !selectedIds.has(c.id)) continue;
    if (isRecordPresentInSet(c, vaultSets)) continue;

    const entry = cloneContactToSecureVault(c, origin);
    toAdd.push(entry);
    for (const p of entry.phones) {
      const pk = getPhoneComparisonKey(p);
      if (pk) vaultSets.phoneKeys.add(pk);
    }
    const nk = normalizeText(entry.name);
    if (nk) vaultSets.nameKeys.add(nk);
  }

  return {
    nextSecure: [...toAdd, ...existingSecure],
    addedCount: toAdd.length,
  };
}

export function formatSecureContactClipboardText(sc: SecureContactRecord): string {
  const lines = [
    sc.name,
    ...sc.phones,
    sc.email ? `البريد: ${sc.email}` : '',
    sc.company ? `الجهة: ${sc.company}` : '',
    sc.notes ? `ملاحظات: ${sc.notes}` : '',
  ].filter(Boolean);
  return lines.join('\n');
}
