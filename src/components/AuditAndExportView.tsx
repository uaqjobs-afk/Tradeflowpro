import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Printer,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { BASELINE_RULE_PACK_META } from '../data/draftRulePackSeed';
import {
  AdvisoryDecisionAction,
  AdvisoryDecisionRecord,
  AdvisoryNotice,
  buildFreeAdvisorySearchLinks,
  buildShipmentContextForAdvisory,
  deriveAdvisoryNoticesForShipment,
  deriveOcrTelemetryForShipment,
  evaluateAdvisoryGateBeforeExport,
  summarizeOcrPerformance,
} from '../modules/advisoryGate';
import {
  localizeAuditActionAr,
  localizeDateRangeAr,
  localizeRoleAr,
  localizeSourceTypeAr,
  localizeVerdictAr,
} from '../utils/arabicLawLocalization';

import {
  ActiveRulePackMetadata,
  AuditRecord,
  ComplianceEvaluation,
  DraftRulePackDocument,
  Language,
  OperatorRole,
  ShipmentRecord,
} from '../types/tradeflow';
import {
  buildUnifiedBrokerReportModel,
  generateBrokerDocxReport,
  generateBrokerPdfReport,
} from '../utils/reportExportEngine';
import {
  mapShipmentFieldsToIsolatedDictionary,
  redactPiiText,
} from '../utils/maritimeSanitizer';
import { AdvisoryGatePanel } from './AdvisoryGatePanel';

