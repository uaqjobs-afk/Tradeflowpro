import { DOCUMENT_CATALOG } from '../data/demoShipments';
import {
  DraftRuleEntry,
  DraftRulePackDocument,
  OcrGateStatus,
  ShipmentRecord,
} from '../types/tradeflow';
import {
  localizeAdvisorySummaryAr,
  localizeAuthorityAr,
  localizeCountryOrBlocAr,
} from '../utils/arabicLawLocalization';

export type AdvisoryDecisionAction = 'COMPLY_AND_APPLY' | 'BYPASS_WITH_REASON';

export interface OcrDocTelemetry {
  docName: string;
  confidencePct: number; // 0 - 100
  extractedFields: number;
  durationMs: number;
  warnings: string[];
  retries: number;
}

export interface ShipmentContext {
  shipmentId: string;
  origin: string;
  destination: string;
  transit?: string[];
  hsCodes: string[];
  docTypes: string[];
}

export interface AdvisoryNotice {
  id: string;
  title: string;
  titleAr?: string;
  jurisdiction: string;
  effectiveDate?: string;
  sourceUrl?: string;
  summary: string;
  summaryAr?: string;
  precautionaryDisclaimer: 'Precautionary Reference Only — Not an official customs ruling';
  status: 'PENDING_DECISION' | 'APPLIED_ADVISORY' | 'BYPASSED';
}

export interface AdvisoryDecisionRecord {
  noticeId: string;
  action: AdvisoryDecisionAction;
  reason?: string;
  reviewer?: string;
  decidedAtUtc: string;
}

export interface AuditLogEntry {
  id: string;
  timestampUtc: string;
  shipmentId: string;
  eventType: 'OCR_TELEMETRY' | 'ADVISORY_APPLIED' | 'ADVISORY_BYPASSED' | 'EXPORT_AUTHORIZED';
  details: Record<string, unknown>;
}

/** 1) OCR Performance Telemetry & Product Strengths Summary */
export function summarizeOcrPerformance(docs: OcrDocTelemetry[]) {
  const totalDocs = docs.length;
  const avgConfidence =
    totalDocs === 0
      ? 0
      : Number((docs.reduce((sum, d) => sum + d.confidencePct, 0) / totalDocs).toFixed(1));
  const totalFields = docs.reduce((sum, d) => sum + d.extractedFields, 0);
  const totalRetries = docs.reduce((sum, d) => sum + d.retries, 0);
  const totalDurationMs = docs.reduce((sum, d) => sum + d.durationMs, 0);
  const lowConfidenceDocs = docs.filter((d) => d.confidencePct < 75 || d.extractedFields === 0);

  return {
    totalDocs,
    avgConfidence,
    totalFields,
    totalRetries,
    totalDurationMs,
    needsManualOcrCheck: lowConfidenceDocs.length > 0,
    lowConfidenceDocs: lowConfidenceDocs.map((d) => d.docName),
    strengths: [
      'Offline-first local execution (zero mandatory cloud APIs)',
      'Per-shipment isolation & cross-shipment conflict detection',
      'Draft-to-Active rule packs with instant rollback',
      'Immutable audit trail & 5-section broker report export',
    ],
  };
}

/** 2) Build free browser search query links from active shipment metadata (no paid APIs / no scraping) */
export function buildFreeAdvisorySearchLinks(ctx: ShipmentContext): { label: string; url: string }[] {
  const seen = new Set<string>();
  const corridors = [ctx.origin, ctx.destination, ...(ctx.transit ?? [])]
    .map((c) => c.trim())
    .filter((c) => {
      if (!c) return false;
      const lower = c.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });

  const hsQuery = ctx.hsCodes.slice(0, 3).join(' ');
  const docsQuery = ctx.docTypes.slice(0, 2).join(' ');

  return corridors.map((country) => {
    const q = encodeURIComponent(
      `${country} customs circular import export regulations ${hsQuery} ${docsQuery}`.trim()
    );
    return {
      label: `Search ${country} Advisory`,
      url: `https://www.google.com/search?q=${q}`,
    };
  });
}

