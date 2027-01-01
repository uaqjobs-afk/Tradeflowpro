import { DOCUMENT_CATALOG, INITIAL_CUSTOMS_LAWS } from '../data/demoShipments';
import { localizeFieldKeyAr } from './arabicLawLocalization';
import {
  ComplianceEvaluation,
  ComplianceIssue,
  CrossDocumentComparisonItem,
  CustomsLawRule,
  DocumentCategory,
  DocumentChecklistItem,
  DocumentSegment,
  DualCountryComplianceSummary,
  JurisdictionRole,
  OcrGateStatus,
  ReadinessStatus,
  RegulatoryEngineMode,
  RegulatorySyncState,
  ScheduleUrgencyResult,
  ShipmentBlGroup,
  ShipmentFields,
  ShipmentRecord,
  UrgencyLevel,
  VerdictStatus,
  VerifiedCitation,
  VerifiedRegulatoryAuditSummary,
} from '../types/tradeflow';
import {
  areBilingualValuesEquivalent,
  BilingualFieldKind,
  canonicalizeBankBilingual,
  canonicalizeCountryBilingual,
  canonicalizeCurrencyBilingual,
  canonicalizeIncotermsBilingual,
  canonicalizePortBilingual,
  extractLogicalEntitiesFromText,
  findEquivalentValueInDocumentText,
} from './bilingualMatcher';
import {
  fuzzyMatchEntities,
  groupSegmentsByBlAndVessel,
} from './maritimeSanitizer';
import { saveLawsToVault } from './regulatoryIndexedDb';
import { buildShipmentLegalProfile, isEuCountryCode } from './shipmentClassifier';

export function computeDaysDifference(targetIsoDate: string, referenceIsoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetIsoDate) || !/^\d{4}-\d{2}-\d{2}$/.test(referenceIsoDate)) {
    return null;
  }
  const targetMs = Date.parse(`${targetIsoDate}T00:00:00Z`);
  const refMs = Date.parse(`${referenceIsoDate}T00:00:00Z`);
  if (Number.isNaN(targetMs) || Number.isNaN(refMs)) return null;
  return Math.round((targetMs - refMs) / 86_400_000);
}

