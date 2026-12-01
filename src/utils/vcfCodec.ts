import { ContactRecord } from '../types/contacts';

const WIN1252_CHAR_TO_BYTE = new Map<number, number>([
  [0x20ac, 0x80],
  [0x201a, 0x82],
  [0x0192, 0x83],
  [0x201e, 0x84],
  [0x2026, 0x85],
  [0x2020, 0x86],
  [0x2021, 0x87],
  [0x02c6, 0x88],
  [0x2030, 0x89],
  [0x0160, 0x8a],
  [0x2039, 0x8b],
  [0x0152, 0x8c],
  [0x017d, 0x8e],
  [0x2018, 0x91],
  [0x2019, 0x92],
  [0x201c, 0x93],
  [0x201d, 0x94],
  [0x2022, 0x95],
  [0x2013, 0x96],
  [0x2014, 0x97],
  [0x02dc, 0x98],
  [0x2122, 0x99],
  [0x0161, 0x9a],
  [0x203a, 0x9b],
  [0x0153, 0x9c],
  [0x017e, 0x9e],
  [0x0178, 0x9f],
]);

// Fallback Windows-1256 table for bytes 0x80..0xFF when platform TextDecoder lacks windows-1256.
const WIN1256_HIGH_TABLE: number[] = [
  0x20ac, 0x067e, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021,
  0x02c6, 0x2030, 0x0679, 0x2039, 0x0152, 0x0686, 0x0698, 0x0688,
  0x06af, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x06a9, 0x2122, 0x0691, 0x203a, 0x0153, 0x200c, 0x200d, 0x06ba,
  0x00a0, 0x060c, 0x00a2, 0x00a3, 0x00a4, 0x00a5, 0x00a6, 0x00a7,
  0x00a8, 0x00a9, 0x06be, 0x00ab, 0x00ac, 0x00ad, 0x00ae, 0x00af,
  0x00b0, 0x00b1, 0x00b2, 0x00b3, 0x00b4, 0x00b5, 0x00b6, 0x00b7,
  0x00b8, 0x00b9, 0x061b, 0x00bb, 0x00bc, 0x00bd, 0x00be, 0x061f,
  0x06c1, 0x0621, 0x0622, 0x0623, 0x0624, 0x0625, 0x0626, 0x0627,
  0x0628, 0x0629, 0x062a, 0x062b, 0x062c, 0x062d, 0x062e, 0x062f,
  0x0630, 0x0631, 0x0632, 0x0633, 0x0634, 0x0635, 0x0636, 0x0637,
  0x0638, 0x0639, 0x063a, 0x0640, 0x005c, 0x005d, 0x005e, 0x005f,
  0x00e0, 0x0644, 0x00e2, 0x0645, 0x0646, 0x0647, 0x0648, 0x00e7,
  0x00e8, 0x00e9, 0x00ea, 0x00eb, 0x0649, 0x064a, 0x00ee, 0x00ef,
  0x064b, 0x064c, 0x064d, 0x064e, 0x064f, 0x0650, 0x0651, 0x00f7,
  0x0652, 0x00f9, 0x00fa, 0x00fb, 0x00fc, 0x200e, 0x200f, 0x06d2,
];
// Patch Windows-1256 slots 0xDB..0xDF (1256 has 0xD7=×, 0xDB=غ, 0xDC=ـ, 0xDD=ف, 0xDE=ق, 0xDF=ك)
WIN1256_HIGH_TABLE[0xdb - 0x80] = 0x063a;
WIN1256_HIGH_TABLE[0xdc - 0x80] = 0x0640;
WIN1256_HIGH_TABLE[0xdd - 0x80] = 0x0641;
WIN1256_HIGH_TABLE[0xde - 0x80] = 0x0642;
WIN1256_HIGH_TABLE[0xdf - 0x80] = 0x0643;
WIN1256_HIGH_TABLE[0xd7 - 0x80] = 0x00d7;