/** 3) Pre-Clearance Mandatory Decision Gate (Before Export / Approval) */
export function evaluateAdvisoryGateBeforeExport(
  notices: AdvisoryNotice[],
  decisions: Record<string, AdvisoryDecisionRecord>,
  ocrSummary: ReturnType<typeof summarizeOcrPerformance>,
  options?: { ocrManualCheckConfirmed?: boolean; ocrGateStatus?: OcrGateStatus | 'OK' }
): {
  canExportBrokerReport: boolean;
  blockingReasons: string[];
  auditEntries: AuditLogEntry[];
  normalizedNotices: AdvisoryNotice[];
} {
  const blockingReasons: string[] = [];
  const auditEntries: AuditLogEntry[] = [];
  const now = new Date().toISOString();

  if (options?.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED') {
    blockingReasons.push(
      'OCR_CORRUPTED_REPROCESS_REQUIRED: Corrupted font/POS noise or zero core shipment keys — re-run OCR or apply Manual ROI Crop before broker export.'
    );
  } else if (ocrSummary.needsManualOcrCheck && !options?.ocrManualCheckConfirmed) {
    blockingReasons.push(
      `Low OCR confidence or zero-field docs detected: ${ocrSummary.lowConfidenceDocs.join(', ')}`
    );
  }

  const normalizedNotices = notices.map((notice) => {
    const rec = decisions[notice.id];
    if (!rec) {
      blockingReasons.push(`Pending advisory decision for ${notice.id} (${notice.title})`);
      return { ...notice, status: 'PENDING_DECISION' as const };
    }

    if (rec.action === 'BYPASS_WITH_REASON') {
      const reason = (rec.reason ?? '').trim();
      const reviewer = (rec.reviewer ?? '').trim();
      if (reason.length < 10) {
        blockingReasons.push(`Bypass reason required (>=10 chars) for ${notice.id}`);
        return { ...notice, status: 'PENDING_DECISION' as const };
      }
      if (!reviewer) {
        blockingReasons.push(`Reviewer name required to bypass ${notice.id}`);
        return { ...notice, status: 'PENDING_DECISION' as const };
      }
      auditEntries.push({
        id: `AUD-${notice.id}-BYPASS`,
        timestampUtc: rec.decidedAtUtc || now,
        shipmentId: notice.id,
        eventType: 'ADVISORY_BYPASSED',
        details: {
          title: notice.title,
          reviewer,
          reason,
          disclaimer: notice.precautionaryDisclaimer,
        },
      });
      return { ...notice, status: 'BYPASSED' as const };
    }

    auditEntries.push({
      id: `AUD-${notice.id}-APPLY`,
      timestampUtc: rec.decidedAtUtc || now,
      shipmentId: notice.id,
      eventType: 'ADVISORY_APPLIED',
      details: {
        title: notice.title,
        reviewer: rec.reviewer?.trim() || 'Assigned Reviewer',
        disclaimer: notice.precautionaryDisclaimer,
      },
    });
    return { ...notice, status: 'APPLIED_ADVISORY' as const };
  });

  return {
    canExportBrokerReport: blockingReasons.length === 0,
    blockingReasons,
    auditEntries,
    normalizedNotices,
  };
}

/** Helper: Convert active shipment uploaded files into OcrDocTelemetry[] without modifying documentEngine.ts */
export function deriveOcrTelemetryForShipment(shipment: ShipmentRecord): OcrDocTelemetry[] {
  return shipment.uploadedFiles.map((file) => {
    const fieldCount =
      file.rawExtractedCount ??
      Object.values(file.detectedFields).filter(
        (v) => v !== undefined && v !== null && v !== '' && v !== false
      ).length;

    const warnings: string[] = [];
    if (file.quarantinedAsPosReceipt) {
      warnings.push('Quarantined non-shipment / POS receipt noise pattern.');
    }
    if (file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED') {
      warnings.push('OCR_CORRUPTED_REPROCESS_REQUIRED — Re-run OCR or use Manual ROI Crop.');
    }
    if (file.qualityReport && (file.qualityReport.status === 'DARK_SCAN' || file.qualityReport.status === 'LOW_CONTRAST')) {
      warnings.push(file.qualityReport.messageEn);
    }
    if (file.isImageDraftFallback) {
      warnings.push('Sparse/fallback OCR detected — confirm values before clearance.');
    }
    if (fieldCount === 0) {
      warnings.push('0 fields automatically extracted.');
    }

    let computedConfidence = 94;
    if (typeof file.confidencePct === 'number') {
      computedConfidence = file.confidencePct;
    } else if (
      file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
      file.quarantinedAsPosReceipt
    ) {
      computedConfidence = 15;
    } else if (file.isImageDraftFallback || fieldCount === 0) {
      computedConfidence = 42;
    } else if (file.qualityReport?.status === 'DARK_SCAN') {
      computedConfidence = 64;
    } else if (file.qualityReport?.status === 'LOW_CONTRAST') {
      computedConfidence = 71;
    } else if (file.extractionStatus === 'sparse') {
      computedConfidence = 68;
    } else if (file.ocrEngineUsed === 'tesseract') {
      computedConfidence = Math.min(96, 76 + fieldCount * 2);
    }

    return {
      docName: file.name,
      confidencePct: Math.max(0, Math.min(100, Math.round(computedConfidence))),
      extractedFields: fieldCount,
      durationMs: file.extractionDurationMs ?? 0,
      warnings,
      retries: file.retries ?? (file.isImageDraftFallback ? 1 : 0),
    };
  });
}