function matchesCountryToken(haystack: string, token: string): boolean {
  const clean = token.trim().toLowerCase();
  if (!clean) return false;
  if (clean === '*') return true;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

export function isRuleTemporallyValidForShipment(
  rule: CustomsLawRule,
  fields: ShipmentFields
): boolean {
  const refDate = [fields.etdDate, fields.etaDate, fields.invoiceDate].find(
    (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())
  );
  if (!refDate) return true;
  const cleanRef = refDate.trim();
  if (rule.validFrom && /^\d{4}-\d{2}-\d{2}$/.test(rule.validFrom) && cleanRef < rule.validFrom) {
    return false;
  }
  if (rule.validTo && /^\d{4}-\d{2}-\d{2}$/.test(rule.validTo) && cleanRef > rule.validTo) {
    return false;
  }
  return true;
}

export function sanitizeCustomsLaws(rawLaws: CustomsLawRule[]): {
  laws: CustomsLawRule[];
  modified: boolean;
} {
  let modified = false;
  const correctedEgAci = INITIAL_CUSTOMS_LAWS.find((r) => r.ruleId === 'EG-ACI-2026-01');
  const correctedEgExport = INITIAL_CUSTOMS_LAWS.find((r) => r.ruleId === 'EG-EXPORT-2026-01');

  const cleaned = rawLaws
    .filter((rule) => {
      if (!rule || typeof rule.ruleId !== 'string') {
        modified = true;
        return false;
      }
      // Remove stale simulated REG-UPD-* rules that mistakenly attached phytosanitary_cert to non-agri/industrial or service shipments
      if (
        rule.ruleId.startsWith('REG-UPD-') &&
        Array.isArray(rule.requiredDocs) &&
        rule.requiredDocs.includes('phytosanitary_cert')
      ) {
        if (rule.cargoScope === 'service') {
          modified = true;
          return false;
        }
        if (Array.isArray(rule.hsPrefixes) && rule.hsPrefixes.length > 0) {
          const allNonAgri = rule.hsPrefixes.every((p) => {
            const d = String(p).replace(/[^0-9]/g, '').slice(0, 2);
            if (d.length < 2) return false;
            return Number(d) > 24;
          });
          if (allNonAgri) {
            modified = true;
            return false;
          }
        }
      }
      return true;
    })
    .map((rule) => {
      // Upgrade legacy EG-ACI-2026-01 (which wrongly matched exports and wildcard corridors)
      if (
        rule.ruleId === 'EG-ACI-2026-01' &&
        correctedEgAci &&
        (rule.jurisdictionRole === 'export' ||
          rule.originCountries?.includes('*') ||
          rule.destinationCountries?.includes('*'))
      ) {
        modified = true;
        return correctedEgAci;
      }
      // Upgrade legacy DRAFT-EG-ECA-ACI-AIR-2026 (Egypt import ACI must NEVER match Egyptian exports/transit)
      if (
        rule.ruleId === 'DRAFT-EG-ECA-ACI-AIR-2026' &&
        (rule.jurisdictionRole !== 'import' ||
          !rule.destinationCountries?.includes('Egypt') ||
          !Array.isArray(rule.regimeScope) ||
          !rule.regimeScope.includes('COMMERCIAL_IMPORT') ||
          rule.regimeScope.length !== 1)
      ) {
        modified = true;
        return {
          ...rule,
          jurisdictionRole: 'import' as const,
          originCountries: ['*'],
          destinationCountries: ['Egypt', 'EG'],
          regimeScope: ['COMMERCIAL_IMPORT'] as CustomsLawRule['regimeScope'],
          cargoScope: 'physical' as const,
        };
      }
      // Upgrade legacy DRAFT-EG-ECA-TRANSIT-CIRC19-2026 (indirect transit rule must ONLY match TRANSIT)
      if (
        rule.ruleId === 'DRAFT-EG-ECA-TRANSIT-CIRC19-2026' &&
        (!Array.isArray(rule.regimeScope) ||
          !rule.regimeScope.includes('TRANSIT') ||
          rule.regimeScope.length !== 1)
      ) {
        modified = true;
        return {
          ...rule,
          regimeScope: ['TRANSIT'] as CustomsLawRule['regimeScope'],
        };
      }
      // Upgrade legacy DRAFT-INTL-WCO-IPPC-UN-2026 (must NOT use wildcard '*' for phytosanitary certs)
      if (
        rule.ruleId === 'DRAFT-INTL-WCO-IPPC-UN-2026' &&
        rule.hsPrefixes.includes('*')
      ) {
        modified = true;
        return {
          ...rule,
          hsPrefixes: Array.from({ length: 24 }, (_, idx) => String(idx + 1).padStart(2, '0')),
          cargoScope: 'physical' as const,
        };
      }
      return rule;
    });

  if (correctedEgExport && !cleaned.some((r) => r.ruleId === 'EG-EXPORT-2026-01')) {
    cleaned.unshift(correctedEgExport);
    modified = true;
  }

  return { laws: cleaned, modified };
}

export function isShipmentAwaitingIntake(shipment: ShipmentRecord): boolean {
  const f = shipment.fields;
  const hasUploaded = Boolean(shipment.uploadedFiles && shipment.uploadedFiles.length > 0);
  const hasSegments = Boolean(shipment.documentSegments && shipment.documentSegments.length > 0);
  const hasPresentDoc = shipment.documents.some((d) => d.present);
  if (hasUploaded || hasSegments || hasPresentDoc) return false;
  if (
    Boolean(f.isServiceInvoice) ||
    f.regime === 'SERVICE_EXPORT' ||
    f.regime === 'FREE_ZONE_IMPORT' ||
    f.regime === 'TRANSIT'
  ) {
    return false;
  }
  const hasText = [
    f.originCountry,
    f.originPort,
    f.destinationCountry,
    f.destinationPort,
    f.hsCode,
    f.purposeCode,
    f.exporterName,
    f.importerName,
    f.invoiceNumber,
    f.goodsDescriptionEn,
    f.goodsDescriptionAr,
    f.blNumber,
    f.freeZoneFormRef,
    f.acidOrLc,
  ].some((v) => typeof v === 'string' && v.trim().length > 0);
  const hasNumeric =
    f.invoiceTotal !== null ||
    f.packingListValue !== null ||
    f.grossWeightKg !== null ||
    f.netWeightKg !== null;
  return !hasText && !hasNumeric;
}

export function matchApplicableLaws(
  fields: ShipmentFields,
  laws: CustomsLawRule[]
): CustomsLawRule[] {
  const hasAnyRouteOrCargo =
    Boolean(fields.originCountry?.trim()) ||
    Boolean(fields.originPort?.trim()) ||
    Boolean(fields.destinationCountry?.trim()) ||
    Boolean(fields.destinationPort?.trim()) ||
    Boolean(fields.hsCode?.trim()) ||
    Boolean(fields.purposeCode?.trim()) ||
    Boolean(fields.isServiceInvoice) ||
    Boolean(fields.freeZoneFormRef?.trim()) ||
    fields.regime === 'FREE_ZONE_IMPORT' ||
    fields.regime === 'TRANSIT' ||
    fields.regime === 'SERVICE_EXPORT';
  if (!hasAnyRouteOrCargo) {
    return [];
  }

  const profile = buildShipmentLegalProfile(fields);
  const cleanHs = fields.hsCode.replace(/[^0-9]/g, '');
  const cleanPurpose = (fields.purposeCode || '').trim().toUpperCase();
  const origin = `${fields.originCountry} ${fields.originPort}`.trim();
  const dest = `${fields.destinationCountry} ${fields.destinationPort}`.trim();
  const hasValidPurposeFormat = /^[A-Z0-9]{4,8}$/i.test(cleanPurpose);
  const isService =
    profile.cargoClass === 'SERVICE' ||
    Boolean(fields.isServiceInvoice) ||
    (hasValidPurposeFormat && cleanHs.length === 0);
  const isTransit = profile.tradeDirection === 'TRANSIT';
  const activeRegime =
    fields.regime || (fields.freeZoneFormRef ? 'FREE_ZONE_IMPORT' : 'COMMERCIAL_IMPORT');

  const matchesCountryOrCode = (
    haystack: string,
    inferredCode: string | null,
    tokens: string[]
  ): boolean => {
    if (tokens.includes('*')) return true;
    if (haystack.length > 0 && tokens.some((t) => matchesCountryToken(haystack, t))) {
      return true;
    }
    if (inferredCode) {
      const codeLower = inferredCode.toLowerCase();
      if (tokens.some((t) => t.trim().toLowerCase() === codeLower)) return true;
      if (isEuCountryCode(inferredCode) && tokens.some((t) => t.trim().toUpperCase() === 'EU')) {
        return true;
      }
    }
    return false;
  };

  const activeCandidates = laws
    .filter((rule) => {
      const scope = rule.cargoScope ?? 'all';
      if (isService && scope === 'physical') return false;
      if (!isService && scope === 'service') return false;

      // Indirect transit is exempt from destination import conformity & Egyptian import ACID (ECA Circular 19/2026)
      if (isTransit && (rule.ruleId === 'EG-ACI-2026-01' || rule.jurisdictionRole === 'import')) {
        return false;
      }

      const regimeScopes = Array.isArray(rule.regimeScope)
        ? rule.regimeScope
        : rule.regimeScope
        ? [rule.regimeScope]
        : [];
      if (regimeScopes.length > 0 && !regimeScopes.includes('*')) {
        if (!regimeScopes.includes(activeRegime)) {
          return false;
        }
      }

      const hsMatch =
        rule.hsPrefixes.includes('*') ||
        (cleanHs.length >= 2 &&
          rule.hsPrefixes.some((prefix) => cleanHs.startsWith(prefix.replace(/[^0-9]/g, ''))));

      const purposeMatch =
        !rule.purposePrefixes ||
        rule.purposePrefixes.length === 0 ||
        rule.purposePrefixes.includes('*') ||
        (cleanPurpose.length > 0 &&
          rule.purposePrefixes.some((p) => cleanPurpose.startsWith(p.toUpperCase()))) ||
        isService;

      const originMatch =
        !rule.originCountries ||
        rule.originCountries.length === 0 ||
        matchesCountryOrCode(origin, profile.originCountryCode, rule.originCountries);

      const destMatch = matchesCountryOrCode(
        dest,
        profile.destinationCountryCode,
        rule.destinationCountries
      );

      if (!(hsMatch && purposeMatch && originMatch && destMatch)) {
        return false;
      }

      return isRuleTemporallyValidForShipment(rule, fields);
    })
    .map((rule) => {
      // Defensive legal safeguard: never demand phytosanitary/health certs on non-agricultural cargo
      // from generic wildcard, draft international, live RSS, or simulated REG-UPD-* rules
      const isGenericPhytoSource =
        rule.hsPrefixes.includes('*') ||
        rule.ruleId.startsWith('REG-UPD-') ||
        rule.ruleId.startsWith('LIVE-') ||
        rule.ruleId === 'DRAFT-INTL-WCO-IPPC-UN-2026';
      if (
        !profile.isAgriFood &&
        isGenericPhytoSource &&
        rule.requiredDocs.includes('phytosanitary_cert')
      ) {
        return {
          ...rule,
          requiredDocs: rule.requiredDocs.filter((d) => d !== 'phytosanitary_cert'),
        };
      }
      return rule;
    });

  // Drop rules superseded by another active matched rule for this shipment's timeline
  const supersededIds = new Set<string>();
  for (const rule of activeCandidates) {
    if (rule.supersedesRuleId && rule.supersedesRuleId.trim()) {
      supersededIds.add(rule.supersedesRuleId.trim());
    }
  }
  return supersededIds.size > 0
    ? activeCandidates.filter((r) => !supersededIds.has(r.ruleId))
    : activeCandidates;
}

export function classifyRuleJurisdictionRole(rule: CustomsLawRule): JurisdictionRole {
  if (rule.jurisdictionRole) return rule.jurisdictionRole;
  const hasSpecificOrigin =
    Boolean(rule.originCountries?.length) &&
    rule.originCountries!.some((c) => c.trim() !== '*');
  const hasSpecificDest =
    Boolean(rule.destinationCountries?.length) &&
    rule.destinationCountries.some((c) => c.trim() !== '*');
  if (hasSpecificOrigin && !hasSpecificDest) return 'export';
  if (hasSpecificDest && !hasSpecificOrigin) return 'import';
  if (/export|shipper|rbi|fema|acid|nafeza/i.test(rule.jurisdiction) && !/import/i.test(rule.jurisdiction)) {
    return 'export';
  }
  if (/import|zatca|saber|ics2|reverse-charge|ustg|pafta|mirsal/i.test(rule.jurisdiction)) {
    return 'import';
  }
  return 'cross_border';
}

function evaluateGroupReadiness(
  rules: CustomsLawRule[],
  docs: DocumentChecklistItem[],
  issues: ComplianceIssue[],
  countryLabel: string,
  roleLabelEn: string,
  roleLabelAr: string
): { status: ReadinessStatus; summaryEn: string; summaryAr: string } {
  const requiredDocs = new Set<DocumentCategory>();
  rules.forEach((r) => r.requiredDocs.forEach((d) => requiredDocs.add(d)));

  const groupDocs = docs.filter((d) => requiredDocs.has(d.category));
  const missingDocs = groupDocs.filter((d) => !d.present);
  const flaggedDocs = groupDocs.filter((d) => d.verification === 'flagged');
  const unverifiedDocs = groupDocs.filter((d) => d.present && d.verification !== 'verified');
  const hasGroupError =
    flaggedDocs.length > 0 ||
    issues.some((i) => i.severity === 'error');

  if (rules.length === 0) {
    return {
      status: 'ACTION_REQUIRED',
      summaryEn: `Enter ${countryLabel || roleLabelEn} details to match jurisdiction-specific customs rules.`,
      summaryAr: `أدخل بيانات ${countryLabel || roleLabelAr} لمطابقة القوانين الجمركية الخاصة بها.`,
    };
  }

  if (hasGroupError) {
    return {
      status: 'CONFLICT',
      summaryEn: `${rules.length} rule(s) evaluated — resolve flagged documents or data conflicts before clearance.`,
      summaryAr: `تم تقييم ${rules.length} قاعدة — عالج المستندات الموسومة أو تعارضات البيانات قبل التخليص.`,
    };
  }

  if (missingDocs.length > 0 || unverifiedDocs.length > 0) {
    const partsEn: string[] = [];
    const partsAr: string[] = [];
    if (missingDocs.length > 0) {
      partsEn.push(`missing: ${missingDocs.map((d) => d.nameEn).join(', ')}`);
      partsAr.push(`ناقص: ${missingDocs.map((d) => d.nameAr).join('، ')}`);
    }
    if (unverifiedDocs.length > 0) {
      partsEn.push(`awaiting verification: ${unverifiedDocs.map((d) => d.nameEn).join(', ')}`);
      partsAr.push(`بانتظار التحقق: ${unverifiedDocs.map((d) => d.nameAr).join('، ')}`);
    }
    return {
      status: 'ACTION_REQUIRED',
      summaryEn: `${rules.length} rule(s) matched (${partsEn.join('; ')}).`,
      summaryAr: `تطابقت ${rules.length} قاعدة (${partsAr.join('؛ ')}).`,
    };
  }

  return {
    status: 'COMPLIANT',
    summaryEn: `All ${rules.length} ${roleLabelEn.toLowerCase()} rule(s) and required documents verified.`,
    summaryAr: `تم استيفاء جميع القواعد (${rules.length}) والمستندات المطلوبة لـ${roleLabelAr}.`,
  };
}

export function evaluateDualCountryCompliance(
  fields: ShipmentFields,
  docs: DocumentChecklistItem[],
  issues: ComplianceIssue[],
  matchedLaws: CustomsLawRule[]
): DualCountryComplianceSummary {
  const exportRules = matchedLaws.filter((r) => classifyRuleJurisdictionRole(r) === 'export');
  const importRules = matchedLaws.filter((r) => classifyRuleJurisdictionRole(r) === 'import');
  const crossBorderRules = matchedLaws.filter((r) => classifyRuleJurisdictionRole(r) === 'cross_border');

  const expEval = evaluateGroupReadiness(
    exportRules,
    docs,
    issues.filter((i) => i.field === 'originCountry' || i.field === 'purposeCode'),
    fields.originCountry || 'Origin Country',
    'Export Country',
    'بلد التصدير'
  );
  const impEval = evaluateGroupReadiness(
    importRules,
    docs,
    issues.filter((i) => i.field === 'destinationCountry' || i.field === 'hsCode'),
    fields.destinationCountry || 'Destination Country',
    'Import Country',
    'بلد الاستيراد'
  );
  const cbEval = evaluateGroupReadiness(
    crossBorderRules,
    docs,
    issues,
    'Cross-Border Packet',
    'Cross-Border & Document Consistency',
    'التوافق العابر للحدود'
  );

  return {
    exportRules,
    importRules,
    crossBorderRules,
    exportReadiness: expEval.status,
    importReadiness: impEval.status,
    crossBorderReadiness: cbEval.status,
    exportSummaryEn: expEval.summaryEn,
    exportSummaryAr: expEval.summaryAr,
    importSummaryEn: impEval.summaryEn,
    importSummaryAr: impEval.summaryAr,
    crossBorderSummaryEn: cbEval.summaryEn,
    crossBorderSummaryAr: cbEval.summaryAr,
  };
}

export function calculateScheduleUrgency(
  fields: ShipmentFields,
  referenceDate: string = new Date().toISOString().slice(0, 10)
): ScheduleUrgencyResult {
  const etdDaysRemaining = computeDaysDifference(fields.etdDate, referenceDate);
  const etaDaysRemaining = computeDaysDifference(fields.etaDate, referenceDate);
  const cutoffDaysRemaining = computeDaysDifference(fields.docCutoffDate, referenceDate);

  let urgency: UrgencyLevel = 'ON_TRACK';
  if (
    (cutoffDaysRemaining !== null && cutoffDaysRemaining < 0) ||
    (etaDaysRemaining !== null && etaDaysRemaining < 0)
  ) {
    urgency = 'OVERDUE';
  } else if (
    (cutoffDaysRemaining !== null && cutoffDaysRemaining <= 1) ||
    (etdDaysRemaining !== null && etdDaysRemaining >= 0 && etdDaysRemaining <= 2) ||
    (etaDaysRemaining !== null && etaDaysRemaining >= 0 && etaDaysRemaining <= 2)
  ) {
    urgency = 'CRITICAL';
  } else if (
    (cutoffDaysRemaining !== null && cutoffDaysRemaining <= 5) ||
    (etdDaysRemaining !== null && etdDaysRemaining >= 0 && etdDaysRemaining <= 5) ||
    (etaDaysRemaining !== null && etaDaysRemaining >= 0 && etaDaysRemaining <= 5)
  ) {
    urgency = 'WARNING';
  }

  const preventiveStepsEn: string[] = [];
  const preventiveStepsAr: string[] = [];

  if (cutoffDaysRemaining !== null && cutoffDaysRemaining < 0) {
    preventiveStepsEn.push(
      `Document cutoff passed ${Math.abs(cutoffDaysRemaining)} day(s) ago — immediately request carrier late-SI extension and submit complete customs packet.`
    );
    preventiveStepsAr.push(
      `انتهى موعد إغلاق المستندات قبل ${Math.abs(cutoffDaysRemaining)} يوم — اطلب فوراً تمديد تعليمات الشحن من الناقل وأكمل الملف الجمركي.`
    );
  } else if (cutoffDaysRemaining !== null && cutoffDaysRemaining <= 3) {
    preventiveStepsEn.push(
      `Document cutoff is in ${cutoffDaysRemaining} day(s) — lock Commercial Invoice, Packing List, and Pre-Arrival Declaration today to prevent roll-over.`
    );
    preventiveStepsAr.push(
      `موعد إغلاق المستندات خلال ${cutoffDaysRemaining} يوم — اعتمد الفاتورة وقائمة التعبئة والإقرار المسبق اليوم لتجنب تأجيل الحاوية.`
    );
  }

  if (etaDaysRemaining !== null && etaDaysRemaining >= 0 && etaDaysRemaining <= 5) {
    preventiveStepsEn.push(
      `Vessel arrives in ${etaDaysRemaining} day(s) — verify destination pre-clearance certificates (SABER / EUR.1 / Origin) are uploaded before berth arrival to avoid port demurrage.`
    );
    preventiveStepsAr.push(
      `وصول السفينة خلال ${etaDaysRemaining} يوم — تأكد من رفع شهادات التخليص المسبق (سابر / المنشأ / EUR.1) قبل الرسو لتجنب غرامات الأرضيات.`
    );
  }

  if (etdDaysRemaining !== null && etdDaysRemaining >= 0 && etdDaysRemaining <= 3) {
    preventiveStepsEn.push(
      `Departure (ETD) in ${etdDaysRemaining} day(s) — confirm container seal number, gross/net tare alignment, and port gate-in clearance.`
    );
    preventiveStepsAr.push(
      `موعد الإبحار خلال ${etdDaysRemaining} يوم — أكد رقم الحاوية وتطابق الأوزان وتصريح دخول الميناء.`
    );
  }

  if (preventiveStepsEn.length === 0) {
    if (fields.isServiceInvoice && etdDaysRemaining === null && etaDaysRemaining === null) {
      preventiveStepsEn.push(
        'Service invoice schedule — no physical vessel ETD/ETA or port cutoff applies. Focus on invoice date, Purpose Code, and remittance declaration.'
      );
      preventiveStepsAr.push(
        'فاتورة خدمات — لا تنطبق مواعيد الإبحار أو الوصول البحري. ركّز على تاريخ الفاتورة ورمز الغرض والإقرار البنكي/الضريبي.'
      );
    } else {
      preventiveStepsEn.push(
        'Schedule window is healthy (>5 days buffer). Complete routine human verification prior to cutoff.'
      );
      preventiveStepsAr.push(
        'الجدول الزمني آمن (مهلة أكثر من ٥ أيام). أكمل المراجعة البشرية الروتينية قبل موعد الإغلاق.'
      );
    }
  }

  const summaryByUrgency: Record<UrgencyLevel, { en: string; ar: string }> = {
    OVERDUE: {
      en: 'Overdue milestone detected — immediate intervention required to prevent customs hold or vessel roll-over.',
      ar: 'تم رصد موعد متأخر — يلزم تدخل فوري لمنع الحجز الجمركي أو ترحيل الشحنة.',
    },
    CRITICAL: {
      en: 'Critical deadline within 48 hours — prioritize missing documents and conflict fixes immediately.',
      ar: 'موعد نهائي حرج خلال ٤٨ ساعة — أعطِ الأولوية الفورية لاستكمال المستندات وحل التعارضات.',
    },
    WARNING: {
      en: 'Approaching shipment/arrival milestone (≤5 days) — complete verification to prevent port storage delays.',
      ar: 'موعد شحن أو وصول وشيك (≤ ٥ أيام) — أكمل التحقق لتفادي تأخير التخليص وغرامات الميناء.',
    },
    ON_TRACK: {
      en: fields.isServiceInvoice && etdDaysRemaining === null
        ? 'Service invoice workflow — physical cargo shipping cutoffs are not applicable.'
        : 'On-track schedule with adequate buffer ahead of cutoff and vessel arrival.',
      ar: fields.isServiceInvoice && etdDaysRemaining === null
        ? 'مسار فاتورة خدمات — مواعيد الشحن والوصول البحري غير مطلوبة.'
        : 'الجدول الزمني منتظم مع هامش زمني كافٍ قبل موعد الإغلاق والوصول.',
    },
  };

  return {
    etdDaysRemaining,
    etaDaysRemaining,
    cutoffDaysRemaining,
    urgency,
    summaryEn: summaryByUrgency[urgency].en,
    summaryAr: summaryByUrgency[urgency].ar,
    preventiveStepsEn,
    preventiveStepsAr,
  };
}

export function mergeChecklistWithMatchedLaws(
  currentDocs: DocumentChecklistItem[],
  matchedLaws: CustomsLawRule[],
  strictMatchedOnly: boolean = false
): DocumentChecklistItem[] {
  const requiredCategories = new Set<DocumentCategory>();
  matchedLaws.forEach((law) => {
    law.requiredDocs.forEach((docCat) => requiredCategories.add(docCat));
  });

  const byCat = new Map<DocumentCategory, DocumentChecklistItem>();
  currentDocs.forEach((doc) => {
    byCat.set(doc.category, {
      ...doc,
      required: strictMatchedOnly
        ? requiredCategories.has(doc.category)
        : requiredCategories.has(doc.category) || doc.required,
    });
  });

  requiredCategories.forEach((cat) => {
    if (!byCat.has(cat)) {
      byCat.set(cat, {
        id: `doc-${cat}`,
        category: cat,
        nameEn: DOCUMENT_CATALOG[cat].nameEn,
        nameAr: DOCUMENT_CATALOG[cat].nameAr,
        required: true,
        present: false,
        verification: 'pending',
      });
    }
  });

  return Array.from(byCat.values());
}

function normalizePartyComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(llc|ltd|co|inc|corp|gmbh|pvt|plc|fzco|fze|s\.a\.e)\b/g, '')
    .replace(/[.,;:\-()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCountryComparison(value: string): string {
  return canonicalizeCountryBilingual(value);
}

export function reconcileCrossDocumentConsistency(
  segments: DocumentSegment[] | undefined,
  fields: ShipmentFields
): {
  comparisons: CrossDocumentComparisonItem[];
  issues: ComplianceIssue[];
  caughtValueMismatch: boolean;
  blGroups: ShipmentBlGroup[];
} {
  const segList = segments ?? [];
  const groupedPackets = groupSegmentsByBlAndVessel(segList);
  const blGroups = groupedPackets.map((g) => g.group);
  const comparisons: CrossDocumentComparisonItem[] = [];
  const issues: ComplianceIssue[] = [];
  let caughtValueMismatch = false;

  if (segList.length < 2) {
    if (
      fields.invoiceTotal !== null &&
      fields.packingListValue !== null &&
      Math.abs(fields.invoiceTotal - fields.packingListValue) > 0.01
    ) {
      const cur = fields.invoiceCurrency || 'USD';
      comparisons.push({
        id: 'cross-valuation',
        field: 'invoiceTotal',
        labelEn: 'Declared Value & Currency',
        labelAr: 'القيمة المصرح بها والعملة',
        status: 'MISMATCH',
        valuesByDoc: [
          {
            category: 'commercial_invoice',
            docNameEn: DOCUMENT_CATALOG.commercial_invoice.nameEn,
            docNameAr: DOCUMENT_CATALOG.commercial_invoice.nameAr,
            sectionLabel: 'Commercial Invoice',
            value: `${cur} ${fields.invoiceTotal.toLocaleString()}`,
          },
          {
            category: 'packing_list',
            docNameEn: DOCUMENT_CATALOG.packing_list.nameEn,
            docNameAr: DOCUMENT_CATALOG.packing_list.nameAr,
            sectionLabel: 'Packing List',
            value: `${cur} ${fields.packingListValue.toLocaleString()}`,
          },
        ],
        conflictDetailEn: `Commercial Invoice (${cur} ${fields.invoiceTotal.toLocaleString()}) differs from Packing List (${cur} ${fields.packingListValue.toLocaleString()}).`,
        conflictDetailAr: `قيمة الفاتورة التجارية (${fields.invoiceTotal.toLocaleString()} ${cur}) تختلف عن قائمة التعبئة (${fields.packingListValue.toLocaleString()} ${cur}).`,
        remediationEn: 'Reconcile totals across Commercial Invoice and Packing List before customs submission.',
        remediationAr: 'طابق الإجماليات بين الفاتورة التجارية وقائمة التعبئة قبل الإرسال للجمارك.',
      });
    }
    return { comparisons, issues, caughtValueMismatch: false, blGroups };
  }

  type DocValEntry = {
    category: DocumentCategory;
    docNameEn: string;
    docNameAr: string;
    sectionLabel: string;
    display: string;
    norm: string;
    numeric?: number;
    currency?: string;
  };

  const multiGroup = groupedPackets.length > 1;

  for (let gIdx = 0; gIdx < groupedPackets.length; gIdx++) {
    const packetGroup = groupedPackets[gIdx];
    const groupSegs = packetGroup.segments.filter((s) => !s.isNonTransactional);
    if (groupSegs.length < 2) continue;
    const groupPrefix = multiGroup
      ? `[B/L ${packetGroup.group.blNumber || packetGroup.group.groupKey}] `
      : '';
    const idSuffix = multiGroup ? `-${gIdx + 1}` : '';

    const evaluateDimension = (opts: {
      id: string;
      field: CrossDocumentComparisonItem['field'];
      issueField?: keyof ShipmentFields;
      issueCode: string;
      labelEn: string;
      labelAr: string;
      remediationEn: string;
      remediationAr: string;
      skipSingleSource?: boolean;
      allowFullTextFallback?: BilingualFieldKind | 'code' | 'bank';
      extract: (seg: DocumentSegment) => Omit<DocValEntry, 'category' | 'docNameEn' | 'docNameAr' | 'sectionLabel'> | null;
      isMatch?: (entries: Array<DocValEntry & { seg: DocumentSegment }>) => boolean;
    }) => {
      const entries: Array<DocValEntry & { seg: DocumentSegment }> = [];
      for (const seg of groupSegs) {
        const res = opts.extract(seg);
        if (!res || !res.display.trim()) continue;
        const sectionLabel =
          seg.sourceFileName &&
          seg.pageOrSectionLabel &&
          seg.pageOrSectionLabel !== seg.sourceFileName &&
          !seg.pageOrSectionLabel.includes(seg.sourceFileName)
            ? `${seg.sourceFileName} · ${seg.pageOrSectionLabel}`
            : seg.sourceFileName || seg.pageOrSectionLabel;
        entries.push({
          category: seg.category,
          docNameEn: seg.titleEn,
          docNameAr: seg.titleAr,
          sectionLabel,
          seg,
          ...res,
        });
      }
      if (entries.length === 0) return;

      if (entries.length === 1) {
        if (opts.skipSingleSource) return;
        comparisons.push({
          id: `${opts.id}${idSuffix}`,
          field: opts.field,
          labelEn: `${groupPrefix}${opts.labelEn}`,
          labelAr: `${groupPrefix}${opts.labelAr}`,
          status: 'SINGLE_SOURCE',
          valuesByDoc: entries.map((e) => ({
            category: e.category,
            docNameEn: e.docNameEn,
            docNameAr: e.docNameAr,
            sectionLabel: e.sectionLabel,
            value: e.display,
          })),
        });
        return;
      }

      let matched = opts.isMatch
        ? opts.isMatch(entries)
        : entries.every((e) => e.norm === entries[0].norm);

      // Position-independent full-document bilingual fact verification:
      // If strict slot-vs-slot comparison disagreed (e.g. different document order,
      // swapped columns, bank/LC layout, or Arabic vs English), verify whether the
      // same logical value actually EXISTS anywhere inside every other document.
      // CRITICAL: NEVER apply unrestricted full-text fallback to directional origin/destination
      // country or port fields — otherwise "Egypt" from Destination Country or "Port Said"
      // from Port of Discharge falsely marks an Origin Country contradiction ("South Korea" vs
      // "Egypt") as MATCHED!
      const isDirectionalLocationField =
        opts.id === 'cross-origin' ||
        opts.id === 'cross-destination' ||
        opts.id === 'cross-origin-port' ||
        opts.id === 'cross-dest-port';
      if (!matched && opts.allowFullTextFallback && !isDirectionalLocationField) {
        const fallbackKind = opts.allowFullTextFallback;
        const docStringValues = (seg: DocumentSegment) =>
          Object.values(seg.extractedFields || {})
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
        // Check if ANY entry's logical value is present in ALL documents in this group
        const anchorExistsEverywhere = entries.some((anchor) =>
          entries.every((other) => {
            if (other === anchor) return true;
            return findEquivalentValueInDocumentText(
              anchor.display,
              other.seg.textSnippet || '',
              docStringValues(other.seg),
              fallbackKind
            ).found;
          })
        );
        if (anchorExistsEverywhere) {
          matched = true;
        }
      }

      const valuesByDoc = entries.map((e) => ({
        category: e.category,
        docNameEn: e.docNameEn,
        docNameAr: e.docNameAr,
        sectionLabel: e.sectionLabel,
        value: e.display,
      }));

      if (matched) {
        comparisons.push({
          id: `${opts.id}${idSuffix}`,
          field: opts.field,
          labelEn: `${groupPrefix}${opts.labelEn}`,
          labelAr: `${groupPrefix}${opts.labelAr}`,
          status: 'MATCHED',
          valuesByDoc,
        });
        return;
      }

      const summaryEn = entries.map((e) => `${e.docNameEn} (${e.sectionLabel}): ${e.display}`).join(' vs. ');
      const summaryAr = entries.map((e) => `${e.docNameAr} (${e.sectionLabel}): ${e.display}`).join(' مقابل ');
      const conflictDetailEn = `${groupPrefix}${opts.labelEn} mismatch across uploaded packet — ${summaryEn}.`;
      const conflictDetailAr = `${groupPrefix}تعارض في ${opts.labelAr} عبر مستندات الملف — ${summaryAr}.`;

      comparisons.push({
        id: `${opts.id}${idSuffix}`,
        field: opts.field,
        labelEn: `${groupPrefix}${opts.labelEn}`,
        labelAr: `${groupPrefix}${opts.labelAr}`,
        status: 'MISMATCH',
        valuesByDoc,
        conflictDetailEn,
        conflictDetailAr,
        remediationEn: opts.remediationEn,
        remediationAr: opts.remediationAr,
      });

      issues.push({
        id: `issue-${opts.id}${idSuffix}`,
        code: opts.issueCode,
        severity: 'error',
        field: opts.issueField,
        titleEn: `${groupPrefix}Cross-Document Mismatch: ${opts.labelEn}`,
        titleAr: `${groupPrefix}تعارض بين المستندات: ${opts.labelAr}`,
        detailEn: conflictDetailEn,
        detailAr: conflictDetailAr,
        remediationEn: opts.remediationEn,
        remediationAr: opts.remediationAr,
      });

      if (opts.id === 'cross-valuation') {
        caughtValueMismatch = true;
      }
    };

    // 1. Invoice / Reference Number
    evaluateDimension({
      id: 'cross-invoice-ref',
      field: 'invoiceNumber',
      issueField: 'invoiceNumber',
      issueCode: 'CROSS_DOC_REF_MISMATCH',
      labelEn: 'Invoice Reference Number',
      labelAr: 'رقم الفاتورة المرجعي',
      remediationEn: 'Ensure all supporting certificates reference the exact same Commercial Invoice number.',
      remediationAr: 'تأكد من أن جميع المستندات المرفقة تشير إلى نفس رقم الفاتورة التجارية بدقة.',
      allowFullTextFallback: 'code',
      extract: (seg) => {
        const val = seg.extractedFields.invoiceNumber;
        if (!val) return null;
        return { display: val, norm: val.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() };
      },
    });

    // 2. Exporter / Shipper (Fuzzy + Bilingual + Position-Independent Full-Doc Search)
    evaluateDimension({
      id: 'cross-exporter',
      field: 'exporterName',
      issueField: 'exporterName',
      issueCode: 'CROSS_DOC_EXPORTER_MISMATCH',
      labelEn: 'Exporter / Shipper',
      labelAr: 'المصدر / الشاحن',
      remediationEn: 'Align the legal Exporter / Shipper name across Invoice, B/L, Certificate of Origin, and Declarations.',
      remediationAr: 'طابق الاسم القانوني للمصدر/الشاحن بين الفاتورة والبوليصة وشهادة المنشأ والإقرار الجمركي.',
      allowFullTextFallback: 'company',
      extract: (seg) => {
        const val = seg.extractedFields.exporterName;
        if (!val) return null;
        return { display: val, norm: normalizePartyComparison(val) };
      },
      isMatch: (entries) =>
        entries.every(
          (e) =>
            fuzzyMatchEntities(entries[0].display, e.display, 'company').matched ||
            areBilingualValuesEquivalent(entries[0].display, e.display, 'company').matched
        ),
    });

    // 3. Importer / Consignee (Fuzzy + Bilingual + Position-Independent Full-Doc Search)
    evaluateDimension({
      id: 'cross-importer',
      field: 'importerName',
      issueField: 'importerName',
      issueCode: 'CROSS_DOC_IMPORTER_MISMATCH',
      labelEn: 'Importer / Consignee',
      labelAr: 'المستورد / المرسل إليه',
      remediationEn: 'Align the Importer / Consignee legal entity across every document in the customs packet.',
      remediationAr: 'طابق اسم المستورد/المرسل إليه عبر كافة مستندات الملف الجمركي.',
      allowFullTextFallback: 'company',
      extract: (seg) => {
        const val = seg.extractedFields.importerName;
        if (!val) return null;
        return { display: val, norm: normalizePartyComparison(val) };
      },
      isMatch: (entries) =>
        entries.every(
          (e) =>
            fuzzyMatchEntities(entries[0].display, e.display, 'company').matched ||
            areBilingualValuesEquivalent(entries[0].display, e.display, 'company').matched
        ),
    });

    // 3b. Vessel Name (Fuzzy + Bilingual + Position-Independent Full-Doc Search)
    evaluateDimension({
      id: 'cross-vessel',
      field: 'vesselName',
      issueField: 'vesselName',
      issueCode: 'CROSS_DOC_VESSEL_MISMATCH',
      labelEn: 'Vessel Name',
      labelAr: 'اسم الباخرة',
      remediationEn: 'Verify vessel spelling matches across Bill of Lading, Customs Form, and Shipping Manifest.',
      remediationAr: 'تأكد من تطابق اسم الباخرة بين بوليصة الشحن والنموذج الجمركي وبيان الشحن.',
      skipSingleSource: true,
      allowFullTextFallback: 'vessel',
      extract: (seg) => {
        const val = seg.vesselName || seg.extractedFields.vesselName;
        if (!val) return null;
        return { display: val, norm: normalizePartyComparison(val) };
      },
      isMatch: (entries) =>
        entries.every(
          (e) =>
            fuzzyMatchEntities(entries[0].display, e.display, 'vessel').matched ||
            areBilingualValuesEquivalent(entries[0].display, e.display, 'vessel').matched
        ),
    });

    // 4. Origin Country
    evaluateDimension({
      id: 'cross-origin',
      field: 'originCountry',
      issueField: 'originCountry',
      issueCode: 'CROSS_DOC_ORIGIN_MISMATCH',
      labelEn: 'Origin Country',
      labelAr: 'بلد المنشأ',
      remediationEn: 'Verify Origin Country matches identically between Commercial Invoice, Certificate of Origin, and B/L.',
      remediationAr: 'تأكد من تطابق بلد المنشأ بين الفاتورة التجارية وشهادة المنشأ وبوليصة الشحن.',
      allowFullTextFallback: 'country',
      extract: (seg) => {
        const val = seg.extractedFields.originCountry;
        if (!val) return null;
        return { display: val, norm: normalizeCountryComparison(val) };
      },
    });

    // 5. Destination Country
    evaluateDimension({
      id: 'cross-destination',
      field: 'destinationCountry',
      issueField: 'destinationCountry',
      issueCode: 'CROSS_DOC_DESTINATION_MISMATCH',
      labelEn: 'Destination Country',
      labelAr: 'بلد الوصول',
      remediationEn: 'Confirm Destination Country matches across Invoice, Consignee address, B/L Port of Discharge, and Customs Declaration.',
      remediationAr: 'تحقق من تطابق بلد الوصول بين الفاتورة وبوليصة الشحن والإقرار الجمركي.',
      allowFullTextFallback: 'country',
      extract: (seg) => {
        const val = seg.extractedFields.destinationCountry;
        if (!val) return null;
        return { display: val, norm: normalizeCountryComparison(val) };
      },
    });

    // 6. HS / Purpose Code
    evaluateDimension({
      id: 'cross-hs-purpose',
      field: 'hsCode',
      issueField: 'hsCode',
      issueCode: 'CROSS_DOC_HS_MISMATCH',
      labelEn: 'HS / Purpose Code',
      labelAr: 'رمز النظام المنسق / الغرض',
      remediationEn: 'Use the exact same 6-to-8 digit HS Code (or Purpose Code) across Invoice, COO, Packing List, and Declaration.',
      remediationAr: 'استخدم نفس رمز النظام المنسق (HS) أو رمز الغرض في جميع مستندات الشحنة.',
      allowFullTextFallback: 'code',
      extract: (seg) => {
        const hs = seg.extractedFields.hsCode?.trim();
        const purpose = seg.extractedFields.purposeCode?.trim();
        const code = hs || purpose;
        if (!code) return null;
        return { display: code, norm: code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() };
      },
    });

    // 7. Declared Value & Currency (Invoice vs Packing List vs Customs Declaration)
    evaluateDimension({
      id: 'cross-valuation',
      field: 'invoiceTotal',
      issueField: 'invoiceTotal',
      issueCode: 'CROSS_DOC_VALUE_MISMATCH',
      labelEn: 'Total Value & Currency',
      labelAr: 'القيمة الإجمالية والعملة',
      remediationEn: 'Reconcile total declared value and currency across Commercial Invoice, Packing List, and Customs Declaration.',
      remediationAr: 'طابق القيمة الإجمالية والعملة بين الفاتورة التجارية وقائمة التعبئة والإقرار الجمركي.',
      extract: (seg) => {
        const val =
          seg.category === 'packing_list'
            ? seg.extractedFields.packingListValue ?? seg.extractedFields.invoiceTotal
            : seg.extractedFields.invoiceTotal ?? seg.extractedFields.packingListValue;
        if (val === undefined || val === null) return null;
        const cur = canonicalizeCurrencyBilingual(
          seg.extractedFields.invoiceCurrency || fields.invoiceCurrency || 'USD'
        );
        return {
          display: `${cur} ${val.toLocaleString()}`,
          norm: `${cur}:${val}`,
          numeric: val,
          currency: cur,
        };
      },
      isMatch: (entries) => {
        const first = entries[0];
        return entries.every(
          (e) =>
            e.currency === first.currency &&
            e.numeric !== undefined &&
            first.numeric !== undefined &&
            Math.abs(e.numeric - first.numeric) <= 0.01
        );
      },
    });

    // 8. Gross Weight (kg)
    evaluateDimension({
      id: 'cross-gross-weight',
      field: 'grossWeightKg',
      issueField: 'grossWeightKg',
      issueCode: 'CROSS_DOC_GROSS_WEIGHT_MISMATCH',
      labelEn: 'Gross Weight (kg)',
      labelAr: 'الوزن القائم (كجم)',
      remediationEn: 'Reconcile Gross Weight across Packing List, Bill of Lading, and Certificate of Origin to avoid customs weighbridge hold.',
      remediationAr: 'طابق الوزن القائم بين قائمة التعبئة وبوليصة الشحن وشهادة المنشأ لتفادي الحجز الجمركي عند الميزان.',
      extract: (seg) => {
        const w = seg.extractedFields.grossWeightKg;
        if (w === undefined || w === null) return null;
        return { display: `${w.toLocaleString()} kg`, norm: String(w), numeric: w };
      },
      isMatch: (entries) => {
        const first = entries[0].numeric;
        return entries.every((e) => first !== undefined && e.numeric !== undefined && Math.abs(e.numeric - first) <= 0.5);
      },
    });

    // 9. Net Weight (kg)
    evaluateDimension({
      id: 'cross-net-weight',
      field: 'netWeightKg',
      issueField: 'netWeightKg',
      issueCode: 'CROSS_DOC_NET_WEIGHT_MISMATCH',
      labelEn: 'Net Weight (kg)',
      labelAr: 'الوزن الصافي (كجم)',
      remediationEn: 'Ensure Net Weight matches identically between Packing List, Commercial Invoice, and Certificate of Origin.',
      remediationAr: 'تأكد من تطابق الوزن الصافي بين قائمة التعبئة والفاتورة التجارية وشهادة المنشأ.',
      extract: (seg) => {
        const w = seg.extractedFields.netWeightKg;
        if (w === undefined || w === null) return null;
        return { display: `${w.toLocaleString()} kg`, norm: String(w), numeric: w };
      },
      isMatch: (entries) => {
        const first = entries[0].numeric;
        return entries.every((e) => first !== undefined && e.numeric !== undefined && Math.abs(e.numeric - first) <= 0.5);
      },
    });

    // 10. Packages Count
    evaluateDimension({
      id: 'cross-packages',
      field: 'packagesCount',
      issueField: 'packagesCount',
      issueCode: 'CROSS_DOC_PACKAGES_MISMATCH',
      labelEn: 'Packages / Cartons Count',
      labelAr: 'عدد الطرود / الكراتين',
      remediationEn: 'Align total packages/cartons across Packing List, Bill of Lading, and Commercial Invoice.',
      remediationAr: 'طابق عدد الطرود/الكراتين بين قائمة التعبئة وبوليصة الشحن والفاتورة التجارية.',
      skipSingleSource: true,
      extract: (seg) => {
        const p = seg.extractedFields.packagesCount;
        if (p === undefined || p === null) return null;
        return { display: `${p}`, norm: String(p), numeric: p };
      },
      isMatch: (entries) => entries.every((e) => e.numeric === entries[0].numeric),
    });

    // 11. Incoterms
    evaluateDimension({
      id: 'cross-incoterms',
      field: 'incoterms',
      issueField: 'incoterms',
      issueCode: 'CROSS_DOC_INCOTERMS_MISMATCH',
      labelEn: 'Incoterms',
      labelAr: 'شروط التسليم (Incoterms)',
      remediationEn: 'Ensure the agreed Incoterms rule (e.g., CIF, FOB) matches across Invoice, B/L, and Declaration.',
      remediationAr: 'تأكد من تطابق شرط التسليم التجاري (مثل CIF أو FOB) في الفاتورة والبوليصة والإقرار.',
      skipSingleSource: true,
      allowFullTextFallback: 'incoterms',
      extract: (seg) => {
        const val = seg.extractedFields.incoterms?.trim();
        if (!val) return null;
        const canon = canonicalizeIncotermsBilingual(val);
        return { display: canon, norm: canon };
      },
    });

    // 12. Container / AWB No.
    evaluateDimension({
      id: 'cross-container',
      field: 'containerNumber',
      issueField: 'containerNumber',
      issueCode: 'CROSS_DOC_CONTAINER_MISMATCH',
      labelEn: 'Container / AWB No.',
      labelAr: 'رقم الحاوية / البوليصة',
      remediationEn: 'Verify container/AWB reference matches identically between Bill of Lading and Packing List.',
      remediationAr: 'تأكد من تطابق رقم الحاوية أو البوليصة بين بوليصة الشحن وقائمة التعبئة.',
      skipSingleSource: true,
      allowFullTextFallback: 'code',
      extract: (seg) => {
        const val = seg.extractedFields.containerNumber?.trim();
        if (!val) return null;
        return { display: val.toUpperCase(), norm: val.replace(/[^A-Z0-9]/gi, '').toUpperCase() };
      },
    });

    // 13. Origin & Destination Ports
    evaluateDimension({
      id: 'cross-origin-port',
      field: 'originPort',
      issueField: 'originPort',
      issueCode: 'CROSS_DOC_ORIGIN_PORT_MISMATCH',
      labelEn: 'Origin / Loading Port',
      labelAr: 'ميناء الشحن',
      remediationEn: 'Align Port of Loading across Bill of Lading, Commercial Invoice, and Declaration.',
      remediationAr: 'طابق ميناء الشحن بين بوليصة الشحن والفاتورة التجارية والإقرار الجمركي.',
      skipSingleSource: true,
      allowFullTextFallback: 'port',
      extract: (seg) => {
        const val = seg.extractedFields.originPort?.trim();
        if (!val) return null;
        return { display: val, norm: canonicalizePortBilingual(val) };
      },
      isMatch: (entries) =>
        entries.every((e) => areBilingualValuesEquivalent(entries[0].display, e.display, 'port').matched),
    });

    evaluateDimension({
      id: 'cross-dest-port',
      field: 'destinationPort',
      issueField: 'destinationPort',
      issueCode: 'CROSS_DOC_DEST_PORT_MISMATCH',
      labelEn: 'Destination / Discharge Port',
      labelAr: 'ميناء الوصول',
      remediationEn: 'Align Port of Discharge across Bill of Lading, Commercial Invoice, and Declaration.',
      remediationAr: 'طابق ميناء الوصول بين بوليصة الشحن والفاتورة التجارية والإقرار الجمركي.',
      skipSingleSource: true,
      allowFullTextFallback: 'port',
      extract: (seg) => {
        const val = seg.extractedFields.destinationPort?.trim();
        if (!val) return null;
        return { display: val, norm: canonicalizePortBilingual(val) };
      },
      isMatch: (entries) =>
        entries.every((e) => areBilingualValuesEquivalent(entries[0].display, e.display, 'port').matched),
    });

    // 14. Bank Name (position-independent bilingual comparison across LC / Invoice / Form 1 / Swift)
    evaluateDimension({
      id: 'cross-bank',
      field: 'acidOrLc',
      issueCode: 'CROSS_DOC_BANK_MISMATCH',
      labelEn: 'Bank Name (Logical Match)',
      labelAr: 'اسم البنك (مطابقة منطقية)',
      remediationEn: 'Verify the issuing/beneficiary bank name matches across Invoice, L/C, and Customs Forms.',
      remediationAr: 'تحقق من تطابق اسم البنك بين الفاتورة والاعتماد المستندي والنماذج الجمركية.',
      skipSingleSource: true,
      allowFullTextFallback: 'bank',
      extract: (seg) => {
        const foundBanks = extractLogicalEntitiesFromText(seg.textSnippet || '').banks;
        if (foundBanks.length === 0) return null;
        return { display: foundBanks[0], norm: canonicalizeBankBilingual(foundBanks[0]) };
      },
      isMatch: (entries) => {
        const firstBanks = extractLogicalEntitiesFromText(entries[0].seg.textSnippet || '').banks;
        return entries.every((e) => {
          const docBanks = extractLogicalEntitiesFromText(e.seg.textSnippet || '').banks;
          return docBanks.some((db) =>
            firstBanks.some(
              (fb) =>
                canonicalizeBankBilingual(fb) === canonicalizeBankBilingual(db) ||
                areBilingualValuesEquivalent(fb, db, 'company').matched
            )
          );
        });
      },
    });
  }

  return { comparisons, issues, caughtValueMismatch, blGroups };
}

export function evaluateShipmentCompliance(
  shipment: ShipmentRecord,
  laws: CustomsLawRule[],
  referenceDate: string = new Date().toISOString().slice(0, 10)
): ComplianceEvaluation {
  const { fields, fieldVerification } = shipment;
  const shipmentProfile = buildShipmentLegalProfile(fields);
  if (isShipmentAwaitingIntake(shipment)) {
    const idleDocs = shipment.documents.map((d) => ({ ...d, required: false }));
    const emptySchedule = calculateScheduleUrgency(fields, referenceDate);
    const awaitingIssue: ComplianceIssue = {
      id: 'issue-awaiting-intake',
      code: 'AWAITING_INTAKE',
      severity: 'info',
      titleEn: 'Awaiting Document Upload or Shipment Details',
      titleAr: 'بانتظار رفع المستندات أو إدخال بيانات الشحنة',
      detailEn:
        'No documents have been uploaded and no origin, destination, HS code, or invoice details have been entered yet. Applicable laws, required documents, and compliance checks activate automatically once data is provided.',
      detailAr:
        'لم يتم رفع أي مستندات أو إدخال بلد الشحن أو الوصول أو البند الجمركي أو بيانات الفاتورة بعد. ستُحدَّد القوانين المنطبقة والمستندات المطلوبة وتُفحَص الأخطاء تلقائياً بمجرد رفع مستند أو إدخال البيانات.',
      remediationEn:
        'Upload shipping documents (Invoice, Packing List, B/L, C/O) or enter Origin, Destination, and HS Code to begin compliance review.',
      remediationAr:
        'ارفع مستندات الشحنة (الفاتورة، قائمة التعبئة، بوليصة الشحن، شهادة المنشأ) أو أدخل بلد الشحن والوصول ورمز HS لبدء الفحص.',
    };
    return {
      verdict: 'INCOMPLETE',
      scorePercent: 0,
      isNumericScoreBlocked: false,
      ocrGateStatus: 'READY_FOR_MATCH',
      quarantinedFiles: [],
      blGroups: [],
      issues: [awaitingIssue],
      matchedLaws: [],
      dualCountry: evaluateDualCountryCompliance(fields, idleDocs, [awaitingIssue], []),
      crossDocComparisons: [],
      missingRequiredDocs: [],
      unverifiedItemsCount: 0,
      schedule: emptySchedule,
      canSpecialistApprove: false,
      requiresOverrideReason: true,
      shipmentProfile,
    };
  }
  const cleanHsInit = fields.hsCode.replace(/[^0-9]/g, '');
  const cleanPurposeInit = (fields.purposeCode || '').trim();
  const isFreeZone =
    fields.regime === 'FREE_ZONE_IMPORT' || Boolean(fields.freeZoneFormRef?.trim());
  const isTransit = shipmentProfile.tradeDirection === 'TRANSIT';
  const isService =
    !isFreeZone &&
    !isTransit &&
    (Boolean(fields.isServiceInvoice) ||
      fields.regime === 'SERVICE_EXPORT' ||
      (/^[A-Z0-9]{4,8}$/i.test(cleanPurposeInit) && cleanHsInit.length === 0));
  const matchedLaws = matchApplicableLaws(fields, laws);
  const mergedDocs = mergeChecklistWithMatchedLaws(
    shipment.documents,
    matchedLaws,
    isFreeZone || isTransit
  );
  const schedule = calculateScheduleUrgency(fields, referenceDate);

  const issues: ComplianceIssue[] = [];
  const crossDoc = reconcileCrossDocumentConsistency(shipment.documentSegments, fields);
  issues.push(...crossDoc.issues);

  // 0. OCR Quality & Domain Sanitization Gate
  const corruptedFiles = shipment.uploadedFiles.filter(
    (f) =>
      f.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
      f.quarantinedAsPosReceipt ||
      f.quarantinedAsCorrupted
  );
  const corruptedSegments = (shipment.documentSegments ?? []).filter(
    (s) => s.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' || s.quarantinedAsPosReceipt
  );
  const quarantinedFiles = Array.from(
    new Set([
      ...corruptedFiles.filter((f) => f.quarantinedAsPosReceipt).map((f) => f.name),
      ...corruptedSegments
        .filter((s) => s.quarantinedAsPosReceipt)
        .map((s) => s.sourceFileName || s.pageOrSectionLabel),
    ])
  );
  const affectedOcrNames = Array.from(
    new Set([
      ...corruptedFiles.map((f) => f.name),
      ...corruptedSegments.map((s) => s.sourceFileName || s.pageOrSectionLabel),
    ])
  );
  const isNumericScoreBlocked = corruptedFiles.length > 0 || corruptedSegments.length > 0;
  const ocrGateStatus: OcrGateStatus = isNumericScoreBlocked
    ? 'OCR_CORRUPTED_REPROCESS_REQUIRED'
    : 'READY_FOR_MATCH';

  if (isNumericScoreBlocked) {
    const quarantinedNote =
      quarantinedFiles.length > 0
        ? ` Quarantined POS/non-trade payloads: ${quarantinedFiles.join(', ')}.`
        : '';
    issues.unshift({
      id: 'issue-ocr-corrupted-gate',
      code: 'OCR_CORRUPTED_REPROCESS_REQUIRED',
      severity: 'error',
      titleEn: 'OCR_CORRUPTED_REPROCESS_REQUIRED — Numeric Compliance Scoring Blocked',
      titleAr: 'مطلوب إعادة معالجة OCR — تم حظر التقييم الرقمي للامتثال',
      detailEn: `OCR extraction for ${affectedOcrNames.join(', ') || 'uploaded document'} returned font-stream noise, non-printable corruption, or zero core shipment keys (B/L, Free Zone Form, Vessel, or Invoice No).${quarantinedNote}`,
      detailAr: `نتائج OCR للملف (${affectedOcrNames.join('، ') || 'المستند المرفوع'}) تحتوي على تشويش خطوط PDF أو حروف غير مقروءة أو تخلو من مفاتيح الشحنة الأساسية.`,
      remediationEn:
        'Click "Re-run OCR" or "Manual ROI Crop" on the document queue card (or remove quarantined POS/corrupted files) before compliance approval.',
      remediationAr:
        'اضغط "إعادة تشغيل OCR" أو "تحديد منطقة القص ROI يدوياً" على بطاقة الملف لإعادة قراءة الصفحة بوضوح.',
    });
  }

  // 1. Weight consistency conflict (only when physical weights are supplied)
  if (
    fields.netWeightKg !== null &&
    fields.grossWeightKg !== null &&
    fields.netWeightKg > fields.grossWeightKg
  ) {
    issues.push({
      id: 'issue-weight-conflict',
      code: 'CONFLICT_WEIGHT',
      severity: 'error',
      field: 'netWeightKg',
      titleEn: 'Weight Conflict: Net Weight Exceeds Gross Weight',
      titleAr: 'تعارض أوزان: الوزن الصافي أكبر من الوزن القائم',
      detailEn: `Net Weight (${fields.netWeightKg.toLocaleString()} kg) cannot exceed Gross Weight (${fields.grossWeightKg.toLocaleString()} kg). Customs manifests will reject this filing.`,
      detailAr: `الوزن الصافي (${fields.netWeightKg.toLocaleString()} كجم) لا يمكن أن يتجاوز الوزن القائم (${fields.grossWeightKg.toLocaleString()} كجم). سترفض الجمارك البيان تلقائياً.`,
      remediationEn: 'Correct Net Weight or Gross Weight to match actual tare packaging on the Packing List.',
      remediationAr: 'صحح الوزن الصافي أو الوزن القائم ليتطابق مع وزن التغليف الفعلي في قائمة التعبئة.',
    });
  }

  // 2. Invoice vs Packing List value mismatch (skip duplicate if cross-doc engine already reported it)
  if (
    !crossDoc.caughtValueMismatch &&
    fields.invoiceTotal !== null &&
    fields.packingListValue !== null &&
    Math.abs(fields.invoiceTotal - fields.packingListValue) > 0.01
  ) {
    issues.push({
      id: 'issue-value-conflict',
      code: 'CONFLICT_VALUE',
      severity: 'error',
      field: 'invoiceTotal',
      titleEn: 'Valuation Conflict: Invoice Total vs. Packing List Value',
      titleAr: 'تعارض قيمة: إجمالي الفاتورة يختلف عن قيمة قائمة التعبئة',
      detailEn: `Commercial Invoice (${fields.invoiceCurrency} ${fields.invoiceTotal.toLocaleString()}) differs from Packing List declared value (${fields.invoiceCurrency} ${fields.packingListValue.toLocaleString()}).`,
      detailAr: `قيمة الفاتورة التجارية (${fields.invoiceTotal.toLocaleString()} ${fields.invoiceCurrency}) تختلف عن القيمة المصرح بها في قائمة التعبئة (${fields.packingListValue.toLocaleString()} ${fields.invoiceCurrency}).`,
      remediationEn: 'Reconcile line-item totals across Commercial Invoice and Packing List before customs submission.',
      remediationAr: 'طابق إجماليات البنود بين الفاتورة التجارية وقائمة التعبئة قبل الإرسال للجمارك.',
    });
  }

  // 3. HS Code or Service Purpose Code validation (Free Zone Form 1 treats missing HS as contextual advisory)
  const cleanHs = fields.hsCode.replace(/[^0-9]/g, '');
  const cleanPurpose = (fields.purposeCode || '').trim();
  const isValidPurposeFormat = /^[A-Z0-9]{4,8}$/i.test(cleanPurpose);
  const hasClassificationCode = Boolean(fields.hsCode.trim() || cleanPurpose);

  if (!hasClassificationCode) {
    if (isFreeZone) {
      issues.push({
        id: 'issue-freezone-hs-advisory',
        code: 'FREE_ZONE_CONTEXTUAL_REVIEW',
        severity: 'warning',
        field: 'hsCode',
        titleEn: 'Free Zone Regime (Law 72/2017): Verify HS / Commodity Classification Before Local Entry',
        titleAr: 'نظام المنطقة الحرة (قانون ٧٢ لسنة ٢٠١٧): تحقق من البند الجمركي عند الإفراج',
        detailEn:
          'Free Zone Form 1 transit/storage shipments do not require immediate commercial import HS duty lock, but specialist confirmation is advised before filing.',
        detailAr:
          'واردات المناطق الحرة (نموذج ١) تُراجع استرشادياً وفق قانون الاستثمار ٧٢ لسنة ٢٠١٧ ولا يُطبق عليها رفض استيراد تجاري مباشر.',
        remediationEn: 'Confirm Free Zone Form 1 reference and commodity description (e.g., PTA/QTA raw materials) during HITL review.',
        remediationAr: 'أكد رقم نموذج المنطقة الحرة ووصف البضاعة أثناء المراجعة البشرية.',
      });
    } else {
      issues.push({
        id: 'issue-missing-hs',
        code: isService ? 'MISSING_PURPOSE_OR_HS' : 'MISSING_HS_CODE',
        severity: 'warning',
        field: isService ? 'purposeCode' : 'hsCode',
        titleEn: isService ? 'Missing Service Purpose Code or HS Code' : 'Missing HS Tariff Code',
        titleAr: isService ? 'رمز الغرض أو الرمز المنسق مفقود' : 'رمز النظام المنسق (HS Code) مفقود',
        detailEn: isService
          ? 'A valid Service Purpose Code (e.g., P0802) or HS Code is needed to match cross-border service regulations.'
          : 'A 6-to-8 digit HS Code is required to match destination tariff laws and conformity rules.',
        detailAr: isService
          ? 'مطلوب رمز غرض خدمة صحيح (مثل P0802) أو رمز نظام منسق لمطابقة لوائح الخدمات العابرة للحدود.'
          : 'مطلوب رمز نظام منسق من ٦ إلى ٨ أرقام لمطابقة قوانين التعريفة وشهادات المطابقة.',
        remediationEn: isService
          ? 'Enter a Purpose Code (e.g., P0802) or 6-digit HS Code.'
          : 'Enter a valid 6+ digit HS Code (e.g., 8544.49 or 8537.10).',
        remediationAr: isService
          ? 'أدخل رمز الغرض (مثل P0802) أو رمز نظام منسق.'
          : 'أدخل رمز نظام منسق صحيحاً (مثل 8544.49 أو 8537.10).',
      });
    }
  } else if (fields.hsCode.trim() && cleanHs.length < 6) {
    issues.push({
      id: 'issue-invalid-hs',
      code: 'INVALID_HS_CODE',
      severity: 'error',
      field: 'hsCode',
      titleEn: 'Invalid HS Code Length (< 6 digits)',
      titleAr: 'رمز النظام المنسق غير صالح (أقل من ٦ أرقام)',
      detailEn: `HS Code "${fields.hsCode}" has only ${cleanHs.length} numeric digits. International customs require at least 6 digits.`,
      detailAr: `الرمز "${fields.hsCode}" يحتوي على ${cleanHs.length} أرقام فقط. تتطلب الجمارك الدولية ٦ أرقام على الأقل.`,
      remediationEn: 'Expand the HS Code to the full 6-8 digit subheading.',
      remediationAr: 'استكمل رمز النظام المنسق إلى ٦-٨ أرقام كاملة.',
    });
  } else if (cleanPurpose && !isValidPurposeFormat) {
    issues.push({
      id: 'issue-invalid-purpose',
      code: 'INVALID_PURPOSE_CODE',
      severity: 'error',
      field: 'purposeCode',
      titleEn: 'Invalid Service Purpose Code Format',
      titleAr: 'صيغة رمز الغرض غير صالحة',
      detailEn: `Purpose Code "${cleanPurpose}" does not match standard alphanumeric remittance format (e.g., P0802).`,
      detailAr: `رمز الغرض "${cleanPurpose}" لا يطابق الصيغة القياسية (مثل P0802).`,
      remediationEn: 'Provide a valid 4-6 character Purpose Code such as P0802.',
      remediationAr: 'أدخل رمز غرض صحيحاً من ٤ إلى ٦ أحرف وأرقام مثل P0802.',
    });
  }

  // 3b. Active Rule-Pack National Tariff Subheading Check (e.g. UAE 12-digit HS requirement once approved)
  const minDigitRule = matchedLaws.find(
    (r) => typeof r.requiresMinHsDigits === 'number' && r.requiresMinHsDigits > 6
  );
  if (minDigitRule && cleanHs.length > 0 && cleanHs.length < minDigitRule.requiresMinHsDigits!) {
    issues.push({
      id: `issue-tariff-digits-${minDigitRule.ruleId}`,
      code: 'RULE_PACK_12DIGIT_HS_ADVISORY',
      severity: 'warning',
      field: 'hsCode',
      titleEn: `${minDigitRule.requiresMinHsDigits}-Digit National HS Tariff Mapping Required (${minDigitRule.ruleId})`,
      titleAr: `مطلوب مطابقة رمز النظام المنسق من ${minDigitRule.requiresMinHsDigits} رقماً (${minDigitRule.ruleId})`,
      detailEn: `Active rule ${minDigitRule.ruleId} requires ${minDigitRule.requiresMinHsDigits}-digit integrated tariff mapping; current HS "${fields.hsCode}" has ${cleanHs.length} digits. (Indicative — confirm exact line in customs portal)`,
      detailAr: `القاعدة المفعّلة ${minDigitRule.ruleId} تتطلب رمز تعريفة متكاملة من ${minDigitRule.requiresMinHsDigits} رقماً؛ الرمز الحالي "${fields.hsCode}" يتكون من ${cleanHs.length} أرقام فقط.`,
      remediationEn: minDigitRule.actionGuidanceEn,
      remediationAr: minDigitRule.actionGuidanceAr,
    });
  }

  // 3c. Free Zone Investment Law 72/2017 Entity Verification Docs Advisory
  if (isFreeZone) {
    const ed = fields.entityDocs ?? {
      poa: false,
      commercial_registry: false,
      tax_card: false,
      national_id: false,
    };
    const missingEntityItems: string[] = [];
    if (!ed.poa) missingEntityItems.push('Power of Attorney (توكيل)');
    if (!ed.commercial_registry) missingEntityItems.push('Commercial Registry (السجل التجاري)');
    if (!ed.tax_card) missingEntityItems.push('Tax Card (البطاقة الضريبية)');
    if (!ed.national_id) missingEntityItems.push('Signatory National ID (بطاقة الرقم القومي)');
    if (!fields.freeZoneFormRef?.trim()) missingEntityItems.push('Free Zone Form 1 Ref');

    if (missingEntityItems.length > 0) {
      issues.push({
        id: 'issue-freezone-entity-docs',
        code: 'FREE_ZONE_ENTITY_DOCS_REVIEW',
        severity: 'warning',
        field: 'freeZoneFormRef',
        titleEn: `Free Zone Law 72/2017 HITL Advisory: Verify ${missingEntityItems.length} Entity Record(s)`,
        titleAr: `مراجعة استرشادية لقانون ٧٢/٢٠١٧: تأكد من استيفاء ${missingEntityItems.length} مستند كيان`,
        detailEn: `Free Zone Form 1 packet should include verified entity attachments: ${missingEntityItems.join(', ')}.`,
        detailAr: `ملف المنطقة الحرة يتطلب استيفاء مستندات الكيان القانونية: ${missingEntityItems.join('، ')}.`,
        remediationEn: 'Attach or check off POA, Commercial Registry, Tax Card, National ID, and Form 1 Ref in Entity Verification.',
        remediationAr: 'أرفق أو فعّل حالة التوكيل والسجل التجاري والبطاقة الضريبية والرقم القومي ورقم النموذج.',
      });
    }
  }

  // 4. Overdue Doc Cutoff
  if (schedule.cutoffDaysRemaining !== null && schedule.cutoffDaysRemaining < 0) {
    issues.push({
      id: 'issue-overdue-cutoff',
      code: 'OVERDUE_CUTOFF',
      severity: 'error',
      field: 'docCutoffDate',
      titleEn: 'Document Cutoff Deadline Passed',
      titleAr: 'تجاوز موعد إغلاق المستندات',
      detailEn: `Document cutoff (${fields.docCutoffDate}) is ${Math.abs(schedule.cutoffDaysRemaining)} day(s) overdue. High risk of shipment roll-over or customs penalty.`,
      detailAr: `تاريخ إغلاق المستندات (${fields.docCutoffDate}) متأخر بمقدار ${Math.abs(schedule.cutoffDaysRemaining)} يوم. خطر مرتفع لترحيل الشحنة أو غرامات التأخير.`,
      remediationEn: 'Contact carrier booking desk for a late-SI exception and submit verified documents immediately.',
      remediationAr: 'تواصل فوراً مع مكتب الحجز بالناقل لطلب استثناء تسليم متأخر وارفع المستندات المعتمدة.',
    });
  } else if (schedule.etaDaysRemaining !== null && schedule.etaDaysRemaining >= 0 && schedule.etaDaysRemaining <= 5) {
    issues.push({
      id: 'issue-approaching-eta',
      code: 'APPROACHING_ETA',
      severity: 'warning',
      field: 'etaDate',
      titleEn: `Approaching Arrival Date (${schedule.etaDaysRemaining}d remaining)`,
      titleAr: `اقتراب موعد الوصول (متبقي ${schedule.etaDaysRemaining} يوم)`,
      detailEn: `Shipment arrives at ${fields.destinationPort || fields.destinationCountry || 'destination'} on ${fields.etaDate}. Ensure all destination clearance documents are ready.`,
      detailAr: `تصل الشحنة إلى ${fields.destinationPort || fields.destinationCountry || 'ميناء الوصول'} بتاريخ ${fields.etaDate}. تأكد من جاهزية كافة مستندات التخليص المسبق.`,
      remediationEn: 'Finalize missing certificates and pre-arrival customs filing ahead of berth arrival.',
      remediationAr: 'استكمل الشهادات الناقصة والبيان الجمركي المسبق قبل رسو السفينة.',
    });
  }

  // 5. Required fields check (Free Zone & Service invoices use regime-aware field expectations)
  const requiredFields: Array<{ key: keyof ShipmentFields; labelEn: string; labelAr: string }> = isService
    ? [
        { key: 'shipmentRef', labelEn: 'Shipment / Invoice Ref', labelAr: 'مرجع الشحنة / الفاتورة' },
        { key: 'exporterName', labelEn: 'Exporter / Supplier Name', labelAr: 'اسم المصدر / المورد' },
        { key: 'importerName', labelEn: 'Importer / Client Name', labelAr: 'اسم المستورد / العميل' },
        { key: 'originCountry', labelEn: 'Origin Country', labelAr: 'بلد المنشأ' },
        { key: 'invoiceNumber', labelEn: 'Invoice Number', labelAr: 'رقم الفاتورة' },
        { key: 'invoiceDate', labelEn: 'Invoice Date', labelAr: 'تاريخ الفاتورة' },
        { key: 'invoiceTotal', labelEn: 'Invoice Total', labelAr: 'إجمالي الفاتورة' },
      ]
    : isFreeZone
    ? [
        { key: 'shipmentRef', labelEn: 'Shipment / Form 1 Ref', labelAr: 'مرجع الشحنة / نموذج ١' },
        { key: 'blNumber', labelEn: 'Bill of Lading (B/L) No.', labelAr: 'رقم بوليصة الشحن' },
        { key: 'vesselName', labelEn: 'Vessel Name', labelAr: 'اسم الباخرة' },
        { key: 'importerName', labelEn: 'Free Zone Importer / Entity', labelAr: 'المستورد / كيان المنطقة الحرة' },
        { key: 'originPort', labelEn: 'Port of Loading', labelAr: 'ميناء الشحن' },
        { key: 'destinationPort', labelEn: 'Port of Discharge', labelAr: 'ميناء التفريغ' },
        { key: 'grossWeightKg', labelEn: 'Gross Weight (kg)', labelAr: 'الوزن القائم' },
        { key: 'netWeightKg', labelEn: 'Net Weight (kg)', labelAr: 'الوزن الصافي' },
      ]
    : [
        { key: 'shipmentRef', labelEn: 'Shipment Reference', labelAr: 'مرجع الشحنة' },
        { key: 'exporterName', labelEn: 'Exporter Name', labelAr: 'اسم المصدر' },
        { key: 'importerName', labelEn: 'Importer Name', labelAr: 'اسم المستورد' },
        { key: 'destinationCountry', labelEn: 'Destination Country', labelAr: 'بلد الوصول' },
        { key: 'invoiceNumber', labelEn: 'Invoice Number', labelAr: 'رقم الفاتورة' },
        { key: 'invoiceTotal', labelEn: 'Invoice Total', labelAr: 'إجمالي الفاتورة' },
        { key: 'grossWeightKg', labelEn: 'Gross Weight (kg)', labelAr: 'الوزن القائم' },
        { key: 'netWeightKg', labelEn: 'Net Weight (kg)', labelAr: 'الوزن الصافي' },
        { key: 'etdDate', labelEn: 'ETD (Departure Date)', labelAr: 'تاريخ الشحن (ETD)' },
        { key: 'etaDate', labelEn: 'ETA (Arrival Date)', labelAr: 'تاريخ الوصول (ETA)' },
      ];

  const missingFields = requiredFields.filter(({ key }) => {
    const val = fields[key];
    return val === null || val === undefined || String(val).trim() === '';
  });

  if (missingFields.length > 0) {
    issues.push({
      id: 'issue-missing-fields',
      code: 'MISSING_FIELDS',
      severity: 'warning',
      titleEn: `${missingFields.length} Required Shipment Field(s) Incomplete`,
      titleAr: `${missingFields.length} حقل/حقول إلزامية غير مكتملة`,
      detailEn: `Missing: ${missingFields.map((f) => f.labelEn).join(', ')}.`,
      detailAr: `الحقول الناقصة: ${missingFields.map((f) => f.labelAr).join('، ')}.`,
      remediationEn: 'Upload a document, run OCR, or enter the missing shipment details directly.',
      remediationAr: 'ارفع مستنداً أو شغّل استخراج OCR أو أدخل البيانات الناقصة مباشرة.',
    });
  }

  // 6. Flagged fields by human reviewer
  const flaggedFieldKeys = (Object.keys(fieldVerification) as (keyof ShipmentFields)[]).filter(
    (k) => fieldVerification[k] === 'flagged'
  );
  if (flaggedFieldKeys.length > 0) {
    issues.push({
      id: 'issue-human-flagged-fields',
      code: 'FLAGGED_FIELDS',
      severity: 'error',
      titleEn: `${flaggedFieldKeys.length} Field(s) Flagged by Reviewer`,
      titleAr: `${flaggedFieldKeys.length} حقل/حقول موسومة للمراجعة البشرية`,
      detailEn: `Reviewer flagged: ${flaggedFieldKeys.join(', ')}.`,
      detailAr: `الحقول الموسومة للمراجعة: ${flaggedFieldKeys.map((k) => localizeFieldKeyAr(k)).join('، ')}.`,
      remediationEn: 'Resolve the flagged discrepancy and switch the field status to Verified.',
      remediationAr: 'عالج التناقض المشار إليه ثم حوّل حالة الحقل إلى "تم التحقق".',
    });
  }

  // 7. Required documents missing or flagged or unverified
  const missingRequiredDocs = mergedDocs.filter(
    (d) =>
      d.required &&
      !d.present &&
      !((isFreeZone || isTransit) && d.category === 'customs_declaration')
  );
  const nafezaDoc = mergedDocs.find((d) => d.category === 'customs_declaration');
  if (isFreeZone && !nafezaDoc?.present && !fields.acidOrLc?.trim()) {
    issues.push({
      id: 'issue-freezone-nafeza-contextual',
      code: 'FREE_ZONE_NAFEZA_CONTEXTUAL_REVIEW',
      severity: 'warning',
      field: 'acidOrLc',
      titleEn: 'Free Zone Contextual Review: Nafeza / ACID Only Needed for Local Egypt Release',
      titleAr: 'مراجعة سياقية للمنطقة الحرة: رقم ACID / نافذة يُطلب فقط عند الإفراج للسوق المحلي',
      detailEn:
        'Commercial import rule EG-ACI-2026-01 does not block Free Zone Law 72/2017 Form 1 intake. Confirm whether cargo stays in Free Zone custody or exits to domestic customs.',
      detailAr:
        'لا تُطبق قاعدة الاستيراد التجاري EG-ACI-2026-01 كمنع تلقائي على واردات المنطقة الحرة (نموذج ١ قانون ٧٢/٢٠١٧). أكد فقط وجهة الإفراج أثناء المراجعة البشرية.',
      remediationEn:
        'Verify GAFI Form 1 reference and Entity Docs; attach ACID only if cargo transitions to local import.',
      remediationAr:
        'تحقق من مرجع نموذج ١ ومستندات الشركة؛ أرفق رقم ACID فقط عند التحويل للسوق المحلي.',
    });
  }
  const flaggedDocs = mergedDocs.filter((d) => d.verification === 'flagged');
  const unverifiedPresentDocs = mergedDocs.filter(
    (d) => d.required && d.present && d.verification !== 'verified'
  );

  if (flaggedDocs.length > 0) {
    issues.push({
      id: 'issue-flagged-docs',
      code: 'FLAGGED_DOCS',
      severity: 'error',
      titleEn: `${flaggedDocs.length} Document(s) Flagged for Discrepancy`,
      titleAr: `${flaggedDocs.length} مستند/مستندات موسومة بوجود تعارض`,
      detailEn: `Flagged: ${flaggedDocs.map((d) => d.nameEn).join(', ')}.`,
      detailAr: `المستندات الموسومة: ${flaggedDocs.map((d) => d.nameAr).join('، ')}.`,
      remediationEn: 'Upload corrected versions or resolve discrepancies before marking documents Verified.',
      remediationAr: 'ارفع نسخاً مصححة أو عالج التناقضات قبل اعتماد حالة المستند كـ "تم التحقق".',
    });
  }

  if (missingRequiredDocs.length > 0) {
    issues.push({
      id: 'issue-missing-docs',
      code: 'MISSING_DOCS',
      severity: 'warning',
      titleEn: `${missingRequiredDocs.length} Mandatory Document(s) Missing`,
      titleAr: `${missingRequiredDocs.length} مستند/مستندات إلزامية مفقودة`,
      detailEn: `Required by matched customs rules: ${missingRequiredDocs.map((d) => d.nameEn).join(', ')}.`,
      detailAr: `مطلوب بموجب القوانين الجمركية المطابقة: ${missingRequiredDocs.map((d) => d.nameAr).join('، ')}.`,
      remediationEn: 'Attach the missing certificates or check "View Matched Laws" for issuing authorities.',
      remediationAr: 'أرفق الشهادات الناقصة أو راجع "القوانين المطابقة" لمعرفة متطلبات الإصدار.',
    });
  }

  if (unverifiedPresentDocs.length > 0) {
    issues.push({
      id: 'issue-unverified-docs',
      code: 'UNVERIFIED_DOCS',
      severity: 'warning',
      titleEn: `${unverifiedPresentDocs.length} Uploaded Document(s) Awaiting Human Verification`,
      titleAr: `${unverifiedPresentDocs.length} مستند/مستندات مرفوعة بانتظار التحقق البشري`,
      detailEn: `Pending reviewer sign-off: ${unverifiedPresentDocs.map((d) => d.nameEn).join(', ')}.`,
      detailAr: `بانتظار اعتماد المراجع: ${unverifiedPresentDocs.map((d) => d.nameAr).join('، ')}.`,
      remediationEn: 'Review each attached document and click "Verify" to confirm accuracy.',
      remediationAr: 'راجع كل مستند مرفق واضغط "تحقق" لتأكيد صحة البيانات.',
    });
  }

  const hasError = issues.some((i) => i.severity === 'error');
  const hasTariffDigitGap = issues.some((i) => i.code === 'RULE_PACK_12DIGIT_HS_ADVISORY');
  const hasFreeZoneEntityGap = issues.some((i) => i.code === 'FREE_ZONE_ENTITY_DOCS_REVIEW');
  const unverifiedItemsCount = unverifiedPresentDocs.length;

  let verdict: VerdictStatus = 'READY';
  if (isNumericScoreBlocked || hasError) {
    verdict = 'UNVERIFIED_OR_CONFLICT';
  } else if (
    missingFields.length > 0 ||
    missingRequiredDocs.length > 0 ||
    unverifiedItemsCount > 0 ||
    (!hasClassificationCode && !isFreeZone) ||
    hasTariffDigitGap ||
    hasFreeZoneEntityGap
  ) {
    verdict = 'INCOMPLETE';
  }

  // Calculate compliance readiness percentage (blocked to 0 when OCR quality gate fails)
  const totalChecks = requiredFields.length + Math.max(1, mergedDocs.filter((d) => d.required).length) + 3;
  const penalties =
    missingFields.length +
    missingRequiredDocs.length +
    unverifiedPresentDocs.length * 0.5 +
    (hasTariffDigitGap ? 1 : 0) +
    (hasFreeZoneEntityGap ? 1 : 0) +
    issues.filter((i) => i.severity === 'error').length * 2;
  const scorePercent = isNumericScoreBlocked
    ? 0
    : Math.max(5, Math.min(100, Math.round(((totalChecks - penalties) / totalChecks) * 100)));

  const dualCountry = evaluateDualCountryCompliance(fields, mergedDocs, issues, matchedLaws);

  return {
    verdict,
    scorePercent,
    isNumericScoreBlocked,
    ocrGateStatus,
    quarantinedFiles,
    blGroups: crossDoc.blGroups,
    issues,
    matchedLaws,
    dualCountry,
    crossDocComparisons: crossDoc.comparisons,
    missingRequiredDocs,
    unverifiedItemsCount,
    schedule,
    canSpecialistApprove: !isNumericScoreBlocked && verdict === 'READY',
    requiresOverrideReason: isNumericScoreBlocked || verdict !== 'READY',
    shipmentProfile,
  };
}

const LAWS_STORAGE_KEY = 'tradeflow_regulatory_laws_v1';
const SYNC_META_STORAGE_KEY = 'tradeflow_regulatory_sync_meta_v1';

export function mergeRegulatoryLaws(
  existing: CustomsLawRule[],
  incoming: CustomsLawRule[]
): { merged: CustomsLawRule[]; addedOrUpdated: CustomsLawRule[] } {
  const byId = new Map<string, CustomsLawRule>();
  existing.forEach((r) => byId.set(r.ruleId, r));

  const addedOrUpdated: CustomsLawRule[] = [];
  for (const rule of incoming) {
    if (!rule || typeof rule.ruleId !== 'string' || typeof rule.titleEn !== 'string') continue;
    const prev = byId.get(rule.ruleId);
    if (!prev || rule.lastUpdated > prev.lastUpdated || rule.titleEn !== prev.titleEn) {
      byId.set(rule.ruleId, rule);
      addedOrUpdated.push(rule);
    }
  }

  return {
    merged: Array.from(byId.values()),
    addedOrUpdated,
  };
}

export function loadStoredLawsAndSyncMeta(): {
  laws: CustomsLawRule[];
  syncState: RegulatorySyncState;
} {
  const defaultMeta: RegulatorySyncState = {
    status: 'idle',
    intervalHours: 12,
    lastCheckedAt: null,
    lastSyncedAt: null,
    nextCheckAt: null,
    addedOrUpdatedCount: 0,
    messageEn: 'Offline regulatory database loaded locally; periodic internet check scheduled.',
    messageAr: 'تم تحميل قاعدة القوانين المحلية؛ تم جدولة الفحص الدوري للإنترنت.',
    autoSyncOnlineEnabled: true,
    engineMode: 'keyless',
    syncStage: 'idle',
    geminiStatus: 'idle',
    verifiedAudit: null,
  };

  if (typeof window === 'undefined' || !window.localStorage) {
    return { laws: INITIAL_CUSTOMS_LAWS, syncState: defaultMeta };
  }

  let laws = INITIAL_CUSTOMS_LAWS;
  try {
    const rawLaws = window.localStorage.getItem(LAWS_STORAGE_KEY);
    if (rawLaws) {
      const parsed = JSON.parse(rawLaws);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized = sanitizeCustomsLaws(parsed as CustomsLawRule[]).laws;
        laws = mergeRegulatoryLaws(INITIAL_CUSTOMS_LAWS, sanitized).merged;
      }
    }
  } catch {
    laws = INITIAL_CUSTOMS_LAWS;
  }

  let syncState = defaultMeta;
  try {
    const rawMeta = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (rawMeta) {
      const parsed = JSON.parse(rawMeta) as Partial<RegulatorySyncState>;
      const intervalHours =
        parsed.intervalHours === 6 || parsed.intervalHours === 12 || parsed.intervalHours === 24
          ? parsed.intervalHours
          : 12;
      syncState = {
        ...defaultMeta,
        intervalHours,
        lastCheckedAt: parsed.lastCheckedAt ?? null,
        lastSyncedAt: parsed.lastSyncedAt ?? null,
        nextCheckAt: parsed.nextCheckAt ?? null,
        autoSyncOnlineEnabled:
          typeof parsed.autoSyncOnlineEnabled === 'boolean'
            ? parsed.autoSyncOnlineEnabled
            : true,
        engineMode:
          parsed.engineMode === 'keyless' ||
          parsed.engineMode === 'auto' ||
          parsed.engineMode === 'gemini'
            ? parsed.engineMode
            : 'keyless',
        lastCorridorKey: parsed.lastCorridorKey ?? null,
      };
    }
  } catch {
    syncState = defaultMeta;
  }

  return { laws, syncState };
}

export function persistLawsAndSyncMeta(
  laws: CustomsLawRule[],
  syncState: RegulatorySyncState
): void {
  if (typeof window === 'undefined') return;
  // Asynchronously mirror full rule vault to IndexedDB (bypasses 5 MB localStorage ceiling)
  void saveLawsToVault(laws);
  if (!window.localStorage) return;
  try {
    window.localStorage.setItem(LAWS_STORAGE_KEY, JSON.stringify(laws));
    window.localStorage.setItem(
      SYNC_META_STORAGE_KEY,
      JSON.stringify({
        intervalHours: syncState.intervalHours,
        lastCheckedAt: syncState.lastCheckedAt,
        lastSyncedAt: syncState.lastSyncedAt,
        nextCheckAt: syncState.nextCheckAt,
        autoSyncOnlineEnabled: syncState.autoSyncOnlineEnabled ?? true,
        engineMode: syncState.engineMode ?? 'keyless',
        lastCorridorKey: syncState.lastCorridorKey ?? null,
      })
    );
  } catch {
    // Ignore storage quota errors — IndexedDB mirror preserves the full rule vault
  }
}

export async function checkOnlineRegulatoryUpdates(
  currentLaws: CustomsLawRule[],
  intervalHours: 6 | 12 | 24,
  feedUrl: string = '/regulatory-feed.json',
  previousLastSyncedAt: string | null = null
): Promise<{
  laws: CustomsLawRule[];
  addedOrUpdated: CustomsLawRule[];
  syncState: RegulatorySyncState;
}> {
  const now = new Date();
  const nowIso = now.toISOString();
  const nextCheckAt = new Date(now.getTime() + intervalHours * 3_600_000).toISOString();

  // Offline-first guard: never crash or block when disconnected
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const offlineState: RegulatorySyncState = {
      status: 'offline',
      intervalHours,
      lastCheckedAt: nowIso,
      lastSyncedAt: previousLastSyncedAt,
      nextCheckAt,
      addedOrUpdatedCount: 0,
      messageEn:
        'Offline mode active — using local laws & customs decisions; will retry periodic internet update check.',
      messageAr:
        'الوضع غير المتصل نشط — يتم استخدام القوانين والقرارات الجمركية المحلية؛ سيتم إعادة فحص التحديثات دورياً.',
    };
    persistLawsAndSyncMeta(currentLaws, offlineState);
    return { laws: currentLaws, addedOrUpdated: [], syncState: offlineState };
  }

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    const response = await fetch(feedUrl, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (timer) clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const payload = await response.json();
    const incomingList: CustomsLawRule[] = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.rules)
      ? payload.rules
      : [];

    const { merged, addedOrUpdated } = mergeRegulatoryLaws(currentLaws, incomingList);
    const syncedState: RegulatorySyncState = {
      status: 'synced',
      intervalHours,
      lastCheckedAt: nowIso,
      lastSyncedAt: nowIso,
      nextCheckAt,
      addedOrUpdatedCount: addedOrUpdated.length,
      messageEn:
        addedOrUpdated.length > 0
          ? `Synced online regulatory feed: ${addedOrUpdated.length} new/updated customs law(s) & decision(s) applied.`
          : `Online regulatory check complete (${merged.length} active local & synced laws up to date).`,
      messageAr:
        addedOrUpdated.length > 0
          ? `تمت المزامنة عبر الإنترنت: تطبيق ${addedOrUpdated.length} قانون/قرار جمركي جديد أو محدّث.`
          : `اكتمل الفحص عبر الإنترنت (${merged.length} قانون وقرار جمركي محدث بالكامل).`,
    };
    persistLawsAndSyncMeta(merged, syncedState);
    return { laws: merged, addedOrUpdated, syncState: syncedState };
  } catch {
    const fallbackState: RegulatorySyncState = {
      status: 'offline',
      intervalHours,
      lastCheckedAt: nowIso,
      lastSyncedAt: previousLastSyncedAt,
      nextCheckAt,
      addedOrUpdatedCount: 0,
      messageEn:
        'Offline mode active — using local laws & customs decisions; will retry periodic internet update check.',
      messageAr:
        'الوضع غير المتصل نشط — يتم استخدام القوانين والقرارات الجمركية المحلية؛ سيتم إعادة فحص التحديثات دورياً.',
    };
    persistLawsAndSyncMeta(currentLaws, fallbackState);
    return { laws: currentLaws, addedOrUpdated: [], syncState: fallbackState };
  }
}