function decodeWindows1256Fallback(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else {
      out += String.fromCharCode(WIN1256_HIGH_TABLE[b - 0x80]);
    }
  }
  return out;
}

function normalizeCharsetLabel(charset?: string): string {
  const c = (charset ?? '').trim().replace(/^["']|["']$/g, '').toUpperCase();
  if (!c || c === 'UTF8' || c === 'UTF-8') return 'utf-8';
  if (c === 'CP1256' || c === 'WINDOWS-1256' || c === 'X-CP1256') return 'windows-1256';
  if (c === 'ISO-8859-6' || c === 'ISO8859-6' || c === 'ASMO-708') return 'iso-8859-6';
  if (c === 'CP1252' || c === 'WINDOWS-1252') return 'windows-1252';
  if (c === 'ISO-8859-1' || c === 'LATIN1' || c === 'LATIN-1') return 'iso-8859-1';
  if (c === 'UTF-16LE' || c === 'UTF16LE') return 'utf-16le';
  if (c === 'UTF-16BE' || c === 'UTF16BE') return 'utf-16be';
  return c.toLowerCase();
}

function decodeBytesWithCharset(bytes: Uint8Array, charset?: string): string {
  if (bytes.length === 0) return '';
  const norm = normalizeCharsetLabel(charset);
  if (norm === 'utf-8') {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      try {
        return new TextDecoder('windows-1256', { fatal: false }).decode(bytes);
      } catch {
        return decodeWindows1256Fallback(bytes);
      }
    }
  }
  try {
    return new TextDecoder(norm, { fatal: false }).decode(bytes);
  } catch {
    if (norm === 'windows-1256' || norm === 'iso-8859-6') {
      return decodeWindows1256Fallback(bytes);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

/**
 * Decodes raw file bytes (ArrayBuffer / Uint8Array) from internal storage into text,
 * handling UTF-8 BOM, UTF-16LE/BE (with or without BOM), and Windows-1256 / ISO-8859-6 ANSI files.
 */
export function decodeVcfBuffer(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length === 0) return '';

  // 1. Check BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return decodeBytesWithCharset(bytes.subarray(3), 'utf-8');
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return decodeBytesWithCharset(bytes.subarray(2), 'utf-16le');
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return decodeBytesWithCharset(bytes.subarray(2), 'utf-16be');
  }

  // 2. Detect UTF-16 without BOM via null-byte pattern in ASCII tags
  const sampleLen = Math.min(bytes.length, 200);
  let evenNulls = 0;
  let oddNulls = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0x00) {
      if (i % 2 === 0) evenNulls++;
      else oddNulls++;
    }
  }
  if (oddNulls > sampleLen * 0.2 && evenNulls < 3) {
    return decodeBytesWithCharset(bytes, 'utf-16le');
  }
  if (evenNulls > sampleLen * 0.2 && oddNulls < 3) {
    return decodeBytesWithCharset(bytes, 'utf-16be');
  }

  // 3. Try strict UTF-8 first
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // 4. Non-UTF-8 ANSI file (most commonly Windows-1256 or ISO-8859-6 for Arabic vCards)
    const asciiPreview = Array.from(bytes.subarray(0, Math.min(bytes.length, 600)))
      .map((b) => (b < 0x80 ? String.fromCharCode(b) : ' '))
      .join('')
      .toUpperCase();
    if (asciiPreview.includes('ISO-8859-6')) {
      return decodeBytesWithCharset(bytes, 'iso-8859-6');
    }
    return decodeBytesWithCharset(bytes, 'windows-1256');
  }
}

/**
 * Reads a user-selected File (`.vcf` or `.pbvault.json`) preserving non-UTF-8 encodings.
 */
export async function readVcfOrBackupFile(file: File): Promise<string> {
  if (typeof file.arrayBuffer === 'function') {
    const buffer = await file.arrayBuffer();
    return decodeVcfBuffer(buffer);
  }
  return file.text();
}

