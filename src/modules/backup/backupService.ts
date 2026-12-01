import { ContactRecord, LocalBackupEntry } from '../../types/contacts';
import { encryptVaultPayload } from '../vault/vaultCrypto';

export interface SavePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{
      description?: string;
      accept: Record<string, string[]>;
    }>;
  }) => Promise<{
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

export const GOOGLE_DRIVE_DISABLED_NOTICE =
  'ربط Google Drive غير مكتمل حالياً لأن الخادم رفض إعداد صلاحيات السحابة على المشروع المحدد (gen-lang-client-0276754925). النسخ الاحتياطي المشفر للتخزين الداخلي ومشاركة البريد والنسخ التلقائي المحلي تعمل بالكامل.';

export async function createEncryptedLocalBackup(params: {
  contacts: ContactRecord[];
  passphrase: string;
  trigger: 'manual' | 'auto';
  label?: string;
}): Promise<LocalBackupEntry> {
  const { contacts, passphrase, trigger, label } = params;
  const encryptedPayload = await encryptVaultPayload(contacts, passphrase);
  const sizeBytes = new TextEncoder().encode(encryptedPayload).byteLength;

  return {
    id: `bkp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    label:
      label ??
      (trigger === 'auto'
        ? `نسخة محلية تلقائية (${contacts.length} جهة)`
        : `نسخة محلية يدوية (${contacts.length} جهة)`),
    trigger,
    contactCount: contacts.length,
    sizeBytes,
    encryptedPayload,
  };
}

export async function exportEncryptedBackupToDevice(
  entry: LocalBackupEntry
): Promise<{ method: 'picker' | 'download'; filename: string }> {
  const datePart = entry.createdAt.slice(0, 10);
  const filename = `AdnanCall_Backup_${datePart}.pbvault.json`;

  const w = window as SavePickerWindow;
  if (typeof w.showSaveFilePicker === 'function') {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName: filename,
        types: [
          {
            description: 'Adnan Call Encrypted Vault',
            accept: { 'application/json': ['.pbvault.json', '.json'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      await writable.write(entry.encryptedPayload);
      await writable.close();
      return { method: 'picker', filename };
    } catch (err) {
      // If user explicitly cancelled the save dialog, rethrow; otherwise fallback to download
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('تم إلغاء اختيار مجلد الحفظ.');
      }
    }
  }

  const blob = new Blob([entry.encryptedPayload], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return { method: 'download', filename };
}

export async function shareEncryptedBackupByEmail(params: {
  entry: LocalBackupEntry;
  recipientEmail?: string;
}): Promise<{ mode: 'web_share' | 'mailto_with_download'; filename: string }> {
  const { entry, recipientEmail } = params;
  const filename = `AdnanCall_Backup_${entry.createdAt.slice(0, 10)}.pbvault.json`;
  const file = new File([entry.encryptedPayload], filename, {
    type: 'application/json',
  });

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };

  if (
    typeof nav.share === 'function' &&
    typeof nav.canShare === 'function' &&
    nav.canShare({ files: [file] })
  ) {
    try {
      await nav.share({
        title: 'نسخة احتياطية مشفرة - Adnan Call',
        text: `ملف نسخة احتياطية مشفرة لـ ${entry.contactCount} جهة اتصال (AES-256-GCM).`,
        files: [file],
      });
      return { mode: 'web_share', filename };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('تم إلغاء مشاركة النسخة الاحتياطية.');
      }
    }
  }

  // Fallback: download the encrypted attachment cleanly, then open mail client
  const blob = new Blob([entry.encryptedPayload], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  const subject = encodeURIComponent(
    `نسخة احتياطية مشفرة - Adnan Call (${entry.contactCount} جهة اتصال)`
  );
  const body = encodeURIComponent(
    `مرفق ملف النسخة الاحتياطية المشفرة: ${filename}\nعدد جهات الاتصال: ${entry.contactCount}\nالحجم: ${(entry.sizeBytes / 1024).toFixed(1)} KB\nملاحظة: يرجى إرفاق الملف المحمّل "${filename}" قبل إرسال الرسالة، ولا تشارك كلمة مرور فك التشفير في نفس الرسالة.`
  );
  const mailtoTarget = recipientEmail?.trim() ? encodeURIComponent(recipientEmail.trim()) : '';
  window.location.href = `mailto:${mailtoTarget}?subject=${subject}&body=${body}`;

  return { mode: 'mailto_with_download', filename };
}

export function formatBytesArabic(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
