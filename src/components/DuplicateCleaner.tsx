import React, { useMemo } from 'react';
import {
  CheckCircle2,
  GitMerge,
  RotateCcw,
  Sparkles,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  ContactRecord,
  DuplicateGroup,
  MergeUndoSnapshot,
} from '../types/contacts';
import { analyzeDuplicates } from '../modules/duplicates/duplicateService';

interface DuplicateCleanerProps {
  contacts: ContactRecord[];
  lastUndoSnapshot: MergeUndoSnapshot | null;
  onMergeGroup: (group: DuplicateGroup) => void;
  onMergeAllSafe: (groups: DuplicateGroup[]) => void;
  onUndoLastMerge: () => void;
  onRemoveBrokenEntry: (contactId: string) => void;
  onNormalizeAllPhones: () => void;
}

export const DuplicateCleaner: React.FC<DuplicateCleanerProps> = ({
  contacts,
  lastUndoSnapshot,
  onMergeGroup,
  onMergeAllSafe,
  onUndoLastMerge,
  onRemoveBrokenEntry,
  onNormalizeAllPhones,
}) => {
  const groups = useMemo(() => analyzeDuplicates(contacts), [contacts]);

  const mergeableGroups = useMemo(
    () => groups.filter((g) => g.proposedMerge !== null),
    [groups]
  );

  const incompleteEntries = useMemo(
    () => groups.filter((g) => g.reason === 'INCOMPLETE_ENTRY'),
    [groups]
  );

  return (
    <div className="space-y-6">
      {/* Header Summary Card matching visual reference */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {groups.length > 0
                  ? `تم العثور على ${groups.length} حالات تتطلب المراجعة`
                  : 'تم فحص الدليل بالكامل — لا توجد تكرارات'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                تتم المعاينة قبل أي دمج والاحتفاظ بكافة الأرقام والتحديثات دون حذف تلقائي.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {lastUndoSnapshot && (
              <button
                type="button"
                onClick={onUndoLastMerge}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-950/80 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800 text-xs font-semibold rounded-2xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>تراجع عن آخر دمج</span>
              </button>
            )}

            <button
              type="button"
              onClick={onNormalizeAllPhones}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-medium rounded-2xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Wrench className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>توحيد تنسيق الأرقام</span>
            </button>

            {mergeableGroups.length > 0 && (
              <button
                type="button"
                onClick={() => onMergeAllSafe(mergeableGroups)}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 bg-[#0070F3] hover:bg-[#005DD1] text-white text-xs font-bold rounded-2xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <GitMerge className="w-4 h-4" />
                <span>دمج كافة المكررات ({mergeableGroups.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Details breakdown box matching reference */}
        <div className="bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-700 dark:text-slate-200 tabular-nums">
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>مجموعات مكررة قابلة للدمج: <strong>{mergeableGroups.length}</strong></span>
          </div>
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>بطاقات فارغة/ناقصة: <strong>{incompleteEntries.length}</strong></span>
          </div>
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>الاحتفاظ بكافة الأرقام: <strong>{contacts.length} جهة</strong></span>
          </div>
        </div>
      </div>

      {/* Undo Banner when available */}
      {lastUndoSnapshot && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300">
            آخر عملية دمج محفوظة للتراجع: <strong className="text-slate-900 dark:text-slate-100">{lastUndoSnapshot.label}</strong>
          </span>
          <button
            type="button"
            onClick={onUndoLastMerge}
            className="text-[#0B2C78] dark:text-blue-300 font-semibold hover:underline self-start sm:self-auto cursor-pointer"
          >
            استعادة البطاقات كما كانت قبل الدمج
          </button>
        </div>
      )}

      {/* Clean State */}
      {groups.length === 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-12 px-6 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">دليل الأسماء نظيف تماماً</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            لا توجد أسماء مكررة أو أرقام متضاربة أو جهات اتصال ناقصة حالياً.
          </p>
        </div>
      )}

      {/* Duplicate Groups List */}
      <div className="space-y-4">
        {groups.map((group) => (
          <div
            key={group.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {group.reasonLabel}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
                  <span>عدد البطاقات: {group.contacts.length}</span>
                  {group.similarityScore > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        نسبة التطابق: {Math.round(group.similarityScore * 100)}%
                      </span>
                    </>
                  )}
                </div>
              </div>

              {group.proposedMerge ? (
                <button
                  type="button"
                  onClick={() => onMergeGroup(group)}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 bg-[#0B2C78] hover:bg-[#09235E] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>
                    {group.reason === 'INTERNAL_PHONE_DUPLICATE'
                      ? 'تنظيف الأرقام المكررة بالبطاقة'
                      : 'موافقة ودمج في بطاقة واحدة'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onRemoveBrokenEntry(group.contacts[0].id)}
                  className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/80 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold rounded-xl transition-colors cursor-pointer shrink-0 self-start sm:self-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف بموافقتي إلى سلة الحماية</span>
                </button>
              )}
            </div>

            {/* Source Records vs Proposed Merge Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  البطاقات المكتشفة حالياً
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/70 dark:bg-slate-800/60">
                  {group.contacts.map((c) => (
                    <div key={c.id} className="p-3 text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center justify-between">
                        <span>{c.name}</span>
                        <span className="text-slate-400 dark:text-slate-500 font-normal">
                          {c.source === 'vault'
                            ? 'خزنة'
                            : c.source === 'vcf'
                            ? 'ملف VCF'
                            : 'النظام'}
                        </span>
                      </div>
                      {c.phones.length > 0 ? (
                        <div className="space-y-1 pt-0.5">
                          {c.phones.map((phone, idx) => (
                            <div
                              key={`${c.id}_p_${idx}`}
                              className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 rounded-lg px-2.5 py-1"
                            >
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                رقم {idx + 1}
                              </span>
                              <span
                                className="font-mono text-slate-800 dark:text-slate-100 tabular-nums"
                                dir="ltr"
                              >
                                {phone}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-slate-400 dark:text-slate-500">بدون رقم هاتف</div>
                      )}
                      {(c.company || c.email || c.notes) && (
                        <div className="text-slate-500 dark:text-slate-400">
                          {[c.company, c.email, c.notes].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {group.proposedMerge && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>معاينة النتيجة بعد الدمج الآمن</span>
                  </div>
                  <div className="p-3.5 border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/35 rounded-xl text-xs space-y-1.5">
                    <div className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                      {group.proposedMerge.name}
                    </div>
                    {group.proposedMerge.phones.length > 0 ? (
                      <div className="space-y-1 pt-0.5">
                        {group.proposedMerge.phones.map((phone, idx) => (
                          <div
                            key={`merged_p_${idx}`}
                            className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-lg px-2.5 py-1"
                          >
                            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                              رقم {idx + 1}
                            </span>
                            <span
                              className="font-mono text-emerald-950 dark:text-emerald-200 font-semibold tabular-nums"
                              dir="ltr"
                            >
                              {phone}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-400 dark:text-slate-500">بدون رقم هاتف</div>
                    )}
                    <div className="text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                      <span>{group.proposedMerge.category}</span>
                      {group.proposedMerge.company && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{group.proposedMerge.company}</span>
                        </>
                      )}
                      {group.proposedMerge.email && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{group.proposedMerge.email}</span>
                        </>
                      )}
                    </div>
                    {group.proposedMerge.notes && (
                      <div className="text-slate-500 dark:text-slate-400">{group.proposedMerge.notes}</div>
                    )}
                    <div className="text-emerald-800 dark:text-emerald-300 font-medium pt-1">
                      يُحفظ جميع الأرقام والبريد والملاحظات داخل الخزنة مع إمكانية التراجع.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
