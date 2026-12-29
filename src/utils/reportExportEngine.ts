import { BASELINE_RULE_PACK_META } from '../data/draftRulePackSeed';
import { DOCUMENT_CATALOG } from '../data/demoShipments';
import {
  ActiveRulePackMetadata,
  AuditRecord,
  ComplianceEvaluation,
  DocumentCategory,
  Language,
  OperatorRole,
  ShipmentRecord,
} from '../types/tradeflow';

import {
  AdvisoryDecisionRecord,
  AdvisoryNotice,
  deriveOcrTelemetryForShipment,
  summarizeOcrPerformance,
} from '../modules/advisoryGate';

export interface IndicativeDutyEstimate {
  hsOrPurposeCode: string;
  customsValue: number;
  currency: string;
  dutyRatePercent: number;
  estimatedDuty: number;
  vatRatePercent: number;
  estimatedVat: number;
  totalEstimatedTaxes: number;
  tariffBandEn: string;
  tariffBandAr: string;
  disclaimerEn: string;
  disclaimerAr: string;
}

export interface RogueDocumentFinding {
  fileName: string;
  detectedCategoryLabelEn: string;
  detectedCategoryLabelAr: string;
  reasonEn: string;
  reasonAr: string;
}

export interface OcrWarningFinding {
  fileName: string;
  severity: 'warning' | 'error';
  messageEn: string;
  messageAr: string;
}

export interface PrioritizedActionItem {
  order: number;
  priority: 'CRITICAL' | 'REQUIRED' | 'RECOMMENDED';
  timeframeEn: string;
  timeframeAr: string;
  actionEn: string;
  actionAr: string;
  sourceCode?: string;
}

export interface EmbeddedReportImage {
  id: string;
  fileName: string;
  categoryLabelEn: string;
  categoryLabelAr: string;
  extractionStatusLabelEn: string;
  extractionStatusLabelAr: string;
  dataUrl: string;
}

export interface AdvisoryDecisionReportEntry {
  noticeId: string;
  title: string;
  jurisdiction: string;
  status: AdvisoryNotice['status'];
  reviewer: string;
  reason: string;
  disclaimer: string;
}

export interface UnifiedBrokerReportModel {
  lang: Language;
  generatedAtIso: string;
  generatedByRole: OperatorRole;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  acidNumber: string;
  riskScore: number; // 0-100 (higher = riskier)
  riskBandEn: string;
  riskBandAr: string;
  verdictLabelEn: string;
  verdictLabelAr: string;
  signOffStatusEn: string;
  signOffStatusAr: string;
  dutyEstimate: IndicativeDutyEstimate;
  uploadedFilesSummary: Array<{
    fileName: string;
    categoryEn: string;
    categoryAr: string;
    statusEn: string;
    statusAr: string;
    extractedCount: number;
  }>;
  emptyMandatoryFields: Array<{ key: string; labelEn: string; labelAr: string }>;
  rogueDocuments: RogueDocumentFinding[];
  ocrWarnings: OcrWarningFinding[];
  prioritizedActions: PrioritizedActionItem[];
  brokerGate: {
    status: 'AUTHORIZED' | 'CONDITIONAL_OVERRIDE' | 'HOLD';
    bannerEn: string;
    bannerAr: string;
    detailEn: string;
    detailAr: string;
  };
  auditEvents: AuditRecord[];
  embeddedImages: EmbeddedReportImage[];
  activeRulePack: ActiveRulePackMetadata;
  ocrSummary: ReturnType<typeof summarizeOcrPerformance>;
  advisoryDecisions: AdvisoryDecisionReportEntry[];
}

function getCategoryLabels(cat?: DocumentCategory | null): { en: string; ar: string } {
  if (cat && DOCUMENT_CATALOG[cat]) {
    return { en: DOCUMENT_CATALOG[cat].nameEn, ar: DOCUMENT_CATALOG[cat].nameAr };
  }
  return { en: 'Unclassified Document', ar: 'مستند غير مصنف' };
}