export function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildShipmentCorridorKey(fields: Partial<ShipmentFields>): string {
  const norm = (v?: string) =>
    (v || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, '-')
      .replace(/^-|-$/g, '') || 'any';
  const isService = Boolean(fields.isServiceInvoice || /^P\d{3,5}$/i.test((fields.purposeCode || '').trim()));
  const code = isService
    ? `svc-${norm(fields.purposeCode)}`
    : `hs-${norm((fields.hsCode || '').replace(/[^0-9]/g, '').slice(0, 6))}`;
  const regime = fields.regime || (isService ? 'SERVICE_EXPORT' : 'COMMERCIAL_IMPORT');
  return `${norm(fields.originCountry)}__${norm(fields.destinationCountry)}__${code}__${norm(regime)}`;
}

export function auditAndFilterGroundedRegulations(
  candidates: CustomsLawRule[],
  existingLaws: CustomsLawRule[] = []
): {
  verified: CustomsLawRule[];
  rejectedCount: number;
  newOrUpdatedCount: number;
  uniqueSources: VerifiedCitation[];
} {
  const existingById = new Map<string, CustomsLawRule>();
  for (const r of existingLaws) {
    existingById.set(r.ruleId, r);
  }

  const verifiedById = new Map<string, CustomsLawRule>();
  const uniqueSourcesMap = new Map<string, VerifiedCitation>();
  let rejectedCount = 0;

  for (const rule of candidates) {
    if (!rule || !rule.ruleId || !rule.titleEn) {
      rejectedCount += 1;
      continue;
    }

    const safeCitations: VerifiedCitation[] = (rule.verifiedCitations ?? []).filter(
      (c) => c && isSafeHttpUrl(c.url)
    );
    const hasSafeOfficialUrl = isSafeHttpUrl(rule.officialUrl);
    if (safeCitations.length === 0 && !hasSafeOfficialUrl) {
      rejectedCount += 1;
      continue;
    }

    const domains = new Set(safeCitations.map((c) => c.domain).filter(Boolean));
    const officialDomains = new Set(
      safeCitations.filter((c) => c.isOfficialDomain).map((c) => c.domain)
    );
    const effectiveStatus =
      rule.verificationStatus === 'verified_multi_source' && domains.size >= 2
        ? 'verified_multi_source'
        : 'verified_official';

    const cleanedRule: CustomsLawRule = {
      ...rule,
      officialUrl: hasSafeOfficialUrl ? rule.officialUrl : safeCitations[0]?.url,
      verifiedCitations: safeCitations,
      sourceCount: Math.max(domains.size, hasSafeOfficialUrl ? 1 : 0),
      officialDomainCount: officialDomains.size,
      verificationStatus: effectiveStatus,
      syncSource: rule.syncSource || 'gemini_search_grounded',
    };

    const prev = verifiedById.get(cleanedRule.ruleId);
    if (!prev || cleanedRule.lastUpdated >= prev.lastUpdated) {
      verifiedById.set(cleanedRule.ruleId, cleanedRule);
    }

    for (const cit of safeCitations) {
      const key = cit.url.trim().toLowerCase().replace(/\/+$/, '');
      if (!uniqueSourcesMap.has(key)) {
        uniqueSourcesMap.set(key, cit);
      }
    }
  }

  const verified = Array.from(verifiedById.values()).sort((a, b) => {
    const score = (r: CustomsLawRule) =>
      (r.verificationStatus === 'verified_multi_source' ? 10 : 0) +
      (r.officialDomainCount ?? 0) * 3 +
      (r.sourceCount ?? 0);
    return score(b) - score(a);
  });

  let newOrUpdatedCount = 0;
  for (const r of verified) {
    const ex = existingById.get(r.ruleId);
    if (!ex || r.lastUpdated > ex.lastUpdated || r.titleEn !== ex.titleEn) {
      newOrUpdatedCount += 1;
    }
  }

  return {
    verified,
    rejectedCount,
    newOrUpdatedCount,
    uniqueSources: Array.from(uniqueSourcesMap.values()),
  };
}

