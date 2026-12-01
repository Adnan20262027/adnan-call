import { ContactRecord } from '../../types/contacts';
import { normalizeText } from '../../utils/arabicNormalize';
import { deduplicatePhoneNumbers } from '../../utils/deduplicator';

export type ContactSortMode =
  | 'alpha_asc'
  | 'alpha_desc'
  | 'first_name'
  | 'date_added'
  | 'vault_first'
  | 'recent';

export interface ContactInput {
  name: string;
  phones: string[];
  email?: string;
  company?: string;
  category: string;
  notes?: string;
  favorite?: boolean;
  photoUrl?: string;
  inVault: boolean;
  protectedFromDelete: boolean;
  source: ContactRecord['source'];
}

export function createContactRecord(input: ContactInput): ContactRecord {
  const cleanedPhones = deduplicatePhoneList(input.phones);
  const now = new Date().toISOString();
  return {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim() || 'بدون اسم',
    phones: cleanedPhones,
    email: input.email?.trim() || undefined,
    company: input.company?.trim() || undefined,
    category: input.category || 'عام',
    notes: input.notes?.trim() || undefined,
    favorite: Boolean(input.favorite),
    photoUrl: input.photoUrl || undefined,
    inVault: input.inVault,
    protectedFromDelete: input.protectedFromDelete,
    createdAt: now,
    updatedAt: now,
    source: input.source,
  };
}

export function updateContactRecord(
  existing: ContactRecord,
  patch: Partial<ContactInput>
): ContactRecord {
  const nextPhones = patch.phones
    ? deduplicatePhoneList(patch.phones)
    : existing.phones;

  return {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() || 'بدون اسم' : existing.name,
    phones: nextPhones,
    email: patch.email !== undefined ? patch.email.trim() || undefined : existing.email,
    company:
      patch.company !== undefined ? patch.company.trim() || undefined : existing.company,
    category: patch.category !== undefined ? patch.category : existing.category,
    notes: patch.notes !== undefined ? patch.notes.trim() || undefined : existing.notes,
    favorite: patch.favorite !== undefined ? patch.favorite : existing.favorite,
    photoUrl: patch.photoUrl !== undefined ? patch.photoUrl || undefined : existing.photoUrl,
    inVault: patch.inVault !== undefined ? patch.inVault : existing.inVault,
    protectedFromDelete:
      patch.protectedFromDelete !== undefined
        ? patch.protectedFromDelete
        : existing.protectedFromDelete,
    updatedAt: new Date().toISOString(),
  };
}

export function deduplicatePhoneList(rawPhones: string[]): string[] {
  return deduplicatePhoneNumbers(rawPhones);
}

export function normalizeAllContactPhones(contacts: ContactRecord[]): {
  contacts: ContactRecord[];
  changedCount: number;
} {
  let changedCount = 0;
  const next = contacts.map((c) => {
    const normalizedPhones = deduplicatePhoneList(c.phones);
    const same =
      normalizedPhones.length === c.phones.length &&
      normalizedPhones.every((p, idx) => p === c.phones[idx]);
    if (!same) changedCount++;
    return same
      ? c
      : {
          ...c,
          phones: normalizedPhones,
          updatedAt: new Date().toISOString(),
        };
  });
  return { contacts: next, changedCount };
}

function getFirstNameSortKey(name: string): string {
  const clean = normalizeText(name)
    .replace(/^(د|م|أ|ا)\s+/u, '')
    .trim();
  return clean.split(' ')[0] ?? clean;
}

export function sortContacts(
  contacts: ContactRecord[],
  mode: ContactSortMode
): ContactRecord[] {
  const copy = [...contacts];
  copy.sort((a, b) => {
    if (mode === 'alpha_asc') {
      return a.name.localeCompare(b.name, 'ar');
    }
    if (mode === 'alpha_desc') {
      return b.name.localeCompare(a.name, 'ar');
    }
    if (mode === 'first_name') {
      const cmp = getFirstNameSortKey(a.name).localeCompare(
        getFirstNameSortKey(b.name),
        'ar'
      );
      return cmp !== 0 ? cmp : a.name.localeCompare(b.name, 'ar');
    }
    if (mode === 'date_added') {
      const ta = new Date(a.createdAt ?? a.updatedAt).getTime();
      const tb = new Date(b.createdAt ?? b.updatedAt).getTime();
      const diff = tb - ta;
      return diff !== 0 ? diff : a.name.localeCompare(b.name, 'ar');
    }
    if (mode === 'vault_first') {
      if (a.protectedFromDelete !== b.protectedFromDelete) {
        return a.protectedFromDelete ? -1 : 1;
      }
      return a.name.localeCompare(b.name, 'ar');
    }
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
  return copy;
}

export function groupContactsAlphabetically(
  contacts: ContactRecord[]
): Array<{ letter: string; items: ContactRecord[] }> {
  const sorted = sortContacts(contacts, 'alpha_asc');
  const groups = new Map<string, ContactRecord[]>();

  for (const c of sorted) {
    const trimmed = c.name.trim();
    const firstChar = trimmed ? trimmed[0].toUpperCase() : '#';
    const normalizedLetter = /[أإآا]/.test(firstChar) ? 'أ' : firstChar;
    const list = groups.get(normalizedLetter) ?? [];
    list.push(c);
    groups.set(normalizedLetter, list);
  }

  return Array.from(groups.entries()).map(([letter, items]) => ({
    letter,
    items,
  }));
}