export function extractAcidNumber(shipment: ShipmentRecord): string {
  const declDoc = shipment.documents.find((d) => d.category === 'customs_declaration');
  if (declDoc?.referenceNumber?.trim()) {
    return declDoc.referenceNumber.trim();
  }
  const declSeg = shipment.documentSegments?.find((s) => s.category === 'customs_declaration');
  if (declSeg?.referenceNumber?.trim()) {
    return declSeg.referenceNumber.trim();
  }
  for (const file of shipment.uploadedFiles) {
    const match = file.extractedTextSnippet.match(
      /(?:acid\s*(?:no|number|#)?|رقم\s*acid)\s*[:\-=#]?\s*([A-Z0-9\-]{6,22})/i
    );
    if (match?.[1]) return match[1].trim();
  }
  return '—';
}

export function computeBrokerRiskAndDutyEstimate(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation
): {
  riskScore: number;
  riskBandEn: string;
  riskBandAr: string;
  dutyEstimate: IndicativeDutyEstimate;
} {
  const { fields } = shipment;
  const errorCount = evaluation.issues.filter((i) => i.severity === 'error').length;
  const warningCount = evaluation.issues.filter((i) => i.severity === 'warning').length;
  const missingDocsCount = evaluation.missingRequiredDocs.length;
  const schedulePenalty =
    evaluation.schedule.urgency === 'OVERDUE'
      ? 22
      : evaluation.schedule.urgency === 'CRITICAL'
      ? 14
      : evaluation.schedule.urgency === 'WARNING'
      ? 7
      : 0;

  let rawRisk =
    (100 - evaluation.scorePercent) * 0.55 +
    errorCount * 14 +
    warningCount * 5 +
    missingDocsCount * 6 +
    schedulePenalty;

  if (evaluation.verdict === 'READY' && errorCount === 0 && missingDocsCount === 0) {
    rawRisk = Math.min(rawRisk, 15);
  }
  const riskScore = Math.max(0, Math.min(100, Math.round(rawRisk)));

  const riskBandEn =
    riskScore >= 70
      ? 'HIGH / CRITICAL RISK'
      : riskScore >= 35
      ? 'MEDIUM RISK'
      : 'LOW RISK';
  const riskBandAr =
    riskScore >= 70
      ? 'مخاطر مرتفعة / حرجة'
      : riskScore >= 35
      ? 'مخاطر متوسطة'
      : 'مخاطر منخفضة';

  // Indicative HS / Duty & VAT estimation
  const cleanHs = fields.hsCode.replace(/[^0-9]/g, '');
  const isService =
    Boolean(fields.isServiceInvoice) ||
    (Boolean(fields.purposeCode?.trim()) && cleanHs.length === 0);
  const dest = `${fields.destinationCountry} ${fields.destinationPort}`.toLowerCase();

  let dutyRatePercent = 5;
  let tariffBandEn = 'Standard Industrial / General MFN Goods (Est. 5%)';
  let tariffBandAr = 'بضائع صناعية / عامة قياسية (نسبة استرشادية ٥٪)';

  if (isService) {
    dutyRatePercent = 0;
    tariffBandEn = 'Cross-Border Services (0% Customs Duty — Reverse-Charge VAT Applicable)';
    tariffBandAr = 'خدمات عابرة للحدود (٠٪ رسوم جمركية — تخضع لضريبة القيمة المضافة العكسية)';
  } else if (cleanHs.startsWith('8544')) {
    dutyRatePercent = 5;
    tariffBandEn = 'HS 8544 Insulated Conductors & Power Cables (Est. 5% / PAFTA 0% if Eligible)';
    tariffBandAr = 'البند ٨٥٤٤ كابلات وموصلات كهربائية (٥٪ قياسي / ٠٪ باتفاقية تيسير عربية)';
  } else if (cleanHs.startsWith('84') || cleanHs.startsWith('85')) {
    dutyRatePercent = 5;
    tariffBandEn = 'Ch. 84–85 Electrical & Industrial Machinery (Est. 5%)';
    tariffBandAr = 'الفصل ٨٤–٨٥ آلات ومعدات كهربائية وصناعية (نسبة استرشادية ٥٪)';
  } else if (cleanHs.startsWith('07') || cleanHs.startsWith('08')) {
    dutyRatePercent = 2;
    tariffBandEn = 'Ch. 07–08 Agricultural Produce (Est. 0–2% Preferential)';
    tariffBandAr = 'الفصل ٠٧–٠٨ منتجات زراعية (٠–٢٪ تفضيلي)';
  } else if (cleanHs.startsWith('39') || cleanHs.startsWith('73')) {
    dutyRatePercent = 5;
    tariffBandEn = 'Ch. 39 / 73 Plastics & Steel Articles (Est. 5%)';
    tariffBandAr = 'الفصل ٣٩ / ٧٣ لدائن ومصنوعات حديدية (٥٪ استرشادي)';
  } else if (!cleanHs) {
    dutyRatePercent = 5;
    tariffBandEn = 'Pending HS Code Classification (Indicative 5% Baseline)';
    tariffBandAr = 'بانتظار تصنيف رمز النظام المنسق (تقدير مبدئي ٥٪)';
  }

  let vatRatePercent = 14;
  if (/\b(uae|united arab emirates|dubai|jebel ali|abu dhabi)\b/i.test(dest)) {
    vatRatePercent = 5;
  } else if (/\b(ksa|saudi|jeddah|dammam|riyadh)\b/i.test(dest)) {
    vatRatePercent = 15;
  } else if (/\b(germany|eu|rotterdam|hamburg|france|netherlands|italy|spain)\b/i.test(dest)) {
    vatRatePercent = 19;
  } else if (/\b(egypt|alexandria|cairo|sokhna)\b/i.test(dest)) {
    vatRatePercent = 14;
  } else if (/\b(uk|united kingdom|london)\b/i.test(dest)) {
    vatRatePercent = 20;
  }

  const customsValue = fields.invoiceTotal ?? fields.packingListValue ?? 0;
  const currency = fields.invoiceCurrency || 'USD';
  const estimatedDuty = Math.round(customsValue * (dutyRatePercent / 100) * 100) / 100;
  const estimatedVat =
    Math.round((customsValue + estimatedDuty) * (vatRatePercent / 100) * 100) / 100;
  const totalEstimatedTaxes = Math.round((estimatedDuty + estimatedVat) * 100) / 100;

  return {
    riskScore,
    riskBandEn,
    riskBandAr,
    dutyEstimate: {
      hsOrPurposeCode: fields.hsCode || fields.purposeCode || 'N/A',
      customsValue,
      currency,
      dutyRatePercent,
      estimatedDuty,
      vatRatePercent,
      estimatedVat,
      totalEstimatedTaxes,
      tariffBandEn,
      tariffBandAr,
      disclaimerEn:
        'Indicative HS duty & VAT estimate only; final customs valuation, preferential exemption (PAFTA/EUR.1), and tax assessment are determined by the clearing customs authority.',
      disclaimerAr:
        'تقدير استرشادي للرسوم الجمركية وضريبة القيمة المضافة فقط؛ يخضع التقييم النهائي والإعفاءات التفضيلية (تيسير/يورو١) للسلطة الجمركية المختصة.',
    },
  };
}

function normRefToken(v?: string | null): string {
  return (v || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}

export function detectRogueOrCrossShipmentDocuments(
  shipment: ShipmentRecord
): RogueDocumentFinding[] {
  const findings: RogueDocumentFinding[] = [];
  const primaryInv = normRefToken(shipment.fields.invoiceNumber);
  const primaryRef = normRefToken(shipment.fields.shipmentRef);
  const primaryExp = (shipment.fields.exporterName || '').trim().toLowerCase();
  const primaryImp = (shipment.fields.importerName || '').trim().toLowerCase();

  for (const file of shipment.uploadedFiles) {
    const cat = getCategoryLabels(file.detectedCategory);
    const fInv = normRefToken(file.detectedFields.invoiceNumber);
    const fExp = (file.detectedFields.exporterName || '').trim().toLowerCase();
    const fImp = (file.detectedFields.importerName || '').trim().toLowerCase();

    if (fInv && primaryInv && fInv !== primaryInv && fInv !== primaryRef) {
      findings.push({
        fileName: file.name,
        detectedCategoryLabelEn: cat.en,
        detectedCategoryLabelAr: cat.ar,
        reasonEn: `Cross-shipment / rogue invoice reference detected (${file.detectedFields.invoiceNumber} ≠ shipment invoice ${shipment.fields.invoiceNumber}).`,
        reasonAr: `تم رصد مستند قد يتبع شحنة أخرى: رقم الفاتورة (${file.detectedFields.invoiceNumber}) يختلف عن فاتورة الشحنة (${shipment.fields.invoiceNumber}).`,
      });
      continue;
    }

    if (
      fExp &&
      primaryExp &&
      !primaryExp.includes(fExp.slice(0, 6)) &&
      !fExp.includes(primaryExp.slice(0, 6))
    ) {
      findings.push({
        fileName: file.name,
        detectedCategoryLabelEn: cat.en,
        detectedCategoryLabelAr: cat.ar,
        reasonEn: `Party mismatch / possible rogue file: Exporter "${file.detectedFields.exporterName}" differs from "${shipment.fields.exporterName}".`,
        reasonAr: `تعارض مصدر محتمل / مستند غريب: المصدر "${file.detectedFields.exporterName}" يختلف عن "${shipment.fields.exporterName}".`,
      });
      continue;
    }

    if (
      fImp &&
      primaryImp &&
      !primaryImp.includes(fImp.slice(0, 6)) &&
      !fImp.includes(primaryImp.slice(0, 6))
    ) {
      findings.push({
        fileName: file.name,
        detectedCategoryLabelEn: cat.en,
        detectedCategoryLabelAr: cat.ar,
        reasonEn: `Party mismatch / possible rogue file: Importer "${file.detectedFields.importerName}" differs from "${shipment.fields.importerName}".`,
        reasonAr: `تعارض مستورد محتمل / مستند غريب: المستورد "${file.detectedFields.importerName}" يختلف عن "${shipment.fields.importerName}".`,
      });
    }
  }

  return findings;
}

export function buildUnifiedBrokerReportModel(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  auditTrail: AuditRecord[],
  role: OperatorRole,
  lang: Language,
  activeRulePack: ActiveRulePackMetadata = BASELINE_RULE_PACK_META,
  advisoryExtras?: {
    notices?: AdvisoryNotice[];
    decisions?: Record<string, AdvisoryDecisionRecord>;
  }
): UnifiedBrokerReportModel {
  const { fields } = shipment;
  const { riskScore, riskBandEn, riskBandAr, dutyEstimate } =
    computeBrokerRiskAndDutyEstimate(shipment, evaluation);
  const acidNumber = extractAcidNumber(shipment);
  const rogueDocuments = detectRogueOrCrossShipmentDocuments(shipment);
  const ocrSummary = summarizeOcrPerformance(deriveOcrTelemetryForShipment(shipment));
  const decisionsMap = advisoryExtras?.decisions ?? {};
  const advisoryDecisions: AdvisoryDecisionReportEntry[] = (advisoryExtras?.notices ?? []).map(
    (notice) => {
      const rec = decisionsMap[notice.id];
      const computedStatus: AdvisoryNotice['status'] = rec
        ? rec.action === 'BYPASS_WITH_REASON'
          ? 'BYPASSED'
          : 'APPLIED_ADVISORY'
        : notice.status;
      return {
        noticeId: notice.id,
        title: notice.title,
        jurisdiction: notice.jurisdiction,
        status: computedStatus,
        reviewer: rec?.reviewer || role,
        reason: rec?.reason || (computedStatus === 'APPLIED_ADVISORY' ? 'Applied to review' : '—'),
        disclaimer: notice.precautionaryDisclaimer,
      };
    }
  );

  const verdictLabelEn = evaluation.isNumericScoreBlocked
    ? 'BLOCKED — OCR_CORRUPTED_REPROCESS_REQUIRED'
    : evaluation.verdict === 'READY'
    ? 'READY FOR CLEARANCE'
    : evaluation.verdict === 'INCOMPLETE'
    ? 'INCOMPLETE — ACTION REQUIRED'
    : 'UNVERIFIED OR CONFLICT';
  const verdictLabelAr = evaluation.isNumericScoreBlocked
    ? 'محظور — مطلوب إعادة معالجة OCR'
    : evaluation.verdict === 'READY'
    ? 'جاهز للتخليص (READY)'
    : evaluation.verdict === 'INCOMPLETE'
    ? 'ناقص — يتطلب استكمال (INCOMPLETE)'
    : 'تعارض / غير متحقق (UNVERIFIED_OR_CONFLICT)';

  const signOffStatusEn = shipment.approvedAt
    ? `Approved by ${shipment.approvedByRole} on ${new Date(shipment.approvedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC${
        shipment.overrideReason ? ` (Override: ${shipment.overrideReason})` : ''
      }`
    : `Pending Final Human Sign-Off (Active Role: ${role})`;
  const signOffStatusAr = shipment.approvedAt
    ? `معتمد بواسطة ${shipment.approvedByRole} بتاريخ ${new Date(shipment.approvedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC${
        shipment.overrideReason ? ` (استثناء: ${shipment.overrideReason})` : ''
      }`
    : `بانتظار الاعتماد البشري النهائي (الدور النشط: ${role})`;

  const uploadedFilesSummary = shipment.uploadedFiles.map((f) => {
    const cat = getCategoryLabels(f.detectedCategory);
    const extractedCount = f.rawExtractedCount ?? Object.keys(f.detectedFields).length;
    const isSparse = f.isImageDraftFallback || f.extractionStatus === 'sparse';
    const isFail = f.extractionStatus === 'failed';
    return {
      fileName: f.name,
      categoryEn: cat.en,
      categoryAr: cat.ar,
      statusEn: isFail
        ? 'Failed OCR'
        : isSparse
        ? 'Sparse OCR / Review'
        : `Extracted (${extractedCount} fields)`,
      statusAr: isFail
        ? 'فشل القراءة'
        : isSparse
        ? 'قراءة محدودة / مراجعة'
        : `مكتمل (${extractedCount} حقل)`,
      extractedCount,
    };
  });

  const isService = Boolean(fields.isServiceInvoice);
  const mandatoryFieldList: Array<{ key: keyof typeof fields; labelEn: string; labelAr: string }> =
    isService
      ? [
          { key: 'shipmentRef', labelEn: 'Shipment Reference', labelAr: 'مرجع الشحنة' },
          { key: 'exporterName', labelEn: 'Exporter / Shipper', labelAr: 'المصدر / الشاحن' },
          { key: 'importerName', labelEn: 'Importer / Consignee', labelAr: 'المستورد / المرسل إليه' },
          { key: 'originCountry', labelEn: 'Origin Country', labelAr: 'بلد المنشأ' },
          { key: 'invoiceNumber', labelEn: 'Invoice Number', labelAr: 'رقم الفاتورة' },
          { key: 'invoiceDate', labelEn: 'Invoice Date', labelAr: 'تاريخ الفاتورة' },
          { key: 'invoiceTotal', labelEn: 'Invoice Total Value', labelAr: 'إجمالي قيمة الفاتورة' },
        ]
      : [
          { key: 'shipmentRef', labelEn: 'Shipment Reference', labelAr: 'مرجع الشحنة' },
          { key: 'exporterName', labelEn: 'Exporter / Shipper', labelAr: 'المصدر / الشاحن' },
          { key: 'importerName', labelEn: 'Importer / Consignee', labelAr: 'المستورد / المرسل إليه' },
          { key: 'destinationCountry', labelEn: 'Destination Country', labelAr: 'بلد الوصول' },
          { key: 'hsCode', labelEn: 'HS Tariff Code', labelAr: 'رمز النظام المنسق (HS)' },
          { key: 'invoiceNumber', labelEn: 'Invoice Number', labelAr: 'رقم الفاتورة' },
          { key: 'invoiceTotal', labelEn: 'Invoice Total Value', labelAr: 'إجمالي قيمة الفاتورة' },
          { key: 'grossWeightKg', labelEn: 'Gross Weight (kg)', labelAr: 'الوزن القائم (كجم)' },
          { key: 'netWeightKg', labelEn: 'Net Weight (kg)', labelAr: 'الوزن الصافي (كجم)' },
          { key: 'etdDate', labelEn: 'ETD (Departure)', labelAr: 'تاريخ الشحن (ETD)' },
          { key: 'etaDate', labelEn: 'ETA (Arrival)', labelAr: 'تاريخ الوصول (ETA)' },
        ];

  const emptyMandatoryFields = mandatoryFieldList
    .filter(({ key }) => {
      const v = fields[key];
      return v === null || v === undefined || String(v).trim() === '';
    })
    .map(({ key, labelEn, labelAr }) => ({ key: String(key), labelEn, labelAr }));

  const ocrWarnings: OcrWarningFinding[] = [];
  for (const f of shipment.uploadedFiles) {
    if (f.extractionStatus === 'failed') {
      ocrWarnings.push({
        fileName: f.name,
        severity: 'error',
        messageEn: 'OCR extraction failed — manually verify or upload a sharper scan.',
        messageAr: 'فشل استخراج النص بالمسح الضوئي — يرجى التحقق يدوياً أو رفع صورة أوضح.',
      });
    } else if (f.isImageDraftFallback || f.extractionStatus === 'sparse') {
      ocrWarnings.push({
        fileName: f.name,
        severity: 'warning',
        messageEn: 'Sparse OCR text extracted from image — confirm key values against original scan.',
        messageAr: 'نص OCR مستخرج محدود — تأكد من مطابقة القيم مع النسخة الأصلية.',
      });
    } else if (
      f.qualityReport &&
      (f.qualityReport.status === 'DARK_SCAN' || f.qualityReport.status === 'LOW_CONTRAST')
    ) {
      ocrWarnings.push({
        fileName: f.name,
        severity: 'warning',
        messageEn: f.qualityReport.messageEn,
        messageAr: f.qualityReport.messageAr,
      });
    }
  }

  const prioritizedActions: PrioritizedActionItem[] = [];
  let actionIndex = 1;

  for (const issue of evaluation.issues) {
    prioritizedActions.push({
      order: actionIndex++,
      priority: issue.severity === 'error' ? 'CRITICAL' : 'REQUIRED',
      timeframeEn:
        issue.severity === 'error'
          ? 'Immediate (< 24h / Before Filing)'
          : evaluation.schedule.cutoffDaysRemaining !== null &&
            evaluation.schedule.cutoffDaysRemaining <= 3
          ? `Before Cutoff (${evaluation.schedule.cutoffDaysRemaining}d)`
          : 'Prior to Customs Submission',
      timeframeAr:
        issue.severity === 'error'
          ? 'فوري (خلال ٢٤ ساعة / قبل التقديم)'
          : evaluation.schedule.cutoffDaysRemaining !== null &&
            evaluation.schedule.cutoffDaysRemaining <= 3
          ? `قبل موعد الإغلاق (${evaluation.schedule.cutoffDaysRemaining} يوم)`
          : 'قبل تقديم البيان الجمركي',
      actionEn: `${issue.titleEn} — ${issue.remediationEn}`,
      actionAr: `${issue.titleAr} — ${issue.remediationAr}`,
      sourceCode: issue.code,
    });
  }

  for (const rogue of rogueDocuments) {
    prioritizedActions.push({
      order: actionIndex++,
      priority: 'CRITICAL',
      timeframeEn: 'Immediate (Before Submission)',
      timeframeAr: 'فوري (قبل الإرسال)',
      actionEn: `Remove or verify "${rogue.fileName}": ${rogue.reasonEn}`,
      actionAr: `إزالة أو مراجعة "${rogue.fileName}": ${rogue.reasonAr}`,
      sourceCode: 'ROGUE_DOCUMENT_CHECK',
    });
  }

  if (prioritizedActions.length === 0) {
    prioritizedActions.push({
      order: 1,
      priority: 'RECOMMENDED',
      timeframeEn: 'Prior to Vessel / Port Gate-In',
      timeframeAr: 'قبل دخول الميناء / الشحن',
      actionEn:
        'All rules and documents verified. Proceed with customs broker portal submission (NAFEZA / SABER / Destination Customs) and archive signed dossier.',
      actionAr:
        'تم استيفاء جميع القواعد والمستندات. المضي قدماً في التقديم عبر بوابة المخلص الجمركي وأرشفة الملف الموقع.',
      sourceCode: 'ALL_CLEAR',
    });
  } else {
    evaluation.schedule.preventiveStepsEn.forEach((stepEn, idx) => {
      prioritizedActions.push({
        order: actionIndex++,
        priority: 'RECOMMENDED',
        timeframeEn: 'Preventive Delay Control',
        timeframeAr: 'إجراء وقائي لمنع التأخير',
        actionEn: stepEn,
        actionAr: evaluation.schedule.preventiveStepsAr[idx] || stepEn,
        sourceCode: 'DELAY_PREVENTION',
      });
    });
  }

  const brokerGate =
    evaluation.verdict === 'READY' && rogueDocuments.length === 0
      ? {
          status: 'AUTHORIZED' as const,
          bannerEn: 'BROKER SUBMISSION GATE: AUTHORIZED FOR CLEARANCE FILING',
          bannerAr: 'بوابة تسليم المخلص الجمركي: مصرح بالتقديم والتخليص',
          detailEn: shipment.approvedAt
            ? `Signed off by ${shipment.approvedByRole}. Packet passes all export, import, and cross-document checks.`
            : 'All technical compliance checks passed. Record final human sign-off and submit packet to customs.',
          detailAr: shipment.approvedAt
            ? `معتمد من ${shipment.approvedByRole}. الملف يجتاز كافة فحوصات التصدير والاستيراد والمطابقة.`
            : 'تم اجتياز كافة الفحوصات الفنية. وثّق الاعتماد البشري النهائي وقدّم الملف للجمارك.',
        }
      : shipment.approvedAt && shipment.overrideReason
      ? {
          status: 'CONDITIONAL_OVERRIDE' as const,
          bannerEn: 'BROKER SUBMISSION GATE: CONDITIONAL HUMAN OVERRIDE RECORDED',
          bannerAr: 'بوابة تسليم المخلص الجمركي: اعتماد مشروط باستثناء بشري موثق',
          detailEn: `Approved with documented override by ${shipment.approvedByRole}: ${shipment.overrideReason}`,
          detailAr: `تم الاعتماد باستثناء موثق بواسطة ${shipment.approvedByRole}: ${shipment.overrideReason}`,
        }
      : {
          status: 'HOLD' as const,
          bannerEn: 'BROKER SUBMISSION GATE: HOLD — RESOLVE CONFLICTS / MISSING ITEMS BEFORE FILING',
          bannerAr: 'بوابة تسليم المخلص الجمركي: إيقاف مؤقت — يجب معالجة التعارضات والنواقص قبل التقديم',
          detailEn:
            'Do NOT lodge final customs declaration until Section 2 findings and Section 3 CRITICAL/REQUIRED actions are cleared or formally overridden by Compliance Officer / Customs Manager.',
          detailAr:
            'يُمنع تقديم البيان الجمركي النهائي قبل إغلاق ملاحظات القسم ٢ وإجراءات القسم ٣ الحرجة/الإلزامية أو توثيق استثناء من مسؤول الامتثال.',
        };

  const shipmentAudits = auditTrail.filter((a) => a.shipmentId === shipment.id);
  const auditEvents = (shipmentAudits.length > 0 ? shipmentAudits : auditTrail).slice(0, 15);

  const embeddedImages: EmbeddedReportImage[] = shipment.uploadedFiles
    .filter((f) => Boolean(f.previewDataUrl && f.previewDataUrl.startsWith('data:image/')))
    .map((f) => {
      const cat = getCategoryLabels(f.detectedCategory);
      const isSparse = f.isImageDraftFallback || f.extractionStatus === 'sparse';
      return {
        id: f.id,
        fileName: f.name,
        categoryLabelEn: cat.en,
        categoryLabelAr: cat.ar,
        extractionStatusLabelEn: isSparse
          ? 'Sparse OCR — Manual Verification Advised'
          : `OCR Extracted (${f.rawExtractedCount ?? Object.keys(f.detectedFields).length} fields)`,
        extractionStatusLabelAr: isSparse
          ? 'قراءة محدودة — يُنصح بالمراجعة اليدوية'
          : `تم الاستخراج (${f.rawExtractedCount ?? Object.keys(f.detectedFields).length} حقل)`,
        dataUrl: f.previewDataUrl!,
      };
    });

  return {
    lang,
    generatedAtIso: new Date().toISOString(),
    generatedByRole: role,
    titleEn: 'Unified Customs Clearance & Compliance Report',
    titleAr: 'تقرير التخليص الجمركي والامتثال الموحد',
    subtitleEn: 'Customs Broker Handover Dossier — Dual-Country Compliance & Risk Assessment',
    subtitleAr: 'ملف تسليم المخلص الجمركي — الامتثال الثنائي وإدارة المخاطر ومنع التأخير',
    acidNumber,
    riskScore,
    riskBandEn,
    riskBandAr,
    verdictLabelEn,
    verdictLabelAr,
    signOffStatusEn,
    signOffStatusAr,
    dutyEstimate,
    uploadedFilesSummary,
    emptyMandatoryFields,
    rogueDocuments,
    ocrWarnings,
    prioritizedActions,
    brokerGate,
    auditEvents,
    embeddedImages,
    activeRulePack,
    ocrSummary,
    advisoryDecisions,
  };
}

function escXml(val: string | number | null | undefined): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeBase64Bytes(base64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }
  return Uint8Array.from(Buffer.from(base64, 'base64'));
}

function parseDataUrlImage(dataUrl: string): {
  ext: 'png' | 'jpg';
  contentType: string;
  bytes: Uint8Array;
} | null {
  const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
  if (!m) return null;
  const rawType = m[1].toLowerCase();
  const ext: 'png' | 'jpg' = rawType === 'png' ? 'png' : 'jpg';
  const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
  try {
    return { ext, contentType, bytes: decodeBase64Bytes(m[2]) };
  } catch {
    return null;
  }
}

export async function generateBrokerDocxReport(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  auditTrail: AuditRecord[],
  role: OperatorRole,
  lang: Language,
  activeRulePack: ActiveRulePackMetadata = BASELINE_RULE_PACK_META,
  advisoryExtras?: {
    notices?: AdvisoryNotice[];
    decisions?: Record<string, AdvisoryDecisionRecord>;
  }
): Promise<Blob> {
  const isAr = lang === 'ar';
  const model = buildUnifiedBrokerReportModel(
    shipment,
    evaluation,
    auditTrail,
    role,
    lang,
    activeRulePack,
    advisoryExtras
  );
  const { fields } = shipment;
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  const bidiTag = isAr ? '<w:bidi/>' : '';
  const rtlRunTag = isAr ? '<w:rtl/>' : '';
  const alignTag = isAr ? '<w:jc w:val="right"/>' : '<w:jc w:val="left"/>';

  const makePara = (
    text: string,
    opts?: {
      bold?: boolean;
      sizeHalfPt?: number;
      colorHex?: string;
      fillHex?: string;
      spaceBefore?: number;
      spaceAfter?: number;
      borderHex?: string;
    }
  ): string => {
    const size = opts?.sizeHalfPt ?? 20;
    const color = opts?.colorHex ? `<w:color w:val="${opts.colorHex}"/>` : '<w:color w:val="0F172A"/>';
    const bold = opts?.bold ? '<w:b/><w:bCs/>' : '';
    const shd = opts?.fillHex
      ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fillHex}"/>`
      : '';
    const pBdr = opts?.borderHex
      ? `<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="${opts.borderHex}"/><w:top w:val="single" w:sz="4" w:space="4" w:color="${opts.borderHex}"/><w:bottom w:val="single" w:sz="4" w:space="4" w:color="${opts.borderHex}"/><w:right w:val="single" w:sz="4" w:space="8" w:color="${opts.borderHex}"/></w:pBdr>`
      : '';
    const spacing = `<w:spacing w:before="${opts?.spaceBefore ?? 60}" w:after="${opts?.spaceAfter ?? 80}"/>`;
    return `<w:p><w:pPr>${bidiTag}${alignTag}${spacing}${shd}${pBdr}</w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${rtlRunTag}${bold}${color}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;
  };

  const makeSectionHeader = (title: string): string =>
    `<w:p><w:pPr>${bidiTag}${alignTag}<w:spacing w:before="220" w:after="100"/><w:shd w:val="clear" w:color="auto" w:fill="0F172A"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${rtlRunTag}<w:b/><w:bCs/><w:color w:val="FFFFFF"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr><w:t xml:space="preserve">  ${escXml(title)}  </w:t></w:r></w:p>`;

  const makeTable = (
    headers: string[],
    rows: Array<Array<{ text: string; fillHex?: string; colorHex?: string; bold?: boolean }>>,
    colWidthsDxa?: number[]
  ): string => {
    const totalW = 9600;
    const widths =
      colWidthsDxa && colWidthsDxa.length === headers.length
        ? colWidthsDxa
        : headers.map(() => Math.floor(totalW / headers.length));

    const headerCells = headers
      .map(
        (h, i) =>
          `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="1E293B"/></w:tcPr><w:p><w:pPr>${bidiTag}${alignTag}<w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${rtlRunTag}<w:b/><w:bCs/><w:color w:val="FFFFFF"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(h)}</w:t></w:r></w:p></w:tc>`
      )
      .join('');

    const bodyRows = rows
      .map((row, rowIdx) => {
        const defaultRowFill = rowIdx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        const cells = row
          .map((cell, i) => {
            const fill = cell.fillHex || defaultRowFill;
            const color = cell.colorHex || '0F172A';
            const bold = cell.bold ? '<w:b/><w:bCs/>' : '';
            return `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${fill}"/></w:tcPr><w:p><w:pPr>${bidiTag}${alignTag}<w:spacing w:before="40" w:after="40"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${rtlRunTag}${bold}<w:color w:val="${color}"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(cell.text)}</w:t></w:r></w:p></w:tc>`;
          })
          .join('');
        return `<w:tr>${cells}</w:tr>`;
      })
      .join('');

    return `<w:tbl><w:tblPr>${isAr ? '<w:bidiVisual/>' : ''}<w:tblW w:w="${totalW}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/></w:tblBorders></w:tblPr><w:tr>${headerCells}</w:tr>${bodyRows}</w:tbl>`;
  };

  const verdictColors =
    evaluation.verdict === 'READY'
      ? { fill: 'DCFCE7', text: '166534', border: '16A34A' }
      : evaluation.verdict === 'INCOMPLETE'
      ? { fill: 'FEF3C7', text: '92400E', border: 'D97706' }
      : { fill: 'FEE2E2', text: '991B1B', border: 'DC2626' };

  const blocks: string[] = [];

  // Title Banner
  blocks.push(
    makePara(isAr ? model.titleAr : model.titleEn, {
      bold: true,
      sizeHalfPt: 34,
      colorHex: 'FFFFFF',
      fillHex: '0F172A',
      spaceBefore: 40,
      spaceAfter: 40,
    })
  );
  blocks.push(
    makePara(
      `${isAr ? model.subtitleAr : model.subtitleEn} | ${
        isAr ? 'تاريخ الإنشاء:' : 'Generated:'
      } ${model.generatedAtIso.slice(0, 16).replace('T', ' ')} UTC | ${
        isAr ? 'حزمة القواعد:' : 'Rule Pack:'
      } ${model.activeRulePack.version} (${model.activeRulePack.effectiveDateRange} · ${model.activeRulePack.sourceType})`,
      { sizeHalfPt: 18, colorHex: '475569', fillHex: 'F1F5F9', spaceBefore: 0, spaceAfter: 120 }
    )
  );

  // Verdict + Risk Score Banner
  const readinessLabel = evaluation.isNumericScoreBlocked
    ? 'BLOCKED'
    : `${evaluation.scorePercent}%`;
  blocks.push(
    makePara(
      `${isAr ? 'الحكم الجمركي:' : 'COMPLIANCE VERDICT:'} ${
        isAr ? model.verdictLabelAr : model.verdictLabelEn
      }   |   ${isAr ? 'نسبة الجاهزية:' : 'Readiness:'} ${readinessLabel}   |   ${
        isAr ? 'مؤشر المخاطر:' : 'Risk Score:'
      } ${model.riskScore}/100 (${isAr ? model.riskBandAr : model.riskBandEn})`,
      {
        bold: true,
        sizeHalfPt: 22,
        colorHex: verdictColors.text,
        fillHex: verdictColors.fill,
        borderHex: verdictColors.border,
        spaceBefore: 60,
        spaceAfter: 100,
      }
    )
  );

  // SECTION 1
  blocks.push(
    makeSectionHeader(
      isAr
        ? 'القسم ١ — نظرة عامة على الشحنة وحالة الامتثال وتقدير الرسوم'
        : 'Section 1 — Shipment Overview, Compliance Status & Indicative Duty/VAT'
    )
  );

  blocks.push(
    makeTable(
      [isAr ? 'الحقل' : 'Field', isAr ? 'القيمة' : 'Value', isAr ? 'الحقل' : 'Field', isAr ? 'القيمة' : 'Value'],
      [
        [
          { text: isAr ? 'مرجع الشحنة' : 'Shipment Ref', bold: true },
          { text: fields.shipmentRef || '—' },
          { text: isAr ? 'رقم ACID / الإقرار' : 'ACID / Declaration No.', bold: true },
          { text: model.acidNumber },
        ],
        [
          { text: isAr ? 'المسار' : 'Route', bold: true },
          { text: `${fields.originCountry || '—'} (${fields.originPort || '—'}) -> ${fields.destinationCountry || '—'} (${fields.destinationPort || '—'})` },
          { text: isAr ? 'شروط التسليم / الحاوية' : 'Incoterms / Container', bold: true },
          { text: `${fields.incoterms || '—'} / ${fields.containerNumber || '—'}` },
        ],
        [
          { text: isAr ? 'المصدر / الشاحن' : 'Exporter / Shipper', bold: true },
          { text: fields.exporterName || '—' },
          { text: isAr ? 'المستورد / المرسل إليه' : 'Importer / Consignee', bold: true },
          { text: fields.importerName || '—' },
        ],
        [
          { text: isAr ? 'البضاعة / الخدمة' : 'Commodity / Service', bold: true },
          { text: isAr ? fields.goodsDescriptionAr || fields.goodsDescriptionEn || '—' : fields.goodsDescriptionEn || '—' },
          { text: isAr ? 'رمز HS / الغرض' : 'HS Code / Purpose', bold: true },
          { text: fields.hsCode || fields.purposeCode || '—' },
        ],
        [
          { text: isAr ? 'الفاتورة / القيمة' : 'Invoice / Valuation', bold: true },
          { text: `${fields.invoiceNumber || '—'} (${fields.invoiceDate || '—'}) | ${fields.invoiceCurrency} ${(fields.invoiceTotal ?? 0).toLocaleString()}` },
          { text: isAr ? 'الأوزان / الطرود' : 'Weights / Packages', bold: true },
          {
            text: isServiceFallback(fields)
              ? isAr
                ? 'فاتورة خدمات (الأوزان غير مطلوبة)'
                : 'Service Invoice (N/A)'
              : `Gross ${fields.grossWeightKg ?? '—'} kg / Net ${fields.netWeightKg ?? '—'} kg / ${fields.packagesCount ?? '—'} pkgs`,
          },
        ],
        [
          { text: isAr ? 'حالة الاعتماد البشري' : 'Human Sign-Off', bold: true },
          { text: isAr ? model.signOffStatusAr : model.signOffStatusEn },
          { text: isAr ? 'الجدول الزمني' : 'ETD / ETA / Cutoff', bold: true },
          { text: `ETD ${fields.etdDate || '—'} | ETA ${fields.etaDate || '—'} | Cutoff ${fields.docCutoffDate || '—'}` },
        ],
        [
          { text: isAr ? 'إصدار حزمة القواعد' : 'Active Rule Pack', bold: true },
          { text: `${model.activeRulePack.version} (${model.activeRulePack.sourceType})` },
          { text: isAr ? 'تاريخ سريان القواعد' : 'Rule Pack Effective', bold: true },
          { text: model.activeRulePack.effectiveDateRange },
        ],
        [
          { text: isAr ? 'ملخص جودة OCR' : 'OCR Quality Summary', bold: true },
          {
            text:
              model.ocrSummary.totalDocs === 0
                ? isAr
                  ? 'ملف مرجعي مُحمّل مسبقاً (٠ مرفقات OCR)'
                  : 'Preloaded Reference Packet (0 OCR attachments)'
                : `${model.ocrSummary.totalDocs} doc(s) · ${model.ocrSummary.avgConfidence}% avg · ${model.ocrSummary.totalFields} fields · ${model.ocrSummary.totalDurationMs} ms`,
          },
          { text: isAr ? 'الإشعارات الاحترازية' : 'Advisory Decisions', bold: true },
          {
            text:
              model.advisoryDecisions.length === 0
                ? isAr
                  ? 'لا توجد إشعارات معلّقة'
                  : '0 Pending / Recorded'
                : `${model.advisoryDecisions.filter((a) => a.status === 'APPLIED_ADVISORY').length} Applied · ${model.advisoryDecisions.filter((a) => a.status === 'BYPASSED').length} Bypassed`,
          },
        ],
      ],
      [1800, 3000, 1800, 3000]
    )
  );

  blocks.push(
    makePara(
      `${isAr ? 'التقدير الاسترشادي للرسوم الجمركية وضريبة القيمة المضافة:' : 'Indicative HS Duty & VAT Estimate:'} ${
        isAr ? model.dutyEstimate.tariffBandAr : model.dutyEstimate.tariffBandEn
      } — ${isAr ? 'القيمة:' : 'Value:'} ${model.dutyEstimate.currency} ${model.dutyEstimate.customsValue.toLocaleString()} | ${
        isAr ? 'رسوم جمركية' : 'Duty'
      } (${model.dutyEstimate.dutyRatePercent}%): ${model.dutyEstimate.currency} ${model.dutyEstimate.estimatedDuty.toLocaleString()} | ${
        isAr ? 'قيمة مضافة' : 'VAT'
      } (${model.dutyEstimate.vatRatePercent}%): ${model.dutyEstimate.currency} ${model.dutyEstimate.estimatedVat.toLocaleString()} | ${
        isAr ? 'الإجمالي الاسترشادي:' : 'Total Est. Taxes:'
      } ${model.dutyEstimate.currency} ${model.dutyEstimate.totalEstimatedTaxes.toLocaleString()}`,
      { bold: true, sizeHalfPt: 18, fillHex: 'EFF6FF', colorHex: '1E3A8A', spaceBefore: 100, spaceAfter: 40 }
    )
  );
  blocks.push(
    makePara(isAr ? model.dutyEstimate.disclaimerAr : model.dutyEstimate.disclaimerEn, {
      sizeHalfPt: 16,
      colorHex: '475569',
      spaceBefore: 0,
      spaceAfter: 100,
    })
  );

  // SECTION 2
  blocks.push(
    makeSectionHeader(
      isAr
        ? 'القسم ٢ — حالة المستندات، النواقص، التعارضات والمستندات الغريبة'
        : 'Section 2 — Document Status, Missing Items, Conflicts & Rogue Documents'
    )
  );

  if (model.uploadedFilesSummary.length > 0) {
    blocks.push(
      makeTable(
        [
          isAr ? 'اسم الملف' : 'Uploaded File',
          isAr ? 'النوع المكتشف' : 'Detected Type',
          isAr ? 'حالة الاستخراج' : 'Extraction Status',
        ],
        model.uploadedFilesSummary.map((u) => [
          { text: u.fileName, bold: true },
          { text: isAr ? u.categoryAr : u.categoryEn },
          { text: isAr ? u.statusAr : u.statusEn },
        ]),
        [3600, 3400, 2600]
      )
    );
  } else {
    blocks.push(
      makePara(
        isAr
          ? 'لا توجد ملفات مرفوعة حالياً في قائمة الشحنة (البيانات من السيناريو أو الإدخال المباشر).'
          : 'No uploaded binary/image files in queue (data sourced from active shipment record / manual entry).',
        { sizeHalfPt: 18, colorHex: '475569' }
      )
    );
  }

  blocks.push(
    makePara(
      `${isAr ? 'المستندات الإلزامية المفقودة:' : 'Missing Mandatory Documents:'} ${
        evaluation.missingRequiredDocs.length > 0
          ? evaluation.missingRequiredDocs.map((d) => (isAr ? d.nameAr : d.nameEn)).join(', ')
          : isAr
          ? 'لا يوجد'
          : 'None'
      }`,
      {
        bold: evaluation.missingRequiredDocs.length > 0,
        colorHex: evaluation.missingRequiredDocs.length > 0 ? '92400E' : '166534',
        fillHex: evaluation.missingRequiredDocs.length > 0 ? 'FEF3C7' : 'F0FDF4',
      }
    )
  );

  blocks.push(
    makePara(
      `${isAr ? 'الحقول الإلزامية الفارغة:' : 'Empty Mandatory Fields:'} ${
        model.emptyMandatoryFields.length > 0
          ? model.emptyMandatoryFields.map((f) => (isAr ? f.labelAr : f.labelEn)).join(', ')
          : isAr
          ? 'لا يوجد'
          : 'None'
      }`,
      {
        bold: model.emptyMandatoryFields.length > 0,
        colorHex: model.emptyMandatoryFields.length > 0 ? '92400E' : '166534',
      }
    )
  );

  if (evaluation.crossDocComparisons.length > 0) {
    blocks.push(
      makeTable(
        [
          isAr ? 'البند المفحوص' : 'Cross-Checked Dimension',
          isAr ? 'الحالة' : 'Status',
          isAr ? 'القيم عبر المستندات' : 'Values Across Documents',
        ],
        evaluation.crossDocComparisons.map((c) => [
          { text: isAr ? c.labelAr : c.labelEn, bold: true },
          {
            text: c.status,
            bold: true,
            fillHex: c.status === 'MISMATCH' ? 'FEE2E2' : 'DCFCE7',
            colorHex: c.status === 'MISMATCH' ? '991B1B' : '166534',
          },
          {
            text: c.valuesByDoc
              .map((v) => `${isAr ? v.docNameAr : v.docNameEn} (${v.sectionLabel}): ${v.value}`)
              .join(' | '),
          },
        ]),
        [2400, 1600, 5600]
      )
    );
  }

  blocks.push(
    makePara(
      `${isAr ? 'فحص المستندات الغريبة / التابعة لشحنات أخرى:' : 'Rogue / Cross-Shipment Document Check:'} ${
        model.rogueDocuments.length > 0
          ? model.rogueDocuments
              .map((r) => `${r.fileName} (${isAr ? r.reasonAr : r.reasonEn})`)
              .join(' ; ')
          : isAr
          ? 'سليم — جميع الملفات تخص نفس الشحنة.'
          : 'Clear — All uploaded files belong to the same shipment.'
      }`,
      {
        bold: model.rogueDocuments.length > 0,
        colorHex: model.rogueDocuments.length > 0 ? '991B1B' : '166534',
        fillHex: model.rogueDocuments.length > 0 ? 'FEE2E2' : undefined,
      }
    )
  );

  blocks.push(
    makePara(
      `${isAr ? 'تحذيرات OCR وجودة المسح الضوئي:' : 'OCR & Scan Quality Warnings:'} ${
        model.ocrWarnings.length > 0
          ? model.ocrWarnings
              .map((w) => `${w.fileName}: ${isAr ? w.messageAr : w.messageEn}`)
              .join(' ; ')
          : isAr
          ? 'لا توجد تحذيرات جودة.'
          : 'No OCR quality warnings.'
      }`,
      { sizeHalfPt: 18, colorHex: model.ocrWarnings.length > 0 ? '92400E' : '475569' }
    )
  );

  // SECTION 3
  blocks.push(
    makeSectionHeader(
      isAr
        ? 'القسم ٣ — خطة العمل ذات الأولوية والجدول الزمني والتدابير الوقائية'
        : 'Section 3 — Prioritized Action Plan, Laws & Preventive Measures'
    )
  );

  blocks.push(
    makeTable(
      [
        '#',
        isAr ? 'الأولوية' : 'Priority',
        isAr ? 'الإطار الزمني' : 'Target Timeframe',
        isAr ? 'الإجراء المطلوب والتفاصيل' : 'Required Action & Preventive Detail',
      ],
      model.prioritizedActions.map((act) => [
        { text: String(act.order), bold: true },
        {
          text: act.priority,
          bold: true,
          fillHex:
            act.priority === 'CRITICAL'
              ? 'FEE2E2'
              : act.priority === 'REQUIRED'
              ? 'FEF3C7'
              : 'E2E8F0',
          colorHex:
            act.priority === 'CRITICAL'
              ? '991B1B'
              : act.priority === 'REQUIRED'
              ? '92400E'
              : '1E293B',
        },
        { text: isAr ? act.timeframeAr : act.timeframeEn },
        { text: isAr ? act.actionAr : act.actionEn },
      ]),
      [600, 1500, 2200, 5300]
    )
  );

  blocks.push(
    makePara(
      `${isAr ? 'قوانين التصدير (بلد المنشأ):' : 'Origin Country Export Laws:'} ${
        evaluation.dualCountry.exportRules.length > 0
          ? evaluation.dualCountry.exportRules
              .map((r) => `[${r.ruleId}] ${isAr ? r.titleAr : r.titleEn}`)
              .join(' | ')
          : isAr
          ? evaluation.dualCountry.exportSummaryAr
          : evaluation.dualCountry.exportSummaryEn
      }`,
      { sizeHalfPt: 18, fillHex: 'F8FAFC', spaceBefore: 100, spaceAfter: 40 }
    )
  );

  blocks.push(
    makePara(
      `${isAr ? 'قوانين الاستيراد (بلد الوصول):' : 'Destination Country Import Laws:'} ${
        evaluation.dualCountry.importRules.length > 0
          ? evaluation.dualCountry.importRules
              .map((r) => `[${r.ruleId}] ${isAr ? r.titleAr : r.titleEn}`)
              .join(' | ')
          : isAr
          ? evaluation.dualCountry.importSummaryAr
          : evaluation.dualCountry.importSummaryEn
      }`,
      { sizeHalfPt: 18, fillHex: 'F8FAFC', spaceBefore: 20, spaceAfter: 80 }
    )
  );

  // SECTION 4
  blocks.push(
    makeSectionHeader(
      isAr
        ? 'القسم ٤ — قائمة تسليم المخلص الجمركي وملخص سجل التدقيق'
        : 'Section 4 — Customs Broker Handover Checklist & Audit Trail Summary'
    )
  );

  const gateColors =
    model.brokerGate.status === 'AUTHORIZED'
      ? { fill: 'DCFCE7', text: '166534', border: '16A34A' }
      : model.brokerGate.status === 'CONDITIONAL_OVERRIDE'
      ? { fill: 'FEF3C7', text: '92400E', border: 'D97706' }
      : { fill: 'FEE2E2', text: '991B1B', border: 'DC2626' };

  blocks.push(
    makePara(
      `${isAr ? model.brokerGate.bannerAr : model.brokerGate.bannerEn} — ${
        isAr ? model.brokerGate.detailAr : model.brokerGate.detailEn
      }`,
      {
        bold: true,
        sizeHalfPt: 20,
        fillHex: gateColors.fill,
        colorHex: gateColors.text,
        borderHex: gateColors.border,
        spaceBefore: 60,
        spaceAfter: 100,
      }
    )
  );

  blocks.push(
    makeTable(
      [
        isAr ? 'المستند / التصريح' : 'Document / Permit',
        isAr ? 'الإلزامية' : 'Requirement',
        isAr ? 'الإرفاق والتحقق' : 'Presence & Verification',
        isAr ? 'ملاحظات المخلص' : 'Broker Notes / Ref',
      ],
      shipment.documents.map((doc) => [
        { text: isAr ? doc.nameAr : doc.nameEn, bold: true },
        { text: doc.required ? (isAr ? 'إلزامي' : 'Required') : isAr ? 'اختياري' : 'Optional' },
        {
          text: `${doc.present ? (isAr ? 'مرفق' : 'Attached') : isAr ? 'مفقود' : 'Missing'} / ${doc.verification.toUpperCase()}`,
          fillHex:
            !doc.present && doc.required
              ? 'FEF3C7'
              : doc.verification === 'flagged'
              ? 'FEE2E2'
              : doc.present && doc.verification === 'verified'
              ? 'DCFCE7'
              : undefined,
          colorHex:
            !doc.present && doc.required
              ? '92400E'
              : doc.verification === 'flagged'
              ? '991B1B'
              : doc.present && doc.verification === 'verified'
              ? '166534'
              : '0F172A',
        },
        {
          text: [doc.referenceNumber, doc.fileName, isAr ? doc.notesAr : doc.notesEn]
            .filter(Boolean)
            .join(' — ') || '—',
        },
      ]),
      [2800, 1200, 2200, 3400]
    )
  );

  blocks.push(
    makePara(isAr ? 'أهم أحداث سجل التدقيق الزمني:' : 'Key Chronological Audit Trail Events:', {
      bold: true,
      sizeHalfPt: 20,
      spaceBefore: 120,
      spaceAfter: 60,
    })
  );

  blocks.push(
    makeTable(
      [
        isAr ? 'الوقت' : 'Timestamp',
        isAr ? 'الدور' : 'Role',
        isAr ? 'الإجراء / الحكم' : 'Action / Verdict',
        isAr ? 'التفاصيل' : 'Summary',
      ],
      model.auditEvents.map((ev) => [
        { text: ev.timestamp.slice(0, 19).replace('T', ' ') },
        { text: ev.actorRole },
        { text: `${ev.actionType} (${ev.verdictAtTime})` },
        {
          text: `${isAr ? ev.summaryAr : ev.summaryEn}${
            ev.overrideReason ? ` [${ev.overrideReason}]` : ''
          }`,
        },
      ]),
      [1800, 1800, 2200, 3800]
    )
  );

  if (model.advisoryDecisions.length > 0) {
    blocks.push(
      makePara(
        isAr
          ? 'قرارات الإشعارات المرجعية الاحترازية (للمرجعية الاحترازية فقط — ليست حكماً جمركياً رسمياً):'
          : 'Precautionary Advisory Notice Decisions (Precautionary Reference Only — Not an official customs ruling):',
        { bold: true, sizeHalfPt: 19, spaceBefore: 120, spaceAfter: 60 }
      )
    );
    blocks.push(
      makeTable(
        [
          isAr ? 'الإشعار' : 'Advisory Notice',
          isAr ? 'الحالة' : 'Decision Status',
          isAr ? 'المراجع' : 'Reviewer',
          isAr ? 'المبرر / الملاحظة' : 'Justification / Reference Note',
        ],
        model.advisoryDecisions.map((ad) => [
          { text: `${ad.noticeId} — ${ad.title}` },
          {
            text: ad.status,
            bold: true,
            fillHex: ad.status === 'APPLIED_ADVISORY' ? 'DCFCE7' : 'FEF3C7',
            colorHex: ad.status === 'APPLIED_ADVISORY' ? '166534' : '92400E',
          },
          { text: ad.reviewer },
          { text: `${ad.reason} (${ad.disclaimer})` },
        ]),
        [2700, 1800, 1600, 3500]
      )
    );
  }

  // SECTION 5 — Embedded Uploaded Document Images
  blocks.push(
    makeSectionHeader(
      isAr
        ? 'القسم ٥ — صور المستندات الأصلية المرفوعة'
        : 'Section 5 — Original Uploaded Document Images'
    )
  );

  const imageRels: Array<{ rId: string; target: string; ext: 'png' | 'jpg'; contentType: string }> =
    [];
  let docPrId = 10;

  if (model.embeddedImages.length === 0) {
    blocks.push(
      makePara(
        isAr
          ? 'لم يتم إرفاق صور نقطية (PNG/JPG/WEBP) لهذه الشحنة — يظهر الملخص المستندي أعلاه.'
          : 'No raster document images (PNG/JPG/WEBP) attached to this shipment packet.',
        { sizeHalfPt: 18, colorHex: '475569' }
      )
    );
  } else {
    model.embeddedImages.forEach((img, idx) => {
      const parsed = parseDataUrlImage(img.dataUrl);
      blocks.push(
        makePara(
          `${idx + 1}. ${img.fileName} — ${
            isAr ? img.categoryLabelAr : img.categoryLabelEn
          } (${isAr ? img.extractionStatusLabelAr : img.extractionStatusLabelEn})`,
          { bold: true, sizeHalfPt: 19, fillHex: 'F1F5F9', spaceBefore: 100, spaceAfter: 60 }
        )
      );
      if (parsed) {
        const rId = `rIdImg${idx + 1}`;
        const fileNameInMedia = `doc_img_${idx + 1}.${parsed.ext}`;
        zip.file(`word/media/${fileNameInMedia}`, parsed.bytes);
        imageRels.push({
          rId,
          target: `media/${fileNameInMedia}`,
          ext: parsed.ext,
          contentType: parsed.contentType,
        });
        docPrId += 1;
        // 5.2 in wide x 3.2 in tall in EMUs (914400 EMU = 1 inch)
        const cx = 4754880;
        const cy = 2926080;
        blocks.push(
          `<w:p><w:pPr>${bidiTag}<w:jc w:val="center"/><w:spacing w:before="40" w:after="120"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="${escXml(img.fileName)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${escXml(img.fileName)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
        );
      }
    });
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${blocks.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="450" w:footer="450" w:gutter="0"/>
      ${bidiTag}
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr>
      <w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>
      <w:sz w:val="20"/>
      <w:szCs w:val="20"/>
    </w:rPr>
  </w:style>
</w:styles>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${imageRels
    .map(
      (r) =>
        `<Relationship Id="${r.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${r.target}"/>`
    )
    .join('\n  ')}
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const extraContentDefaults = Array.from(new Set(imageRels.map((r) => `${r.ext}|${r.contentType}`)))
    .map((entry) => {
      const [ext, ct] = entry.split('|');
      return `<Default Extension="${ext}" ContentType="${ct}"/>`;
    })
    .join('\n  ');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${extraContentDefaults}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/_rels/document.xml.rels', docRelsXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/document.xml', documentXml);

  const uint8 = await zip.generateAsync({
    type: 'uint8array',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  return new Blob([uint8 as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

function isServiceFallback(fields: ShipmentRecord['fields']): boolean {
  const cleanHs = (fields.hsCode || '').replace(/[^0-9]/g, '');
  const cleanPurpose = (fields.purposeCode || '').trim();
  return Boolean(fields.isServiceInvoice) || (/^[A-Z0-9]{4,8}$/i.test(cleanPurpose) && cleanHs.length === 0);
}

// ============================================================================
// Pure Offline Multi-Page Color-Coded PDF 1.4 Generator (Arabic RTL + Images)
// ============================================================================

interface RenderedPdfPageData {
  jpegBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  searchableLines: string[];
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

async function loadImageElement(dataUrl: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function renderReportPagesOnCanvas(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  model: UnifiedBrokerReportModel
): Promise<RenderedPdfPageData[] | null> {
  if (typeof document === 'undefined') return null;
  const testCanvas = document.createElement('canvas');
  const testCtx = testCanvas.getContext('2d');
  if (!testCtx) return null;

  const isAr = model.lang === 'ar';
  const { fields } = shipment;
  const pageW = 1240;
  const pageH = 1754;
  const margin = 56;
  const contentW = pageW - margin * 2;
  const fontFamily = isAr
    ? '"IBM Plex Sans Arabic", "Cairo", "Segoe UI", Tahoma, Arial, sans-serif'
    : '"Plus Jakarta Sans", "Segoe UI", Arial, sans-serif';

  const pages: Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; lines: string[] }> =
    [];

  const createPage = () => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);
    ctx.direction = isAr ? 'rtl' : 'ltr';
    ctx.textAlign = isAr ? 'right' : 'left';
    ctx.textBaseline = 'top';
    pages.push({ canvas, ctx, lines: [] });
    return { canvas, ctx, y: margin };
  };

  let cur = createPage();
  const startX = isAr ? pageW - margin : margin;

  const ensureSpace = (neededH: number) => {
    if (cur.y + neededH > pageH - margin - 34) {
      cur = createPage();
    }
  };

  const drawSectionBar = (title: string) => {
    ensureSpace(58);
    cur.ctx.fillStyle = '#0F172A';
    cur.ctx.fillRect(margin, cur.y, contentW, 38);
    cur.ctx.font = `700 18px ${fontFamily}`;
    cur.ctx.fillStyle = '#FFFFFF';
    cur.ctx.fillText(title, isAr ? pageW - margin - 14 : margin + 14, cur.y + 10);
    pages[pages.length - 1].lines.push(title);
    cur.y += 50;
  };

  const drawCalloutBox = (
    text: string,
    palette: { fill: string; border: string; text: string },
    fontSize: number = 15,
    bold: boolean = true
  ) => {
    cur.ctx.font = `${bold ? '700' : '500'} ${fontSize}px ${fontFamily}`;
    const wrapped = wrapCanvasText(cur.ctx, text, contentW - 32);
    const lineH = fontSize + 7;
    const boxH = wrapped.length * lineH + 20;
    ensureSpace(boxH + 10);
    cur.ctx.fillStyle = palette.fill;
    cur.ctx.fillRect(margin, cur.y, contentW, boxH);
    cur.ctx.fillStyle = palette.border;
    cur.ctx.fillRect(isAr ? pageW - margin - 6 : margin, cur.y, 6, boxH);
    cur.ctx.strokeStyle = palette.border;
    cur.ctx.lineWidth = 1;
    cur.ctx.strokeRect(margin, cur.y, contentW, boxH);
    cur.ctx.fillStyle = palette.text;
    wrapped.forEach((line, idx) => {
      cur.ctx.fillText(line, isAr ? pageW - margin - 16 : margin + 16, cur.y + 10 + idx * lineH);
    });
    pages[pages.length - 1].lines.push(text);
    cur.y += boxH + 12;
  };

  const drawTextParagraph = (text: string, color = '#1E293B', size = 14, bold = false) => {
    cur.ctx.font = `${bold ? '700' : '400'} ${size}px ${fontFamily}`;
    const wrapped = wrapCanvasText(cur.ctx, text, contentW - 8);
    const lineH = size + 6;
    ensureSpace(wrapped.length * lineH + 10);
    cur.ctx.fillStyle = color;
    wrapped.forEach((line, idx) => {
      cur.ctx.fillText(line, startX, cur.y + idx * lineH);
    });
    pages[pages.length - 1].lines.push(text);
    cur.y += wrapped.length * lineH + 8;
  };

  const drawTable = (
    headers: string[],
    rows: Array<Array<{ text: string; fill?: string; color?: string; bold?: boolean }>>,
    colFractions: number[]
  ) => {
    const colWidths = colFractions.map((f) => Math.floor(contentW * f));
    const drawHeader = () => {
      cur.ctx.fillStyle = '#1E293B';
      cur.ctx.fillRect(margin, cur.y, contentW, 32);
      cur.ctx.font = `700 13px ${fontFamily}`;
      cur.ctx.fillStyle = '#FFFFFF';
      let xOff = 0;
      headers.forEach((h, i) => {
        const cellW = colWidths[i];
        const cellLeft = isAr ? pageW - margin - xOff - cellW : margin + xOff;
        cur.ctx.fillText(h, isAr ? cellLeft + cellW - 8 : cellLeft + 8, cur.y + 9, cellW - 16);
        xOff += cellW;
      });
      cur.y += 32;
    };

    ensureSpace(68);
    drawHeader();

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      cur.ctx.font = `400 13px ${fontFamily}`;
      const wrappedCols = row.map((cell, i) => {
        cur.ctx.font = `${cell.bold ? '700' : '400'} 13px ${fontFamily}`;
        return wrapCanvasText(cur.ctx, cell.text, colWidths[i] - 16);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((w) => w.length));
      const rowH = maxLines * 19 + 14;
      if (cur.y + rowH > pageH - margin - 34) {
        cur = createPage();
        drawHeader();
      }

      let xOff = 0;
      row.forEach((cell, i) => {
        const cellW = colWidths[i];
        const cellLeft = isAr ? pageW - margin - xOff - cellW : margin + xOff;
        cur.ctx.fillStyle = cell.fill || (rIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF');
        cur.ctx.fillRect(cellLeft, cur.y, cellW, rowH);
        cur.ctx.strokeStyle = '#CBD5E1';
        cur.ctx.lineWidth = 1;
        cur.ctx.strokeRect(cellLeft, cur.y, cellW, rowH);
        cur.ctx.font = `${cell.bold ? '700' : '400'} 13px ${fontFamily}`;
        cur.ctx.fillStyle = cell.color || '#0F172A';
        wrappedCols[i].forEach((line, lIdx) => {
          cur.ctx.fillText(
            line,
            isAr ? cellLeft + cellW - 8 : cellLeft + 8,
            cur.y + 7 + lIdx * 19,
            cellW - 16
          );
        });
        xOff += cellW;
      });
      pages[pages.length - 1].lines.push(row.map((c) => c.text).join(' '));
      cur.y += rowH;
    }
    cur.y += 12;
  };

  // Top Report Header Banner
  cur.ctx.fillStyle = '#0F172A';
  cur.ctx.fillRect(margin, cur.y, contentW, 74);
  cur.ctx.font = `700 24px ${fontFamily}`;
  cur.ctx.fillStyle = '#FFFFFF';
  cur.ctx.fillText(
    isAr ? model.titleAr : model.titleEn,
    isAr ? pageW - margin - 18 : margin + 18,
    cur.y + 14
  );
  cur.ctx.font = `400 12px ${fontFamily}`;
  cur.ctx.fillStyle = '#CBD5E1';
  cur.ctx.fillText(
    `${isAr ? model.subtitleAr : model.subtitleEn} | ${model.generatedAtIso.slice(0, 16).replace('T', ' ')} UTC | Rule Pack: ${model.activeRulePack.version} (${model.activeRulePack.effectiveDateRange} · ${model.activeRulePack.sourceType})`,
    isAr ? pageW - margin - 18 : margin + 18,
    cur.y + 46,
    contentW - 36
  );
  pages[pages.length - 1].lines.push(
    model.titleEn,
    fields.shipmentRef,
    `Rule Pack: ${model.activeRulePack.version} (${model.activeRulePack.effectiveDateRange})`
  );
  cur.y += 86;

  // Color-coded Verdict & Risk Score callout
  const vPal =
    evaluation.verdict === 'READY'
      ? { fill: '#DCFCE7', border: '#16A34A', text: '#166534' }
      : evaluation.verdict === 'INCOMPLETE'
      ? { fill: '#FEF3C7', border: '#D97706', text: '#92400E' }
      : { fill: '#FEE2E2', border: '#DC2626', text: '#991B1B' };
  drawCalloutBox(
    `${isAr ? 'الحكم الجمركي:' : 'COMPLIANCE VERDICT:'} ${
      isAr ? model.verdictLabelAr : model.verdictLabelEn
    }   |   ${isAr ? 'الجاهزية:' : 'Readiness:'} ${evaluation.scorePercent}%   |   ${
      isAr ? 'مؤشر المخاطر:' : 'Risk Score:'
    } ${model.riskScore}/100 (${isAr ? model.riskBandAr : model.riskBandEn})`,
    vPal,
    16,
    true
  );

  // SECTION 1
  drawSectionBar(
    isAr
      ? 'القسم ١ — نظرة عامة على الشحنة وحالة الامتثال وتقدير الرسوم'
      : 'Section 1 — Shipment Overview, Compliance Status & Indicative Duty/VAT'
  );
  drawTable(
    [isAr ? 'الحقل' : 'Field', isAr ? 'القيمة' : 'Value', isAr ? 'الحقل' : 'Field', isAr ? 'القيمة' : 'Value'],
    [
      [
        { text: isAr ? 'مرجع الشحنة' : 'Shipment Ref', bold: true },
        { text: fields.shipmentRef || '—' },
        { text: isAr ? 'رقم ACID' : 'ACID / Decl. No.', bold: true },
        { text: model.acidNumber },
      ],
      [
        { text: isAr ? 'المسار' : 'Route', bold: true },
        { text: `${fields.originCountry || '—'} (${fields.originPort || '—'}) -> ${fields.destinationCountry || '—'} (${fields.destinationPort || '—'})` },
        { text: isAr ? 'الرمز الجمركي' : 'HS / Purpose', bold: true },
        { text: fields.hsCode || fields.purposeCode || '—' },
      ],
      [
        { text: isAr ? 'المصدر' : 'Exporter', bold: true },
        { text: fields.exporterName || '—' },
        { text: isAr ? 'المستورد' : 'Importer', bold: true },
        { text: fields.importerName || '—' },
      ],
      [
        { text: isAr ? 'الوصف' : 'Commodity', bold: true },
        { text: isAr ? fields.goodsDescriptionAr || fields.goodsDescriptionEn || '—' : fields.goodsDescriptionEn || '—' },
        { text: isAr ? 'القيمة / الأوزان' : 'Value / Weights', bold: true },
        {
          text: `${fields.invoiceCurrency} ${(fields.invoiceTotal ?? 0).toLocaleString()} | ${
            isServiceFallback(fields)
              ? 'Service (N/A)'
              : `${fields.grossWeightKg ?? '—'}/${fields.netWeightKg ?? '—'} kg`
          }`,
        },
      ],
      [
        { text: isAr ? 'الاعتماد البشري' : 'Human Sign-Off', bold: true },
        { text: isAr ? model.signOffStatusAr : model.signOffStatusEn },
        { text: isAr ? 'الجدول الزمني' : 'Schedule', bold: true },
        { text: `ETD ${fields.etdDate || '—'} | ETA ${fields.etaDate || '—'} | Cutoff ${fields.docCutoffDate || '—'}` },
      ],
      [
        { text: isAr ? 'حزمة القواعد النشطة' : 'Active Rule Pack', bold: true },
        { text: `${model.activeRulePack.version} · ${model.activeRulePack.sourceType}` },
        { text: isAr ? 'سريان القواعد' : 'Effective Dates', bold: true },
        { text: model.activeRulePack.effectiveDateRange },
      ],
      [
        { text: isAr ? 'جودة OCR' : 'OCR Summary', bold: true },
        {
          text:
            model.ocrSummary.totalDocs === 0
              ? 'Preloaded Ref Packet'
              : `${model.ocrSummary.avgConfidence}% avg · ${model.ocrSummary.totalFields} fields`,
        },
        { text: isAr ? 'قرارات الإشعارات' : 'Advisory Gate', bold: true },
        {
          text:
            model.advisoryDecisions.length === 0
              ? '0 Notices'
              : `${model.advisoryDecisions.filter((a) => a.status === 'APPLIED_ADVISORY').length} Applied / ${model.advisoryDecisions.filter((a) => a.status === 'BYPASSED').length} Bypassed`,
        },
      ],
    ],
    [0.18, 0.32, 0.18, 0.32]
  );

  drawCalloutBox(
    `${isAr ? 'التقدير الاسترشادي للرسوم والضرائب:' : 'Indicative HS Duty & VAT Estimate:'} ${
      isAr ? model.dutyEstimate.tariffBandAr : model.dutyEstimate.tariffBandEn
    } | ${isAr ? 'الرسوم' : 'Duty'} (${model.dutyEstimate.dutyRatePercent}%): ${model.dutyEstimate.currency} ${model.dutyEstimate.estimatedDuty.toLocaleString()} | ${
      isAr ? 'قيمة مضافة' : 'VAT'
    } (${model.dutyEstimate.vatRatePercent}%): ${model.dutyEstimate.currency} ${model.dutyEstimate.estimatedVat.toLocaleString()} | ${
      isAr ? 'الإجمالي:' : 'Total:'
    } ${model.dutyEstimate.currency} ${model.dutyEstimate.totalEstimatedTaxes.toLocaleString()} — ${
      isAr ? model.dutyEstimate.disclaimerAr : model.dutyEstimate.disclaimerEn
    }`,
    { fill: '#EFF6FF', border: '#2563EB', text: '#1E3A8A' },
    13,
    false
  );

  // SECTION 2
  drawSectionBar(
    isAr
      ? 'القسم ٢ — حالة المستندات، النواقص، التعارضات والمستندات الغريبة'
      : 'Section 2 — Document Status, Missing Items, Conflicts & Rogue Documents'
  );
  if (model.uploadedFilesSummary.length > 0) {
    drawTable(
      [
        isAr ? 'الملف المرفوع' : 'Uploaded File',
        isAr ? 'النوع المكتشف' : 'Detected Type',
        isAr ? 'الحالة' : 'Status',
      ],
      model.uploadedFilesSummary.map((u) => [
        { text: u.fileName, bold: true },
        { text: isAr ? u.categoryAr : u.categoryEn },
        { text: isAr ? u.statusAr : u.statusEn },
      ]),
      [0.36, 0.38, 0.26]
    );
  }
  drawTextParagraph(
    `${isAr ? 'المستندات الإلزامية المفقودة:' : 'Missing Mandatory Documents:'} ${
      evaluation.missingRequiredDocs.length > 0
        ? evaluation.missingRequiredDocs.map((d) => (isAr ? d.nameAr : d.nameEn)).join(', ')
        : isAr
        ? 'لا يوجد'
        : 'None'
    }`,
    evaluation.missingRequiredDocs.length > 0 ? '#92400E' : '#166534',
    14,
    true
  );
  drawTextParagraph(
    `${isAr ? 'الحقول الإلزامية الفارغة:' : 'Empty Mandatory Fields:'} ${
      model.emptyMandatoryFields.length > 0
        ? model.emptyMandatoryFields.map((f) => (isAr ? f.labelAr : f.labelEn)).join(', ')
        : isAr
        ? 'لا يوجد'
        : 'None'
    }`,
    model.emptyMandatoryFields.length > 0 ? '#92400E' : '#166534',
    14,
    false
  );
  if (evaluation.crossDocComparisons.length > 0) {
    drawTable(
      [
        isAr ? 'البند المفحوص' : 'Dimension',
        isAr ? 'الحالة' : 'Status',
        isAr ? 'القيم عبر المستندات' : 'Values Across Documents',
      ],
      evaluation.crossDocComparisons.map((c) => [
        { text: isAr ? c.labelAr : c.labelEn, bold: true },
        {
          text: c.status,
          bold: true,
          fill: c.status === 'MISMATCH' ? '#FEE2E2' : '#DCFCE7',
          color: c.status === 'MISMATCH' ? '#991B1B' : '#166534',
        },
        {
          text: c.valuesByDoc
            .map((v) => `${isAr ? v.docNameAr : v.docNameEn} (${v.sectionLabel}): ${v.value}`)
            .join(' | '),
        },
      ]),
      [0.24, 0.16, 0.6]
    );
  }
  drawTextParagraph(
    `${isAr ? 'فحص المستندات الغريبة:' : 'Rogue / Cross-Shipment Check:'} ${
      model.rogueDocuments.length > 0
        ? model.rogueDocuments
            .map((r) => `${r.fileName} (${isAr ? r.reasonAr : r.reasonEn})`)
            .join(' ; ')
        : isAr
        ? 'سليم — جميع الملفات تنتمي لنفس الشحنة.'
        : 'Clear — All uploaded files belong to this shipment.'
    }`,
    model.rogueDocuments.length > 0 ? '#991B1B' : '#166534',
    14,
    model.rogueDocuments.length > 0
  );
  drawTextParagraph(
    `${isAr ? 'تحذيرات OCR:' : 'OCR Quality Warnings:'} ${
      model.ocrWarnings.length > 0
        ? model.ocrWarnings.map((w) => `${w.fileName}: ${isAr ? w.messageAr : w.messageEn}`).join(' ; ')
        : isAr
        ? 'لا توجد تحذيرات.'
        : 'None.'
    }`,
    model.ocrWarnings.length > 0 ? '#92400E' : '#475569',
    13,
    false
  );

  // SECTION 3
  drawSectionBar(
    isAr
      ? 'القسم ٣ — خطة العمل ذات الأولوية والقوانين والتدابير الوقائية'
      : 'Section 3 — Prioritized Action Plan, Laws & Preventive Measures'
  );
  drawTable(
    [
      '#',
      isAr ? 'الأولوية' : 'Priority',
      isAr ? 'الإطار الزمني' : 'Timeframe',
      isAr ? 'الإجراء المطلوب' : 'Required Action & Preventive Step',
    ],
    model.prioritizedActions.map((act) => [
      { text: String(act.order), bold: true },
      {
        text: act.priority,
        bold: true,
        fill:
          act.priority === 'CRITICAL'
            ? '#FEE2E2'
            : act.priority === 'REQUIRED'
            ? '#FEF3C7'
            : '#E2E8F0',
        color:
          act.priority === 'CRITICAL'
            ? '#991B1B'
            : act.priority === 'REQUIRED'
            ? '#92400E'
            : '#1E293B',
      },
      { text: isAr ? act.timeframeAr : act.timeframeEn },
      { text: isAr ? act.actionAr : act.actionEn },
    ]),
    [0.06, 0.16, 0.22, 0.56]
  );
  drawTextParagraph(
    `${isAr ? 'قوانين التصدير (بلد المنشأ):' : 'Origin Export Laws:'} ${
      evaluation.dualCountry.exportRules.map((r) => `[${r.ruleId}] ${isAr ? r.titleAr : r.titleEn}`).join(' | ') ||
      (isAr ? evaluation.dualCountry.exportSummaryAr : evaluation.dualCountry.exportSummaryEn)
    }`,
    '#0F172A',
    13,
    false
  );
  drawTextParagraph(
    `${isAr ? 'قوانين الاستيراد (بلد الوصول):' : 'Destination Import Laws:'} ${
      evaluation.dualCountry.importRules.map((r) => `[${r.ruleId}] ${isAr ? r.titleAr : r.titleEn}`).join(' | ') ||
      (isAr ? evaluation.dualCountry.importSummaryAr : evaluation.dualCountry.importSummaryEn)
    }`,
    '#0F172A',
    13,
    false
  );

  // SECTION 4
  drawSectionBar(
    isAr
      ? 'القسم ٤ — قائمة تسليم المخلص الجمركي وسجل التدقيق'
      : 'Section 4 — Customs Broker Handover Checklist & Audit Trail Summary'
  );
  const gPal =
    model.brokerGate.status === 'AUTHORIZED'
      ? { fill: '#DCFCE7', border: '#16A34A', text: '#166534' }
      : model.brokerGate.status === 'CONDITIONAL_OVERRIDE'
      ? { fill: '#FEF3C7', border: '#D97706', text: '#92400E' }
      : { fill: '#FEE2E2', border: '#DC2626', text: '#991B1B' };
  drawCalloutBox(
    `${isAr ? model.brokerGate.bannerAr : model.brokerGate.bannerEn} — ${
      isAr ? model.brokerGate.detailAr : model.brokerGate.detailEn
    }`,
    gPal,
    14,
    true
  );
  drawTable(
    [
      isAr ? 'المستند' : 'Document / Permit',
      isAr ? 'الإلزامية' : 'Req.',
      isAr ? 'الحالة' : 'Status',
      isAr ? 'ملاحظات المخلص' : 'Broker Notes',
    ],
    shipment.documents.map((doc) => [
      { text: isAr ? doc.nameAr : doc.nameEn, bold: true },
      { text: doc.required ? (isAr ? 'إلزامي' : 'Req') : isAr ? 'اختياري' : 'Opt' },
      {
        text: `${doc.present ? (isAr ? 'مرفق' : 'Attached') : isAr ? 'مفقود' : 'Missing'} / ${doc.verification.toUpperCase()}`,
        fill:
          !doc.present && doc.required
            ? '#FEF3C7'
            : doc.verification === 'flagged'
            ? '#FEE2E2'
            : doc.present && doc.verification === 'verified'
            ? '#DCFCE7'
            : undefined,
        color:
          !doc.present && doc.required
            ? '#92400E'
            : doc.verification === 'flagged'
            ? '#991B1B'
            : doc.present && doc.verification === 'verified'
            ? '#166534'
            : '#0F172A',
      },
      {
        text:
          [doc.referenceNumber, doc.fileName, isAr ? doc.notesAr : doc.notesEn]
            .filter(Boolean)
            .join(' — ') || '—',
      },
    ]),
    [0.3, 0.1, 0.24, 0.36]
  );
  drawTable(
    [
      isAr ? 'الوقت' : 'Time',
      isAr ? 'الدور' : 'Role',
      isAr ? 'الإجراء' : 'Action',
      isAr ? 'الملخص' : 'Summary',
    ],
    model.auditEvents.slice(0, 8).map((ev) => [
      { text: ev.timestamp.slice(0, 19).replace('T', ' ') },
      { text: ev.actorRole },
      { text: `${ev.actionType} (${ev.verdictAtTime})` },
      { text: isAr ? ev.summaryAr : ev.summaryEn },
    ]),
    [0.18, 0.18, 0.22, 0.42]
  );

  if (model.advisoryDecisions.length > 0) {
    drawTable(
      [
        isAr ? 'الإشعار الاحترازي' : 'Advisory Notice',
        isAr ? 'القرار' : 'Status',
        isAr ? 'المراجع' : 'Reviewer',
        isAr ? 'المبرر' : 'Reason',
      ],
      model.advisoryDecisions.map((ad) => [
        { text: `${ad.noticeId}: ${ad.title}` },
        { text: ad.status, bold: true },
        { text: ad.reviewer },
        { text: ad.reason },
      ]),
      [0.3, 0.18, 0.18, 0.34]
    );
  }

  // SECTION 5 — Embedded Uploaded Document Images
  drawSectionBar(
    isAr
      ? 'القسم ٥ — صور المستندات الأصلية المرفوعة'
      : 'Section 5 — Original Uploaded Document Images'
  );
  if (model.embeddedImages.length === 0) {
    drawTextParagraph(
      isAr
        ? 'لم يتم إرفاق صور نقطية (PNG/JPG/WEBP) لهذه الشحنة.'
        : 'No raster document images (PNG/JPG/WEBP) attached to this shipment packet.',
      '#475569',
      14,
      false
    );
  } else {
    for (let idx = 0; idx < model.embeddedImages.length; idx++) {
      const repImg = model.embeddedImages[idx];
      const loaded = await loadImageElement(repImg.dataUrl);
      const boxH = loaded ? 330 : 48;
      ensureSpace(boxH + 36);
      drawTextParagraph(
        `${idx + 1}. ${repImg.fileName} — ${
          isAr ? repImg.categoryLabelAr : repImg.categoryLabelEn
        } (${isAr ? repImg.extractionStatusLabelAr : repImg.extractionStatusLabelEn})`,
        '#0F172A',
        14,
        true
      );
      if (loaded) {
        const maxDrawW = contentW - 24;
        const maxDrawH = 290;
        const ratio = Math.min(maxDrawW / (loaded.width || 800), maxDrawH / (loaded.height || 600));
        const drawW = Math.max(80, Math.round((loaded.width || 800) * ratio));
        const drawH = Math.max(60, Math.round((loaded.height || 600) * ratio));
        const drawX = Math.round((pageW - drawW) / 2);
        cur.ctx.strokeStyle = '#CBD5E1';
        cur.ctx.strokeRect(drawX - 4, cur.y - 4, drawW + 8, drawH + 8);
        cur.ctx.drawImage(loaded, drawX, cur.y, drawW, drawH);
        cur.y += drawH + 20;
      }
    }
  }

  // Footer page numbering
  pages.forEach((p, idx) => {
    p.ctx.font = `400 12px ${fontFamily}`;
    p.ctx.fillStyle = '#64748B';
    p.ctx.textAlign = 'center';
    p.ctx.fillText(
      `TradeFlow Agent Pro — ${fields.shipmentRef || 'Shipment'} — ${idx + 1} / ${pages.length}`,
      pageW / 2,
      pageH - 36
    );
  });

  const out: RenderedPdfPageData[] = [];
  for (const p of pages) {
    const dataUrl = p.canvas.toDataURL('image/jpeg', 0.9);
    const parsed = parseDataUrlImage(dataUrl);
    if (parsed) {
      out.push({
        jpegBytes: parsed.bytes,
        widthPx: pageW,
        heightPx: pageH,
        searchableLines: p.lines,
      });
    }
  }
  return out;
}

function escapePdfLiteral(str: string): string {
  return str
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPdfBinaryFromParts(
  objects: Array<{ id: number; header: string; streamBytes?: Uint8Array }>
): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let byteCursor = 0;
  const pushStr = (s: string) => {
    const b = new TextEncoder().encode(s);
    chunks.push(b);
    byteCursor += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteCursor += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (const obj of objects) {
    offsets[obj.id] = byteCursor;
    pushStr(`${obj.id} 0 obj\n${obj.header}\n`);
    if (obj.streamBytes) {
      pushStr('stream\n');
      pushBytes(obj.streamBytes);
      pushStr('\nendstream\n');
    }
    pushStr('endobj\n');
  }

  const xrefOffset = byteCursor;
  pushStr(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let id = 1; id <= objects.length; id++) {
    const off = String(offsets[id] || 0).padStart(10, '0');
    pushStr(`${off} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
  );

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const res = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    res.set(c, pos);
    pos += c.length;
  }
  return res;
}

function buildFallbackTextPdfBytes(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  model: UnifiedBrokerReportModel
): Uint8Array {
  const { fields } = shipment;
  const pageLinesList: string[][] = [
    [
      'TradeFlow Agent Pro — Unified Customs Clearance & Compliance Report',
      `Rule Pack: ${model.activeRulePack.version} | Effective: ${model.activeRulePack.effectiveDateRange} | Source: ${model.activeRulePack.sourceType}`,
      `Shipment Ref: ${fields.shipmentRef || '-'} | ACID: ${model.acidNumber} | B/L: ${fields.blNumber || '-'} | Vessel: ${fields.vesselName || '-'}`,
      `Regime: ${fields.regime || 'COMMERCIAL_IMPORT'}${fields.freeZoneFormRef ? ` (Form 1: ${fields.freeZoneFormRef})` : ''} | Verdict: ${model.verdictLabelEn} | Readiness: ${evaluation.isNumericScoreBlocked ? 'BLOCKED' : `${evaluation.scorePercent}%`} | Risk Score: ${model.riskScore}/100 (${model.riskBandEn})`,
      'Section 1 — Shipment Overview, Compliance Status & Indicative Duty/VAT',
      `Route: ${fields.originCountry || '-'} (${fields.originPort || '-'}) -> ${fields.destinationCountry || '-'} (${fields.destinationPort || '-'})`,
      `Exporter: ${fields.exporterName || '-'} | Importer: ${fields.importerName || '-'}`,
      `Commodity: ${fields.goodsDescriptionEn || '-'} | HS/Purpose: ${fields.hsCode || fields.purposeCode || '-'}`,
      `Value: ${fields.invoiceCurrency} ${fields.invoiceTotal ?? 0} | Duty (${model.dutyEstimate.dutyRatePercent}%): ${model.dutyEstimate.estimatedDuty} | VAT (${model.dutyEstimate.vatRatePercent}%): ${model.dutyEstimate.estimatedVat}`,
      `Human Sign-Off: ${model.signOffStatusEn}`,
      `Disclaimer: ${model.dutyEstimate.disclaimerEn}`,
    ],
    [
      'Section 2 — Document Status, Missing Items, Conflicts & Rogue Documents',
      `Uploaded Files (${model.uploadedFilesSummary.length}): ${model.uploadedFilesSummary.map((u) => `${u.fileName} [${u.categoryEn}]`).join(', ') || 'None'}`,
      `Missing Mandatory Docs: ${evaluation.missingRequiredDocs.map((d) => d.nameEn).join(', ') || 'None'}`,
      `Empty Mandatory Fields: ${model.emptyMandatoryFields.map((f) => f.labelEn).join(', ') || 'None'}`,
      `Cross-Doc Checks: ${evaluation.crossDocComparisons.map((c) => `${c.labelEn}=${c.status}`).join(' | ') || 'None'}`,
      `B/L & Vessel Groups: ${(evaluation.blGroups || []).map((g) => `${g.blNumber || g.groupKey} (${g.vesselName || 'No vessel'}, ${g.segmentCount} sec)`).join(' | ') || 'Single Packet'}`,
      `Quarantined / Deduplicated: ${(evaluation.quarantinedFiles || []).join(', ') || 'None'} | Deduplicated Pages: ${shipment.deduplicatedCount ?? 0}`,
      `Rogue / Cross-Shipment Documents: ${model.rogueDocuments.map((r) => `${r.fileName}: ${r.reasonEn}`).join(' | ') || 'Clear'}`,
      `OCR Warnings: ${model.ocrWarnings.map((w) => `${w.fileName}: ${w.messageEn}`).join(' | ') || 'None'}`,
      'Section 3 — Prioritized Action Plan, Laws & Preventive Measures',
      ...model.prioritizedActions
        .slice(0, 8)
        .map((a) => `#${a.order} [${a.priority}] (${a.timeframeEn}): ${a.actionEn}`),
      `Origin Export Laws: ${evaluation.dualCountry.exportRules.map((r) => r.ruleId).join(', ') || 'N/A'}`,
      `Destination Import Laws: ${evaluation.dualCountry.importRules.map((r) => r.ruleId).join(', ') || 'N/A'}`,
    ],
    [
      'Section 4 — Customs Broker Handover Checklist & Audit Trail Summary',
      model.brokerGate.bannerEn,
      model.brokerGate.detailEn,
      ...shipment.documents.map(
        (d) => `- ${d.nameEn}: ${d.present ? 'Attached' : 'Missing'} / ${d.verification.toUpperCase()}`
      ),
      'Audit Events:',
      ...model.auditEvents.slice(0, 6).map((e) => `${e.timestamp} | ${e.actorRole} | ${e.actionType}`),
      ...(model.advisoryDecisions.length > 0
        ? [
            'Precautionary Advisory Decisions:',
            ...model.advisoryDecisions.map(
              (ad) => `${ad.noticeId}: ${ad.status} | Reviewer: ${ad.reviewer} | ${ad.reason}`
            ),
          ]
        : []),
      'Section 5 — Original Uploaded Document Images',
      ...(model.embeddedImages.length > 0
        ? model.embeddedImages.map((img, i) => `${i + 1}. ${img.fileName} (${img.categoryLabelEn})`)
        : ['No raster document images attached.']),
    ],
  ];

  const objects: Array<{ id: number; header: string; streamBytes?: Uint8Array }> = [];
  objects.push({ id: 1, header: '<< /Type /Catalog /Pages 2 0 R >>' });
  const fontObjId = 3;
  const pageIds: number[] = [];
  let nextId = 4;

  const pageEntries: Array<{ pageId: number; contentId: number; stream: Uint8Array }> = [];
  for (const lines of pageLinesList) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);
    const cmds = lines.map((line, i) =>
      i === 0
        ? `1 0 0 1 36 800 Tm (${escapePdfLiteral(line)}) Tj`
        : `0 -18 Td (${escapePdfLiteral(line.slice(0, 115))}) Tj`
    );
    const streamStr = `BT\n/F1 10 Tf\n${cmds.join('\n')}\nET\n`;
    pageEntries.push({
      pageId,
      contentId,
      stream: new TextEncoder().encode(streamStr),
    });
  }

  objects.push({
    id: 2,
    header: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  });
  objects.push({
    id: fontObjId,
    header: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  });

  for (const entry of pageEntries) {
    objects.push({
      id: entry.pageId,
      header: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${entry.contentId} 0 R >>`,
    });
    objects.push({
      id: entry.contentId,
      header: `<< /Length ${entry.stream.length} >>`,
      streamBytes: entry.stream,
    });
  }

  return buildPdfBinaryFromParts(objects);
}

export async function generateBrokerPdfReport(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  auditTrail: AuditRecord[],
  role: OperatorRole,
  lang: Language,
  activeRulePack: ActiveRulePackMetadata = BASELINE_RULE_PACK_META,
  advisoryExtras?: {
    notices?: AdvisoryNotice[];
    decisions?: Record<string, AdvisoryDecisionRecord>;
  }
): Promise<Blob> {
  const model = buildUnifiedBrokerReportModel(
    shipment,
    evaluation,
    auditTrail,
    role,
    lang,
    activeRulePack,
    advisoryExtras
  );
  const renderedPages = await renderReportPagesOnCanvas(shipment, evaluation, model);

  if (!renderedPages || renderedPages.length === 0) {
    const fallbackBytes = buildFallbackTextPdfBytes(shipment, evaluation, model);
    return new Blob([fallbackBytes as unknown as BlobPart], { type: 'application/pdf' });
  }

  const objects: Array<{ id: number; header: string; streamBytes?: Uint8Array }> = [];
  objects.push({ id: 1, header: '<< /Type /Catalog /Pages 2 0 R >>' });
  const fontObjId = 3;
  const pageIds: number[] = [];
  let nextId = 4;

  const pageObjects: Array<{
    pageId: number;
    imgId: number;
    contentId: number;
    pageData: RenderedPdfPageData;
  }> = [];

  for (const p of renderedPages) {
    const pageId = nextId++;
    const imgId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);
    pageObjects.push({ pageId, imgId, contentId, pageData: p });
  }

  objects.push({
    id: 2,
    header: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  });
  objects.push({
    id: fontObjId,
    header: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  });

  for (const entry of pageObjects) {
    const { pageId, imgId, contentId, pageData } = entry;
    const textCommands = pageData.searchableLines
      .slice(0, 35)
      .map(
        (line, idx) =>
          `1 0 0 1 20 ${Math.max(10, 820 - idx * 14)} Tm (${escapePdfLiteral(line.slice(0, 120))}) Tj`
      )
      .join('\n');
    const contentStreamStr = `q\n595.28 0 0 841.89 0 0 cm\n/Im1 Do\nQ\nBT\n/F1 8 Tf\n3 Tr\n${textCommands}\nET\n`;
    const contentBytes = new TextEncoder().encode(contentStreamStr);

    objects.push({
      id: pageId,
      header: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im1 ${imgId} 0 R >> /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
    objects.push({
      id: imgId,
      header: `<< /Type /XObject /Subtype /Image /Width ${pageData.widthPx} /Height ${pageData.heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pageData.jpegBytes.length} >>`,
      streamBytes: pageData.jpegBytes,
    });
    objects.push({
      id: contentId,
      header: `<< /Length ${contentBytes.length} >>`,
      streamBytes: contentBytes,
    });
  }

  const pdfBytes = buildPdfBinaryFromParts(objects);
  return new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
}
