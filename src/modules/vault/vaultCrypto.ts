import { ContactRecord, PinLockConfig, VaultDiffSummary } from '../../types/contacts';
import { decryptVaultPayload, encryptVaultPayload } from '../../utils/vcfCodec';

export { decryptVaultPayload, encryptVaultPayload };

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePinDigest(pin: string, salt: Uint8Array): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 60000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function createPinLockConfig(pin: string): Promise<PinLockConfig> {
  const trimmed = pin.trim();
  if (!/^\d{4,8}$/.test(trimmed)) {
    throw new Error('يجب أن يتكون رمز PIN من 4 إلى 8 أرقام فقط.');
  }
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinDigest(trimmed, saltBytes);
  return {
    enabled: true,
    salt: bytesToHex(saltBytes),
    hash,
    updatedAt: new Date().toISOString(),
  };
}

export async function verifyPinCode(
  pin: string,
  config: PinLockConfig
): Promise<boolean> {
  if (!config.enabled) return true;
  const saltBytes = hexToBytes(config.salt);
  const candidateHash = await derivePinDigest(pin.trim(), saltBytes);
  return candidateHash === config.hash;
}

function contactsSignature(c: ContactRecord): string {
  return JSON.stringify({
    name: c.name,
    phones: [...c.phones].sort(),
    email: c.email ?? '',
    company: c.company ?? '',
    notes: c.notes ?? '',
    protectedFromDelete: c.protectedFromDelete,
  });
}

/**
 * Compares live contacts against the latest saved vault snapshot
 * to surface newly added, modified, or missing contacts.
 */
export function computeVaultDiff(
  currentContacts: ContactRecord[],
  snapshot: { savedAt: string; contacts: ContactRecord[] } | null
): VaultDiffSummary {
  if (!snapshot) {
    return {
      hasSnapshot: false,
      added: [],
      modified: [],
      removed: [],
    };
  }

  const prevMap = new Map(snapshot.contacts.map((c) => [c.id, c]));
  const currMap = new Map(currentContacts.map((c) => [c.id, c]));

  const added: ContactRecord[] = [];
  const modified: ContactRecord[] = [];
  const removed: ContactRecord[] = [];

  for (const curr of currentContacts) {
    const prev = prevMap.get(curr.id);
    if (!prev) {
      added.push(curr);
    } else if (contactsSignature(curr) !== contactsSignature(prev)) {
      modified.push(curr);
    }
  }

  for (const prev of snapshot.contacts) {
    if (!currMap.has(prev.id)) {
      removed.push(prev);
    }
  }

  return {
    hasSnapshot: true,
    snapshotDate: snapshot.savedAt,
    added,
    modified,
    removed,
  };
}
