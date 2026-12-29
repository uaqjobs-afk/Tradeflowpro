import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileUp,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  AdvisoryDecisionAction,
  AdvisoryDecisionRecord,
  AdvisoryNotice,
  OcrDocTelemetry,
  ShipmentContext,
  evaluateAdvisoryGateBeforeExport,
  parseLocalAdvisoryPack,
  summarizeOcrPerformance,
} from '../modules/advisoryGate';
import { Language, OperatorRole } from '../types/tradeflow';
import { extractPdfPagesText } from '../utils/documentEngine';
import {
  localizeAdvisoryBlockingReasonAr,
  localizeAdvisoryStatusAr,
  localizeAdvisorySummaryAr,
  localizeAdvisoryTitleAr,
  localizeIndicativeLabelAr,
  localizeJurisdictionAr,
  localizeOcrStrengthAr,
  localizeOcrWarningAr,
  localizeRoleAr,
  localizeSearchLinkLabelAr,
} from '../utils/arabicLawLocalization';

interface AdvisoryGatePanelProps {
  lang: Language;
  role: OperatorRole;
  shipmentContext: ShipmentContext;
  ocrDocs: OcrDocTelemetry[];
  ocrSummary: ReturnType<typeof summarizeOcrPerformance>;
  searchLinks: Array<{ label: string; url: string }>;
  notices: AdvisoryNotice[];
  decisions: Record<string, AdvisoryDecisionRecord>;
  gateResult: ReturnType<typeof evaluateAdvisoryGateBeforeExport>;
  ocrManualCheckConfirmed: boolean;
  onToggleOcrManualCheck: (confirmed: boolean) => void;
  onImportAdvisoryNotices: (notices: AdvisoryNotice[], fileName: string) => void;
  onDecideNotice: (
    notice: AdvisoryNotice,
    action: AdvisoryDecisionAction,
    reviewer: string,
    reason?: string
  ) => void;
}