function renderWithLtrIsoDates(text: string): React.ReactNode {
  const parts = text.split(/(\d{4}-\d{2}-\d{2})/g);
  if (parts.length === 1) return text;
  return parts.map((part, idx) =>
    /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
      <span key={idx} dir="ltr" className="inline-block font-mono-tabular">
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

interface AuditAndExportViewProps {
  lang: Language;
  role: OperatorRole;
  shipment: ShipmentRecord;
  evaluation: ComplianceEvaluation;
  auditTrail: AuditRecord[];
  activeRulePack?: ActiveRulePackMetadata;
  stagedDraftPack?: DraftRulePackDocument | null;
  piiRedactionMode?: boolean;
  importedAdvisories?: AdvisoryNotice[];
  advisoryDecisions?: Record<string, AdvisoryDecisionRecord>;
  ocrManualCheckConfirmed?: boolean;
  onToggleOcrManualCheck?: (confirmed: boolean) => void;
  onImportAdvisoryNotices?: (notices: AdvisoryNotice[], fileName: string) => void;
  onDecideAdvisoryNotice?: (
    notice: AdvisoryNotice,
    action: AdvisoryDecisionAction,
    reviewer: string,
    reason?: string
  ) => void;
  onApproveClearance: (overrideReason?: string) => void;
  onRecordExport: (format: 'JSON' | 'CSV' | 'DOCX' | 'PDF' | 'PRINT') => void;
}

export function AuditAndExportView({
  lang,
  role,
  shipment,
  evaluation,
  auditTrail,
  activeRulePack = BASELINE_RULE_PACK_META,
  stagedDraftPack = null,
  piiRedactionMode = false,
  importedAdvisories = [],
  advisoryDecisions = {},
  ocrManualCheckConfirmed = false,
  onToggleOcrManualCheck = () => {},
  onImportAdvisoryNotices = () => {},
  onDecideAdvisoryNotice = () => {},
  onApproveClearance,
  onRecordExport,
}: AuditAndExportViewProps) {
  const isAr = lang === 'ar';
  const [overrideReason, setOverrideReason] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'DOCX' | 'PDF' | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const ocrDocs = useMemo(() => deriveOcrTelemetryForShipment(shipment), [shipment]);
  const ocrSummary = useMemo(() => summarizeOcrPerformance(ocrDocs), [ocrDocs]);
  const shipmentContext = useMemo(() => buildShipmentContextForAdvisory(shipment), [shipment]);
  const searchLinks = useMemo(
    () => buildFreeAdvisorySearchLinks(shipmentContext),
    [shipmentContext]
  );
  const advisoryNotices = useMemo(
    () =>
      deriveAdvisoryNoticesForShipment(
        shipment,
        stagedDraftPack,
        activeRulePack.packId,
        activeRulePack.version,
        importedAdvisories
      ),
    [shipment, stagedDraftPack, activeRulePack.packId, activeRulePack.version, importedAdvisories]
  );
  const gateResult = useMemo(
    () =>
      evaluateAdvisoryGateBeforeExport(advisoryNotices, advisoryDecisions, ocrSummary, {
        ocrManualCheckConfirmed,
        ocrGateStatus: evaluation.ocrGateStatus,
      }),
    [advisoryNotices, advisoryDecisions, ocrSummary, ocrManualCheckConfirmed, evaluation.ocrGateStatus]
  );

  const reportSummary = useMemo(
    () =>
      buildUnifiedBrokerReportModel(
        shipment,
        evaluation,
        auditTrail,
        role,
        lang,
        activeRulePack,
        {
          notices: gateResult.normalizedNotices,
          decisions: advisoryDecisions,
        }
      ),
    [
      shipment,
      evaluation,
      auditTrail,
      role,
      lang,
      activeRulePack,
      gateResult.normalizedNotices,
      advisoryDecisions,
    ]
  );

  const isSpecialistBlocked =
    role === 'Operations Specialist' && evaluation.verdict !== 'READY';
  const requiresReason = evaluation.verdict !== 'READY';

  const handleApproveClick = () => {
    setGateError(null);
    if (!gateResult.canExportBrokerReport) {
      setGateError(
        isAr
          ? 'مطلوب اتخاذ قرار صريح بشأن الإشعارات الاحترازية وفحص OCR أعلاه قبل الاعتماد.'
          : `Advisory / OCR pre-clearance gate blocked: ${gateResult.blockingReasons[0] || 'Resolve pending items above.'}`
      );
      return;
    }
    if (isSpecialistBlocked) {
      setGateError(
        isAr
          ? 'محظور: أخصائي العمليات لا يمكنه اعتماد شحنة غير مكتملة أو بها تعارض. قم بترقية الدور إلى مسؤول الامتثال أو مدير الجمارك مع سبب استثناء مكتوب.'
          : 'Blocked: Operations Specialist cannot approve INCOMPLETE or CONFLICT shipments. Switch role to Compliance Officer or Customs Manager and supply a written override reason.'
      );
      return;
    }
    if (requiresReason && overrideReason.trim().length < 8) {
      setGateError(
        isAr
          ? 'مطلوب سبب استثناء بشري مكتوب (٨ أحرف على الأقل) لاعتماد شحنة غير جاهزة.'
          : 'A written Human Override Reason (minimum 8 characters) is mandatory when approving a non-READY shipment.'
      );
      return;
    }
    onApproveClearance(requiresReason ? overrideReason.trim() : undefined);
    setOverrideReason('');
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownloadDocx = async () => {
    if (!gateResult.canExportBrokerReport) return;
    setExportingFormat('DOCX');
    setExportStatus(null);
    try {
      const blob = await generateBrokerDocxReport(
        shipment,
        evaluation,
        auditTrail,
        role,
        lang,
        activeRulePack,
        {
          notices: gateResult.normalizedNotices,
          decisions: advisoryDecisions,
        }
      );
      const safeRef = (shipment.fields.shipmentRef || 'shipment').replace(/[^a-zA-Z0-9_-]+/g, '-');
      triggerBlobDownload(blob, `${safeRef}-broker-clearance-report.docx`);
      onRecordExport('DOCX');
      setExportStatus(
        isAr
          ? 'تم إنشاء وتنزيل تقرير المخلص الجمركي الموحد بصيغة Word (.docx) محلياً (٥ أقسام).'
          : 'Generated & downloaded Unified Broker Clearance Report (.docx) offline (5 sections).'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!gateResult.canExportBrokerReport) return;
    setExportingFormat('PDF');
    setExportStatus(null);
    try {
      const blob = await generateBrokerPdfReport(
        shipment,
        evaluation,
        auditTrail,
        role,
        lang,
        activeRulePack,
        {
          notices: gateResult.normalizedNotices,
          decisions: advisoryDecisions,
        }
      );
      const safeRef = (shipment.fields.shipmentRef || 'shipment').replace(/[^a-zA-Z0-9_-]+/g, '-');
      triggerBlobDownload(blob, `${safeRef}-broker-clearance-report.pdf`);
      onRecordExport('PDF');
      setExportStatus(
        isAr
          ? 'تم إنشاء وتنزيل تقرير المخلص الجمركي الموحد بصيغة PDF محلياً (٥ أقسام مع الصور المرفقة).'
          : 'Generated & downloaded Unified Broker Clearance Report (.pdf) offline (5 sections with images).'
      );
    } finally {
      setExportingFormat(null);
    }
  };

  const handleDownloadJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedByRole: role,
      activeRulePack,
      ocrSummary,
      ocrGateStatus: evaluation.ocrGateStatus || 'OK',
      isNumericScoreBlocked: Boolean(evaluation.isNumericScoreBlocked),
      quarantinedFiles: evaluation.quarantinedFiles || [],
      isolatedShipmentDictionary: mapShipmentFieldsToIsolatedDictionary(
        shipment.fields,
        shipment.fieldProvenance
      ),
      blGroups: evaluation.blGroups || [],
      advisoryDecisions: gateResult.normalizedNotices.map((n) => ({
        ...n,
        decision: advisoryDecisions[n.id] ?? null,
      })),
      shipment,
      evaluation,
      unifiedReportSummary: reportSummary,
      auditTrail: auditTrail.filter((a) => a.shipmentId === shipment.id),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, `${shipment.fields.shipmentRef || 'shipment'}-clearance.json`);
    onRecordExport('JSON');
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Timestamp',
      'ShipmentRef',
      'ActorRole',
      'ActionType',
      'Verdict',
      'RulePackVersion',
      'RulePackEffectiveDates',
      'RulePackSourceType',
      'Summary',
      'OverrideReason',
    ];
    const rows = auditTrail.map((rec) => [
      rec.timestamp,
      rec.shipmentRef,
      rec.actorRole,
      rec.actionType,
      rec.verdictAtTime,
      rec.rulePackVersion || activeRulePack.version,
      rec.rulePackEffectiveDates || activeRulePack.effectiveDateRange,
      rec.rulePackSourceType || activeRulePack.sourceType,
      isAr ? rec.summaryAr : rec.summaryEn,
      rec.overrideReason || '',
    ]);
    const csvContent =
      '\uFEFF' +
      [headers, ...rows]
        .map((row) =>
          row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
        )
        .join('\n');

    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8',
    });
    triggerBlobDownload(blob, `${shipment.fields.shipmentRef || 'shipment'}-audit.csv`);
    onRecordExport('CSV');
  };

  const handlePrintSheet = () => {
    onRecordExport('PRINT');
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* OCR Performance Telemetry & Pre-Clearance Advisory Decision Gate */}
      <AdvisoryGatePanel
        lang={lang}
        role={role}
        shipmentContext={shipmentContext}
        ocrDocs={ocrDocs}
        ocrSummary={ocrSummary}
        searchLinks={searchLinks}
        notices={advisoryNotices}
        decisions={advisoryDecisions}
        gateResult={gateResult}
        ocrManualCheckConfirmed={ocrManualCheckConfirmed}
        onToggleOcrManualCheck={onToggleOcrManualCheck}
        onImportAdvisoryNotices={onImportAdvisoryNotices}
        onDecideNotice={onDecideAdvisoryNotice}
      />

      {/* Human-in-the-Loop Approval Gate + Export */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isAr
                  ? 'بوابة الاعتماد البشري النهائي (Human-in-the-Loop Gate)'
                  : 'Human-in-the-Loop Final Clearance Gate'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {isAr
                  ? 'الأتمتة تدعم المراجعة، ولكن قرار الإفراج الجمركي النهائي مسؤولية بشرية موثّقة.'
                  : 'Automation assists evaluation, while final customs clearance approval is an explicit accountable human decision.'}
              </p>
            </div>
            <UserCheck className="h-5 w-5 shrink-0 text-slate-700" aria-hidden="true" />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
            <span>
              {isAr ? 'الدور النشط:' : 'Active Operator Role:'}{' '}
              <strong className="text-slate-900">{isAr ? localizeRoleAr(role) : role}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr ? 'حكم الشحنة:' : 'Current Verdict:'}{' '}
              <strong
                className={
                  evaluation.verdict === 'READY'
                    ? 'text-emerald-800'
                    : evaluation.verdict === 'INCOMPLETE'
                    ? 'text-amber-800'
                    : 'text-red-800'
                }
              >
                {isAr ? localizeVerdictAr(evaluation.verdict) : evaluation.verdict}
                {evaluation.isNumericScoreBlocked
                  ? isAr
                    ? ' · محجوب'
                    : ' · BLOCKED'
                  : ''}
              </strong>
            </span>
          </div>

          {shipment.approvedAt && (
            <div className="mt-4 rounded-lg border border-emerald-500 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isAr
                    ? `تم الاعتماد بواسطة ${localizeRoleAr(shipment.approvedByRole)} بتاريخ ${new Date(
                        shipment.approvedAt
                      ).toLocaleString('ar-EG')}`
                    : `Approved by ${shipment.approvedByRole} at ${new Date(
                        shipment.approvedAt
                      ).toLocaleString()}`}
                </span>
              </div>
              {shipment.overrideReason && (
                <p className="mt-1">
                  <strong>{isAr ? 'سبب الاستثناء:' : 'Override Reason:'}</strong>{' '}
                  {shipment.overrideReason}
                </p>
              )}
            </div>
          )}

          {isSpecialistBlocked && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-500 bg-red-50 p-3.5 text-xs text-red-900">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <div>
                <div className="font-semibold">
                  {isAr
                    ? 'الاعتماد مقفل لدور أخصائي العمليات'
                    : 'Approval Locked for Operations Specialist'}
                </div>
                <p className="mt-1">
                  {isAr
                    ? 'لا يُسمح لأخصائي العمليات باعتماد شحنة بحالة غير مكتملة أو بها تعارض غير متحقق. قم بحل الأخطاء أولاً أو بدّل الدور في الشريط العلوي إلى مسؤول امتثال أو مدير جمارك.'
                    : 'Operations Specialists cannot approve non-READY shipments. Resolve all issues first, or switch role in the header to Compliance Officer or Customs Manager to provide a formal override.'}
                </p>
              </div>
            </div>
          )}

          {!isSpecialistBlocked && requiresReason && (
            <div className="mt-4 flex flex-col gap-2">
              <label
                htmlFor="hitl-override-reason"
                className="flex items-center gap-1.5 text-xs font-semibold text-amber-900"
              >
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                <span>
                  {isAr
                    ? 'سبب الاستثناء البشري الإلزامي (يُسجّل نهائياً في سجل التدقيق):'
                    : 'Mandatory Human Override Reason (permanently logged in Audit Trail):'}
                </span>
              </label>
              <textarea
                id="hitl-override-reason"
                rows={2}
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder={
                  isAr
                    ? 'اكتب مبرر الاعتماد الاستثنائي (مثلاً: تم تأكيد شهادة المنشأ الأصلية هاتفياً وستصل قبل رسو السفينة)...'
                    : 'Document justification for override (e.g., Original Certificate of Origin courier tracking confirmed prior to berth)...'
                }
                className="w-full rounded-lg border border-amber-400 bg-amber-50/40 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600"
              />
            </div>
          )}

          {gateError && (
            <div className="mt-3 rounded-lg border border-red-500 bg-red-50 px-3 py-2 text-xs font-medium text-red-900">
              {gateError}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="hitl-approve-clearance-btn"
              disabled={isSpecialistBlocked || !gateResult.canExportBrokerReport}
              onClick={handleApproveClick}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                evaluation.verdict === 'READY'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-amber-700 hover:bg-amber-800'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {shipment.approvedAt
                  ? isAr
                    ? 'تحديث وتوثيق الاعتماد مجدداً'
                    : 'Re-record Clearance Approval'
                  : evaluation.verdict === 'READY'
                  ? isAr
                    ? 'اعتماد الإفراج الجمركي النهائي'
                    : 'Approve Final Customs Clearance'
                  : isAr
                  ? 'اعتماد باستثناء بشري موثّق'
                  : 'Approve with Documented Human Override'}
              </span>
            </button>
          </div>
        </section>

        {/* Offline Export Panel */}
        <section className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isAr
                ? 'تصدير تقرير المخلص الجمركي وملف التخليص (محلياً)'
                : 'Broker Clearance Report & Offline Packet Export'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isAr
                ? 'تصدير تقرير التخليص الجمركي والامتثال الموحد (٥ أقسام شاملة) بصيغتي Word (.docx) و PDF محلياً، بالإضافة إلى JSON و CSV.'
                : 'Export the 5-section Unified Customs Broker Clearance & Compliance Report as formatted Word (.docx) or PDF offline, plus JSON & CSV.'}
            </p>

            {/* Quick Report Telemetry Preview */}
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px]">
              <div>
                <div className="text-slate-500">
                  {isAr ? 'مؤشر المخاطر (٠-١٠٠)' : 'Risk Score (0–100)'}
                </div>
                <div
                  className={`font-mono-tabular font-bold ${
                    reportSummary.riskScore >= 70
                      ? 'text-red-700'
                      : reportSummary.riskScore >= 35
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }`}
                >
                  {reportSummary.riskScore}/100 ·{' '}
                  {isAr ? reportSummary.riskBandAr : reportSummary.riskBandEn}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {isAr ? 'تقدير الرسوم والضرائب' : 'Est. Duty & VAT'}
                </div>
                <div className="font-mono-tabular font-semibold text-slate-900">
                  {reportSummary.dutyEstimate.currency}{' '}
                  {reportSummary.dutyEstimate.totalEstimatedTaxes.toLocaleString()}
                </div>
              </div>
              <div className="col-span-2 border-t border-slate-200 pt-1.5 text-slate-700">
                <span className="font-semibold">
                  {isAr ? 'بوابة المخلص:' : 'Broker Gate:'}
                </span>{' '}
                {isAr
                  ? reportSummary.brokerGate.bannerAr
                  : reportSummary.brokerGate.bannerEn}
              </div>
              <div
                data-testid="export-active-rule-pack"
                className="col-span-2 border-t border-slate-200 pt-1.5 text-slate-700"
              >
                <span className="font-semibold">
                  {isAr ? 'حزمة القواعد النشطة:' : 'Rule Pack:'}
                </span>{' '}
                <span className="font-mono-tabular font-semibold text-slate-900">
                  {activeRulePack.version}
                </span>{' '}
                <span aria-hidden="true">·</span>{' '}
                <span className="font-mono-tabular">
                  {isAr
                    ? renderWithLtrIsoDates(
                        localizeDateRangeAr(activeRulePack.effectiveDateRange)
                      )
                    : activeRulePack.effectiveDateRange}
                </span>{' '}
                <span aria-hidden="true">·</span>{' '}
                <span>
                  {isAr
                    ? localizeSourceTypeAr(activeRulePack.sourceType)
                    : activeRulePack.sourceType}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2.5">
            {!gateResult.canExportBrokerReport && (
              <div className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                {isAr
                  ? 'التصدير مقفل حتى حسم الإشعارات الاحترازية وفحص OCR أعلاه.'
                  : '5-Section Export locked until pending advisory notices & OCR checks above are decided.'}
              </div>
            )}

            <button
              type="button"
              data-testid="export-broker-docx-btn"
              disabled={exportingFormat !== null || !gateResult.canExportBrokerReport}
              onClick={() => void handleDownloadDocx()}
              className="inline-flex items-center justify-between rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                {exportingFormat === 'DOCX'
                  ? isAr
                    ? 'جارٍ إنشاء تقرير Word (.docx)...'
                    : 'Generating Word Report (.docx)...'
                  : isAr
                  ? 'تصدير تقرير المخلص الجمركي (Word .docx)'
                  : 'Export Broker Clearance Report (.docx)'}
              </span>
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="export-broker-pdf-btn"
              disabled={exportingFormat !== null || !gateResult.canExportBrokerReport}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center justify-between rounded-lg bg-blue-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>
                {exportingFormat === 'PDF'
                  ? isAr
                    ? 'جارٍ إنشاء تقرير PDF...'
                    : 'Generating PDF Report (.pdf)...'
                  : isAr
                  ? 'تصدير تقرير المخلص الجمركي (PDF)'
                  : 'Export Broker Clearance Report (.pdf)'}
              </span>
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <span>
                  {isAr ? 'تنزيل حزمة (JSON)' : 'Download Packet (.json)'}
                </span>
                <Download className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center justify-between rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                <span>
                  {isAr ? 'سجل التدقيق (CSV)' : 'Audit Log (.csv)'}
                </span>
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center justify-between rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
            >
              <span>
                {isAr
                  ? 'طباعة سريعة من المتصفح'
                  : 'Browser Quick Print Sheet'}
              </span>
              <Printer className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            </button>

            {exportStatus && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border border-emerald-400 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-900"
              >
                {exportStatus}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Immutable Audit Trail Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isAr
                ? 'سجل التدقيق غير القابل للتعديل (Audit Trail)'
                : 'Immutable Human-in-the-Loop Audit Log'}
            </h2>
            <p className="text-xs text-slate-600">
              {isAr
                ? 'تسجيل زمني كامل لكل تعديل، تحقق، تحديث قانوني، أو قرار اعتماد مع تحديد الدور البشري.'
                : 'Chronological record of every document upload, verification toggle, law update, and clearance decision.'}
            </p>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-slate-600">
            {auditTrail.length} {isAr ? 'سجل' : 'Entries'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-start text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'الوقت' : 'Timestamp'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'المرجع' : 'Shipment Ref'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'الدور البشري' : 'Operator Role'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'الإجراء' : 'Action'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'الحكم' : 'Verdict'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'حزمة القواعد' : 'Rule Pack'}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {isAr ? 'التفاصيل ومبرر الاستثناء' : 'Details & Override Reason'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditTrail.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono-tabular text-slate-600 whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleTimeString(isAr ? 'ar-EG' : [], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="px-3 py-2.5 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    {entry.shipmentRef}
                  </td>
                  <td className="px-3 py-2.5 text-slate-800 whitespace-nowrap">
                    {isAr ? localizeRoleAr(entry.actorRole) : entry.actorRole}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-slate-700 whitespace-nowrap ${
                      isAr ? 'font-medium' : 'font-mono-tabular'
                    }`}
                  >
                    {isAr ? localizeAuditActionAr(entry.actionType) : entry.actionType}
                  </td>
                  <td
                    className={`px-3 py-2.5 font-semibold whitespace-nowrap ${
                      entry.verdictAtTime === 'READY'
                        ? 'text-emerald-700'
                        : entry.verdictAtTime === 'INCOMPLETE'
                        ? 'text-amber-700'
                        : 'text-red-700'
                    }`}
                  >
                    {isAr ? localizeVerdictAr(entry.verdictAtTime) : entry.verdictAtTime}
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-600 whitespace-nowrap">
                    <div className="font-mono-tabular font-semibold text-slate-800">
                      {entry.rulePackVersion || activeRulePack.version}
                    </div>
                    <div>
                      {isAr
                        ? localizeSourceTypeAr(entry.rulePackSourceType || activeRulePack.sourceType)
                        : entry.rulePackSourceType || activeRulePack.sourceType}
                      {(entry.rulePackEffectiveDates || activeRulePack.effectiveDateRange) && (
                        <>
                          {' '}
                          ·{' '}
                          <span className="font-mono-tabular">
                            {isAr
                              ? renderWithLtrIsoDates(
                                  localizeDateRangeAr(
                                    entry.rulePackEffectiveDates ||
                                      activeRulePack.effectiveDateRange
                                  )
                                )
                              : entry.rulePackEffectiveDates || activeRulePack.effectiveDateRange}
                          </span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-slate-800">
                    <div>
                      {piiRedactionMode
                        ? redactPiiText(isAr ? entry.summaryAr : entry.summaryEn)
                        : isAr
                        ? entry.summaryAr
                        : entry.summaryEn}
                    </div>
                    {entry.overrideReason && (
                      <div className="mt-1 font-medium text-amber-900">
                        {isAr ? 'سبب الاستثناء: ' : 'Override: '}
                        {piiRedactionMode ? redactPiiText(entry.overrideReason) : entry.overrideReason}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