export interface GeminiVerifiedSyncResult {
  ok: boolean;
  code?: 'OFFLINE' | 'API_KEY_MISSING' | 'RATE_LIMITED' | 'VERIFICATION_FAILED';
  errorMessageEn?: string;
  errorMessageAr?: string;
  audit: VerifiedRegulatoryAuditSummary | null;
  newOrUpdatedCount: number;
}

export async function runGeminiVerifiedRegulatorySync(
  shipment: ShipmentRecord,
  existingLaws: CustomsLawRule[],
  options: {
    language: 'ar' | 'en';
    forceRefresh?: boolean;
    mode?: RegulatoryEngineMode;
    onStage?: (stage: 'searching' | 'auditing' | 'filtering') => void;
    signal?: AbortSignal;
  }
): Promise<GeminiVerifiedSyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      code: 'OFFLINE',
      errorMessageEn:
        'No internet connection — using local verified rules offline. Will auto-sync when online.',
      errorMessageAr:
        'لا يوجد اتصال بالإنترنت — يتم العمل بالقواعد المحلية الموثقة حالياً وستتم المزامنة تلقائياً فور عودة الاتصال.',
      audit: null,
      newOrUpdatedCount: 0,
    };
  }

  options.onStage?.('searching');
  const stageTimer = setTimeout(() => options.onStage?.('auditing'), 1800);

  try {
    const docCategories = shipment.documents
      .filter((d) => d.present)
      .map((d) => d.category);

    const effectiveMode: RegulatoryEngineMode = options.mode ?? 'keyless';
    const basePayload = {
      originCountry: shipment.fields.originCountry,
      destinationCountry: shipment.fields.destinationCountry,
      hsCode: shipment.fields.hsCode,
      purposeCode: shipment.fields.purposeCode,
      tradeRegime:
        shipment.fields.regime ||
        (shipment.fields.isServiceInvoice ? 'SERVICE_EXPORT' : 'COMMERCIAL_IMPORT'),
      isServiceInvoice: shipment.fields.isServiceInvoice,
      language: options.language,
      forceRefresh: Boolean(options.forceRefresh),
      mode: effectiveMode,
    };
    const requestPayload =
      effectiveMode === 'keyless'
        ? basePayload
        : {
            ...basePayload,
            originPort: shipment.fields.originPort,
            destinationPort: shipment.fields.destinationPort,
            goodsDescription:
              shipment.fields.goodsDescriptionEn || shipment.fields.goodsDescriptionAr || '',
            docCategories,
            existingRuleIds: existingLaws.map((l) => l.ruleId),
          };

    const response = await fetch('/api/regulatory/verify-sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options.signal,
      body: JSON.stringify(requestPayload),
    });

    clearTimeout(stageTimer);
    options.onStage?.('filtering');

    if (!response.ok) {
      const errBody = await response.json().catch(() => ({}));
      if (response.status === 503 && errBody?.code === 'API_KEY_MISSING') {
        return {
          ok: false,
          code: 'API_KEY_MISSING',
          errorMessageEn:
            'Live Gemini search key is not configured. Switch to Keyless Direct mode for unlimited live official-source search.',
          errorMessageAr:
            'مفتاح بحث Gemini غير مهيأ. يمكنك اختيار وضع "بدون مفتاح (مصادر رسمية مباشرة)" للبحث المفتوح بلا حدود.',
          audit: null,
          newOrUpdatedCount: 0,
        };
      }
      if (response.status === 429 || errBody?.code === 'RATE_LIMITED') {
        return {
          ok: false,
          code: 'RATE_LIMITED',
          errorMessageEn:
            'Gemini search quota is temporarily rate-limited. Switch to Keyless Direct mode for unlimited live official-source verification.',
          errorMessageAr:
            'تم الوصول مؤقتاً لحد طلبات Gemini. انتقل لوضع "بدون مفتاح (مصادر رسمية مباشرة)" للبحث المباشر بلا حدود.',
          audit: null,
          newOrUpdatedCount: 0,
        };
      }
      return {
        ok: false,
        code: 'VERIFICATION_FAILED',
        errorMessageEn:
          'Live regulatory verification failed right now. Local customs rules remain active; please retry shortly.',
        errorMessageAr:
          'تعذر إتمام التحقق المباشر من المصادر حالياً. القواعد المحلية مستمرة في العمل ويمكن إعادة المحاولة.',
        audit: null,
        newOrUpdatedCount: 0,
      };
    }

    const payload = (await response.json()) as VerifiedRegulatoryAuditSummary;
    const rawRules = Array.isArray(payload?.verifiedRules) ? payload.verifiedRules : [];
    const filtered = auditAndFilterGroundedRegulations(rawRules, existingLaws);

    const auditedSummary: VerifiedRegulatoryAuditSummary = {
      corridorKey: payload.corridorKey || buildShipmentCorridorKey(shipment.fields),
      auditedAt: payload.auditedAt || new Date().toISOString(),
      cached: Boolean(payload.cached),
      engineUsed: payload.engineUsed || 'keyless_official_feeds',
      fallbackReason: payload.fallbackReason,
      totalSearchedCandidates: payload.totalSearchedCandidates ?? rawRules.length,
      verifiedCount: filtered.verified.length,
      filteredOutCount: (payload.filteredOutCount ?? 0) + filtered.rejectedCount,
      uniqueSources:
        filtered.uniqueSources.length > 0
          ? filtered.uniqueSources
          : (payload.uniqueSources ?? []).filter((s) => isSafeHttpUrl(s?.url)),
      portalChecks: Array.isArray(payload.portalChecks)
        ? payload.portalChecks.filter((p) => p && isSafeHttpUrl(p.url))
        : undefined,
      auditSummaryEn: payload.auditSummaryEn || '',
      auditSummaryAr: payload.auditSummaryAr || '',
      verifiedRules: filtered.verified,
    };

    return {
      ok: true,
      audit: auditedSummary,
      newOrUpdatedCount: filtered.newOrUpdatedCount,
    };
  } catch {
    clearTimeout(stageTimer);
    return {
      ok: false,
      code: 'VERIFICATION_FAILED',
      errorMessageEn:
        'Network interrupted while auditing live sources. Offline local rules remain active.',
      errorMessageAr:
        'انقطع الاتصال أثناء تدقيق المصادر الحية. القواعد المحلية تظل فعّالة.',
      audit: null,
      newOrUpdatedCount: 0,
    };
  }
}