/** Helper: Build ShipmentContext directly from ShipmentRecord */
export function buildShipmentContextForAdvisory(shipment: ShipmentRecord): ShipmentContext {
  const { fields } = shipment;
  const transit: string[] = [];
  if (fields.originPort) transit.push(fields.originPort);
  if (fields.destinationPort) transit.push(fields.destinationPort);

  const hsCodes: string[] = [];
  if (fields.hsCode) hsCodes.push(fields.hsCode);
  if (fields.purposeCode) hsCodes.push(fields.purposeCode);

  const docTypes = shipment.documents
    .filter((d) => d.required || d.present)
    .map((d) => DOCUMENT_CATALOG[d.category]?.nameEn || d.nameEn);

  return {
    shipmentId: shipment.fields.shipmentRef || shipment.id,
    origin: fields.originCountry || '',
    destination: fields.destinationCountry || '',
    transit,
    hsCodes,
    docTypes,
  };
}

function matchesCountryToken(countryOrBloc: string, targetCountry: string): boolean {
  if (!targetCountry.trim()) return false;
  const c = countryOrBloc.toLowerCase();
  const t = targetCountry.toLowerCase().trim();
  if (c.includes(t)) return true;
  if ((t === 'ksa' || t.includes('saudi')) && (c.includes('saudi') || c.includes('ksa'))) return true;
  if ((t === 'uae' || t.includes('emirates')) && (c.includes('uae') || c.includes('emirates'))) return true;
  if (
    ['netherlands', 'germany', 'france', 'italy', 'spain', 'belgium', 'eu', 'european union'].includes(t) &&
    (c.includes('eu') || c.includes('european') || c.includes('germany'))
  ) {
    return true;
  }
  return false;
}

function draftEntryToAdvisoryNotice(entry: DraftRuleEntry): AdvisoryNotice {
  const titleEn = `${entry.authority_name} — ${entry.country_or_bloc}`;
  const titleAr = `${localizeAuthorityAr(entry.authority_name)} — ${localizeCountryOrBlocAr(entry.country_or_bloc)}`;
  const summaryAr =
    entry.summary_of_change_ar && /[\u0600-\u06FF]/.test(entry.summary_of_change_ar)
      ? entry.summary_of_change_ar
      : localizeAdvisorySummaryAr(titleEn, entry.summary_of_change, entry.country_or_bloc);

  return {
    id: entry.rule_id,
    title: titleEn,
    titleAr,
    jurisdiction: entry.country_or_bloc,
    effectiveDate: entry.effective_date,
    sourceUrl: entry.official_url,
    summary: entry.summary_of_change,
    summaryAr,
    precautionaryDisclaimer: 'Precautionary Reference Only — Not an official customs ruling',
    status: 'PENDING_DECISION',
  };
}

