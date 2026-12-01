import {
  AutoBackupChannelConfig,
  AutoBackupChannelId,
  AutoBackupScheduleState,
  BackupScheduleFrequency,
} from '../../types/contacts';

const HOUR_MS = 60 * 60 * 1000;

export function createDefaultAutoBackupSchedule(): AutoBackupScheduleState {
  return {
    localStorageDevice: {
      enabled: false,
      frequency: 'every_24h',
      customDays: 1,
      customHours: 0,
      lastRunAt: null,
      nextRunAt: null,
    },
    googleDrive: {
      enabled: false,
      frequency: 'weekly',
      customDays: 7,
      customHours: 0,
      lastRunAt: null,
      nextRunAt: null,
    },
    email: {
      enabled: false,
      frequency: 'monthly',
      customDays: 30,
      customHours: 0,
      lastRunAt: null,
      nextRunAt: null,
      recipientEmail: '',
    },
  };
}

export function normalizeScheduleDuration(
  frequency: BackupScheduleFrequency,
  customDays: number,
  customHours: number
): { days: number; hours: number } {
  if (frequency === 'every_24h') return { days: 1, hours: 0 };
  if (frequency === 'weekly') return { days: 7, hours: 0 };
  if (frequency === 'monthly') return { days: 30, hours: 0 };

  const safeDays = Math.max(0, Math.min(365, Math.floor(Number.isFinite(customDays) ? customDays : 0)));
  const safeHours = Math.max(0, Math.min(23, Math.floor(Number.isFinite(customHours) ? customHours : 0)));
  if (safeDays === 0 && safeHours === 0) {
    return { days: 0, hours: 1 };
  }
  return { days: safeDays, hours: safeHours };
}

export function getScheduleIntervalMs(channel: AutoBackupChannelConfig): number {
  const { days, hours } = normalizeScheduleDuration(
    channel.frequency,
    channel.customDays,
    channel.customHours
  );
  return Math.max(1, days * 24 + hours) * HOUR_MS;
}

export function computeNextRunIso(
  fromIso: string,
  channel: AutoBackupChannelConfig
): string {
  const baseMs = Date.parse(fromIso);
  const startMs = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(startMs + getScheduleIntervalMs(channel)).toISOString();
}

export function isChannelBackupDue(
  channel: AutoBackupChannelConfig,
  nowMs: number = Date.now()
): boolean {
  if (!channel.enabled) return false;
  if (!channel.lastRunAt && !channel.nextRunAt) {
    return true;
  }
  if (channel.nextRunAt) {
    const nextMs = Date.parse(channel.nextRunAt);
    if (!Number.isNaN(nextMs)) {
      return nowMs >= nextMs;
    }
  }
  if (channel.lastRunAt) {
    const lastMs = Date.parse(channel.lastRunAt);
    if (!Number.isNaN(lastMs)) {
      return nowMs - lastMs >= getScheduleIntervalMs(channel);
    }
  }
  return true;
}

export function updateChannelSchedule(
  state: AutoBackupScheduleState,
  channelId: AutoBackupChannelId,
  patch: Partial<AutoBackupChannelConfig>,
  nowIso: string = new Date().toISOString()
): AutoBackupScheduleState {
  const current = state[channelId];
  const nextFrequency = patch.frequency ?? current.frequency;
  const nextDays = patch.customDays ?? current.customDays;
  const nextHours = patch.customHours ?? current.customHours;
  const normalized = normalizeScheduleDuration(nextFrequency, nextDays, nextHours);

  const merged: AutoBackupChannelConfig = {
    ...current,
    ...patch,
    frequency: nextFrequency,
    customDays: normalized.days,
    customHours: normalized.hours,
  };

  if (merged.enabled) {
    const anchor = merged.lastRunAt ?? nowIso;
    merged.nextRunAt = patch.nextRunAt !== undefined ? patch.nextRunAt : computeNextRunIso(anchor, merged);
  } else {
    merged.nextRunAt = null;
  }

  return {
    ...state,
    [channelId]: merged,
  };
}

export function markChannelRunCompleted(
  state: AutoBackupScheduleState,
  channelId: AutoBackupChannelId,
  completedAtIso: string = new Date().toISOString()
): AutoBackupScheduleState {
  const current = state[channelId];
  return {
    ...state,
    [channelId]: {
      ...current,
      lastRunAt: completedAtIso,
      nextRunAt: current.enabled ? computeNextRunIso(completedAtIso, current) : null,
    },
  };
}

export function formatIntervalLabelArabic(channel: AutoBackupChannelConfig): string {
  switch (channel.frequency) {
    case 'every_24h':
      return 'كل 24 ساعة';
    case 'weekly':
      return 'كل أسبوع (7 أيام)';
    case 'monthly':
      return 'كل شهر (30 يوماً)';
    case 'custom': {
      const { days, hours } = normalizeScheduleDuration(
        'custom',
        channel.customDays,
        channel.customHours
      );
      if (days > 0 && hours > 0) {
        return `كل ${days} يوم و ${hours} ساعة`;
      }
      if (days > 0) {
        return days === 1 ? 'كل يوم واحد' : `كل ${days} أيام`;
      }
      return hours === 1 ? 'كل ساعة واحدة' : `كل ${hours} ساعات`;
    }
  }
}

export function formatScheduleDateArabic(iso: string | null): string {
  if (!iso) return 'لم يبدأ بعد';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'لم يبدأ بعد';
  return d.toLocaleDateString('ar-SA', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function countEnabledAutoBackupChannels(
  state: AutoBackupScheduleState
): number {
  let count = 0;
  if (state.localStorageDevice.enabled) count++;
  if (state.googleDrive.enabled) count++;
  if (state.email.enabled) count++;
  return count;
}

export function isValidAutoBackupScheduleState(
  val: unknown
): val is AutoBackupScheduleState {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.localStorageDevice === 'object' &&
    obj.localStorageDevice !== null &&
    typeof obj.googleDrive === 'object' &&
    obj.googleDrive !== null &&
    typeof obj.email === 'object' &&
    obj.email !== null
  );
}
