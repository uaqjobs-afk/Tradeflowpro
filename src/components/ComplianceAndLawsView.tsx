import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellRing,
  BookOpenCheck,
  CheckCircle2,
  CloudOff,
  Download,
  ExternalLink,
  FileUp,
  Globe2,
  RefreshCw,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { DOCUMENT_CATALOG } from '../data/demoShipments';
import { BASELINE_RULE_PACK_META } from '../data/draftRulePackSeed';
import {
  ActiveRulePackMetadata,
  ComplianceEvaluation,
  CustomsLawRule,
  DraftRulePackDocument,
  Language,
  ReadinessStatus,
  RegulatoryEngineMode,
  RegulatorySyncState,
  ShipmentRecord,
} from '../types/tradeflow';
import {
  classifyRuleJurisdictionRole,
  isSafeHttpUrl,
} from '../utils/complianceEngine';
import {
  getAllPortalsByRegion,
  PortalRegion,
} from '../utils/keylessAuditCore';
import {
  convertDraftPackToCustomsLaws,
  importRulePackFromJson,
} from '../utils/rulePackManager';
import {
  localizeCountryOrBlocAr,
  localizeDateRangeAr,
  localizeDecisionRefAr,
  localizeDraftStatusAr,
  localizeJurisdictionAr,
  localizeSectionLabelAr,
  localizeSourceTypeAr,
} from '../utils/arabicLawLocalization';
import {
  buildVerifiedRulePackSnapshot,
  computeRulePackChecksum,
  summarizeSmartDiffBatch,
  verifyRulePackSnapshotChecksum,
} from '../utils/regulatoryDiffEngine';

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

interface ComplianceAndLawsViewProps {
  lang: Language;
  shipment: ShipmentRecord;
  evaluation: ComplianceEvaluation;
  allLaws: CustomsLawRule[];
  syncState: RegulatorySyncState;
  activeRulePack?: ActiveRulePackMetadata;
  stagedDraftPack?: DraftRulePackDocument | null;
  onCheckOnlineUpdates: () => void;
  onRunVerifiedGeminiSync?: (forceRefresh: boolean) => void;
  onToggleAutoSyncOnline?: (enabled: boolean) => void;
  onChangeEngineMode?: (mode: RegulatoryEngineMode) => void;
  onApplyVerifiedRule?: (rule: CustomsLawRule) => void;
  onStageVerifiedRulesAsDraft?: (rules: CustomsLawRule[]) => void;
  onChangeSyncInterval: (hours: 6 | 12 | 24) => void;
  onSimulateLawUpdate: () => void;
  onImportLawsJson: (laws: CustomsLawRule[]) => void;
  onStageDraftPack?: (
    draft: DraftRulePackDocument,
    sourceLabel: string,
    mergeExisting?: boolean
  ) => void;
  onOpenRulePackSettings?: () => void;
  onBackToIntake: () => void;
  sanctionsPanel?: React.ReactNode;
}

