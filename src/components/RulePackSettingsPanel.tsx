import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Eye,
  FileUp,
  History,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  DraftRulePackDocument,
  Language,
  OperatorRole,
  RulePackManagerState,
} from '../types/tradeflow';
import {
  importRulePackFromJson,
  importRulePackFromPdfFile,
  importRulePackFromPdfText,
} from '../utils/rulePackManager';
import {
  localizeAuthorityAr,
  localizeConfidenceAr,
  localizeCountryOrBlocAr,
  localizeDateRangeAr,
  localizeDraftFlagAr,
  localizeDraftLogNoteAr,
  localizeDraftStatusAr,
  localizeIndicativeLabelAr,
  localizeRoleAr,
  localizeSourceTypeAr,
  localizeVerificationStatusAr,
} from '../utils/arabicLawLocalization';

interface RulePackSettingsPanelProps {
  lang: Language;
  role: OperatorRole;
  rulePackState: RulePackManagerState;
  onStageDraftPack: (draft: DraftRulePackDocument, sourceLabel: string) => void;
  onInspectHitlFlags: () => void;
  onApproveAndActivate: () => void;
  onRollbackToPrevious: () => void;
}

export function RulePackSettingsPanel({
  lang,
  role,
  rulePackState,
  onStageDraftPack,
  onInspectHitlFlags,
  onApproveAndActivate,
  onRollbackToPrevious,
}: RulePackSettingsPanelProps) {
  const isAr = lang === 'ar';
  const { activePack, draftPack, rollbackHistory, lastFlagsInspectedAt } = rulePackState;

  const [flagsOpen, setFlagsOpen] = useState<boolean>(false);
  const [pasteOpen, setPasteOpen] = useState<boolean>(false);
  const [pastedDraftText, setPastedDraftText] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const totalHitlFlags =
    draftPack?.draft_rule_pack.reduce(
      (sum, rule) => sum + (rule.hitl_review_flags?.length ?? 0),
      0
    ) ?? 0;

  const isDraftAlreadyActive = Boolean(
    draftPack &&
      activePack.packId === draftPack.id &&
      activePack.version === draftPack.version
  );

  const hasInspectedCurrentDraft = Boolean(lastFlagsInspectedAt);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.pdf') || file.type === 'application/pdf') {
        const draft = await importRulePackFromPdfFile(file);
        onStageDraftPack(draft, file.name);
        setFlagsOpen(true);
        setStatusMessage({
          tone: 'warning',
          text: isAr
            ? `تم استيراد مسودة PDF محلية "${file.name}" كحزمة غير مفعّلة بانتظار المراجعة البشرية. راجع تحذيرات المراجعة قبل التفعيل.`
            : `Staged local PDF draft "${file.name}" as DRAFT_INACTIVE_PENDING_HITL_REVIEW. Inspect HITL flags before activating.`,
        });
      } else {
        const text = await file.text();
        let draft: DraftRulePackDocument;
        try {
          draft = importRulePackFromJson(text, file.name, 'Imported JSON Draft');
        } catch {
          draft = importRulePackFromPdfText(text, file.name);
        }
        onStageDraftPack(draft, file.name);
        setFlagsOpen(true);
        setStatusMessage({
          tone: 'success',
          text: isAr
            ? `تم استيراد "${file.name}" كحزمة مسودة غير مفعّلة (${draft.draft_rule_pack.length} قاعدة). لن يتم تطبيقها إلا بعد الاعتماد البشري.`
            : `Imported "${file.name}" as inactive draft pack (${draft.draft_rule_pack.length} rule(s), status: DRAFT_INACTIVE_PENDING_HITL_REVIEW).`,
        });
      }
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isAr
            ? 'تعذر تحليل ملف حزمة القواعد.'
            : 'Failed to parse rule pack file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleStagePastedDraft = () => {
    if (!pastedDraftText.trim()) return;
    setStatusMessage(null);
    try {
      const draft = importRulePackFromJson(
        pastedDraftText,
        'pasted-draft-pack.json',
        'Imported JSON Draft'
      );
      onStageDraftPack(draft, 'pasted-draft-pack.json');
      setPasteOpen(false);
      setPastedDraftText('');
      setFlagsOpen(true);
      setStatusMessage({
        tone: 'success',
        text: isAr
          ? `تم حفظ النص الملصوق كحزمة مسودة غير مفعّلة (${draft.draft_rule_pack.length} قاعدة).`
          : `Staged pasted JSON as DRAFT_INACTIVE_PENDING_HITL_REVIEW (${draft.draft_rule_pack.length} rule(s)).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text:
          err instanceof Error
            ? err.message
            : isAr
            ? 'صيغة JSON غير صالحة.'
            : 'Invalid JSON draft rule pack format.',
      });
    }
  };

  const handleInspectClick = () => {
    setFlagsOpen((prev) => !prev);
    onInspectHitlFlags();
  };

  const handleApproveClick = () => {
    if (!draftPack) return;
    if (!hasInspectedCurrentDraft) {
      setFlagsOpen(true);
      onInspectHitlFlags();
      setStatusMessage({
        tone: 'warning',
        text: isAr
          ? 'تم فتح تحذيرات HITL للمراجعة البشرية أولاً. راجع التحذيرات أدناه ثم اضغط "Approve & Activate Pack" للتأكيد.'
          : 'HITL flags opened for mandatory human review. Inspect the flagged items below, then click "Approve & Activate Pack" to confirm activation.',
      });
      return;
    }
    onApproveAndActivate();
    setStatusMessage({
      tone: 'success',
      text: isAr
        ? `تم اعتماد وتفعيل حزمة القواعد ${draftPack.version} وإعادة تقييم الشحنات وتسجيل الحدث في سجل التدقيق.`
        : `Approved & activated Rule Pack ${draftPack.version}. All shipments re-evaluated and logged to the immutable audit trail.`,
    });
  };

  const handleRollbackClick = () => {
    if (rollbackHistory.length === 0) return;
    const prevVersion = rollbackHistory[0].meta.version;
    onRollbackToPrevious();
    setStatusMessage({
      tone: 'warning',
      text: isAr
        ? `تم التراجع الفوري إلى حزمة القواعد السابقة ${prevVersion} وإعادة تقييم جميع الشحنات.`
        : `Rolled back immediately to previous Rule Pack ${prevVersion} and re-evaluated all shipments.`,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Page Header & Isolation Guarantee */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span>{isAr ? 'إدارة حزم القواعد المعزولة' : 'Isolated Rules Manager'}</span>
              <span aria-hidden="true">·</span>
              <span>
                {isAr ? 'الدور النشط:' : 'Active Role:'}{' '}
                <strong className="text-slate-900">{isAr ? localizeRoleAr(role) : role}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'فحص أوفلاين آمن' : 'Offline-First Execution'}</span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              {isAr
                ? 'إعدادات حزم القواعد الجمركية والاعتماد البشري (Rule Pack Settings)'
                : 'Customs Rule Pack Settings & Human-in-the-Loop Activation'}
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-600">
              {isAr
                ? 'يتم تخزين الحزم المستوردة كمسودة غير مفعّلة بانتظار المراجعة البشرية. يعمل محرك الامتثال أوفلاين على الحزمة النشطة فقط، ولا تتأثر مسارات OCR أو مطابقة المستندات أو بوابة الاعتماد أو تقارير الأقسام الخمسة.'
                : 'Imported packs remain inactive (DRAFT_INACTIVE_PENDING_HITL_REVIEW) until explicitly approved. Offline compliance runs strictly against the active local pack without altering OCR, cross-shipment checks, HITL clearance gates, or 5-section DOCX/PDF exports.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label
              data-testid="import-rule-pack-label"
              className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isAr
                  ? 'استيراد حزمة (JSON / مسودة PDF محلية)'
                  : 'Import Rule Pack (JSON / Local PDF Draft)'}
              </span>
              <input
                type="file"
                data-testid="import-rule-pack-file-input"
                accept=".json,.pdf,.txt,application/json,application/pdf,text/plain"
                onChange={handleFileImport}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>

            <button
              type="button"
              onClick={() => setPasteOpen((p) => !p)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'لصق JSON مسودة' : 'Paste JSON Draft'}</span>
            </button>
          </div>
        </div>

        {pasteOpen && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <label
              htmlFor="paste-rule-pack-json"
              className="block text-xs font-semibold text-slate-800"
            >
              {isAr
                ? 'الصق محتوى ملف JSON لحزمة القواعد المسودة (سيُحفظ غير مفعّل حتى المراجعة البشرية):'
                : 'Paste Draft Rule Pack JSON (staged strictly as DRAFT_INACTIVE_PENDING_HITL_REVIEW):'}
            </label>
            <textarea
              id="paste-rule-pack-json"
              rows={5}
              value={pastedDraftText}
              onChange={(e) => setPastedDraftText(e.target.value)}
              placeholder='{"version": "v2026.12-custom", "draft_rule_pack": [...]}'
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleStagePastedDraft}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {isAr ? 'حفظ كمسودة غير مفعّلة' : 'Stage as Inactive Draft'}
              </button>
            </div>
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-4 flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              statusMessage.tone === 'success'
                ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
                : statusMessage.tone === 'warning'
                ? 'border-amber-400 bg-amber-50 text-amber-950'
                : 'border-red-400 bg-red-50 text-red-950'
            }`}
          >
            {statusMessage.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}
      </section>

      {/* Two-Column Active Pack vs. Staged Inactive Draft Pack */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Active Local Rule Pack */}
        <section
          data-testid="active-rule-pack-card"
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <div>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'الحزمة النشطة حالياً (أوفلاين)' : 'Active Local Rule Pack'}</span>
                </div>
                <h3
                  data-testid="active-rule-pack-version"
                  className="mt-1 font-mono-tabular text-lg font-bold text-slate-900"
                >
                  {activePack.version}
                </h3>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-slate-600">
                {activePack.ruleCount} {isAr ? 'قواعد' : 'Rules'}
              </span>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-4 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">
                  {isAr ? 'تاريخ السريان:' : 'Effective Dates:'}
                </dt>
                <dd
                  data-testid="active-rule-pack-effective"
                  className="font-mono-tabular font-semibold text-slate-900"
                >
                  {isAr
                    ? localizeDateRangeAr(activePack.effectiveDateRange)
                    : activePack.effectiveDateRange}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">{isAr ? 'نوع المصدر:' : 'Source Type:'}</dt>
                <dd
                  data-testid="active-rule-pack-source"
                  className="font-semibold text-slate-900"
                >
                  {isAr ? localizeSourceTypeAr(activePack.sourceType) : activePack.sourceType}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">{isAr ? 'مفعّلة بواسطة:' : 'Activated By:'}</dt>
                <dd className="text-slate-800">
                  {isAr ? localizeRoleAr(activePack.activatedByRole) : activePack.activatedByRole}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500">{isAr ? 'البصمة المرجعية:' : 'Digest:'}</dt>
                <dd className="font-mono-tabular text-slate-700">
                  {activePack.checksumOrDigest}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 border-t border-slate-200 pt-4">
            <button
              type="button"
              data-testid="rollback-rule-pack-btn"
              disabled={rollbackHistory.length === 0}
              onClick={handleRollbackClick}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {rollbackHistory.length > 0
                  ? isAr
                    ? `التراجع إلى الحزمة السابقة (${rollbackHistory[0].meta.version})`
                    : `Rollback to Previous Pack (${rollbackHistory[0].meta.version})`
                  : isAr
                  ? 'Rollback to Previous Pack (لا توجد نسخة سابقة)'
                  : 'Rollback to Previous Pack'}
              </span>
            </button>
          </div>
        </section>

        {/* Staged Draft Pack Card */}
        <section
          data-testid="draft-rule-pack-card"
          className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7"
        >
          {draftPack ? (
            <>
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                      <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span data-testid="draft-pack-status">
                        {isAr ? localizeDraftStatusAr(draftPack.status) : draftPack.status}
                      </span>
                    </div>
                    <h3 className="mt-1 font-mono-tabular text-lg font-bold text-slate-900">
                      {draftPack.version}
                    </h3>
                  </div>

                  <div className="text-end text-xs text-slate-600">
                    <div>
                      {draftPack.draft_rule_pack.length} {isAr ? 'قواعد مرشحة' : 'Candidate Rules'} ·{' '}
                      <span className="font-semibold text-amber-800">
                        {totalHitlFlags} {isAr ? 'تحذير مراجعة' : 'HITL Flags'}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
                      {draftPack.fileName ||
                        (isAr ? localizeSourceTypeAr(draftPack.sourceType) : draftPack.sourceType)}
                    </div>
                  </div>
                </div>

                <p className="mt-2 text-xs text-slate-700">
                  {isAr
                    ? localizeIndicativeLabelAr(draftPack.compliance_disclaimer)
                    : draftPack.compliance_disclaimer}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-3 border-y border-slate-200 py-2.5 text-xs text-slate-600">
                  <span>
                    {isAr ? 'تاريخ السريان المقترح:' : 'Effective Range:'}{' '}
                    <strong className="font-mono-tabular text-slate-900">
                      {isAr
                        ? localizeDateRangeAr(draftPack.effectiveDateRange)
                        : draftPack.effectiveDateRange}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr ? 'المصدر:' : 'Source:'}{' '}
                    <strong className="text-slate-900">
                      {isAr ? localizeSourceTypeAr(draftPack.sourceType) : draftPack.sourceType}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isAr ? 'حالة المراجعة:' : 'HITL Review:'}{' '}
                    <strong
                      className={
                        hasInspectedCurrentDraft ? 'text-emerald-800' : 'text-amber-800'
                      }
                    >
                      {hasInspectedCurrentDraft
                        ? isAr
                          ? 'تم فحص التحذيرات'
                          : 'Flags Inspected'
                        : isAr
                        ? 'بانتظار فحص HITL'
                        : 'Pending Flag Inspection'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="inspect-hitl-flags-btn"
                  onClick={handleInspectClick}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-500 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100 whitespace-nowrap"
                >
                  <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {isAr
                      ? `فحص تحذيرات HITL (${totalHitlFlags})`
                      : `Inspect HITL Flags (${totalHitlFlags})`}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="approve-activate-pack-btn"
                  disabled={isDraftAlreadyActive}
                  onClick={handleApproveClick}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {isDraftAlreadyActive
                      ? isAr
                        ? 'الحزمة مفعّلة حالياً'
                        : 'Pack Currently Active'
                      : isAr
                      ? 'اعتماد وتفعيل الحزمة (Approve & Activate Pack)'
                      : 'Approve & Activate Pack'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <div className="py-8 text-center text-xs text-slate-600">
              {isAr
                ? 'لا توجد حزمة مسودة حالياً. استورد ملف JSON أو PDF للبدء.'
                : 'No inactive draft rule pack staged. Import a JSON or local PDF draft to begin.'}
            </div>
          )}
        </section>
      </div>

      {/* Expandable HITL Flag Inspection Drawer / Table */}
      {flagsOpen && draftPack && (
        <section
          data-testid="hitl-flags-inspection-panel"
          className="rounded-xl border border-amber-400 bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isAr
                  ? `فحص تحذيرات الاعتماد البشري (HITL Review Flags) — ${draftPack.version}`
                  : `Human-in-the-Loop (HITL) Review Flags — ${draftPack.version}`}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {isAr
                  ? localizeIndicativeLabelAr(draftPack.compliance_disclaimer)
                  : draftPack.compliance_disclaimer}
              </p>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-emerald-800">
              {isAr ? 'تم فتح الفحص للمراجعة' : 'Inspection Logged'}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {draftPack.draft_rule_pack.map((rule) => {
              const scopeAr =
                rule.jurisdiction_scope === 'origin'
                  ? 'بلد التصدير'
                  : rule.jurisdiction_scope === 'destination'
                  ? 'بلد الاستيراد'
                  : rule.jurisdiction_scope === 'transit'
                  ? 'ترانزيت'
                  : 'دولي';
              return (
                <article
                  key={rule.rule_id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-bold text-slate-900">
                        {rule.rule_id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-slate-800">
                        {isAr
                          ? `${localizeCountryOrBlocAr(rule.country_or_bloc)} (${scopeAr})`
                          : `${rule.country_or_bloc} (${rule.jurisdiction_scope})`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular text-slate-600">
                        {isAr ? `ساري من ${rule.effective_date}` : `Effective ${rule.effective_date}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-slate-700">
                        {isAr
                          ? `درجة الثقة: ${localizeConfidenceAr(rule.confidence_level)}`
                          : `Confidence: ${rule.confidence_level}`}
                      </span>
                    </div>
                    <a
                      href={rule.official_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-blue-800 underline"
                    >
                      <span>{rule.official_url}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  </div>

                  <p className="mt-2 leading-relaxed text-slate-700">
                    {isAr && rule.summary_of_change_ar
                      ? rule.summary_of_change_ar
                      : rule.summary_of_change}
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                    <span>
                      {isAr ? 'البنود الجمركية (HS):' : 'HS/Codes:'}{' '}
                      <strong className="font-mono-tabular text-slate-800">
                        {rule.hs_codes.join(', ')}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {isAr ? 'حالة التحقق:' : 'Hash/Status:'}{' '}
                      <span className="font-mono-tabular">
                        {isAr ? 'بانتظار البصمة الرسمية عند الاستيراد' : rule.checksum_or_source_hash}
                      </span>
                    </span>
                  </div>

                  {rule.hitl_review_flags.length > 0 && (
                    <ul className="mt-2.5 flex flex-col gap-1 border-t border-amber-200 pt-2 text-amber-950">
                      {rule.hitl_review_flags.map((flag, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <AlertTriangle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700"
                            aria-hidden="true"
                          />
                          <span>{isAr ? localizeDraftFlagAr(flag) : flag}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>

          {draftPack.source_verification_log.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                {isAr
                  ? 'سجل التحقق من المصادر الرسمية'
                  : 'Official Source Verification Log'}
              </h4>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <th className="px-3 py-2 text-start font-semibold">
                        {isAr ? 'الولاية القضائية' : 'Jurisdiction'}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {isAr ? 'الجهة الرسمية' : 'Authority'}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {isAr ? 'حالة التحقق' : 'Verification Status'}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {isAr ? 'ملاحظات المراجعة' : 'Notes'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {draftPack.source_verification_log.map((entry, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                          {isAr ? localizeCountryOrBlocAr(entry.jurisdiction) : entry.jurisdiction}
                        </td>
                        <td className="px-3 py-2 text-slate-800">
                          {isAr ? localizeAuthorityAr(entry.authority) : entry.authority}
                        </td>
                        <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                          {isAr
                            ? localizeVerificationStatusAr(entry.verification_status)
                            : entry.verification_status}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {isAr
                            ? localizeDraftLogNoteAr(entry.jurisdiction, entry.notes)
                            : entry.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Rollback History Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-900">
              {isAr
                ? 'سجل إصدارات حزم القواعد المتاح التراجع إليها'
                : 'Rollback Snapshot History'}
            </h3>
          </div>
          <span className="font-mono-tabular text-xs text-slate-500">
            {rollbackHistory.length} {isAr ? 'نسخة محفوظة' : 'Snapshot(s)'}
          </span>
        </div>

        {rollbackHistory.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            {isAr
              ? 'لا توجد نسخ سابقة بعد — يتم حفظ لقطة تراجع تلقائياً عند اعتماد وتفعيل أي حزمة مسودة جديدة.'
              : 'No rollback snapshots recorded yet — a snapshot of the prior active pack is saved automatically whenever a draft pack is approved and activated.'}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 text-start font-semibold">
                    {isAr ? 'الإصدار' : 'Version'}
                  </th>
                  <th className="px-3 py-2 text-start font-semibold">
                    {isAr ? 'تاريخ السريان' : 'Effective Dates'}
                  </th>
                  <th className="px-3 py-2 text-start font-semibold">
                    {isAr ? 'المصدر' : 'Source Type'}
                  </th>
                  <th className="px-3 py-2 text-start font-semibold">
                    {isAr ? 'عدد القواعد' : 'Rules'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rollbackHistory.map((snap, idx) => (
                  <tr key={`${snap.meta.packId}-${idx}`}>
                    <td className="px-3 py-2 font-mono-tabular font-semibold text-slate-900">
                      {snap.meta.version}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-700">
                      {isAr
                        ? localizeDateRangeAr(snap.meta.effectiveDateRange)
                        : snap.meta.effectiveDateRange}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {isAr ? localizeSourceTypeAr(snap.meta.sourceType) : snap.meta.sourceType}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-700">
                      {snap.laws.length}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
