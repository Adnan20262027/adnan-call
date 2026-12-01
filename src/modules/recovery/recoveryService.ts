import { ContactRecord } from '../../types/contacts';
import { decryptVaultPayload } from '../vault/vaultCrypto';
import { parseVcf } from '../../utils/vcfCodec';

export interface RecoveryResult {
  contacts: ContactRecord[];
  sourceFormat: 'pbvault' | 'vcf';
}

/**
 * Parses and validates an imported backup file (.pbvault.json or .vcf).
 * Rejects corrupted files, empty payloads, and wrong passphrases without mutating state.
 */
export async function recoverContactsFromFileContent(params: {
  rawContent: string;
  filename: string;
  passphrase: string;
}): Promise<RecoveryResult> {
  const { rawContent, filename, passphrase } = params;
  const lower = filename.toLowerCase();
  const trimmed = rawContent.trim();

  if (!trimmed) {
    throw new Error('الملف المحدد فارغ ولا يحتوي على أي بيانات.');
  }

  if (lower.endsWith('.vcf') || trimmed.toUpperCase().includes('BEGIN:VCARD')) {
    const parsed = parseVcf(rawContent);
    if (parsed.length === 0) {
      throw new Error('ملف VCF تالف أو لا يحتوي على جهات اتصال صالحة.');
    }
    return { contacts: parsed, sourceFormat: 'vcf' };
  }

  if (!passphrase || passphrase.trim().length < 4) {
    throw new Error('أدخل كلمة مرور فك التشفير (4 أحرف على الأقل) لاستعادة النسخة.');
  }

  const decrypted = await decryptVaultPayload(rawContent, passphrase.trim());
  const validContacts = decrypted.filter(
    (item): item is ContactRecord =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      Array.isArray(item.phones)
  );

  if (validContacts.length === 0 && decrypted.length > 0) {
    throw new Error('بنية جهات الاتصال داخل النسخة الاحتياطية غير صالحة.');
  }

  return { contacts: validContacts, sourceFormat: 'pbvault' };
}

export function mergeRecoveredContacts(
  existing: ContactRecord[],
  recovered: ContactRecord[],
  mode: 'replace' | 'merge'
): { nextContacts: ContactRecord[]; addedCount: number; updatedCount: number } {
  const normalizedRecovered = recovered.map((c) => ({
    ...c,
    inVault: true,
    protectedFromDelete: true,
    updatedAt: new Date().toISOString(),
  }));

  if (mode === 'replace') {
    return {
      nextContacts: normalizedRecovered,
      addedCount: normalizedRecovered.length,
      updatedCount: 0,
    };
  }

  const next = [...existing];
  let addedCount = 0;
  let updatedCount = 0;

  for (const item of normalizedRecovered) {
    const idx = next.findIndex((c) => c.id === item.id);
    if (idx !== -1) {
      next[idx] = item;
      updatedCount++;
    } else {
      next.unshift(item);
      addedCount++;
    }
  }

  return { nextContacts: next, addedCount, updatedCount };
}