/**
 * Repairs double-encoded UTF-8 mojibake (UTF-8 bytes wrongly decoded as Windows-1252/ISO-8859-1, e.g. "Ø£Ø­Ù…Ø¯" -> "أحمد").
 */
function repairUtf8Mojibake(text: string): string {
  if (!text) return text;
  // If valid Arabic/non-Latin characters already exist (>0x024F excluding Win1252 punctuation), leave intact
  let hasNonAscii = false;
  const mappedBytes: number[] = [];

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      mappedBytes.push(code);
    } else if (code <= 0xff) {
      hasNonAscii = true;
      mappedBytes.push(code);
    } else {
      const win1252Byte = WIN1252_CHAR_TO_BYTE.get(code);
      if (win1252Byte !== undefined) {
        hasNonAscii = true;
        mappedBytes.push(win1252Byte);
      } else {
        // Contains real Unicode beyond Latin-1/Win1252 (e.g. Arabic already decoded properly)
        return text;
      }
    }
  }

  if (!hasNonAscii) return text;

  try {
    const repaired = new TextDecoder('utf-8', { fatal: true }).decode(
      new Uint8Array(mappedBytes)
    );
    // Accept repair only if it actually decoded multi-byte characters and avoided control garbage
    if (repaired.length < text.length && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(repaired)) {
      return repaired;
    }
  } catch {
    // Genuine Latin-1 / European text, keep original
  }
  return text;
}

function decodeQuotedPrintableSegment(segment: string, charset?: string): string {
  const bytes: number[] = [];
  let out = '';

  const flushBytes = () => {
    if (bytes.length > 0) {
      out += decodeBytesWithCharset(new Uint8Array(bytes), charset);
      bytes.length = 0;
    }
  };

  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (
      ch === '=' &&
      i + 2 < segment.length &&
      /^[0-9A-Fa-f]{2}$/.test(segment.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(segment.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      flushBytes();
      out += ch;
    }
  }
  flushBytes();
  return out;
}

function decodeBase64Text(raw: string, charset?: string): string {
  try {
    const cleaned = raw.replace(/\s+/g, '');
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return decodeBytesWithCharset(bytes, charset);
  } catch {
    return raw;
  }
}

function unescapeVcardText(value: string, preserveNewlines = false): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\' && i + 1 < value.length) {
      const next = value[i + 1];
      if (next === 'n' || next === 'N') {
        out += preserveNewlines ? '\n' : ' ';
        i++;
        continue;
      }
      if (next === ',' || next === ';' || next === '\\' || next === ':') {
        out += next;
        i++;
        continue;
      }
    }
    out += value[i];
  }
  return out;
}

function splitUnescapedSemicolons(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '\\' && i + 1 < value.length) {
      current += value[i] + value[i + 1];
      i++;
      continue;
    }
    if (value[i] === ';') {
      parts.push(current);
      current = '';
    } else {
      current += value[i];
    }
  }
  parts.push(current);
  return parts;
}

function findPropertyColonIndex(line: string): number {
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      return i;
    }
  }
  return -1;
}

interface ParsedPropertyHeader {
  name: string;
  charset?: string;
  isQuotedPrintable: boolean;
  isBase64: boolean;
  rawUpper: string;
}

function parsePropertyHeader(headerRaw: string): ParsedPropertyHeader {
  const withoutGroup = headerRaw.trim().replace(/^[A-Za-z0-9_-]+\./, '');
  const parts = withoutGroup.split(';').map((p) => p.trim());
  const name = (parts[0] ?? '').toUpperCase();
  let charset: string | undefined;
  let isQuotedPrintable = false;
  let isBase64 = false;

  for (let i = 1; i < parts.length; i++) {
    const param = parts[i].toUpperCase();
    if (!param) continue;
    if (param.startsWith('CHARSET=')) {
      charset = parts[i].slice('CHARSET='.length).trim();
    } else if (param === 'QUOTED-PRINTABLE' || param === 'ENCODING=QUOTED-PRINTABLE') {
      isQuotedPrintable = true;
    } else if (
      param === 'B' ||
      param === 'BASE64' ||
      param === 'ENCODING=B' ||
      param === 'ENCODING=BASE64'
    ) {
      isBase64 = true;
    }
  }

  return {
    name,
    charset,
    isQuotedPrintable,
    isBase64,
    rawUpper: withoutGroup.toUpperCase(),
  };
}