export function AdvisoryGatePanel({
  lang,
  role,
  ocrDocs,
  ocrSummary,
  searchLinks,
  notices,
  decisions,
  gateResult,
  ocrManualCheckConfirmed,
  onToggleOcrManualCheck,
  onImportAdvisoryNotices,
  onDecideNotice,
}: AdvisoryGatePanelProps) {
  const isAr = lang === 'ar';
  const [reviewerByNotice, setReviewerByNotice] = useState<Record<string, string>>({});
  const [reasonByNotice, setReasonByNotice] = useState<Record<string, string>>({});
  const [bypassErrorByNotice, setBypassErrorByNotice] = useState<Record<string, string>>({});
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const handleImportAdvisoryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFeedback(null);
    try {
      const lower = file.name.toLowerCase();
      let rawText = '';
      if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
        const buf = await file.arrayBuffer();
        const pages = await extractPdfPagesText(buf);
        rawText = pages.join('\n').trim() || `Local advisory PDF "${file.name}" (${file.size} bytes)`;
      } else {
        rawText = await file.text();
      }
      const parsedNotices = parseLocalAdvisoryPack(rawText, file.name);
      onImportAdvisoryNotices(parsedNotices, file.name);
      setImportFeedback(
        isAr
          ? `تم استيراد ${parsedNotices.length} إشعاراً احترازياً مرجعياً من "${file.name}". يتطلب قراراً قبل التصدير.`
          : `Imported ${parsedNotices.length} precautionary advisory notice(s) from "${file.name}". Decision required before export.`
      );
    } catch (err) {
      setImportFeedback(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر قراءة ملف الإشعارات.'
          : 'Failed to parse advisory file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleBypassSubmit = (notice: AdvisoryNotice) => {
    const defaultReviewer = isAr ? localizeRoleAr(role) : role;
    const reviewer = (reviewerByNotice[notice.id] ?? defaultReviewer).trim();
    const reason = (reasonByNotice[notice.id] ?? '').trim();
    if (!reviewer) {
      setBypassErrorByNotice((prev) => ({
        ...prev,
        [notice.id]: isAr ? 'اسم المراجع مطلوب لتجاوز الإشعار.' : 'Reviewer name is required to bypass.',
      }));
      return;
    }
    if (reason.length < 10) {
      setBypassErrorByNotice((prev) => ({
        ...prev,
        [notice.id]: isAr
          ? 'يجب كتابة سبب تجاوز لا يقل عن ١٠ أحرف لتسجيله في سجل التدقيق.'
          : 'Written bypass justification (minimum 10 characters) is required for the audit trail.',
      }));
      return;
    }
    setBypassErrorByNotice((prev) => {
      const next = { ...prev };
      delete next[notice.id];
      return next;
    });
    onDecideNotice(notice, 'BYPASS_WITH_REASON', reviewer, reason);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Row 1: Performance & Strengths Telemetry Panel */}
      <section
        data-testid="ocr-telemetry-panel"
        aria-label={isAr ? 'مؤشرات أداء OCR ونقاط القوة' : 'OCR Performance & Core Strengths'}
        className="rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Activity className="h-4 w-4 text-slate-700" aria-hidden="true" />
              <span>
                {isAr ? 'مراقبة جودة OCR وأداء المعالجة' : 'OCR Performance Telemetry & Core Architecture Strengths'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {isAr
                ? 'قياس دقة الاستخراج الميداني للمستندات المرفوعة، عدد الحقول، التحذيرات، ومدة المعالجة المحلية.'
                : 'Session telemetry across uploaded shipment documents alongside offline-first compliance guarantees.'}
            </p>
          </div>
          <span
            className={`font-mono-tabular text-xs font-bold ${
              ocrSummary.needsManualOcrCheck && !ocrManualCheckConfirmed
                ? 'text-amber-800'
                : 'text-emerald-800'
            }`}
          >
            {ocrDocs.length === 0
              ? isAr
                ? 'ملف مرجعي مُحمّل مسبقاً'
                : 'Preloaded Reference Packet'
              : isAr
              ? `متوسط ثقة OCR: ${ocrSummary.avgConfidence}%`
              : `${ocrSummary.avgConfidence}% Avg OCR`}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-500">{isAr ? 'المستندات المفحوصة' : 'Docs Scanned'}</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
              {ocrSummary.totalDocs}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-500">{isAr ? 'متوسط الثقة' : 'Avg Confidence'}</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
              {ocrSummary.totalDocs === 0 ? '—' : `${ocrSummary.avgConfidence}%`}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-500">{isAr ? 'الحقول المستخرجة' : 'Extracted Fields'}</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
              {ocrSummary.totalFields}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-500">{isAr ? 'مدة المعالجة' : 'Duration'}</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
              <span dir="ltr">{ocrSummary.totalDurationMs} ms</span>
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="text-[11px] text-slate-500">{isAr ? 'إعادة المحاولات' : 'Retries'}</div>
            <div className="mt-0.5 font-mono-tabular text-sm font-bold text-slate-900">
              {ocrSummary.totalRetries}
            </div>
          </div>
        </div>

        {ocrDocs.length > 0 && (
          <div className="mt-3 flex flex-col gap-1.5 border-t border-slate-200 pt-3">
            {ocrDocs.map((doc) => (
              <div
                key={doc.docName}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700"
              >
                <span className="font-medium text-slate-900">{doc.docName}</span>
                <span className="font-mono-tabular">
                  {isAr
                    ? `${doc.confidencePct}% · ${doc.extractedFields} حقل · ${doc.durationMs} مللي ثانية · محاولات: ${doc.retries}${doc.warnings.length > 0 ? ` · ${localizeOcrWarningAr(doc.warnings[0])}` : ''}`
                    : `${doc.confidencePct}% · ${doc.extractedFields} fields · ${doc.durationMs} ms · retries: ${doc.retries}${doc.warnings.length > 0 ? ` · ${doc.warnings[0]}` : ''}`}
                </span>
              </div>
            ))}

            {ocrSummary.needsManualOcrCheck && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950">
                <input
                  type="checkbox"
                  checked={ocrManualCheckConfirmed}
                  onChange={(e) => onToggleOcrManualCheck(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-500 text-slate-900"
                />
                <span>
                  {isAr
                    ? `تأكيد المراجعة اليدوية لمستندات OCR منخفضة الثقة (${ocrSummary.lowConfidenceDocs.join('، ')})`
                    : `Confirm manual verification completed for low-confidence / sparse OCR docs (${ocrSummary.lowConfidenceDocs.join(', ')})`}
                </span>
              </label>
            )}
          </div>
        )}

        <div className="mt-3 grid grid-cols-1 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          {ocrSummary.strengths.map((strength) => (
            <div key={strength} className="flex items-start gap-1.5 text-[11px] text-slate-700">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{isAr ? localizeOcrStrengthAr(strength) : strength}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Row 2: Free Advisory Regulatory Radar & Mandatory Pre-Clearance Decision Gate */}
      <section
        data-testid="advisory-decision-gate-panel"
        aria-label={isAr ? 'بوابة قرار الإشعارات الاحترازية' : 'Advisory Regulatory Radar & Pre-Clearance Decision Gate'}
        className="rounded-xl border border-slate-200 bg-white p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isAr
                ? 'رادار الإشعارات المرجعية وبوابة القرار قبل التصدير'
                : 'Free Advisory Regulatory Radar & Pre-Clearance Decision Gate'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isAr
                ? 'روابط بحث مجانية مبنية من مسار الشحنة ورموز HS، مع إلزام المراجع بتطبيق الإشعار الاحترازي أو تسجيل سبب التجاوز قبل تصدير تقرير المخلص.'
                : 'Zero-key browser advisory searches derived from shipment corridor & HS data. Pending precautionary notices require explicit Apply or Bypass + Reason before export.'}
            </p>
          </div>

          <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0">
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'استيراد إشعار محلي (.json / .pdf)' : 'Import Advisory (.json / .pdf)'}</span>
            <input
              type="file"
              data-testid="import-advisory-file-input"
              accept=".json,application/json,.pdf,application/pdf,.txt"
              onChange={handleImportAdvisoryFile}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
        </div>

        {/* Free Browser Search Links */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            {isAr ? 'بحث مجاني مباشر عن التعاميم:' : 'Free Official Circular Search:'}
          </span>
          {searchLinks.map((link) => (
            <a
              key={link.label}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-800 transition-colors hover:bg-slate-100"
            >
              <span>{isAr ? localizeSearchLinkLabelAr(link.label) : link.label}</span>
              <ExternalLink className="h-3 w-3 text-slate-500" aria-hidden="true" />
            </a>
          ))}
        </div>

        {importFeedback && (
          <div className="mt-3 rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
            {importFeedback}
          </div>
        )}

        {/* Gate Summary Banner */}
        <div
          data-testid="advisory-gate-status"
          className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
            gateResult.canExportBrokerReport
              ? 'border-emerald-400 bg-emerald-50 text-emerald-950'
              : 'border-amber-400 bg-amber-50 text-amber-950'
          }`}
        >
          {gateResult.canExportBrokerReport ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              {gateResult.canExportBrokerReport
                ? isAr
                  ? 'بوابة الإشعارات الاحترازية مكتملة — التصدير والاعتماد مفعّلان'
                  : 'Pre-Clearance Advisory Gate Cleared — Export & Approval Unlocked'
                : isAr
                ? `مطلوب قرار بشري صريح قبل اعتماد الشحنة أو تصدير التقرير (${gateResult.blockingReasons.length})`
                : `Export Blocked Until Explicit Advisory Decisions Are Logged (${gateResult.blockingReasons.length})`}
            </div>
            {gateResult.blockingReasons.length > 0 && (() => {
              const titleById = new Map<string, string>();
              for (const n of gateResult.normalizedNotices) {
                titleById.set(n.id, n.titleAr || localizeAdvisoryTitleAr(n.title));
              }
              return (
                <ul className="mt-1 list-disc ps-4 text-[11px] opacity-90">
                  {gateResult.blockingReasons.map((reason) => (
                    <li key={reason}>
                      {isAr ? localizeAdvisoryBlockingReasonAr(reason, titleById) : reason}
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>
        </div>

        {/* Notices List */}
        {notices.length === 0 ? (
          <p className="mt-3 text-xs text-slate-600">
            {isAr
              ? 'لا توجد إشعارات احترازية معلّقة لهذه الشحنة (يمكنك استيراد إشعار محلي أو استخدام روابط البحث المجانية أعلاه).'
              : 'No pending precautionary notices for this corridor under the active rule pack.'}
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-3">
            {gateResult.normalizedNotices.map((notice) => {
              const rec = decisions[notice.id];
              const isApplied = notice.status === 'APPLIED_ADVISORY';
              const isBypassed = notice.status === 'BYPASSED';
              const defaultReviewer = isAr ? localizeRoleAr(role) : role;
              const reviewerVal =
                reviewerByNotice[notice.id] ??
                (rec?.reviewer ? (isAr ? localizeRoleAr(rec.reviewer) : rec.reviewer) : undefined) ??
                defaultReviewer;
              const reasonVal = reasonByNotice[notice.id] ?? rec?.reason ?? '';
              const bypassError = bypassErrorByNotice[notice.id];

              return (
                <article
                  key={notice.id}
                  data-testid={`advisory-notice-card-${notice.id}`}
                  className={`rounded-xl border p-4 ${
                    isApplied
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : isBypassed
                      ? 'border-slate-300 bg-slate-50'
                      : 'border-amber-300 bg-amber-50/30'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span className="font-mono-tabular font-bold text-slate-900">
                          {notice.id}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isAr ? localizeJurisdictionAr(notice.jurisdiction) : notice.jurisdiction}
                        </span>
                        {notice.effectiveDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{notice.effectiveDate}</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-slate-900">
                        {isAr ? notice.titleAr || localizeAdvisoryTitleAr(notice.title) : notice.title}
                      </h3>
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        isApplied
                          ? 'text-emerald-800'
                          : isBypassed
                          ? 'text-slate-700'
                          : 'text-amber-800'
                      }`}
                    >
                      {isAr ? localizeAdvisoryStatusAr(notice.status) : notice.status}
                    </span>
                  </div>

                  <p className="mt-1.5 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="me-1 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />
                    {isAr
                      ? localizeIndicativeLabelAr(notice.precautionaryDisclaimer)
                      : notice.precautionaryDisclaimer}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                    {isAr
                      ? (
                          notice.summaryAr ||
                          localizeAdvisorySummaryAr(
                            notice.title,
                            notice.summary,
                            notice.jurisdiction
                          )
                        )
                          .split(/(\d{4}-\d{2}-\d{2})/g)
                          .map((part, idx) =>
                            /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
                              <span key={idx} dir="ltr" className="inline-block font-mono-tabular">
                                {part}
                              </span>
                            ) : (
                              part
                            )
                          )
                      : notice.summary}
                  </p>

                  {notice.sourceUrl && (
                    <a
                      href={notice.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 underline hover:text-blue-950"
                    >
                      <span>{notice.sourceUrl}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}

                  {isApplied || isBypassed ? (
                    <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800">
                      <span className="font-semibold">
                        {isApplied
                          ? isAr
                            ? 'تم التطبيق المرجعي:'
                            : 'Applied Advisory:'
                          : isAr
                          ? 'تم التجاوز الموثّق:'
                          : 'Bypassed with Justification:'}
                      </span>{' '}
                      <span>
                        {rec?.reviewer
                          ? isAr
                            ? localizeRoleAr(rec.reviewer)
                            : rec.reviewer
                          : reviewerVal}
                      </span>
                      {rec?.reason && (
                        <>
                          {' '}
                          · <span>{rec.reason}</span>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-col gap-2.5 border-t border-slate-200 pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label
                            htmlFor={`advisory-reviewer-${notice.id}`}
                            className="block text-[11px] font-semibold text-slate-700"
                          >
                            {isAr ? 'اسم المراجع' : 'Reviewer Name / Role'}
                          </label>
                          <input
                            id={`advisory-reviewer-${notice.id}`}
                            type="text"
                            value={reviewerVal}
                            onChange={(e) =>
                              setReviewerByNotice((prev) => ({
                                ...prev,
                                [notice.id]: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label
                            htmlFor={`advisory-reason-${notice.id}`}
                            className="block text-[11px] font-semibold text-slate-700"
                          >
                            {isAr
                              ? 'مبرر التجاوز (مطلوب عند التجاوز فقط — ١٠ أحرف على الأقل)'
                              : 'Bypass Justification (required only for Bypass & Continue, min 10 chars)'}
                          </label>
                          <input
                            id={`advisory-reason-${notice.id}`}
                            data-testid={`advisory-reason-${notice.id}`}
                            type="text"
                            value={reasonVal}
                            onChange={(e) =>
                              setReasonByNotice((prev) => ({
                                ...prev,
                                [notice.id]: e.target.value,
                              }))
                            }
                            placeholder={
                              isAr
                                ? 'مثال: الشحنة معفاة بموجب تعميم جمركي مؤقت قبل سريان القرار...'
                                : 'e.g., Goods shipped under bilateral PAFTA exemption prior to mandatory cutoff...'
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                          />
                        </div>
                      </div>

                      {bypassError && (
                        <div className="rounded-md border border-red-400 bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-900">
                          {bypassError}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          data-testid={`advisory-apply-${notice.id}`}
                          onClick={() =>
                            onDecideNotice(notice, 'COMPLY_AND_APPLY', reviewerVal || defaultReviewer)
                          }
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isAr ? 'الامتثال وتطبيق الإشعار الاحترازي' : 'Comply & Apply Advisory'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid={`advisory-bypass-${notice.id}`}
                          onClick={() => handleBypassSubmit(notice)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-100"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isAr ? 'تجاوز والمتابعة مع التسجيل' : 'Bypass & Continue'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
