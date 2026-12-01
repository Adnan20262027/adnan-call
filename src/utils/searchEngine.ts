import { ContactRecord, SearchResultItem } from '../types/contacts';
import {
  getPhoneComparisonKey,
  jaroWinklerSimilarity,
  levenshteinDistance,
  normalizePhoneDigits,
  normalizeText,
} from './arabicNormalize';

/**
 * High-precision multi-field search engine:
 * - Supports Arabic normalization (أحمد == احمد, ة == ه)
 * - Supports phone number partial matching across local/international formats
 * - Supports typo-tolerant fuzzy matching on names
 */
export function searchContacts(
  contacts: ContactRecord[],
  rawQuery: string
): SearchResultItem[] {
  const query = rawQuery.trim();
  if (!query) {
    return contacts.map((contact) => ({
      contact,
      score: 100,
      matchedField: 'name',
      matchedFieldLabel: 'الاسم',
      matchedValue: contact.name,
    }));
  }

  const normQuery = normalizeText(query);
  const queryDigits = normalizePhoneDigits(query);
  const queryPhoneKey = getPhoneComparisonKey(query);
  const isMostlyNumeric = /^[\d\s+\-()٠-٩]+$/.test(query);

  const results: SearchResultItem[] = [];

  for (const contact of contacts) {
    let bestScore = 0;
    let matchedField: SearchResultItem['matchedField'] = 'name';
    let matchedFieldLabel = 'الاسم';
    let matchedValue = contact.name;

    // 1. Check phone numbers
    for (const phone of contact.phones) {
      const phoneDigits = normalizePhoneDigits(phone);
      const phoneKey = getPhoneComparisonKey(phone);

      if (queryDigits.length >= 3) {
        if (phoneDigits === queryDigits || (queryPhoneKey && phoneKey === queryPhoneKey)) {
          bestScore = Math.max(bestScore, 100);
          matchedField = 'phone';
          matchedFieldLabel = 'تطابق رقم كامل';
          matchedValue = phone;
        } else if (phoneDigits.includes(queryDigits) || phoneKey.includes(queryDigits)) {
          const score = phoneDigits.startsWith(queryDigits) ? 94 : 88;
          if (score > bestScore) {
            bestScore = score;
            matchedField = 'phone';
            matchedFieldLabel = 'رقم الهاتف';
            matchedValue = phone;
          }
        }
      }
    }

    // 2. Check normalized name (exact, prefix, substring, token, fuzzy)
    if (!isMostlyNumeric && normQuery.length > 0) {
      const normName = normalizeText(contact.name);
      if (normName === normQuery) {
        bestScore = 100;
        matchedField = 'name';
        matchedFieldLabel = 'تطابق اسم تام';
        matchedValue = contact.name;
      } else if (normName.startsWith(normQuery)) {
        if (96 > bestScore) {
          bestScore = 96;
          matchedField = 'name';
          matchedFieldLabel = 'بداية الاسم';
          matchedValue = contact.name;
        }
      } else if (normName.includes(normQuery)) {
        if (90 > bestScore) {
          bestScore = 90;
          matchedField = 'name';
          matchedFieldLabel = 'الاسم';
          matchedValue = contact.name;
        }
      } else {
        // Token-by-token & fuzzy match (typo tolerance)
        const tokens = normName.split(' ');
        const qTokens = normQuery.split(' ');
        let tokenBest = 0;

        for (const qt of qTokens) {
          if (qt.length < 2) continue;
          for (const t of tokens) {
            if (t.startsWith(qt)) {
              tokenBest = Math.max(tokenBest, 86);
            } else {
              const sim = jaroWinklerSimilarity(qt, t);
              const dist = levenshteinDistance(qt, t);
              if (sim >= 0.84 || (qt.length >= 4 && dist <= 1)) {
                tokenBest = Math.max(tokenBest, Math.round(sim * 82));
              }
            }
          }
        }

        const fullSim = jaroWinklerSimilarity(normQuery, normName);
        if (fullSim >= 0.8) {
          tokenBest = Math.max(tokenBest, Math.round(fullSim * 85));
        }

        if (tokenBest > bestScore) {
          bestScore = tokenBest;
          matchedField = 'name';
          matchedFieldLabel = 'تشابه إملائي في الاسم';
          matchedValue = contact.name;
        }
      }
    }

    // 3. Check company, email, notes
    if (!isMostlyNumeric && normQuery.length >= 2) {
      if (contact.company && normalizeText(contact.company).includes(normQuery)) {
        if (78 > bestScore) {
          bestScore = 78;
          matchedField = 'company';
          matchedFieldLabel = 'الشركة / الجهة';
          matchedValue = contact.company;
        }
      }
      if (contact.email && contact.email.toLowerCase().includes(query.toLowerCase())) {
        if (76 > bestScore) {
          bestScore = 76;
          matchedField = 'email';
          matchedFieldLabel = 'البريد الإلكتروني';
          matchedValue = contact.email;
        }
      }
      if (contact.notes && normalizeText(contact.notes).includes(normQuery)) {
        if (70 > bestScore) {
          bestScore = 70;
          matchedField = 'notes';
          matchedFieldLabel = 'الملاحظات';
          matchedValue = contact.notes;
        }
      }
    }

    if (bestScore >= 62) {
      results.push({
        contact,
        score: bestScore,
        matchedField,
        matchedFieldLabel,
        matchedValue,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score || a.contact.name.localeCompare(b.contact.name, 'ar'));
}
