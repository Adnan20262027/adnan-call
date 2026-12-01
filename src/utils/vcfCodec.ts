import { ContactRecord } from '../types/contacts';

/**
 * Unfolds multi-line vCard continuations and parses standard vCard 2.1/3.0/4.0 files.
 * Preserves name, phones, email, company, category, notes, photo, and favorite flags.
 */
export function parseVcf(rawText: string): ContactRecord[] {
  if (!rawText || typeof rawText !== 'string') return [];
  const unfolded = rawText.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  if (!/BEGIN:VCARD/i.test(unfolded) || !/END:VCARD/i.test(unfolded)) {
    return [];
  }

  const cards = unfolded.split(/BEGIN:VCARD/i).slice(1);
  const parsed: ContactRecord[] = [];

  for (let idx = 0; idx < cards.length; idx++) {
    const rawCard = cards[idx];
    if (!/END:VCARD/i.test(rawCard)) continue;
    const block = rawCard.split(/END:VCARD/i)[0] ?? '';
    const lines = block.split(/\r?\n/);

    let name = '';
    const phones: string[] = [];
    let email = '';
    let company = '';
    let notes = '';
    let category = 'مستوردة (VCF)';
    let photoUrl = '';
    let favorite = false;

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const valPart = line.slice(colonIdx + 1).trim();
      if (!valPart) continue;

      if (keyPart === 'FN' || keyPart.startsWith('FN;')) {
        name = valPart;
      } else if (!name && (keyPart === 'N' || keyPart.startsWith('N;'))) {
        const parts = valPart.split(';').filter(Boolean);
        name = parts.reverse().join(' ').trim();
      } else if (keyPart === 'TEL' || keyPart.startsWith('TEL;')) {
        if (!phones.includes(valPart)) phones.push(valPart);
      } else if (!email && (keyPart === 'EMAIL' || keyPart.startsWith('EMAIL;'))) {
        email = valPart;
      } else if (!company && (keyPart === 'ORG' || keyPart.startsWith('ORG;'))) {
        company = valPart.replace(/;/g, ' ').trim();
      } else if (keyPart === 'NOTE' || keyPart.startsWith('NOTE;')) {
        notes = valPart.replace(/\\n/g, ' ').trim();
      } else if (keyPart === 'CATEGORIES' || keyPart.startsWith('CATEGORIES;')) {
        category = valPart.split(',')[0]?.trim() || category;
      } else if (keyPart === 'PHOTO' || keyPart.startsWith('PHOTO;')) {
        if (valPart.startsWith('data:image/') || valPart.startsWith('http://') || valPart.startsWith('https://')) {
          photoUrl = valPart;
        } else if (keyPart.includes('ENCODING=B') || keyPart.includes('BASE64')) {
          const mime = keyPart.includes('PNG') ? 'image/png' : 'image/jpeg';
          photoUrl = `data:${mime};base64,${valPart}`;
        }
      } else if (keyPart === 'X-PHANTOM-FAVORITE') {
        favorite = valPart.toLowerCase() === 'true' || valPart === '1';
      }
    }

    if (name || phones.length > 0) {
      parsed.push({
        id: `vcf_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        name: name || 'جهة اتصال بدون اسم',
        phones,
        email: email || undefined,
        company: company || undefined,
        category,
        notes: notes || undefined,
        favorite,
        photoUrl: photoUrl || undefined,
        inVault: true,
        protectedFromDelete: true,
        updatedAt: new Date().toISOString(),
        source: 'vcf',
      });
    }
  }

  return parsed;
}

/**
 * Serializes contacts to standard UTF-8 vCard 3.0 (.vcf) compatible with Android Contacts.
 */
export function exportToVcf(contacts: ContactRecord[]): string {
  return contacts
    .map((c) => {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN;CHARSET=UTF-8:${c.name}`,
        `N;CHARSET=UTF-8:;${c.name};;;`,
      ];
      for (const phone of c.phones) {
        lines.push(`TEL;TYPE=CELL:${phone}`);
      }
      if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${c.email}`);
      if (c.company) lines.push(`ORG;CHARSET=UTF-8:${c.company}`);
      if (c.category) lines.push(`CATEGORIES;CHARSET=UTF-8:${c.category}`);
      if (c.notes) lines.push(`NOTE;CHARSET=UTF-8:${c.notes.replace(/\r?\n/g, '\\n')}`);
      if (c.favorite) lines.push('X-PHANTOM-FAVORITE:true');
      if (c.photoUrl) {
        const b64Match = c.photoUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
        if (b64Match) {
          const imgType = b64Match[1].toUpperCase() === 'PNG' ? 'PNG' : 'JPEG';
          lines.push(`PHOTO;ENCODING=b;TYPE=${imgType}:${b64Match[2]}`);
        } else {
          lines.push(`PHOTO;VALUE=URI:${c.photoUrl}`);
        }
      }
      lines.push('END:VCARD');
      return lines.join('\r\n');
    })
    .join('\r\n');
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts the protected contacts vault with AES-256-GCM + PBKDF2.
 */
export async function encryptVaultPayload(
  contacts: ContactRecord[],
  passphrase: string
): Promise<string> {
  if (!passphrase || passphrase.trim().length < 4) {
    throw new Error('كلمة مرور التشفير يجب أن لا تقل عن 4 أحرف.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase.trim(), salt);
  const encoded = new TextEncoder().encode(
    JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), contacts })
  );
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return JSON.stringify(
    {
      format: 'PHANTOMBRAIN_ENCRYPTED_VAULT',
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      salt: toBase64(salt),
      iv: toBase64(iv),
      payload: toBase64(new Uint8Array(cipherBuffer)),
    },
    null,
    2
  );
}

/**
 * Decrypts a .pbvault.json encrypted backup file using the user's passphrase.
 */
export async function decryptVaultPayload(
  rawJson: string,
  passphrase: string
): Promise<ContactRecord[]> {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawJson) as Record<string, unknown>;
  } catch {
    throw new Error('الملف تالف أو لا يحتوي على صيغة JSON صالحة.');
  }

  if (
    !parsed ||
    parsed.format !== 'PHANTOMBRAIN_ENCRYPTED_VAULT' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.payload !== 'string'
  ) {
    throw new Error('صيغة ملف الخزنة المشفرة غير صالحة.');
  }

  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const data = fromBase64(parsed.payload);
  const key = await deriveAesKey(passphrase.trim(), salt);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      data as BufferSource
    );
  } catch {
    throw new Error('تعذر فك التشفير: كلمة المرور غير صحيحة أو الملف معطوب.');
  }

  const decoded = JSON.parse(new TextDecoder().decode(plainBuffer)) as {
    contacts?: unknown;
  };
  if (!Array.isArray(decoded.contacts)) {
    throw new Error('بيانات جهات الاتصال غير صالحة داخل الخزنة.');
  }
  return decoded.contacts as ContactRecord[];
}
