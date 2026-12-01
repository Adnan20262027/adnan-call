/**
 * Arabic text and international/local phone number normalization utilities.
 */

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

export function toAsciiDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

/**
 * Normalizes Arabic and Latin text for reliable deduplication & search:
 * - Converts Arabic-Indic digits to ASCII
 * - Strips Arabic diacritics (tashkeel) and tatweel
 * - Normalizes Alef (أ إ آ -> ا), Teh Marbuta (ة -> ه), Alef Maksura (ى -> ي)
 * - Collapses extra spaces and lowercases Latin letters
 */
export function normalizeText(raw: string): string {
  if (!raw) return '';
  let s = toAsciiDigits(raw).trim().toLowerCase();
  // Remove diacritics and tatweel
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
  // Normalize Arabic variants
  s = s.replace(/[أإآٱ]/g, 'ا');
  s = s.replace(/ة/g, 'ه');
  s = s.replace(/ى/g, 'ي');
  s = s.replace(/ؤ/g, 'و');
  s = s.replace(/ئ/g, 'ي');
  // Normalize punctuation & multiple spaces
  s = s.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * Extracts raw digits and builds canonical keys for matching phone numbers
 * regardless of formatting (+966 50 123 4567 == 00966501234567 == 0501234567).
 */
export function normalizePhoneDigits(raw: string): string {
  const ascii = toAsciiDigits(raw).trim();
  if (!ascii) return '';
  const hasPlus = ascii.startsWith('+');
  let digits = ascii.replace(/\D/g, '');
  if (!digits) return '';

  // Convert 00 international prefix to stripped digits
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (hasPlus) {
    // digits already lacks '+'
  }
  return digits;
}

/**
 * Returns a comparison key (last 9 digits when >= 9 digits) so local mobile
 * numbers like 0501234567 match +966501234567 reliably.
 */
export function getPhoneComparisonKey(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (!digits) return '';
  // Strip single leading 0 on local numbers like 05xxxxxxx -> 5xxxxxxx
  const noLeadingZero = digits.startsWith('0') && digits.length >= 9 ? digits.slice(1) : digits;
  if (noLeadingZero.length >= 9) {
    return noLeadingZero.slice(-9);
  }
  return noLeadingZero;
}

/**
 * Splits a raw phone string if it contains multiple separated phone numbers
 * (e.g., "/", ";", "|", ",", "،", "·", newlines, or two distinct numbers)
 * without breaking spaces inside a single formatted phone like "050 998 1122".
 */
export function splitPhoneTokens(raw: string): string[] {
  const ascii = toAsciiDigits(raw).trim();
  if (!ascii) return [];
  return ascii
    .split(/[,،;/|\n·]+|(?:\s+(?=\+))|(?:\s{2,}(?=0\d{7,}))/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function formatPhoneClean(raw: string): string {
  const ascii = toAsciiDigits(raw).trim();
  const startsPlus = ascii.startsWith('+') || ascii.startsWith('00');
  const digits = normalizePhoneDigits(ascii);
  if (!digits) return raw.trim();
  if (startsPlus) {
    return `+${digits}`;
  }
  return digits;
}

/**
 * Determines whether two raw phone numbers refer to the same underlying number
 * across local (050...), international (+96650... / 0096650...), spaced,
 * Arabic-Indic, and 7-to-10-digit formats without falsely colliding distinct country codes.
 */
export function areSamePhoneNumber(rawA: string, rawB: string): boolean {
  const asciiA = toAsciiDigits(rawA).trim();
  const asciiB = toAsciiDigits(rawB).trim();
  const normA = normalizePhoneDigits(asciiA);
  const normB = normalizePhoneDigits(asciiB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const localA = normA.replace(/^0+/, '');
  const localB = normB.replace(/^0+/, '');
  if (!localA || !localB) return false;
  if (localA === localB) return true;

  const intlA = asciiA.startsWith('+') || asciiA.startsWith('00');
  const intlB = asciiB.startsWith('+') || asciiB.startsWith('00');

  if (intlA && intlB) {
    // Both carry explicit country codes: only match if stripping a stray '0' after a 1-3 digit country code aligns them
    for (const ccLen of [1, 2, 3]) {
      if (
        normA.length > ccLen + 6 &&
        normB.length > ccLen + 6 &&
        normA.slice(0, ccLen) === normB.slice(0, ccLen)
      ) {
        const restA = normA.slice(ccLen).replace(/^0+/, '');
        const restB = normB.slice(ccLen).replace(/^0+/, '');
        if (restA === restB) return true;
      }
    }
    return false;
  }

  const longer = normA.length >= normB.length ? normA : normB;
  const shorterRaw = normA.length >= normB.length ? normB : normA;
  const shorterLocal = shorterRaw.replace(/^0+/, '');

  if (shorterLocal.length >= 7) {
    const diffWithZero = longer.length - shorterRaw.length;
    if (diffWithZero >= 1 && diffWithZero <= 4 && longer.endsWith(shorterRaw)) {
      return true;
    }
    const diffLocal = longer.length - shorterLocal.length;
    if (diffLocal >= 1 && diffLocal <= 4 && longer.endsWith(shorterLocal)) {
      return true;
    }
  }

  return false;
}

/**
 * Levenshtein distance between two normalized strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

/**
 * Jaro-Winkler similarity (0.0 to 1.0) suited for Arabic & Latin name comparison.
 */
export function jaroWinklerSimilarity(s1: string, s2: string): number {
  if (s1 === s2) return 1.0;
  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0 || len2 === 0) return 0.0;

  const matchDistance = Math.max(0, Math.floor(Math.max(len1, len2) / 2) - 1);
  const s1Matches = new Array<boolean>(len1).fill(false);
  const s2Matches = new Array<boolean>(len2).fill(false);

  let matches = 0;
  for (let i = 0; i < len1; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, len2);
    for (let j = start; j < end; j++) {
      if (s2Matches[j]) continue;
      if (s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0.0;

  let k = 0;
  let transpositions = 0;
  for (let i = 0; i < len1; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / len1 + matches / len2 + (matches - transpositions / 2) / matches) / 3.0;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, len1, len2); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}