/**
 * Unfolds both RFC 2425/6350 space-indented continuations AND vCard 2.1 Quoted-Printable soft line breaks (`=`).
 */
function unfoldVcfLines(rawText: string): string[] {
  const physicalLines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/);
  const logicalLines: string[] = [];
  let inQpContinuation = false;

  for (const line of physicalLines) {
    if (inQpContinuation && logicalLines.length > 0) {
      const trimmedLead = /^[ \t]=/.test(line) ? line.slice(1) : line;
      if (trimmedLead.endsWith('=')) {
        logicalLines[logicalLines.length - 1] += trimmedLead.slice(0, -1);
        inQpContinuation = true;
      } else {
        logicalLines[logicalLines.length - 1] += trimmedLead;
        inQpContinuation = false;
      }
      continue;
    }

    if ((line.startsWith(' ') || line.startsWith('\t')) && logicalLines.length > 0) {
      const prevHeaderIdx = findPropertyColonIndex(logicalLines[logicalLines.length - 1]);
      const prevIsQp =
        prevHeaderIdx !== -1 &&
        logicalLines[logicalLines.length - 1]
          .slice(0, prevHeaderIdx)
          .toUpperCase()
          .includes('QUOTED-PRINTABLE');
      const chunk = line.slice(1);
      if (prevIsQp && chunk.endsWith('=')) {
        logicalLines[logicalLines.length - 1] += chunk.slice(0, -1);
        inQpContinuation = true;
      } else {
        logicalLines[logicalLines.length - 1] += chunk;
      }
      continue;
    }

    const colonIdx = findPropertyColonIndex(line);
    const isQpLine =
      colonIdx !== -1 &&
      line.slice(0, colonIdx).toUpperCase().includes('QUOTED-PRINTABLE');

    if (isQpLine && line.endsWith('=')) {
      logicalLines.push(line.slice(0, -1));
      inQpContinuation = true;
    } else {
      logicalLines.push(line);
      inQpContinuation = false;
    }
  }

  return logicalLines;
}

function decodeTextValue(
  rawValue: string,
  header: ParsedPropertyHeader,
  preserveNewlines = false
): string {
  let decoded = rawValue;
  const looksLikeQuotedPrintable =
    header.isQuotedPrintable || /(?:=[0-9A-Fa-f]{2}){2,}/.test(rawValue);

  if (header.isBase64) {
    decoded = decodeBase64Text(decoded, header.charset);
  } else if (looksLikeQuotedPrintable) {
    decoded = decodeQuotedPrintableSegment(decoded, header.charset);
  }

  decoded = unescapeVcardText(decoded, preserveNewlines);
  decoded = repairUtf8Mojibake(decoded);
  return decoded.trim();
}

function decodeStructuredName(rawValue: string, header: ParsedPropertyHeader): string {
  const segments = splitUnescapedSemicolons(rawValue);
  const looksLikeQp =
    header.isQuotedPrintable || /(?:=[0-9A-Fa-f]{2}){2,}/.test(rawValue);

  const decodedSegments = segments.map((seg) => {
    let s = seg;
    if (header.isBase64) {
      s = decodeBase64Text(s, header.charset);
    } else if (looksLikeQp) {
      s = decodeQuotedPrintableSegment(s, header.charset);
    }
    s = unescapeVcardText(s, false);
    s = repairUtf8Mojibake(s);
    return s.trim();
  });

  // Standard vCard N format: Family;Given;Middle;Prefix;Suffix
  const [family = '', given = '', middle = '', prefix = '', suffix = ''] = decodedSegments;
  const ordered = [prefix, given, middle, family, suffix].filter(Boolean);
  if (ordered.length > 0) {
    return ordered.join(' ').trim();
  }
  return decodedSegments.filter(Boolean).join(' ').trim();
}