/** Helper: Surface relevant non-binding precautionary notices from inactive staged drafts & imported advisories */
export function deriveAdvisoryNoticesForShipment(
  shipment: ShipmentRecord,
  draftPack: DraftRulePackDocument | null,
  activePackId: string,
  activePackVersion: string,
  importedAdvisories: AdvisoryNotice[]
): AdvisoryNotice[] {
  const byId = new Map<string, AdvisoryNotice>();

  const draftIsNotYetActivated =
    Boolean(draftPack) &&
    !(draftPack?.id === activePackId && draftPack?.version === activePackVersion);

  if (draftPack && draftIsNotYetActivated) {
    const origin = shipment.fields.originCountry || '';
    const dest = shipment.fields.destinationCountry || '';
    const cleanHs = shipment.fields.hsCode.replace(/[^0-9]/g, '');

    const matchingEntries = draftPack.draft_rule_pack.filter((entry) => {
      if (shipment.fields.isServiceInvoice && cleanHs.length === 0) {
        return entry.jurisdiction_scope === 'international' ||
          matchesCountryToken(entry.country_or_bloc, origin) ||
          matchesCountryToken(entry.country_or_bloc, dest);
      }

      const corridorMatch =
        matchesCountryToken(entry.country_or_bloc, origin) ||
        matchesCountryToken(entry.country_or_bloc, dest) ||
        (entry.jurisdiction_scope === 'international' && entry.hs_codes.some((h) => h === '*' || (cleanHs && cleanHs.startsWith(h.replace(/[^0-9]/g, '')))));

      if (!corridorMatch) return false;

      if (entry.hs_codes.includes('*') || cleanHs.length === 0) return true;
      return entry.hs_codes.some((prefix) => {
        const cleanPrefix = prefix.replace(/[^0-9]/g, '');
        if (!cleanPrefix) return true;
        return cleanHs.startsWith(cleanPrefix.slice(0, 2));
      });
    });

    for (const entry of matchingEntries.slice(0, 3)) {
      byId.set(entry.rule_id, draftEntryToAdvisoryNotice(entry));
    }
  }

  for (const adv of importedAdvisories) {
    byId.set(adv.id, {
      ...adv,
      precautionaryDisclaimer: 'Precautionary Reference Only — Not an official customs ruling',
    });
  }

  return Array.from(byId.values());
}

/** Helper: Parse local JSON or text/PDF advisory pack strictly as precautionary notices */
export function parseLocalAdvisoryPack(
  rawText: string,
  fileName: string = 'local-advisory.json'
): AdvisoryNotice[] {
  const disclaimer = 'Precautionary Reference Only — Not an official customs ruling' as const;

  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown> | unknown[];
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.advisories)
      ? parsed.advisories
      : Array.isArray(parsed.draft_rule_pack)
      ? parsed.draft_rule_pack
      : Array.isArray(parsed.rules)
      ? parsed.rules
      : [parsed];

    const out: AdvisoryNotice[] = [];
    list.forEach((rawItem, idx) => {
      const item = rawItem as Record<string, unknown>;
      if (!item || typeof item !== 'object') return;
      const id =
        String(item.id || item.rule_id || item.ruleId || `ADV-${idx + 1}-${Date.now()}`).trim();
      const title = String(
        item.title ||
          item.titleEn ||
          (item.authority_name
            ? `${String(item.authority_name)} — ${String(item.country_or_bloc || 'Advisory')}`
            : `Local Advisory (${fileName})`)
      );
      const jurisdiction = String(
        item.jurisdiction || item.country_or_bloc || 'Multi-Jurisdiction'
      );
      const summary = String(
        item.summary ||
          item.summary_of_change ||
          item.updateSummaryEn ||
          `Imported from ${fileName}`
      );
      const effectiveDate =
        typeof item.effectiveDate === 'string'
          ? item.effectiveDate
          : typeof item.effective_date === 'string'
          ? item.effective_date
          : undefined;
      const sourceUrl =
        typeof item.sourceUrl === 'string'
          ? item.sourceUrl
          : typeof item.official_url === 'string'
          ? item.official_url
          : undefined;

      const titleAr =
        typeof item.titleAr === 'string' && /[\u0600-\u06FF]/.test(item.titleAr)
          ? item.titleAr
          : item.authority_name
          ? `${localizeAuthorityAr(String(item.authority_name))} — ${localizeCountryOrBlocAr(String(item.country_or_bloc || 'إشعار احترازي'))}`
          : undefined;
      const summaryArRaw = item.summaryAr || item.summary_of_change_ar || item.updateSummaryAr;
      const summaryAr =
        typeof summaryArRaw === 'string' && /[\u0600-\u06FF]/.test(summaryArRaw)
          ? summaryArRaw
          : undefined;

      out.push({
        id,
        title,
        titleAr,
        jurisdiction,
        effectiveDate,
        sourceUrl,
        summary,
        summaryAr,
        precautionaryDisclaimer: disclaimer,
        status: 'PENDING_DECISION',
      });
    });
    if (out.length > 0) return out;
  } catch {
    // Fallback to plain text / PDF extracted text
  }

  const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 320);
  if (!snippet) {
    throw new Error('Empty advisory file.');
  }
  return [
    {
      id: `ADV-DOC-${Date.now()}`,
      title: `Local Circular Draft — ${fileName}`,
      jurisdiction: 'Imported Reference Document',
      effectiveDate: new Date().toISOString().slice(0, 10),
      summary: snippet,
      precautionaryDisclaimer: disclaimer,
      status: 'PENDING_DECISION',
    },
  ];
}
