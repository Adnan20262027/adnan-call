import {
  ContactRecord,
  DuplicateGroup,
  MergeUndoSnapshot,
} from '../../types/contacts';
import {
  analyzeDuplicates,
  buildProposedMerge,
  deduplicatePhoneNumbers,
  hasInternalDuplicatePhones,
} from '../../utils/deduplicator';

export {
  analyzeDuplicates,
  buildProposedMerge,
  deduplicatePhoneNumbers,
  hasInternalDuplicatePhones,
};

/**
 * Ensures a single ContactRecord has strictly deduplicated phone numbers
 * (no duplicate local/international/formatted variants on the same card).
 */
export function deduplicateSingleContactPhones(
  contact: ContactRecord
): ContactRecord {
  const uniquePhones = deduplicatePhoneNumbers(contact.phones);
  const unchanged =
    uniquePhones.length === contact.phones.length &&
    uniquePhones.every((p, idx) => p === contact.phones[idx]);

  if (unchanged) return contact;
  return {
    ...contact,
    phones: uniquePhones,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Merges multiple contact records into one single record while deduplicating
 * all phone numbers across and within the merged records.
 */
export function mergeContactRecords(records: ContactRecord[]): ContactRecord {
  const merged = buildProposedMerge(records);
  return {
    ...merged,
    phones: deduplicatePhoneNumbers(merged.phones),
  };
}

function buildFinalMergedRecord(
  currentContacts: ContactRecord[],
  group: DuplicateGroup
): { mergedRecord: ContactRecord; targetIds: Set<string> } | null {
  if (!group.proposedMerge && group.contacts.length === 0) {
    return null;
  }

  const groupIds = new Set(group.contacts.map((c) => c.id));
  const liveMatches = currentContacts.filter((c) => groupIds.has(c.id));

  // Re-merge live records cleanly so phone numbers are always deduplicated within the single contact record.
  const baseRecords =
    liveMatches.length > 0 ? liveMatches : group.contacts;

  const mergedFromSources =
    baseRecords.length > 0 ? mergeContactRecords(baseRecords) : null;

  if (group.proposedMerge) {
    const combinedPhones = deduplicatePhoneNumbers([
      ...(mergedFromSources?.phones ?? []),
      ...group.proposedMerge.phones,
    ]);
    return {
      targetIds: groupIds,
      mergedRecord: {
        ...(mergedFromSources ?? group.proposedMerge),
        ...group.proposedMerge,
        phones: combinedPhones,
      },
    };
  }

  if (!mergedFromSources) return null;
  return {
    targetIds: groupIds,
    mergedRecord: mergedFromSources,
  };
}

export function applyMergeGroup(
  contacts: ContactRecord[],
  group: DuplicateGroup
): { nextContacts: ContactRecord[]; undoSnapshot: MergeUndoSnapshot } {
  const undoSnapshot: MergeUndoSnapshot = {
    id: `undo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    label: `دمج ${group.contacts.length} بطاقات (${group.proposedMerge?.name ?? group.reasonLabel})`,
    previousContacts: contacts.map((c) => ({ ...c, phones: [...c.phones] })),
  };

  if (!group.proposedMerge) {
    return { nextContacts: contacts, undoSnapshot };
  }

  const resolution = buildFinalMergedRecord(contacts, group);
  if (!resolution) {
    return { nextContacts: contacts, undoSnapshot };
  }

  const { mergedRecord, targetIds } = resolution;
  const nextContacts: ContactRecord[] = [];
  let inserted = false;

  for (const c of contacts) {
    if (targetIds.has(c.id)) {
      if (!inserted) {
        nextContacts.push(mergedRecord);
        inserted = true;
      }
    } else {
      nextContacts.push(c);
    }
  }
  if (!inserted) nextContacts.unshift(mergedRecord);

  return { nextContacts, undoSnapshot };
}

export function applyMergeAllSafe(
  contacts: ContactRecord[],
  groups: DuplicateGroup[]
): { nextContacts: ContactRecord[]; undoSnapshot: MergeUndoSnapshot; mergedCount: number } {
  const mergeable = groups.filter((g) => g.proposedMerge !== null);
  const undoSnapshot: MergeUndoSnapshot = {
    id: `undo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    label: `دمج شامل (${mergeable.length} مجموعات مكررة)`,
    previousContacts: contacts.map((c) => ({ ...c, phones: [...c.phones] })),
  };

  let current = [...contacts];
  // Track any ID replaced by an earlier group merge so overlapping groups merge safely into the surviving record
  const redirectIdMap = new Map<string, string>();
  let appliedCount = 0;

  for (const group of mergeable) {
    if (!group.proposedMerge) continue;

    const resolvedIds = new Set<string>();
    for (const c of group.contacts) {
      let id = c.id;
      while (redirectIdMap.has(id) && redirectIdMap.get(id) !== id) {
        id = redirectIdMap.get(id)!;
      }
      resolvedIds.add(id);
    }

    const liveCluster = current.filter((c) => resolvedIds.has(c.id));
    if (liveCluster.length === 0) continue;

    const mergedRecord = mergeContactRecords(liveCluster);
    const mergedWithCleanPhones: ContactRecord = {
      ...mergedRecord,
      phones: deduplicatePhoneNumbers([
        ...mergedRecord.phones,
        ...group.proposedMerge.phones,
      ]),
    };

    const next: ContactRecord[] = [];
    let inserted = false;
    for (const item of current) {
      if (resolvedIds.has(item.id)) {
        redirectIdMap.set(item.id, mergedWithCleanPhones.id);
        if (!inserted) {
          next.push(mergedWithCleanPhones);
          inserted = true;
        }
      } else {
        next.push(item);
      }
    }
    current = next;
    appliedCount++;
  }

  return { nextContacts: current, undoSnapshot, mergedCount: appliedCount };
}

export function restoreMergeUndo(snapshot: MergeUndoSnapshot): ContactRecord[] {
  return snapshot.previousContacts.map((c) => ({
    ...c,
    phones: [...c.phones],
  }));
}