export function ComplianceAndLawsView({
  lang,
  shipment,
  evaluation,
  allLaws,
  syncState,
  activeRulePack = BASELINE_RULE_PACK_META,
  stagedDraftPack = null,
  onCheckOnlineUpdates,
  onRunVerifiedGeminiSync,
  onToggleAutoSyncOnline,
  onChangeEngineMode,
  onApplyVerifiedRule,
  onStageVerifiedRulesAsDraft,
  onChangeSyncInterval,
  onSimulateLawUpdate,
  onImportLawsJson,
  onStageDraftPack,
  onOpenRulePackSettings,
  onBackToIntake,
  sanctionsPanel,
}: ComplianceAndLawsViewProps) {
  const isAr = lang === 'ar';
  const [filterMode, setFilterMode] = useState<'matched' | 'all'>('matched');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [showGlobalPortals, setShowGlobalPortals] = useState<boolean>(false);

  const portalsByRegion = React.useMemo(() => getAllPortalsByRegion(), []);
  const regionLabel = (region?: PortalRegion): string => {
    switch (region) {
      case 'europe':
        return isAr ? 'أوروبا' : 'Europe';
      case 'americas':
        return isAr ? 'أمريكا' : 'Americas';
      case 'africa':
        return isAr ? 'أفريقيا' : 'Africa';
      case 'asia':
        return isAr ? 'آسيا' : 'Asia';
      default:
        return isAr ? 'دولي' : 'Global';
    }
  };

  type CatalogLawItem = CustomsLawRule & { isDraftInactive?: boolean };

  const catalogLaws: CatalogLawItem[] = React.useMemo(() => {
    const byId = new Map<string, CatalogLawItem>();
    for (const active of allLaws) {
      byId.set(active.ruleId, { ...active, isDraftInactive: false });
    }
    if (stagedDraftPack) {
      const convertedDraft = convertDraftPackToCustomsLaws(stagedDraftPack);
      for (const draftRule of convertedDraft) {
        if (!byId.has(draftRule.ruleId)) {
          byId.set(draftRule.ruleId, { ...draftRule, isDraftInactive: true });
        }
      }
    }
    return Array.from(byId.values());
  }, [allLaws, stagedDraftPack]);

  const localPackChecksum = useMemo(() => computeRulePackChecksum(allLaws), [allLaws]);
  const verifiedDiff = useMemo(
    () => summarizeSmartDiffBatch(syncState.verifiedAudit?.verifiedRules ?? [], allLaws),
    [syncState.verifiedAudit?.verifiedRules, allLaws]
  );

  const handleExportLawsSnapshot = () => {
    const snapshot = buildVerifiedRulePackSnapshot(allLaws, activeRulePack.version);
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tradeflow-rule-pack-${snapshot.version}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setImportStatus(
      isAr
        ? `تم تصدير نسخة القوانين المثبّتة (${snapshot.ruleCount} قاعدة · البصمة: ${snapshot.checksum}).`
        : `Exported verified rule-pack snapshot (${snapshot.ruleCount} rules · checksum: ${snapshot.checksum}).`
    );
  };

  const handleLawJsonUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      // Validate integrity if file is a checksummed TradeFlow offline snapshot
      try {
        const parsedRaw = JSON.parse(text) as Record<string, unknown>;
        if (parsedRaw && parsedRaw.schema === 'tradeflow.rule_pack_snapshot.v1') {
          const check = verifyRulePackSnapshotChecksum(parsedRaw);
          if (!check.valid) {
            setImportStatus(
              isAr
                ? `تم رفض الملف: فشل التحقق من بصمة سلامة القوانين (${check.reason}).`
                : `Import rejected: snapshot integrity checksum failed (${check.reason}).`
            );
            return;
          }
          const lawsList = parsedRaw.laws as CustomsLawRule[];
          onImportLawsJson(lawsList);
          setFilterMode('all');
          setImportStatus(
            isAr
              ? `تم التحقق من البصمة (${check.computedChecksum}) واستيراد ${lawsList.length} قاعدة قانونية مثبّتة محلياً.`
              : `Checksum verified (${check.computedChecksum}) — imported ${lawsList.length} verified rule(s) offline.`
          );
          return;
        }
      } catch {
        // Not a snapshot JSON; fall through to standard rule pack importer
      }

      const normalizedDraft = importRulePackFromJson(text, file.name, 'Imported JSON Draft');
      if (onStageDraftPack) {
        onStageDraftPack(normalizedDraft, file.name, true);
        setFilterMode('all');
        setImportStatus(
          isAr
            ? `تم استيراد ${normalizedDraft.draft_rule_pack.length} قاعدة بوضع مسودة غير مفعّلة بانتظار المراجعة البشرية، ودمجها بالمعرّف في الكتالوج المحلي.`
            : `Imported ${normalizedDraft.draft_rule_pack.length} rule(s) into inactive draft storage (DRAFT_INACTIVE_PENDING_HITL_REVIEW) deduplicated by rule_id — awaiting HITL approval in Settings.`
        );
      } else {
        const converted = convertDraftPackToCustomsLaws(normalizedDraft);
        onImportLawsJson(converted);
        setImportStatus(
          isAr
            ? `تم استيراد ${converted.length} قاعدة قانونية وتحديث التقييم محلياً.`
            : `Imported ${converted.length} regulatory rule(s) offline and re-evaluated shipments.`
        );
      }
    } catch (err) {
      setImportStatus(
        err instanceof Error
          ? err.message
          : isAr
          ? 'تعذر قراءة ملف JSON.'
          : 'Failed to parse JSON file.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const readinessBadge = (status: ReadinessStatus) => {
    if (status === 'COMPLIANT') {
      return {
        tone: 'border-emerald-300 bg-emerald-50 text-emerald-900',
        label: isAr ? 'مستوفٍ' : 'COMPLIANT',
      };
    }
    if (status === 'CONFLICT') {
      return {
        tone: 'border-red-300 bg-red-50 text-red-900',
        label: isAr ? 'تعارض / حظر' : 'CONFLICT',
      };
    }
    return {
      tone: 'border-amber-300 bg-amber-50 text-amber-900',
      label: isAr ? 'إجراء مطلوب' : 'ACTION REQUIRED',
    };
  };

  const renderLawCard = (law: CatalogLawItem) => {
    const borderTone = law.isDraftInactive
      ? 'border-amber-300 bg-amber-50/20'
      : law.severity === 'critical'
      ? 'border-red-300 bg-white'
      : law.severity === 'warning'
      ? 'border-amber-300 bg-white'
      : 'border-slate-200 bg-white';

    const role = classifyRuleJurisdictionRole(law);
    const roleLabel =
      role === 'export'
        ? isAr
          ? 'قانون التصدير'
          : 'Export Rule'
        : role === 'import'
        ? isAr
          ? 'قانون الاستيراد'
          : 'Import Rule'
        : isAr
        ? 'توافق عابر للحدود'
        : 'Cross-Border Rule';

    return (
      <article
        key={law.ruleId}
        className={`flex flex-col justify-between gap-4 rounded-xl border p-5 ${borderTone}`}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tabular font-bold text-slate-900">
                {law.ruleId}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">{roleLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? localizeJurisdictionAr(law.jurisdiction) : law.jurisdiction}</span>
            </div>
            {law.isDraftInactive ? (
              <span className="text-[11px] font-semibold text-amber-800">
                {isAr
                  ? localizeDraftStatusAr('DRAFT_INACTIVE_PENDING_HITL_REVIEW')
                  : 'DRAFT_INACTIVE_PENDING_HITL_REVIEW'}
              </span>
            ) : (
              law.isRecentUpdate && (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAr ? 'محدّث حديثاً' : 'Recently Updated'}
                </span>
              )
            )}
          </div>

          <h4 className="mt-2 text-base font-semibold text-slate-900">
            {isAr ? law.titleAr : law.titleEn}
          </h4>

          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {law.decisionRef && (
              <>
                <span className="font-medium text-slate-700">
                  {isAr
                    ? renderWithLtrIsoDates(localizeDecisionRefAr(law.decisionRef))
                    : law.decisionRef}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>
              {isAr ? 'ساري من:' : 'Effective:'}{' '}
              <span dir="ltr" className="inline-block font-mono-tabular">
                {law.effectiveDate}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr ? 'آخر تحديث:' : 'Last Updated:'}{' '}
              <span dir="ltr" className="inline-block font-mono-tabular">
                {law.lastUpdated}
              </span>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr ? 'البند الجمركي (HS):' : 'HS:'}{' '}
              <span className="font-mono-tabular">{law.hsPrefixes.join(', ')}</span>
            </span>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-slate-700">
            {isAr ? law.updateSummaryAr : law.updateSummaryEn}
          </p>

          {/* Required Docs for this rule */}
          <div className="mt-4">
            <div className="text-xs font-semibold text-slate-800">
              {isAr
                ? 'المستندات المطلوبة بموجب هذا القانون:'
                : 'Required Documents Under This Rule:'}
            </div>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {law.requiredDocs.map((docCat) => {
                const docState = shipment.documents.find((d) => d.category === docCat);
                const isPresent = Boolean(docState?.present);
                const isVerified = docState?.verification === 'verified';
                return (
                  <li
                    key={docCat}
                    className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                      isPresent && isVerified
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : isPresent
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-red-300 bg-red-50 text-red-900'
                    }`}
                  >
                    {isPresent && isVerified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : isPresent ? (
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {isAr
                        ? DOCUMENT_CATALOG[docCat].nameAr
                        : DOCUMENT_CATALOG[docCat].nameEn}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Verified Online Citations (when grounded by Gemini Search) */}
        {(law.verifiedCitations?.length || isSafeHttpUrl(law.officialUrl)) && (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-[11px]">
            {law.verificationStatus && (
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold ${
                  law.verificationStatus === 'verified_multi_source'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                    : 'border-sky-300 bg-sky-50 text-sky-900'
                }`}
              >
                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                {law.verificationStatus === 'verified_multi_source'
                  ? isAr
                    ? `موثق من ${law.sourceCount ?? 2} مصادر`
                    : `Verified (${law.sourceCount ?? 2} sources)`
                  : isAr
                  ? 'موثق من مصدر رسمي'
                  : 'Official Source Verified'}
              </span>
            )}
            {(law.verifiedCitations ?? [])
              .filter((c) => isSafeHttpUrl(c.url))
              .slice(0, 3)
              .map((cit) => (
                <a
                  key={cit.url}
                  href={cit.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900"
                >
                  <span className="max-w-[160px] truncate">{cit.domain || cit.title}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                </a>
              ))}
            {(!law.verifiedCitations || law.verifiedCitations.length === 0) &&
              isSafeHttpUrl(law.officialUrl) && (
                <a
                  href={law.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900"
                >
                  <span>{isAr ? 'المرجع الرسمي' : 'Official Reference'}</span>
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                </a>
              )}
          </div>
        )}

        {/* Action Steps to Prevent Hold */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">
          <div className="font-semibold text-slate-900">
            {isAr
              ? 'خطوات منع الحجز والتأخير الجمركي:'
              : 'Action Steps to Prevent Shipment Hold:'}
          </div>
          <p className="mt-1 leading-relaxed text-slate-700">
            {isAr ? law.actionGuidanceAr : law.actionGuidanceEn}
          </p>
        </div>
      </article>
    );
  };

  const { dualCountry } = evaluation;
  const originDisplay = shipment.fields.originCountry
    ? isAr
      ? localizeCountryOrBlocAr(shipment.fields.originCountry)
      : shipment.fields.originCountry
    : isAr
    ? 'بلد التصدير غير محدد'
    : 'Origin Unspecified';
  const destDisplay = shipment.fields.destinationCountry
    ? isAr
      ? localizeCountryOrBlocAr(shipment.fields.destinationCountry)
      : shipment.fields.destinationCountry
    : isAr
    ? 'بلد الاستيراد غير محدد'
    : 'Destination Unspecified';

  const groups: Array<{
    key: string;
    titleEn: string;
    titleAr: string;
    subtitleEn: string;
    subtitleAr: string;
    readiness: ReadinessStatus;
    rules: CustomsLawRule[];
  }> = [
    {
      key: 'export',
      titleEn: `1. Export Country Regulations (${originDisplay})`,
      titleAr: `١. لوائح بلد التصدير (${originDisplay})`,
      subtitleEn: dualCountry.exportSummaryEn,
      subtitleAr: dualCountry.exportSummaryAr,
      readiness: dualCountry.exportReadiness,
      rules: dualCountry.exportRules,
    },
    {
      key: 'import',
      titleEn: `2. Import Country Regulations (${destDisplay})`,
      titleAr: `٢. لوائح بلد الاستيراد (${destDisplay})`,
      subtitleEn: dualCountry.importSummaryEn,
      subtitleAr: dualCountry.importSummaryAr,
      readiness: dualCountry.importReadiness,
      rules: dualCountry.importRules,
    },
    {
      key: 'cross_border',
      titleEn: '3. Cross-Border & Document Consistency',
      titleAr: '٣. التوافق العابر للحدود وتطابق المستندات',
      subtitleEn: dualCountry.crossBorderSummaryEn,
      subtitleAr: dualCountry.crossBorderSummaryAr,
      readiness: dualCountry.crossBorderReadiness,
      rules: dualCountry.crossBorderRules,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Regulatory Controls */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-mono-tabular font-semibold text-slate-900">
                {shipment.fields.shipmentRef}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {shipment.fields.hsCode ? (
                  <>
                    HS <span className="font-mono-tabular">{shipment.fields.hsCode}</span>
                  </>
                ) : shipment.fields.purposeCode ? (
                  <>
                    Purpose <span className="font-mono-tabular">{shipment.fields.purposeCode}</span>
                  </>
                ) : (
                  'HS —'
                )}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-medium text-slate-900">
                <span>{originDisplay}</span>
                {isAr ? (
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                )}
                <span>{destDisplay}</span>
              </span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">
              {isAr
                ? 'محرك الامتثال المزدوج (بلد التصدير ← بلد الاستيراد) والتحديث الدوري'
                : 'Dual-Jurisdiction Compliance (Export → Import) & Regulatory Intelligence'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isAr
                ? 'يعمل بالكامل دون اتصال مع فحص دوري للإنترنت لتحديث القوانين والقرارات الجمركية والإرشادات.'
                : 'Works 100% offline from local storage, with periodic internet checks to sync customs circulars & decisions.'}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span className="font-semibold text-slate-800">
                {isAr ? 'حزمة القواعد النشطة:' : 'Active Rule Pack:'}
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {activeRulePack.version}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {isAr
                  ? renderWithLtrIsoDates(localizeDateRangeAr(activeRulePack.effectiveDateRange))
                  : activeRulePack.effectiveDateRange}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isAr
                  ? localizeSourceTypeAr(activeRulePack.sourceType)
                  : activeRulePack.sourceType}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-slate-500">
                {isAr ? 'البصمة:' : 'Checksum:'} <span dir="ltr">{localPackChecksum}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setFilterMode('matched')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterMode === 'matched'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr
                  ? `المطابقة للشحنة (${evaluation.matchedLaws.length})`
                  : `Matched to Shipment (${evaluation.matchedLaws.length})`}
              </button>
              <button
                type="button"
                data-testid="all-local-synced-laws-tab"
                onClick={() => setFilterMode('all')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  filterMode === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr
                  ? `جميع القوانين (${catalogLaws.length})`
                  : `All Local & Synced Laws (${catalogLaws.length})`}
              </button>
            </div>

            {onOpenRulePackSettings && (
              <button
                type="button"
                onClick={onOpenRulePackSettings}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'إدارة حزم القواعد' : 'Rule Pack Settings'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSimulateLawUpdate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
            >
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'محاكاة تحديث قانوني' : 'Simulate Law Update'}</span>
            </button>

            <button
              type="button"
              data-testid="export-laws-snapshot-btn"
              onClick={handleExportLawsSnapshot}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تصدير نسخة القوانين (.json)' : 'Export Snapshot (.json)'}</span>
            </button>

            <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap">
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'استيراد قوانين (.json)' : 'Import Laws (.json)'}</span>
              <input
                type="file"
                data-testid="import-laws-json-input"
                accept=".json,application/json"
                onChange={handleLawJsonUpload}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
          </div>
        </div>

        {/* Periodic Regulatory Sync & Verified Live Audit Bar */}
        <div
          data-testid="regulatory-sync-bar"
          className={`flex flex-col gap-3 rounded-xl border p-4 transition-colors ${
            syncState.status === 'offline' || syncState.status === 'error'
              ? 'border-amber-300 bg-amber-50/70 text-amber-950'
              : syncState.status === 'synced'
              ? 'border-emerald-300 bg-emerald-50/60 text-emerald-950'
              : 'border-slate-200 bg-slate-50/80 text-slate-900'
          }`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex items-start gap-3 text-xs">
              {syncState.status === 'offline' ? (
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
              ) : syncState.status === 'synced' && syncState.verifiedAudit ? (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              ) : (
                <Globe2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span>
                    {isAr
                      ? 'التحديث والتدقيق الذكي للقوانين والقرارات الجمركية (بحث ومقارنة المصادر الرسمية)'
                      : 'Verified Regulatory Intelligence & Periodic Online Sync'}
                  </span>
                  {syncState.verifiedAudit && (
                    <span className="font-mono-tabular rounded border border-emerald-400/60 bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                      {isAr
                        ? `${syncState.verifiedAudit.verifiedCount} موثق · ${syncState.verifiedAudit.filteredOutCount} مستبعد`
                        : `${syncState.verifiedAudit.verifiedCount} verified · ${syncState.verifiedAudit.filteredOutCount} filtered`}
                    </span>
                  )}
                </div>

                <p className="mt-1 leading-relaxed opacity-90">
                  {syncState.status === 'checking'
                    ? syncState.syncStage === 'auditing'
                      ? isAr
                        ? 'المرحلة ٢/٣: جارٍ مقارنة القوانين المرشحة وتدقيقها عبر مصادر رسمية متعددة في الخلفية...'
                        : 'Stage 2/3: Cross-checking candidate regulations across multiple official sources...'
                      : syncState.syncStage === 'filtering'
                      ? isAr
                        ? 'المرحلة ٣/٣: جارٍ استبعاد البنود غير الموثقة وتجهيز النتائج المصدق عليها فقط...'
                        : 'Stage 3/3: Filtering out unverified claims and keeping source-grounded rulings only...'
                      : isAr
                      ? 'المرحلة ١/٣: جارٍ البحث في المصادر الجمركية والحكومية الرسمية بناءً على مستندات الشحنة...'
                      : 'Stage 1/3: Searching official customs & trade authorities for this shipment...'
                    : isAr
                    ? syncState.messageAr
                    : syncState.messageEn}
                </p>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[11px] opacity-80">
                  {syncState.lastCheckedAt && (
                    <span>
                      {isAr ? 'آخر فحص:' : 'Last Check:'}{' '}
                      {syncState.lastCheckedAt.slice(0, 16).replace('T', ' ')} UTC
                    </span>
                  )}
                  <span>
                    {isAr ? 'المسار:' : 'Corridor:'} {originDisplay} {isAr ? '←' : '→'} {destDisplay}
                    {shipment.fields.hsCode ? ` · HS ${shipment.fields.hsCode}` : ''}
                  </span>
                  {syncState.verifiedAudit?.cached && (
                    <span>
                      {isAr ? 'نتيجة محفوظة مؤقتاً (قابلة للتحديث الفوري)' : 'Cached audit (refresh anytime)'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onToggleAutoSyncOnline && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={syncState.autoSyncOnlineEnabled !== false}
                    onChange={(e) => onToggleAutoSyncOnline(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                  />
                  <span>{isAr ? 'تحديث تلقائي عند الاتصال' : 'Auto-sync online'}</span>
                </label>
              )}

              {onChangeEngineMode && (
                <>
                  <label htmlFor="sync-engine-mode-select" className="sr-only">
                    {isAr ? 'محرك البحث والتحقق' : 'Verification Engine Mode'}
                  </label>
                  <select
                    id="sync-engine-mode-select"
                    data-testid="sync-engine-mode-select"
                    aria-label={isAr ? 'محرك البحث والتحقق' : 'Verification Engine Mode'}
                    value={syncState.engineMode || 'keyless'}
                    onChange={(e) =>
                      onChangeEngineMode(e.target.value as RegulatoryEngineMode)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="keyless">
                      {isAr ? 'بدون مفتاح (بلا حدود)' : 'Keyless Direct (Unlimited)'}
                    </option>
                    <option value="auto">
                      {isAr ? 'تلقائي (ذكي + احتياطي)' : 'Auto (Gemini + Keyless)'}
                    </option>
                    <option value="gemini">
                      {isAr ? 'Gemini Search (بمفتاح)' : 'Gemini Search (API Key)'}
                    </option>
                  </select>
                </>
              )}

              <label htmlFor="sync-interval-select" className="sr-only">
                {isAr ? 'فترة الفحص الدوري' : 'Sync Check Interval'}
              </label>
              <select
                id="sync-interval-select"
                aria-label={isAr ? 'فترة الفحص الدوري' : 'Sync Check Interval'}
                value={syncState.intervalHours}
                onChange={(e) =>
                  onChangeSyncInterval(Number(e.target.value) as 6 | 12 | 24)
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value={6}>{isAr ? 'كل ٦ ساعات' : 'Every 6h'}</option>
                <option value={12}>{isAr ? 'كل ١٢ ساعة' : 'Every 12h'}</option>
                <option value={24}>{isAr ? 'كل ٢٤ ساعة' : 'Every 24h'}</option>
              </select>

              <button
                type="button"
                data-testid="instant-verified-sync-btn"
                onClick={() =>
                  onRunVerifiedGeminiSync
                    ? onRunVerifiedGeminiSync(true)
                    : onCheckOnlineUpdates()
                }
                disabled={syncState.status === 'checking'}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${syncState.status === 'checking' ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {syncState.status === 'checking'
                    ? isAr
                      ? 'جارٍ البحث والتدقيق...'
                      : 'Searching & Auditing...'
                    : isAr
                    ? 'تحديث فوري ومدقق'
                    : 'Instant Verified Sync'}
                </span>
              </button>

              {onRunVerifiedGeminiSync && (
                <button
                  type="button"
                  onClick={onCheckOnlineUpdates}
                  disabled={syncState.status === 'checking'}
                  title={
                    isAr
                      ? 'فحص التحديث المحلي / الموجز دون الاتصال'
                      : 'Check offline/local regulatory feed'
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                >
                  <span>{isAr ? 'موجز محلي' : 'Local Feed'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Background-Audited Progress Strip */}
          {syncState.status === 'checking' && (
            <div className="grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-[11px] font-medium">
              {[
                { key: 'searching', ar: '١. البحث في المصادر الرسمية', en: '1. Search Official Sources' },
                { key: 'auditing', ar: '٢. المقارنة والتحقق المتقاطع', en: '2. Cross-Source Audit' },
                { key: 'filtering', ar: '٣. تصفية الموثق فقط', en: '3. Filter Verified Only' },
              ].map((st, idx) => {
                const order = { idle: 0, searching: 1, auditing: 2, filtering: 3, done: 4 };
                const currentStep = order[syncState.syncStage || 'searching'];
                const active = currentStep === idx + 1;
                const done = currentStep > idx + 1;
                return (
                  <div
                    key={st.key}
                    className={`rounded-md border px-2.5 py-1.5 ${
                      done
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : active
                        ? 'border-slate-900 bg-white text-slate-900'
                        : 'border-slate-200 bg-white/60 text-slate-500'
                    }`}
                  >
                    {isAr ? st.ar : st.en}
                  </div>
                );
              })}
            </div>
          )}

          {/* Verified-Only Search Audit Results */}
          {syncState.verifiedAudit && syncState.status !== 'checking' && (
            <div className="flex flex-col gap-3 border-t border-slate-200/80 pt-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs leading-relaxed text-slate-800">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-semibold">
                      {isAr ? 'ملخص التدقيق الخلفي:' : 'Background Audit Summary:'}
                    </span>
                    <span className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      {syncState.verifiedAudit.engineUsed === 'gemini_search_grounded'
                        ? isAr
                          ? 'مدقق عبر Gemini Search'
                          : 'Gemini Search Grounded'
                        : isAr
                        ? 'بحث رسمي مباشر — بدون مفتاح API'
                        : 'Keyless Direct Official Feeds'}
                    </span>
                  </div>
                  {isAr
                    ? syncState.verifiedAudit.auditSummaryAr
                    : syncState.verifiedAudit.auditSummaryEn}
                </div>
                {syncState.verifiedAudit.verifiedRules.length > 0 &&
                  onStageVerifiedRulesAsDraft && (
                    <button
                      type="button"
                      onClick={() =>
                        onStageVerifiedRulesAsDraft(syncState.verifiedAudit!.verifiedRules)
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 whitespace-nowrap"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {isAr
                          ? `إضافة الكل كمسودة للمراجعة (${syncState.verifiedAudit.verifiedRules.length})`
                          : `Stage All as Draft (${syncState.verifiedAudit.verifiedRules.length})`}
                      </span>
                    </button>
                  )}
              </div>

              {syncState.verifiedAudit.verifiedRules.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="text-slate-600">
                    {isAr ? 'مقارنة ذكية مع القوانين المخزّنة:' : 'Smart Diff vs Stored Laws:'}
                  </span>
                  <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-900">
                    {isAr ? `جديد: ${verifiedDiff.newCount}` : `New: ${verifiedDiff.newCount}`}
                  </span>
                  <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900">
                    {isAr
                      ? `تعديل: ${verifiedDiff.amendedCount}`
                      : `Amended: ${verifiedDiff.amendedCount}`}
                  </span>
                  <span className="rounded border border-violet-300 bg-violet-50 px-2 py-0.5 text-violet-900">
                    {isAr
                      ? `استبدال: ${verifiedDiff.supersedesCount}`
                      : `Supersedes: ${verifiedDiff.supersedesCount}`}
                  </span>
                  <span className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-slate-700">
                    {isAr
                      ? `مكرر: ${verifiedDiff.duplicateCount}`
                      : `Duplicate: ${verifiedDiff.duplicateCount}`}
                  </span>
                </div>
              )}

              {syncState.verifiedAudit.verifiedRules.length > 0 && (
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                  {syncState.verifiedAudit.verifiedRules.map((vr) => {
                    const diff = verifiedDiff.byIncomingId.get(vr.ruleId);
                    const diffCls = diff?.classification ?? 'NEW';
                    const diffTone =
                      diffCls === 'AMENDED'
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : diffCls === 'SUPERSEDES'
                        ? 'border-violet-300 bg-violet-50 text-violet-900'
                        : diffCls === 'DUPLICATE'
                        ? 'border-slate-300 bg-slate-100 text-slate-700'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-900';
                    const actionLabel =
                      diffCls === 'DUPLICATE'
                        ? isAr
                          ? 'موجود ومطابق'
                          : 'Already Stored'
                        : diffCls === 'AMENDED'
                        ? isAr
                          ? 'تطبيق التعديل'
                          : 'Apply Amendment'
                        : diffCls === 'SUPERSEDES'
                        ? isAr
                          ? 'اعتماد الاستبدال'
                          : 'Apply Replacement'
                        : isAr
                        ? 'اعتماد وتطبيق'
                        : 'Approve & Apply';

                    return (
                      <div
                        key={vr.ruleId}
                        className={`flex flex-col justify-between gap-2.5 rounded-lg border bg-white p-3.5 text-xs text-slate-900 ${
                          diffCls === 'DUPLICATE'
                            ? 'border-slate-200 opacity-90'
                            : diffCls === 'AMENDED'
                            ? 'border-amber-200'
                            : diffCls === 'SUPERSEDES'
                            ? 'border-violet-200'
                            : 'border-emerald-200'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-mono-tabular font-bold text-slate-900">
                              {vr.ruleId}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {diff && (
                                <span
                                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${diffTone}`}
                                >
                                  {isAr ? diff.labelAr : diff.labelEn}
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                  vr.verificationStatus === 'verified_multi_source'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                    : 'border-sky-300 bg-sky-50 text-sky-900'
                                }`}
                              >
                                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                {vr.verificationStatus === 'verified_multi_source'
                                  ? isAr
                                    ? `مدقق (${vr.sourceCount ?? 2} مصادر)`
                                    : `Multi-Source (${vr.sourceCount ?? 2})`
                                  : isAr
                                  ? 'مصدر رسمي موثق'
                                  : 'Official Source'}
                              </span>
                            </div>
                          </div>
                          <div className="mt-1 font-semibold text-slate-900">
                            {isAr ? vr.titleAr : vr.titleEn}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600">
                            {isAr
                              ? renderWithLtrIsoDates(localizeDecisionRefAr(vr.decisionRef))
                              : vr.decisionRef}{' '}
                            · {isAr ? 'ساري من:' : 'Effective:'}{' '}
                            <span dir="ltr" className="inline-block font-mono-tabular">
                              {vr.effectiveDate}
                            </span>
                          </div>
                          {diff && diffCls !== 'NEW' && (
                            <div className="mt-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700">
                              {isAr ? renderWithLtrIsoDates(diff.detailAr) : diff.detailEn}
                            </div>
                          )}
                          <p className="mt-1.5 leading-relaxed text-slate-700">
                            {isAr
                              ? renderWithLtrIsoDates(vr.updateSummaryAr)
                              : vr.updateSummaryEn}
                          </p>
                          {(vr.verificationNoteAr || vr.verificationNoteEn) && (
                            <p className="mt-1 rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
                              {isAr ? vr.verificationNoteAr : vr.verificationNoteEn}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(vr.verifiedCitations ?? [])
                              .filter((c) => isSafeHttpUrl(c.url))
                              .slice(0, 3)
                              .map((cit) => (
                                <a
                                  key={cit.url}
                                  href={cit.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-slate-400 hover:text-slate-900"
                                >
                                  <span className="max-w-[130px] truncate">
                                    {cit.domain || cit.title}
                                  </span>
                                  <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                </a>
                              ))}
                          </div>

                          {onApplyVerifiedRule && (
                            <button
                              type="button"
                              onClick={() => onApplyVerifiedRule(vr)}
                              className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                                diffCls === 'DUPLICATE'
                                  ? 'border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                                  : diffCls === 'AMENDED'
                                  ? 'bg-amber-700 text-white hover:bg-amber-800'
                                  : diffCls === 'SUPERSEDES'
                                  ? 'bg-violet-700 text-white hover:bg-violet-800'
                                  : 'bg-emerald-700 text-white hover:bg-emerald-800'
                              }`}
                            >
                              {actionLabel}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {syncState.verifiedAudit.portalChecks &&
                syncState.verifiedAudit.portalChecks.length > 0 && (() => {
                  const safePortals = syncState.verifiedAudit!.portalChecks!.filter((p) =>
                    isSafeHttpUrl(p.url)
                  );
                  const groups: Array<{
                    role: 'export' | 'import' | 'cross_border';
                    titleAr: string;
                    titleEn: string;
                    items: typeof safePortals;
                  }> = (
                    [
                      {
                        role: 'export' as const,
                        titleAr: `جهة الصادر (${originDisplay}):`,
                        titleEn: `Export Side (${originDisplay}):`,
                        items: safePortals.filter((p) => p.role === 'export'),
                      },
                      {
                        role: 'import' as const,
                        titleAr: `جهة الوارد (${destDisplay}):`,
                        titleEn: `Import Side (${destDisplay}):`,
                        items: safePortals.filter((p) => p.role === 'import'),
                      },
                      {
                        role: 'cross_border' as const,
                        titleAr: 'مرجعيات دولية:',
                        titleEn: 'International Baselines:',
                        items: safePortals.filter((p) => p.role === 'cross_border'),
                      },
                    ]
                  ).filter((g) => g.items.length > 0);

                  return (
                    <div className="flex flex-col gap-1.5 text-[11px] text-slate-600">
                      <div className="font-semibold text-slate-700">
                        {isAr
                          ? 'حالة البوابات الجمركية الرسمية حسب جهة الصادر والوارد:'
                          : 'Official Customs Portals by Export / Import Side:'}
                      </div>
                      {groups.map((grp) => (
                        <div key={grp.role} className="flex flex-wrap items-center gap-1.5">
                          <span className="min-w-[115px] font-medium text-slate-700">
                            {isAr ? grp.titleAr : grp.titleEn}
                          </span>
                          {grp.items.map((p) => (
                            <a
                              key={p.id}
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={isAr ? p.nameAr : p.nameEn}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                                p.reachable
                                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                                  : 'border-slate-300 bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              <span aria-hidden="true">{p.reachable ? '●' : '○'}</span>
                              <span>{p.domain}</span>
                              <span className="opacity-70">({regionLabel(p.region)})</span>
                              <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      ))}
                    </div>
                  );
                })()}

              {syncState.verifiedAudit.uniqueSources.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-700">
                    {isAr ? 'المصادر الموثقة المستخدمة:' : 'Verified Grounding Sources:'}
                  </span>
                  {syncState.verifiedAudit.uniqueSources
                    .filter((s) => isSafeHttpUrl(s.url))
                    .slice(0, 8)
                    .map((s) => (
                      <a
                        key={s.url}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-slate-400"
                      >
                        <span className="max-w-[160px] truncate">{s.title || s.domain}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Expandable 4-Continent Global Official Portals Directory */}
          <div className="border-t border-slate-200/80 pt-2.5">
            <button
              type="button"
              data-testid="toggle-global-portals-btn"
              onClick={() => setShowGlobalPortals((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 hover:text-slate-900"
            >
              <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {showGlobalPortals
                  ? isAr
                    ? 'إخفاء دليل البوابات الجمركية العالمية (أوروبا · أمريكا · أفريقيا · آسيا)'
                    : 'Hide Global Customs Portals Directory (Europe · Americas · Africa · Asia)'
                  : isAr
                  ? 'عرض دليل البوابات الجمركية العالمية (أوروبا · أمريكا · أفريقيا · آسيا · دولي)'
                  : 'Browse Global Customs Portals Directory (Europe · Americas · Africa · Asia · Global)'}
              </span>
            </button>

            {showGlobalPortals && (
              <div
                data-testid="global-portals-directory"
                className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5"
              >
                {(['europe', 'americas', 'africa', 'asia', 'international'] as PortalRegion[]).map(
                  (reg) => (
                    <div
                      key={reg}
                      className="flex flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2.5"
                    >
                      <div className="text-[11px] font-bold text-slate-900">
                        {regionLabel(reg)} ({portalsByRegion[reg].length})
                      </div>
                      <div className="flex flex-col gap-1">
                        {portalsByRegion[reg]
                          .filter((p) => isSafeHttpUrl(p.url))
                          .map((p) => (
                            <a
                              key={p.id}
                              href={p.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-[10px] text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <span className="truncate">{isAr ? p.nameAr : p.nameEn}</span>
                              <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                            </a>
                          ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {importStatus && (
        <div className="rounded-lg border border-emerald-500 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {importStatus}
        </div>
      )}

      {sanctionsPanel}

      {/* Dual-Country Summary Cards */}
      {filterMode === 'matched' && (
        <section
          aria-label={isAr ? 'ملخص الامتثال المزدوج' : 'Dual-Country Compliance Summary'}
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
        >
          {groups.map((g) => {
            const badge = readinessBadge(g.readiness);
            return (
              <div
                key={g.key}
                className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {isAr ? g.titleAr : g.titleEn}
                  </h3>
                  <span
                    className={`shrink-0 rounded border px-2 py-0.5 text-[11px] font-bold ${badge.tone}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600">
                  {isAr ? g.subtitleAr : g.subtitleEn}
                </p>
              </div>
            );
          })}
        </section>
      )}

      {/* Matched Laws Grouped by Jurisdiction OR Full Rules Catalog */}
      {filterMode === 'matched' ? (
        evaluation.matchedLaws.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <Scale className="mx-auto mb-2 h-8 w-8 text-slate-400" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-800">
              {isAr
                ? 'لا توجد قوانين مطابقة بعد. أدخل بلد التصدير وبلد الاستيراد ورمز HS/الغرض في شاشة الاستلام.'
                : 'No specific customs laws matched yet. Enter Origin Country, Destination Country, and HS/Purpose Code in Intake & Review.'}
            </p>
            <button
              type="button"
              onClick={onBackToIntake}
              className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {isAr ? 'العودة لتعديل بيانات الشحنة' : 'Return to Shipment Fields'}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {groups.map((group) => (
              <section key={group.key} className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {isAr ? group.titleAr : group.titleEn}{' '}
                    <span className="font-mono-tabular font-normal text-slate-500">
                      ({group.rules.length})
                    </span>
                  </h3>
                  <span className="text-xs text-slate-600">
                    {isAr ? group.subtitleAr : group.subtitleEn}
                  </span>
                </div>
                {group.key === 'cross_border' && evaluation.crossDocComparisons.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">
                      {isAr
                        ? 'فحص التطابق عبر مستندات الملف المرفوع'
                        : 'Uploaded Packet Cross-Document Checks'}
                    </div>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {evaluation.crossDocComparisons.map((cmp) => (
                        <div
                          key={cmp.id}
                          className={`rounded-lg border px-3 py-2 text-xs ${
                            cmp.status === 'MISMATCH'
                              ? 'border-red-400 bg-red-50 text-red-950'
                              : cmp.status === 'MATCHED'
                              ? 'border-emerald-300 bg-emerald-50/50 text-emerald-950'
                              : 'border-slate-200 bg-slate-50 text-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-semibold">
                            <span>{isAr ? cmp.labelAr : cmp.labelEn}</span>
                            <span className="font-mono-tabular text-[11px]">
                              {cmp.status === 'MISMATCH'
                                ? isAr
                                  ? 'تعارض'
                                  : 'MISMATCH'
                                : cmp.status === 'MATCHED'
                                ? isAr
                                  ? 'متطابق'
                                  : 'MATCHED'
                                : isAr
                                ? 'مصدر واحد'
                                : 'SINGLE DOC'}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] opacity-90">
                            {cmp.valuesByDoc
                              .map(
                                (v) =>
                                  `${isAr ? v.docNameAr : v.docNameEn} (${
                                    isAr ? localizeSectionLabelAr(v.sectionLabel) : v.sectionLabel
                                  }): ${v.value}`
                              )
                              .join(' · ')}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {group.rules.length === 0 ? (
                  <p className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
                    {isAr
                      ? 'لا توجد قواعد خاصة مطابقة لهذه الفئة بناءً على بيانات الشحنة الحالية.'
                      : 'No additional jurisdiction-specific rules triggered for this group based on current shipment data.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    {group.rules.map(renderLawCard)}
                  </div>
                )}
              </section>
            ))}
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {catalogLaws.map(renderLawCard)}
        </div>
      )}
    </div>
  );
}
