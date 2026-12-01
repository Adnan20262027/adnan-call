import { ContactRecord, DuplicateGroup } from '../types/contacts';
import {
  areSamePhoneNumber,
  formatPhoneClean,
  getPhoneComparisonKey,
  jaroWinklerSimilarity,
  normalizeText,
  splitPhoneTokens,
} from './arabicNormalize';

/**
 * Deduplicates an arbitrary list of phone strings into unique canonical entries,
 * preferring international (+...) formatting when two entries match the same number.
 */
export function deduplicatePhoneNumbers(rawPhones: string[]): string[] {
  const unique: string[] = [];
  for (const rawEntry of rawPhones) {
    for (const token of splitPhoneTokens(rawEntry)) {
      const cleaned = formatPhoneClean(token);
      if (!cleaned) continue;

      const existingIdx = unique.findIndex((existing) =>
        areSamePhoneNumber(existing, cleaned)
      );

      if (existingIdx === -1) {
        unique.push(cleaned);
      } else if (cleaned.startsWith('+') && !unique[existingIdx].startsWith('+')) {
        unique[existingIdx] = cleaned;
      }
    }
  }
  return unique;
}

/**
 * Builds a clean merged contact from a cluster without losing any phone number,
 * email, note, company, photo, favorite, or vault protection flag.
 */
export function buildProposedMerge(contacts: ContactRecord[]): ContactRecord {
  const sorted = [...contacts].sort((a, b) => {
    const scoreA =
      (a.inVault ? 10 : 0) +
      (a.favorite ? 4 : 0) +
      (a.photoUrl ? 3 : 0) +
      a.name.trim().length +
      a.phones.length * 2;
    const scoreB =
      (b.inVault ? 10 : 0) +
      (b.favorite ? 4 : 0) +
      (b.photoUrl ? 3 : 0) +
      b.name.trim().length +
      b.phones.length * 2;
    return scoreB - scoreA;
  });

  const primary = sorted[0];
  const uniquePhones = deduplicatePhoneNumbers(
    sorted.flatMap((c) => c.phones)
  );

  const uniqueNotes = Array.from(
    new Set(
      sorted
        .map((c) => c.notes?.trim() ?? '')
        .filter((n) => n.length > 0)
    )
  ).join(' | ');

  const bestEmail = sorted.find((c) => c.email && c.email.trim().length > 0)?.email?.trim();
  const bestCompany = sorted.find((c) => c.company && c.company.trim().length > 0)?.company?.trim();
  const bestPhoto = sorted.find((c) => c.photoUrl && c.photoUrl.trim().length > 0)?.photoUrl;

  const earliestCreatedAt = sorted.reduce<string>((earliest, curr) => {
    const candidate = curr.createdAt ?? curr.updatedAt;
    return new Date(candidate).getTime() < new Date(earliest).getTime()
      ? candidate
      : earliest;
  }, sorted[0].createdAt ?? sorted[0].updatedAt);

  return {
    id: primary.id,
    name: primary.name.trim() || 'جهة اتصال بدون اسم',
    phones: uniquePhones,
    email: bestEmail,
    company: bestCompany,
    category: primary.category || 'عام',
    notes: uniqueNotes || undefined,
    favorite: sorted.some((c) => Boolean(c.favorite)),
    photoUrl: bestPhoto,
    inVault: sorted.some((c) => c.inVault),
    protectedFromDelete: sorted.some((c) => c.protectedFromDelete),
    createdAt: earliestCreatedAt,
    updatedAt: new Date().toISOString(),
    source: primary.source,
  };
}

/**
 * Checks whether a single contact card has duplicate phone numbers internally
 * (e.g. 0501234567 and +966501234567 on the same card).
 */