/**
 * Unfolds multi-line vCard continuations and parses standard vCard 2.1/3.0/4.0 files.
 * Preserves Arabic and international text across UTF-8, UTF-16, Windows-1256, Quoted-Printable, Base64, and mojibake.
 */
export function parseVcf(rawText: string): ContactRecord[] {
  if (!rawText || typeof rawText !== 'string') return [];
  const logicalLines = unfoldVcfLines(rawText);
  const unfoldedText = logicalLines.join('\n');
  if (!/BEGIN:VCARD/i.test(unfoldedText) || !/END:VCARD/i.test(unfoldedText)) {
    return [];
  }

  const parsed: ContactRecord[] = [];
  let insideCard = false;
  let fnName = '';
  let nName = '';
  let phones: string[] = [];
  let email = '';
  let company = '';
  let notes = '';
  let category = 'مستوردة (VCF)';
  let photoUrl = '';
  let favorite = false;

  const resetCard = () => {
    fnName = '';
    nName = '';
    phones = [];
    email = '';
    company = '';
    notes = '';
    category = 'مستوردة (VCF)';
    photoUrl = '';
    favorite = false;
  };

  for (const line of logicalLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (/^BEGIN:VCARD$/i.test(trimmed)) {
      insideCard = true;
      resetCard();
      continue;
    }

    if (/^END:VCARD$/i.test(trimmed)) {
      if (insideCard) {
        const finalName = (fnName || nName).trim();
        if (finalName || phones.length > 0) {
          const idx = parsed.length;
          parsed.push({
            id: `vcf_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
            name: finalName || 'جهة اتصال بدون اسم',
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
      insideCard = false;
      continue;
    }

    if (!insideCard) continue;

    const colonIdx = findPropertyColonIndex(line);
    if (colonIdx === -1) continue;

    const header = parsePropertyHeader(line.slice(0, colonIdx));
    const valPart = line.slice(colonIdx + 1).trim();
    if (!valPart) continue;

    if (header.name === 'FN') {
      const decodedFn = decodeTextValue(valPart, header, false);
      if (decodedFn) fnName = decodedFn;
    } else if (header.name === 'N') {
      const decodedN = decodeStructuredName(valPart, header);
      if (decodedN) nName = decodedN;
    } else if (header.name === 'TEL') {
      let cleanedPhone = header.isQuotedPrintable
        ? decodeQuotedPrintableSegment(valPart, header.charset)
        : valPart;
      cleanedPhone = cleanedPhone.replace(/^tel:/i, '').trim();
      if (cleanedPhone && !phones.includes(cleanedPhone)) {
        phones.push(cleanedPhone);
      }
    } else if (!email && header.name === 'EMAIL') {
      email = decodeTextValue(valPart, header, false);
    } else if (!company && header.name === 'ORG') {
      const parts = splitUnescapedSemicolons(valPart)
        .map((p) => decodeTextValue(p, header, false))
        .filter(Boolean);
      company = parts.join(' - ').trim();
    } else if (header.name === 'NOTE') {
      notes = decodeTextValue(valPart, header, true);
    } else if (header.name === 'CATEGORIES') {
      const decodedCat = decodeTextValue(valPart, header, false);
      category = decodedCat.split(',')[0]?.trim() || category;
    } else if (header.name === 'PHOTO') {
      if (
        valPart.startsWith('data:image/') ||
        valPart.startsWith('http://') ||
        valPart.startsWith('https://')
      ) {
        photoUrl = valPart;
      } else if (header.isBase64) {
        const mime = header.rawUpper.includes('PNG') ? 'image/png' : 'image/jpeg';
        photoUrl = `data:${mime};base64,${valPart.replace(/\s+/g, '')}`;
      }
    } else if (header.name === 'X-PHANTOM-FAVORITE') {
      favorite = valPart.toLowerCase() === 'true' || valPart === '1';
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
