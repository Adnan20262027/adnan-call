export interface ContactRecord {
  id: string;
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
  createdAt?: string;
  updatedAt: string;
  source: 'system' | 'vault' | 'vcf';
}

export type CallLogDirection = 'incoming' | 'outgoing' | 'missed';

export interface CallLogEntry {
  id: string;
  phoneNumber: string;
  direction: CallLogDirection;
  timestamp: string;
  durationSeconds: number;
}

export interface DeletedContactEntry {
  contact: ContactRecord;
  deletedAt: string;
  detectedSource: string;
  reason: string;
  restored: boolean;
}

export type DuplicateReason =
  | 'PHONE_MATCH'
  | 'EXACT_NAME_MATCH'
  | 'SIMILAR_NAME_MATCH'
  | 'INTERNAL_PHONE_DUPLICATE'
  | 'INCOMPLETE_ENTRY';

export interface DuplicateGroup {
  id: string;
  reason: DuplicateReason;
  reasonLabel: string;
  similarityScore: number;
  contacts: ContactRecord[];
  proposedMerge: ContactRecord | null;
}

export interface MergeUndoSnapshot {
  id: string;
  timestamp: string;
  label: string;
  previousContacts: ContactRecord[];
}

export interface WatchdogEvent {
  id: string;
  timestamp: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  details: string;
  affectedCount: number;
}

export type AppTrustPolicy = 'trusted' | 'restricted' | 'unreviewed';

export interface AppPermissionAudit {
  packageId: string;
  appName: string;
  permissions: ('READ_CONTACTS' | 'WRITE_CONTACTS' | 'INTERNET' | 'BOOT_COMPLETED')[];
  riskLevel: 'high' | 'medium' | 'low';
  lastAccessed: string;
  revoked: boolean;
  trustStatus?: AppTrustPolicy;
  isSystemApp?: boolean;
  osContactsGranted?: boolean;
  note: string;
}

export interface SearchResultItem {
  contact: ContactRecord;
  score: number;
  matchedField: 'name' | 'phone' | 'email' | 'company' | 'notes';
  matchedFieldLabel: string;
  matchedValue: string;
}

export interface LocalBackupEntry {
  id: string;
  createdAt: string;
  label: string;
  trigger: 'manual' | 'auto';
  contactCount: number;
  sizeBytes: number;
  encryptedPayload: string;
}

export interface PinLockConfig {
  enabled: boolean;
  salt: string;
  hash: string;
  updatedAt: string;
}

export interface VaultDiffSummary {
  hasSnapshot: boolean;
  snapshotDate?: string;
  added: ContactRecord[];
  modified: ContactRecord[];
  removed: ContactRecord[];
}

export type ContactSaveMode = 'both' | 'phone_only' | 'vault_only';

export type SecureContactOrigin =
  | 'dual_save'
  | 'vault_only'
  | 'copied_from_phone'
  | 'vcf_import';

export interface SecureContactRecord {
  id: string;
  name: string;
  phones: string[];
  email?: string;
  company?: string;
  category: string;
  notes?: string;
  favorite?: boolean;
  photoUrl?: string;
  savedAt: string;
  updatedAt: string;
  origin: SecureContactOrigin;
}

export type SettingsSubScreen =
  | 'menu'
  | 'duplicates'
  | 'vault'
  | 'backup'
  | 'security';

export type AppNavigationTarget =
  | 'home'
  | 'secure'
  | 'contacts'
  | 'favorites'
  | 'call_log'
  | 'dialer'
  | 'settings';

export type BackupScheduleFrequency = 'every_24h' | 'weekly' | 'monthly' | 'custom';

export type AutoBackupChannelId = 'localStorageDevice' | 'googleDrive' | 'email';

export interface AutoBackupChannelConfig {
  enabled: boolean;
  frequency: BackupScheduleFrequency;
  customDays: number;
  customHours: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  recipientEmail?: string;
}

export interface AutoBackupScheduleState {
  localStorageDevice: AutoBackupChannelConfig;
  googleDrive: AutoBackupChannelConfig;
  email: AutoBackupChannelConfig;
}