export function hasInternalDuplicatePhones(contact: ContactRecord): boolean {
  const expanded = contact.phones
    .flatMap((p) => splitPhoneTokens(p))
    .map((p) => formatPhoneClean(p))
    .filter(Boolean);
  if (expanded.length < 2) return false;

  for (let i = 0; i < expanded.length; i++) {
    for (let j = i + 1; j < expanded.length; j++) {
      if (areSamePhoneNumber(expanded[i], expanded[j])) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Scans contacts and produces categorized duplicate/cleanup groups:
 * 1. Phone matches across different cards (same number with diff names/formats)
 * 2. Exact normalized Arabic/Latin name matches
 * 3. Fuzzy similar name matches (Jaro-Winkler >= 0.87)
 * 4. Duplicate numbers inside a single contact card
 * 5. Empty / incomplete entries (no name or no valid phone)
 */
export function analyzeDuplicates(contacts: ContactRecord[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];
  const clusteredIds = new Set<string>();

  // 1. Phone number matches across different contact cards — O(N) tail-6 bucket index
  type PhoneBucket = {
    representative: string;
    contacts: ContactRecord[];
    contactIds: Set<string>;
  };
  const phoneClusters: PhoneBucket[] = [];
  const phoneBucketsByTail = new Map<string, PhoneBucket[]>();

  for (const c of contacts) {
    for (const rawPhone of c.phones) {
      for (const token of splitPhoneTokens(rawPhone)) {
        const cleaned = formatPhoneClean(token);
        const key = getPhoneComparisonKey(cleaned);
        if (!key || key.length < 6) continue;

        const tailKey = key.slice(-6);
        const candidates = phoneBucketsByTail.get(tailKey);
        let bucket = candidates?.find((b) =>
          areSamePhoneNumber(b.representative, cleaned)
        );
        if (!bucket) {
          bucket = {
            representative: cleaned,
            contacts: [],
            contactIds: new Set<string>(),
          };
          phoneClusters.push(bucket);
          if (candidates) {
            candidates.push(bucket);
          } else {
            phoneBucketsByTail.set(tailKey, [bucket]);
          }
        } else if (cleaned.startsWith('+') && !bucket.representative.startsWith('+')) {
          bucket.representative = cleaned;
        }

        if (!bucket.contactIds.has(c.id)) {
          bucket.contactIds.add(c.id);
          bucket.contacts.push(c);
        }
      }
    }
  }

  for (const bucket of phoneClusters) {
    const unclustered = bucket.contacts.filter((c) => !clusteredIds.has(c.id));
    if (unclustered.length >= 2) {
      unclustered.forEach((c) => clusteredIds.add(c.id));
      groups.push({
        id: `phone_${getPhoneComparisonKey(bucket.representative) || bucket.representative}`,
        reason: 'PHONE_MATCH',
        reasonLabel: 'الرقم نفسه محفوظ في أكثر من بطاقة',
        similarityScore: 1.0,
        contacts: unclustered,
        proposedMerge: buildProposedMerge(unclustered),
      });
    }
  }

  // Precompute normalized names once for exact & fuzzy phases
  const normalizedById = new Map<string, string>();
  for (const c of contacts) {
    normalizedById.set(c.id, normalizeText(c.name));
  }

  // 2. Exact normalized Arabic/Latin name matches
  const nameMap = new Map<string, ContactRecord[]>();
  for (const c of contacts) {
    if (clusteredIds.has(c.id)) continue;
    const normName = normalizedById.get(c.id) ?? '';
    if (!normName || normName.length < 2) continue;
    const arr = nameMap.get(normName);
    if (arr) {
      arr.push(c);
    } else {
      nameMap.set(normName, [c]);
    }
  }

  for (const [normName, list] of nameMap.entries()) {
    if (list.length >= 2) {
      list.forEach((c) => clusteredIds.add(c.id));
      groups.push({
        id: `name_${normName}`,
        reason: 'EXACT_NAME_MATCH',
        reasonLabel: 'الاسم مكرر (بعد تطبيع الهمزات والأحرف العربية)',
        similarityScore: 0.98,
        contacts: list,
        proposedMerge: buildProposedMerge(list),
      });
    }
  }

  // 3. Fuzzy similar name matches (Jaro-Winkler >= 0.87) with inverted stem index
  const getFuzzyTokens = (norm: string): string[] => {
    const out: string[] = [];
    for (const rawTok of norm.split(' ')) {
      if (!rawTok) continue;
      const tok =
        rawTok.startsWith('ال') && rawTok.length >= 4 ? rawTok.slice(2) : rawTok;
      if (tok.length >= 3) {
        out.push(tok.slice(0, 3));
        if (tok.length >= 5) {
          out.push(tok.slice(-3));
        }
      } else if (tok.length === 2) {
        out.push(tok);
      }
    }
    return out;
  };

  const remaining = contacts
    .filter((c) => !clusteredIds.has(c.id) && (normalizedById.get(c.id)?.length ?? 0) >= 3)
    .map((c) => {
      const norm = normalizedById.get(c.id) ?? '';
      let mask = 0;
      for (let i = 0; i < norm.length; i++) {
        mask |= 1 << (norm.charCodeAt(i) % 31);
      }
      return {
        contact: c,
        norm,
        mask,
        keys: Array.from(new Set(getFuzzyTokens(norm))),
      };
    });

  // Candidate posting lists keyed by 2-char stem slices + short names bucket
  const postings = new Map<string, number[]>();
  const shortIndices: number[] = [];
  for (let idx = 0; idx < remaining.length; idx++) {
    const item = remaining[idx];
    if (item.norm.length <= 6) {
      shortIndices.push(idx);
    }
    for (const k of item.keys) {
      const list = postings.get(k);
      if (list) list.push(idx);
      else postings.set(k, [idx]);
    }
  }

  const seenStamp = new Int32Array(remaining.length);
  const candidateIndices: number[] = [];

  for (let i = 0; i < remaining.length; i++) {
    const a = remaining[i];
    if (clusteredIds.has(a.contact.id)) continue;

    const stamp = i + 1;
    candidateIndices.length = 0;

    for (const k of a.keys) {
      const list = postings.get(k);
      if (!list) continue;
      for (let p = 0; p < list.length; p++) {
        const idx = list[p];
        if (idx > i && seenStamp[idx] !== stamp) {
          seenStamp[idx] = stamp;
          candidateIndices.push(idx);
        }
      }
    }
    if (a.norm.length <= 6) {
      for (let p = 0; p < shortIndices.length; p++) {
        const idx = shortIndices[p];
        if (idx > i && seenStamp[idx] !== stamp) {
          seenStamp[idx] = stamp;
          candidateIndices.push(idx);
        }
      }
    }

    const cluster: ContactRecord[] = [a.contact];
    let maxScore = 0;
    const lenA = a.norm.length;

    for (let p = 0; p < candidateIndices.length; p++) {
      const b = remaining[candidateIndices[p]];
      if (clusteredIds.has(b.contact.id)) continue;
      if ((a.mask & b.mask) === 0) continue;
      const lenB = b.norm.length;
      const maxLen = lenA > lenB ? lenA : lenB;
      if (Math.abs(lenA - lenB) > Math.max(4, Math.ceil(maxLen * 0.35))) continue;

      // For multi-word Arabic names, require compatible surname stems (exact or
      // <=1 edit on 5+ char stems) and, for 3-word names, require at least
      // matching first and middle tokens so unrelated individuals are never merged.
      const tokensA = a.norm.split(' ');
      const tokensB = b.norm.split(' ');
      if (tokensA.length >= 2 && tokensB.length >= 2) {
        const rawLastA = tokensA[tokensA.length - 1];
        const rawLastB = tokensB[tokensB.length - 1];
        const stemLastA =
          rawLastA.startsWith('ال') && rawLastA.length >= 4
            ? rawLastA.slice(2)
            : rawLastA;
        const stemLastB =
          rawLastB.startsWith('ال') && rawLastB.length >= 4
            ? rawLastB.slice(2)
            : rawLastB;
        const surnameCompatible =
          stemLastA === stemLastB ||
          (Math.max(stemLastA.length, stemLastB.length) >= 5 &&
            jaroWinklerSimilarity(stemLastA, stemLastB) >= 0.9);
        if (!surnameCompatible) {
          continue;
        }
        if (tokensA.length >= 3 && tokensB.length >= 3) {
          if (
            jaroWinklerSimilarity(tokensA[0], tokensB[0]) < 0.85 ||
            jaroWinklerSimilarity(tokensA[1], tokensB[1]) < 0.85
          ) {
            continue;
          }
        }
      }

      const score = jaroWinklerSimilarity(a.norm, b.norm);
      if (score >= 0.87) {
        cluster.push(b.contact);
        if (score > maxScore) maxScore = score;
      }
    }

    if (cluster.length >= 2) {
      cluster.forEach((c) => clusteredIds.add(c.id));
      groups.push({
        id: `fuzzy_${a.contact.id}`,
        reason: 'SIMILAR_NAME_MATCH',
        reasonLabel: 'أسماء متشابهة إملائياً',
        similarityScore: Number(maxScore.toFixed(2)),
        contacts: cluster,
        proposedMerge: buildProposedMerge(cluster),
      });
    }
  }

  // 4. Duplicate phone numbers within a single contact card
  for (const c of contacts) {
    if (clusteredIds.has(c.id)) continue;
    if (hasInternalDuplicatePhones(c)) {
      clusteredIds.add(c.id);
      groups.push({
        id: `internal_${c.id}`,
        reason: 'INTERNAL_PHONE_DUPLICATE',
        reasonLabel: 'أرقام مكررة داخل نفس البطاقة',
        similarityScore: 1.0,
        contacts: [c],
        proposedMerge: buildProposedMerge([c]),
      });
    }
  }

  // 5. Empty / incomplete entries (no name or no valid phone)
  for (const c of contacts) {
    const cleanName = c.name.trim();
    const validPhones = c.phones.filter((p) => getPhoneComparisonKey(p).length >= 4);
    if (!cleanName || validPhones.length === 0) {
      groups.push({
        id: `incomplete_${c.id}`,
        reason: 'INCOMPLETE_ENTRY',
        reasonLabel: !cleanName ? 'جهة اتصال فارغة بدون اسم' : 'جهة اتصال بدون رقم هاتف صالح',
        similarityScore: 0,
        contacts: [c],
        proposedMerge: null,
      });
    }
  }

  return groups;
}
