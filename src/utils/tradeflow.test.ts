import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  createBlankShipment,
  createDemoShipments,
  INITIAL_CUSTOMS_LAWS,
} from '../data/demoShipments';
import { CustomsLawRule, UploadedFileRecord } from '../types/tradeflow';
import {
  auditAndFilterGroundedRegulations,
  buildShipmentCorridorKey,
  calculateScheduleUrgency,
  checkOnlineRegulatoryUpdates,
  evaluateShipmentCompliance,
  isRuleTemporallyValidForShipment,
  isSafeHttpUrl,
  matchApplicableLaws,
  mergeRegulatoryLaws,
  reconcileCrossDocumentConsistency,
  sanitizeCustomsLaws,
} from './complianceEngine';
import { buildShipmentLegalProfile } from './shipmentClassifier';
import {
  crossAuditKeylessItems,
  extractDecisionReference,
  getAllPortalsByRegion,
  parseRssOrAtomXml,
  selectPortalsForCorridor,
  selectRssFeedsForCorridor,
} from './keylessAuditCore';
import {
  localizeAdvisoryBlockingReasonAr,
  localizeAdvisoryStatusAr,
  localizeAuditActionAr,
  localizeCountryOrBlocAr,
  localizeDecisionRefAr,
  localizeDraftStatusAr,
  localizeJurisdictionAr,
  localizeOcrStrengthAr,
  localizeRoleAr,
  localizeSearchLinkLabelAr,
  localizeSourceTypeAr,
  localizeUrgencyAr,
  localizeVerdictAr,
} from './arabicLawLocalization';
import { deriveAdvisoryNoticesForShipment } from '../modules/advisoryGate';
import {
  buildSystemAlertsForShipment,
  deduplicateAlerts,
  resolveRuleCountryAndAuthority,
} from './soundAndAlerts';
import { convertDraftPackToCustomsLaws } from './rulePackManager';
import {
  buildVerifiedRulePackSnapshot,
  compareIncomingRuleWithStored,
  computeRulePackChecksum,
  summarizeSmartDiffBatch,
  verifyRulePackSnapshotChecksum,
} from './regulatoryDiffEngine';
import {
  buildSanctionsSnapshot,
  normalizeEntityName,
  parseOfacSdnCsv,
  parseOpenSanctionsCsv,
  screenShipmentAgainstSanctions,
} from './sanctionsScreening';
import {
  createEmptyLcTerms,
  evaluateLcCompliance,
  parseLcText,
} from './lcChecker';
import {
  clearOcrResultCache,
  consolidateUploadedFiles,
  detectDocumentCategoryFromText,
  detectNonTransactionalPageReason,
  extractFieldsForSegment,
  extractFieldsFromText,
  extractTextFromDocxBuffer,
  extractTextFromSpreadsheetBuffer,
  fuseOcrCandidateTexts,
  getImageDraftDefaults,
  getOfflineTesseractWorkerOptions,
  mergeSegmentedPacketFields,
  normalizeArabicNumerals,
  normalizeDateToIso,
  parseDecimalAmount,
  parseUploadedFileOffline,
  postProcessBilingualOcrText,
  SAMPLE_COMMERCIAL_INVOICE_DATA,
  splitAndClassifyDocumentSections,
} from './documentEngine';
import {
  applyAdaptiveHandwritingBinarization,
  boostHandwrittenPenInkRgb,
  computeInkRatio,
  deduplicateSegmentsAndPages,
  estimateFineSkewAngleDeg,
  extractEntityDocsFromText,
  extractShipmentRefFromFileName,
  fuzzyMatchEntities,
  groupSegmentsByBlAndVessel,
  ISOLATED_SHIPMENT_DICTIONARY_KEYS,
  mapShipmentFieldsToIsolatedDictionary,
  normalizeBackgroundIlluminationGray,
  redactPiiText,
  redactShipmentFieldsForDemo,
  sanitizeShipmentExtraction,
  stretchContrastAndSharpenGray,
  suppressColoredStampInkRgb,
  suppressTableGridLinesGray,
} from './maritimeSanitizer';
import {
  areBilingualValuesEquivalent,
  canonicalizeBankBilingual,
  extractLogicalEntitiesFromText,
  findEquivalentValueInDocumentText,
  reviewAndSanitizeExtractedFields,
} from './bilingualMatcher';
import {
  computeTsvMeanConfidence,
  isPdfExtractedTextUsable,
  reconstructLayoutAwareTextFromBoxes,
  reconstructPdfTextLinesFromItems,
  reconstructTextFromTesseractTsv,
} from './pdfOfflineReader';
import {
  buildDynamicDocumentFieldGroups,
  buildLegalIntegritySummary,
} from './documentFieldSchema';
import {
  buildUnifiedBrokerReportModel,
  generateBrokerDocxReport,
  generateBrokerPdfReport,
} from './reportExportEngine';
import {
  BASELINE_RULE_PACK_META,
  INITIAL_DRAFT_RULE_PACK,
} from '../data/draftRulePackSeed';
import {
  approveAndActivateDraftPack,
  createInitialRulePackState,
  importRulePackFromJson,
  importRulePackFromPdfFile,
  markDraftFlagsInspected,
  rollbackToPreviousPack,
  stageDraftRulePack,
} from './rulePackManager';
import {
  AdvisoryDecisionRecord,
  AdvisoryNotice,
  buildFreeAdvisorySearchLinks,
  evaluateAdvisoryGateBeforeExport,
  parseLocalAdvisoryPack,
  summarizeOcrPerformance,
} from '../modules/advisoryGate';

describe('TradeFlow Agent Pro — Offline Document Engine', () => {
  it('normalizes Arabic-Indic numerals and parses formatted currency amounts', () => {
    expect(normalizeArabicNumerals('٨٥٤٤.٤٩')).toBe('8544.49');
    expect(parseDecimalAmount('USD ٦٤٬٢٠٠٫٥٠')).toBe(64200.5);
    expect(parseDecimalAmount('€ 84,500.00')).toBe(84500);
    expect(parseDecimalAmount('')).toBeNull();
  });

  it('extracts structured shipment fields from pasted invoice text and JSON', () => {
    const raw = `
      Commercial Invoice
      Invoice No: INV-2026-771
      Exporter: Alexandria Copper Co
      Importer: Gulf Grid LLC
      Destination Country: KSA
      HS Code: 8537.10
      Invoice Total: USD 55,400
      Packing List Value: USD 55,400
      Gross Weight: 12,500 kg
      Net Weight: 11,800 kg
      Container: MSKU4829104
    `;
    const fields = extractFieldsFromText(raw);
    expect(fields.invoiceNumber).toBe('INV-2026-771');
    expect(fields.hsCode).toBe('8537.10');
    expect(fields.destinationCountry).toBe('KSA');
    expect(fields.invoiceTotal).toBe(55400);
    expect(fields.grossWeightKg).toBe(12500);
    expect(fields.netWeightKg).toBe(11800);
    expect(fields.containerNumber).toBe('MSKU4829104');
    expect(detectDocumentCategoryFromText(raw, 'invoice.txt')).toBe('commercial_invoice');

    const jsonFields = extractFieldsFromText(
      JSON.stringify({
        shipmentRef: 'TF-JSON-01',
        hsCode: '8481.80',
        invoiceTotal: 25000,
        grossWeightKg: 5000,
        netWeightKg: 4600,
      })
    );
    expect(jsonFields.shipmentRef).toBe('TF-JSON-01');
    expect(jsonFields.invoiceTotal).toBe(25000);
  });

  it('parses XLSX spreadsheet buffers and DOCX zip buffers offline', async () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Field', 'Value'],
      ['Invoice No', 'INV-XLSX-901'],
      ['HS Code', '8544.49'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Invoice');
    const xlsxBytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const xlsxText = await extractTextFromSpreadsheetBuffer(xlsxBytes);
    expect(xlsxText).toContain('INV-XLSX-901');
    expect(xlsxText).toContain('8544.49');

    const zip = new JSZip();
    zip.file(
      'word/document.xml',
      '<w:document><w:body><w:p><w:r><w:t>Packing List PKL-2026-55 Gross Weight: 9400 kg</w:t></w:r></w:p></w:body></w:document>'
    );
    const docxBuffer = await zip.generateAsync({ type: 'arraybuffer' });
    const docxText = await extractTextFromDocxBuffer(docxBuffer);
    expect(docxText).toContain('Packing List PKL-2026-55');
    expect(docxText).toContain('9400 kg');
  });

  it('applies safe draft defaults and offline OCR notice when an image yields 0 extracted fields', async () => {
    const ksaDefaults = getImageDraftDefaults('jeddah-ksa-scan.png');
    expect(ksaDefaults.originCountry).toBe('Egypt');
    expect(ksaDefaults.destinationCountry).toBe('KSA');
    expect(ksaDefaults.incoterms).toBe('CIF');

    expect(SAMPLE_COMMERCIAL_INVOICE_DATA.invoiceNumber).toBeTruthy();
    expect(SAMPLE_COMMERCIAL_INVOICE_DATA.grossWeightKg).toBeGreaterThan(
      SAMPLE_COMMERCIAL_INVOICE_DATA.netWeightKg ?? 0
    );

    // Simulate non-browser FileReader fallback if FileReader is undefined in Node
    if (typeof FileReader !== 'undefined') {
      const fakeImg = new File([new Uint8Array([137, 80, 78, 71])], 'invoice-scan.png', {
        type: 'image/png',
      });
      const res = await parseUploadedFileOffline(fakeImg);
      expect(res.record.isImageDraftFallback).toBe(true);
      expect(res.record.rawExtractedCount).toBe(0);
      expect(res.record.detectedFields.originCountry).toBe('Egypt');
    }
  });
});

describe('TradeFlow Agent Pro — Compliance, Law Matching & Delay Prevention', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';

  it('evaluates Scenario 1 (UAE) as READY and eligible for Specialist approval', () => {
    const [uae] = createDemoShipments(fixedDate);
    const ev = evaluateShipmentCompliance(uae, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.verdict).toBe('READY');
    expect(ev.canSpecialistApprove).toBe(true);
    expect(ev.requiresOverrideReason).toBe(false);
    expect(ev.schedule.urgency).toBe('ON_TRACK');
    expect(ev.matchedLaws.some((l) => l.ruleId === 'UAE-GCC-PAFTA-2026')).toBe(true);
  });

  it('evaluates Scenario 2 (KSA) as INCOMPLETE with WARNING ETA and SABER rule match', () => {
    const [, ksa] = createDemoShipments(fixedDate);
    const ev = evaluateShipmentCompliance(ksa, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.verdict).toBe('INCOMPLETE');
    expect(ev.canSpecialistApprove).toBe(false);
    expect(ev.matchedLaws.some((l) => l.ruleId === 'KSA-ZATCA-SABER-2026')).toBe(true);
    expect(ev.missingRequiredDocs.some((d) => d.category === 'saber_conformity')).toBe(true);
    expect(ev.schedule.etaDaysRemaining).toBe(2);
    expect(['WARNING', 'CRITICAL']).toContain(ev.schedule.urgency);
  });

  it('evaluates Scenario 3 (EU) as UNVERIFIED_OR_CONFLICT with weight, value, and overdue cutoff errors', () => {
    const [, , eu] = createDemoShipments(fixedDate);
    const ev = evaluateShipmentCompliance(eu, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.verdict).toBe('UNVERIFIED_OR_CONFLICT');
    expect(ev.requiresOverrideReason).toBe(true);
    expect(ev.schedule.urgency).toBe('OVERDUE');
    const codes = ev.issues.map((i) => i.code);
    expect(codes).toContain('CONFLICT_WEIGHT');
    expect(codes).toContain('CONFLICT_VALUE');
    expect(codes).toContain('OVERDUE_CUTOFF');
  });

  it('re-evaluates a blank shipment and reacts dynamically to simulated law updates', () => {
    const blank = createBlankShipment(fixedDate);
    const initialEv = evaluateShipmentCompliance(blank, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(initialEv.verdict).toBe('INCOMPLETE');

    const extraRule: CustomsLawRule = {
      ruleId: 'TEST-PHYTO-2026',
      jurisdiction: 'Egypt Export',
      titleEn: 'Test Agri Rule',
      titleAr: 'قاعدة اختبار',
      hsPrefixes: ['08'],
      destinationCountries: ['*'],
      effectiveDate: '2026-12-01',
      lastUpdated: '2026-12-10',
      isRecentUpdate: true,
      updateSummaryEn: 'Requires phytosanitary cert.',
      updateSummaryAr: 'يتطلب شهادة صحة نباتية.',
      requiredDocs: ['phytosanitary_cert'],
      actionGuidanceEn: 'Upload cert.',
      actionGuidanceAr: 'ارفع الشهادة.',
      severity: 'critical',
    };

    blank.fields.hsCode = '0805.10';
    const matched = matchApplicableLaws(blank.fields, [...INITIAL_CUSTOMS_LAWS, extraRule]);
    expect(matched.some((m) => m.ruleId === 'TEST-PHYTO-2026')).toBe(true);
    expect(matched.some((m) => m.ruleId === 'AGRI-PHYTO-2026-04')).toBe(true);

    const schedule = calculateScheduleUrgency(
      { ...blank.fields, docCutoffDate: '2026-12-11', etdDate: '2026-12-12', etaDate: '2026-12-20' },
      fixedIso
    );
    expect(schedule.urgency).toBe('CRITICAL');
  });

  it('extracts service invoice OCR text (INV-2025-88, P0802, 15/08/2025) and evaluates without weight blocks', () => {
    const ocrSample = `
      COMMERCIAL INVOICE
      Skyline Solutions Pvt Ltd
      Bengaluru, India
      Invoice No: INV-2025-88
      Invoice Date: 15/08/2025
      Bill To:
      Global Tech Consulting
      Purpose Code: P0802
      Description: Software development services for Q3 2025
      Total Amount: $12,000.00
    `;

    const extracted = extractFieldsFromText(ocrSample);
    expect(extracted.invoiceNumber).toBe('INV-2025-88');
    expect(extracted.shipmentRef).toBe('INV-2025-88');
    expect(extracted.invoiceDate).toBe('2025-08-15');
    expect(extracted.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(extracted.importerName).toBe('Global Tech Consulting');
    expect(extracted.originCountry).toBe('India');
    expect(extracted.purposeCode).toBe('P0802');
    expect(extracted.goodsDescriptionEn).toBe('Software development services for Q3 2025');
    expect(extracted.invoiceTotal).toBe(12000);
    expect(extracted.invoiceCurrency).toBe('USD');
    expect(extracted.isServiceInvoice).toBe(true);

    const blank = createBlankShipment(fixedDate);
    blank.fields = {
      ...blank.fields,
      shipmentRef: extracted.shipmentRef!,
      invoiceNumber: extracted.invoiceNumber!,
      invoiceDate: extracted.invoiceDate!,
      exporterName: extracted.exporterName!,
      importerName: extracted.importerName!,
      originCountry: extracted.originCountry!,
      destinationCountry: '',
      hsCode: '',
      purposeCode: extracted.purposeCode!,
      goodsDescriptionEn: extracted.goodsDescriptionEn!,
      invoiceTotal: extracted.invoiceTotal!,
      invoiceCurrency: extracted.invoiceCurrency!,
      isServiceInvoice: true,
      grossWeightKg: null,
      netWeightKg: null,
      etdDate: '',
      etaDate: '',
      docCutoffDate: '',
    };

    const ev = evaluateShipmentCompliance(blank, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.matchedLaws.some((l) => l.ruleId === 'SRV-PURPOSE-CODE-2026')).toBe(true);
    expect(ev.matchedLaws.some((l) => l.ruleId === 'VAL-NAFEZAH-ORIGIN-2026')).toBe(true);
    expect(ev.matchedLaws.some((l) => l.ruleId === 'EG-ACI-2026-01')).toBe(false);
    const issueCodes = ev.issues.map((i) => i.code);
    expect(issueCodes).not.toContain('INVALID_HS_CODE');
    expect(issueCodes).not.toContain('MISSING_HS_CODE');
    expect(issueCodes).not.toContain('MISSING_FIELDS');
  });

  it('parses two-column Shipper/Exporter and Consignee blocks (INV2025-08, 10/08/2025, Germany) without copying Invoice no into Importer', () => {
    const twoColumnOcr = `
      COMMERCIAL INVOICE
      Shipper/Exporter:                  Invoice no: INV2025-08
      Skyline Solutions Pvt Ltd          Date: 10/08/2025
      14 MG Road, Bengaluru, India
      Consignee:                         Country of Origin: India
      Global Tech Consulting
      Friedrichstrasse 45, Berlin, Germany
      Description of Services            Purpose Code    Amount
      Software development & consulting  P0802           USD 12,000.00
      Total Amount: USD 12,000
    `;

    const extracted = extractFieldsFromText(twoColumnOcr);
    expect(extracted.invoiceNumber).toBe('INV2025-08');
    expect(extracted.shipmentRef).toBe('INV2025-08');
    expect(extracted.invoiceDate).toBe('2025-08-10');
    expect(extracted.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(extracted.importerName).toBe('Global Tech Consulting');
    expect(extracted.importerName).not.toContain('Invoice');
    expect(extracted.originCountry).toBe('India');
    expect(extracted.destinationCountry).toBe('Germany');
    expect(extracted.purposeCode).toBe('P0802');
    expect(extracted.invoiceTotal).toBe(12000);
    expect(extracted.invoiceCurrency).toBe('USD');
    expect(extracted.isServiceInvoice).toBe(true);
    expect(extracted.goodsDescriptionEn).toBe('Software development & consulting');

    const namedDateExtract = extractFieldsFromText(`
      Shipper/Exporter: Skyline Solutions Pvt Ltd, Bengaluru, India
      Consignee: Invoice no: INV2025-08
      Global Tech Consulting
      Berlin, Germany
      Date: August 10, 2025
      Country of Origin: India
      Purpose Code: P0802
      Description of Services: Q3 cloud consulting
      Total: $12,000
    `);
    expect(namedDateExtract.invoiceDate).toBe('2025-08-10');
    expect(namedDateExtract.importerName).toBe('Global Tech Consulting');
    expect(namedDateExtract.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(namedDateExtract.originCountry).toBe('India');
    expect(namedDateExtract.destinationCountry).toBe('Germany');
    expect(namedDateExtract.invoiceNumber).toBe('INV2025-08');

    const tesseractSpacedOcr = extractFieldsFromText(`
COMMERCIAL INVOICE

Shipper/Exporter: Invoice no: INV2025-08

Skyline Solutions Pvt Ltd Date: 10/08/2025

14 MG Road, Bengaluru, India

Consignee: Country of Origin: India

Global Tech Consulting

Friedrichstrasse 45, Berlin, Germany
Description of Services Purpose Code Amount
Software development services for Q3 2025 P0802 USD 12,000.00

Total Amount: USD 12,000.00
    `);
    expect(tesseractSpacedOcr.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(tesseractSpacedOcr.importerName).toBe('Global Tech Consulting');
    expect(tesseractSpacedOcr.destinationCountry).toBe('Germany');
    expect(tesseractSpacedOcr.originCountry).toBe('India');
    expect(tesseractSpacedOcr.invoiceDate).toBe('2025-08-10');
    expect(tesseractSpacedOcr.invoiceNumber).toBe('INV2025-08');
    expect(tesseractSpacedOcr.purposeCode).toBe('P0802');
    expect(tesseractSpacedOcr.invoiceTotal).toBe(12000);
    expect(tesseractSpacedOcr.goodsDescriptionEn).toBe('Software development services for Q3 2025');

    const boxedNoiseOcr = extractFieldsFromText(`
      COMMERCIAL INVOICE
      | Shipper/Exporter: | Invoice no: INV2025-08 |
      | Skyline Solutions Pvt Ltd | Date: August 10,2025 |
      | 14 MG Road, Bengaluru, India |
      | Consignee: le | Country of Origin India |
      | Global Tech Consulting |
      | Friedrichstrasse 45, Berlin, Germany |
      | Software development services for Q3 2025 | P0802 | USD 12,000.00 |
    `);
    expect(boxedNoiseOcr.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(boxedNoiseOcr.importerName).toBe('Global Tech Consulting');
    expect(boxedNoiseOcr.importerName).not.toBe('le');
    expect(boxedNoiseOcr.invoiceDate).toBe('2025-08-10');
    expect(boxedNoiseOcr.originCountry).toBe('India');
    expect(boxedNoiseOcr.destinationCountry).toBe('Germany');
    expect(boxedNoiseOcr.invoiceNumber).toBe('INV2025-08');
    expect(boxedNoiseOcr.purposeCode).toBe('P0802');
    expect(boxedNoiseOcr.invoiceCurrency).toBe('USD');
    expect(boxedNoiseOcr.invoiceTotal).toBe(12000);
  });

  it('evaluates dual-country rules (Export India -> Import Germany -> Cross-Border) and handles offline regulatory sync gracefully', async () => {
    const svc = createBlankShipment(fixedDate);
    svc.fields = {
      ...svc.fields,
      shipmentRef: 'INV2025-08',
      invoiceNumber: 'INV2025-08',
      invoiceDate: '2025-08-10',
      exporterName: 'Skyline Solutions Pvt Ltd',
      importerName: 'Global Tech Consulting',
      originCountry: 'India',
      destinationCountry: 'Germany',
      purposeCode: 'P0802',
      hsCode: '',
      isServiceInvoice: true,
      invoiceCurrency: 'USD',
      invoiceTotal: 12000,
      goodsDescriptionEn: 'Software development services for Q3 2025',
      grossWeightKg: null,
      netWeightKg: null,
      etdDate: '',
      etaDate: '',
      docCutoffDate: '',
    };

    const ev = evaluateShipmentCompliance(svc, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.dualCountry.exportRules.some((r) => r.ruleId === 'SRV-PURPOSE-CODE-2026')).toBe(true);
    expect(ev.dualCountry.importRules.some((r) => r.ruleId === 'EU-DE-SERVICE-VAT-2026')).toBe(true);
    expect(ev.dualCountry.crossBorderRules.some((r) => r.ruleId === 'VAL-NAFEZAH-ORIGIN-2026')).toBe(true);

    // Offline graceful fallback test (when fetch is unavailable or offline)
    const offlineResult = await checkOnlineRegulatoryUpdates(INITIAL_CUSTOMS_LAWS, 12, 'http://127.0.0.1:0/nonexistent');
    expect(offlineResult.syncState.status).toBe('offline');
    expect(offlineResult.laws.length).toBe(INITIAL_CUSTOMS_LAWS.length);
    expect(offlineResult.syncState.messageEn.toLowerCase()).toContain('offline mode active');

    // Merge incoming circular update cleanly
    const { merged, addedOrUpdated } = mergeRegulatoryLaws(INITIAL_CUSTOMS_LAWS, [
      {
        ...INITIAL_CUSTOMS_LAWS[0],
        ruleId: 'IN-RBI-EXPORT-LUT-2026',
        jurisdictionRole: 'export',
        originCountries: ['India'],
        destinationCountries: ['*'],
        cargoScope: 'service',
      },
    ]);
    expect(addedOrUpdated.length).toBe(1);
    expect(merged.some((r) => r.ruleId === 'IN-RBI-EXPORT-LUT-2026')).toBe(true);

    // Offline check on already-synced laws preserves all merged rules and lastSyncedAt
    const offlineAfterSync = await checkOnlineRegulatoryUpdates(
      merged,
      12,
      'http://127.0.0.1:0/nonexistent',
      '2026-12-10T10:00:00.000Z'
    );
    expect(offlineAfterSync.laws.length).toBe(merged.length);
    expect(offlineAfterSync.laws.some((r) => r.ruleId === 'IN-RBI-EXPORT-LUT-2026')).toBe(true);
    expect(offlineAfterSync.syncState.lastSyncedAt).toBe('2026-12-10T10:00:00.000Z');
  });

  it('strips trailing importer OCR noise ("din) of HLL India"), sets Germany destination, extracts service line items, and recognizes P0802 immediately', () => {
    const noisyOcr = `
      COMMERCIAL INVOICE
      | Shipper/Exporter: | Invoice no: INV2025-08 |
      | Skyline Solutions Pvt Ltd | Date: 10/08/2025 |
      | 14 MG Road, Bengaluru, India |
      | Consignee: | Country of Origin: India |
      | Global Tech Consulting din) of HLL India |
      | Friedrichstrasse 45, Berlin, Germany |
      | Software development services for Q3 2025 | P0802 | USD 12,000.00 |
      Total Amount: USD 12,000.00
    `;

    const extracted = extractFieldsFromText(noisyOcr);
    expect(extracted.importerName).toBe('Global Tech Consulting');
    expect(extracted.exporterName).toBe('Skyline Solutions Pvt Ltd');
    expect(extracted.originCountry).toBe('India');
    expect(extracted.destinationCountry).toBe('Germany');
    expect(extracted.purposeCode).toBe('P0802');
    expect(extracted.goodsDescriptionEn).toBe('Software development services for Q3 2025');

    // Verify complianceEngine recognizes P0802 immediately even if isServiceInvoice flag was not manually toggled yet
    const ship = createBlankShipment(fixedDate);
    ship.fields = {
      ...ship.fields,
      shipmentRef: 'INV2025-08',
      invoiceNumber: 'INV2025-08',
      invoiceDate: '2025-08-10',
      exporterName: 'Skyline Solutions Pvt Ltd',
      importerName: 'Global Tech Consulting',
      originCountry: 'India',
      destinationCountry: 'Germany',
      purposeCode: 'P0802',
      hsCode: '',
      isServiceInvoice: false,
      invoiceCurrency: 'USD',
      invoiceTotal: 12000,
      goodsDescriptionEn: 'Software development services for Q3 2025',
    };
    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);
    const issueCodes = ev.issues.map((i) => i.code);
    expect(issueCodes).not.toContain('MISSING_PURPOSE_OR_HS');
    expect(issueCodes).not.toContain('MISSING_HS_CODE');
    expect(ev.matchedLaws.some((l) => l.ruleId === 'SRV-PURPOSE-CODE-2026')).toBe(true);
    expect(ev.matchedLaws.some((l) => l.ruleId === 'EU-DE-SERVICE-VAT-2026')).toBe(true);
  });
});

async function buildMultiPageFlatePdf(pagesLines: string[][]): Promise<ArrayBuffer> {
  const deflateLatin1 = async (text: string): Promise<Uint8Array> => {
    const raw = new TextEncoder().encode(text);
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };

  const parts: Uint8Array[] = [];
  const pushStr = (s: string) => parts.push(new TextEncoder().encode(s));
  pushStr('%PDF-1.4\n');
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Reserve obj 2 for Pages, then each page gets a Page obj + Content stream obj
  const pageObjIds: number[] = [];
  let nextObjId = 3;
  const pageBodies: Array<{ pageId: number; streamId: number; compressed: Uint8Array }> = [];

  for (const lines of pagesLines) {
    const pageId = nextObjId++;
    const streamId = nextObjId++;
    pageObjIds.push(pageId);
    const escapedLines = lines.map((line, idx) => {
      const safe = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      return idx === 0
        ? `1 0 0 1 40 760 Tm (${safe}) Tj`
        : `0 -18 Td (${safe}) Tj`;
    });
    const contentStream = `BT\n/F1 11 Tf\n${escapedLines.join('\n')}\nET\n`;
    const compressed = await deflateLatin1(contentStream);
    pageBodies.push({ pageId, streamId, compressed });
  }

  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`
  );

  for (const p of pageBodies) {
    pushStr(
      `${p.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /Contents ${p.streamId} 0 R >>\nendobj\n`
    );
    pushStr(
      `${p.streamId} 0 obj\n<< /Filter /FlateDecode /Length ${p.compressed.length} >>\nstream\n`
    );
    parts.push(p.compressed);
    pushStr('\nendstream\nendobj\n');
  }
  pushStr('%%EOF');

  const totalLen = parts.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const a of parts) {
    out.set(a, offset);
    offset += a.length;
  }
  return out.buffer;
}

describe('TradeFlow Agent Pro — Multi-Document Packet Splitting & Cross-Document Reconciliation', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';

  it('splits a compressed 5-page FlateDecode PDF, classifies each document, and detects value & weight mismatches', async () => {
    const pages: string[][] = [
      [
        'COMMERCIAL INVOICE',
        'Invoice No: INV-2026-PKT-01',
        'Invoice Date: 08/12/2026',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Incoterms: CIF',
        'Description: Industrial Copper Control Cables',
        'Total Amount: USD 64,200',
        'Net Weight: 17,200 kg',
        'Gross Weight: 18,450 kg',
        'ETD: 2026-12-18',
        'ETA: 2026-12-26',
        'Doc Cutoff: 2026-12-16',
      ],
      [
        'PACKING LIST',
        'Packing List No: PKL-2026-01',
        'Invoice No: INV-2026-PKT-01',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Total Packages: 42',
        'Gross Weight: 18,450 kg',
        'Net Weight: 17,200 kg',
        'Declared Value: USD 59,800',
      ],
      [
        'CERTIFICATE OF ORIGIN',
        'Certificate of Origin No: COO-EG-2026-88',
        'Invoice No: INV-2026-PKT-01',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Net Weight: 17,200 kg',
        'Gross Weight: 18,450 kg',
      ],
      [
        'BILL OF LADING',
        'Bill of Lading No: BL-MAEU-99102',
        'Invoice No: INV-2026-PKT-01',
        'Shipper: Alexandria Marine Exports Ltd.',
        'Consignee: Gulf Horizon Logistics LLC',
        'Port of Loading: Alexandria Port',
        'Port of Discharge: Jebel Ali Port',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'Container No: MSKU9044120',
        'Gross Weight: 19,100 kg',
        'Net Weight: 17,200 kg',
      ],
      [
        'PRE-ARRIVAL CUSTOMS DECLARATION (ACI / NAFEZA)',
        'ACID No: 482019553',
        'Invoice No: INV-2026-PKT-01',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Total Amount: USD 64,200',
      ],
    ];

    const pdfBuf = await buildMultiPageFlatePdf(pages);
    const pdfFile = new File([pdfBuf], 'combined-customs-packet.pdf', {
      type: 'application/pdf',
    });

    const parsed = await parseUploadedFileOffline(pdfFile);
    const segments = parsed.record.segments ?? [];
    expect(segments.length).toBe(5);
    expect(segments.map((s) => s.category)).toEqual([
      'commercial_invoice',
      'packing_list',
      'certificate_of_origin',
      'bill_of_lading',
      'customs_declaration',
    ]);
    expect(segments[0].pageOrSectionLabel).toBe('Page 1');
    expect(segments[1].referenceNumber).toBe('PKL-2026-01');
    expect(segments[1].extractedFields.packingListValue).toBe(59800);
    expect(segments[3].referenceNumber).toBe('BL-MAEU-99102');
    expect(segments[4].referenceNumber).toBe('482019553');

    // Merged shipment fields preserve Commercial Invoice total, Packing List value & B/L ports
    expect(parsed.record.detectedFields.invoiceTotal).toBe(64200);
    expect(parsed.record.detectedFields.packingListValue).toBe(59800);
    expect(parsed.record.detectedFields.originPort).toBe('Alexandria Port');
    expect(parsed.record.detectedFields.destinationPort).toBe('Jebel Ali Port');
    expect(parsed.record.detectedFields.packagesCount).toBe(42);
    expect(parsed.record.detectedFields.isServiceInvoice).toBe(false);

    // Evaluate cross-document consistency
    const ship = createBlankShipment(fixedDate);
    ship.fields = { ...ship.fields, ...parsed.record.detectedFields };
    ship.documentSegments = segments;
    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);

    const codes = ev.issues.map((i) => i.code);
    expect(codes).toContain('CROSS_DOC_VALUE_MISMATCH');
    expect(codes).toContain('CROSS_DOC_GROSS_WEIGHT_MISMATCH');
    expect(codes).not.toContain('CONFLICT_VALUE'); // No duplicate conflict alert

    const valueComp = ev.crossDocComparisons.find((c) => c.id === 'cross-valuation');
    expect(valueComp?.status).toBe('MISMATCH');
    const exporterComp = ev.crossDocComparisons.find((c) => c.id === 'cross-exporter');
    expect(exporterComp?.status).toBe('MATCHED');
    const netWeightComp = ev.crossDocComparisons.find((c) => c.id === 'cross-net-weight');
    expect(netWeightComp?.status).toBe('MATCHED');
  });

  it('marks all shared fields MATCHED with zero cross-doc errors when a combined 5-page PDF is consistent', async () => {
    const cleanPages: string[][] = [
      [
        'COMMERCIAL INVOICE',
        'Invoice No: INV-2026-CLEAN-09',
        'Invoice Date: 08/12/2026',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Total Amount: USD 64,200',
        'Net Weight: 17,200 kg',
        'Gross Weight: 18,450 kg',
        'ETD: 2026-12-18',
        'ETA: 2026-12-26',
        'Doc Cutoff: 2026-12-16',
      ],
      [
        'PACKING LIST',
        'Packing List No: PKL-2026-09',
        'Invoice No: INV-2026-CLEAN-09',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Total Packages: 42',
        'Gross Weight: 18,450 kg',
        'Net Weight: 17,200 kg',
        'Declared Value: USD 64,200',
      ],
      [
        'CERTIFICATE OF ORIGIN',
        'Certificate of Origin No: COO-2026-09',
        'Invoice No: INV-2026-CLEAN-09',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Gross Weight: 18,450 kg',
        'Net Weight: 17,200 kg',
      ],
      [
        'BILL OF LADING',
        'Bill of Lading No: BL-2026-09',
        'Invoice No: INV-2026-CLEAN-09',
        'Shipper: Alexandria Marine Exports Ltd.',
        'Consignee: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'Gross Weight: 18,450 kg',
        'Net Weight: 17,200 kg',
      ],
      [
        'PRE-ARRIVAL CUSTOMS DECLARATION (ACI / NAFEZA)',
        'ACID No: 482019999',
        'Invoice No: INV-2026-CLEAN-09',
        'Exporter: Alexandria Marine Exports Ltd.',
        'Importer: Gulf Horizon Logistics LLC',
        'Origin Country: Egypt',
        'Destination Country: UAE',
        'HS Code: 8544.49',
        'Total Amount: USD 64,200',
      ],
    ];

    const pdfBuf = await buildMultiPageFlatePdf(cleanPages);
    const pdfFile = new File([pdfBuf], 'clean-packet.pdf', { type: 'application/pdf' });
    const parsed = await parseUploadedFileOffline(pdfFile);
    const segments = parsed.record.segments ?? [];
    expect(segments.length).toBe(5);
    expect(parsed.record.detectedFields.goodsDescriptionEn).toBeUndefined();

    const ship = createBlankShipment(fixedDate);
    ship.fields = { ...ship.fields, ...parsed.record.detectedFields };
    ship.documentSegments = segments;
    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);

    expect(ev.crossDocComparisons.length).toBeGreaterThanOrEqual(7);
    expect(ev.crossDocComparisons.every((c) => c.status === 'MATCHED')).toBe(true);
    expect(ev.issues.some((i) => i.code.startsWith('CROSS_DOC_'))).toBe(false);
  });
});

function buildMockImageFileRecord(
  id: string,
  name: string,
  rawText: string
): UploadedFileRecord {
  const segments = splitAndClassifyDocumentSections(rawText, name);
  const category = detectDocumentCategoryFromText(rawText, name);
  const detectedFields = extractFieldsFromText(rawText);
  return {
    id,
    name,
    mimeType: 'image/png',
    sizeBytes: rawText.length * 40,
    uploadedAt: '2026-12-10T10:00:00.000Z',
    extractedTextSnippet: rawText,
    detectedFields,
    detectedCategory: category,
    extractionStatus: 'completed',
    rawExtractedCount: Object.keys(detectedFields).length,
    isImageDraftFallback: false,
    ocrEngineUsed: 'tesseract',
    segments,
  };
}

describe('TradeFlow Agent Pro — Multi-Image Packet Queue, Consolidation & Cross-Image Matching', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';

  it('consolidates multiple separately uploaded document images, tracks fieldSources, flags cross-image conflicts, and re-consolidates on removal', () => {
    const invoiceImg = buildMockImageFileRecord(
      'img-1',
      'invoice-photo.png',
      `
        COMMERCIAL INVOICE
        Invoice No: INV-2026-MULTI-01
        Invoice Date: 09/12/2026
        Exporter: Alexandria Marine Exports Ltd.
        Importer: Gulf Horizon Logistics LLC
        Origin Country: Egypt
        Destination Country: UAE
        HS Code: 8544.49
        Incoterms: CIF
        Total Packages: 42
        Total Amount: USD 64,200
        Gross Weight: 18,450 kg
        Net Weight: 17,200 kg
        ETD: 2026-12-18
        ETA: 2026-12-26
        Doc Cutoff: 2026-12-16
      `
    );

    const packingImg = buildMockImageFileRecord(
      'img-2',
      'packing-list-photo.png',
      `
        PACKING LIST
        Packing List No: PKL-MULTI-01
        Invoice No: INV-2026-MULTI-01
        Exporter: Alexandria Marine Exports Ltd.
        Importer: Gulf Horizon Logistics LLC
        Origin Country: Egypt
        Destination Country: UAE
        HS Code: 8544.49
        Total Packages: 42
        Declared Value: USD 59,800
        Gross Weight: 18,450 kg
        Net Weight: 17,200 kg
      `
    );

    const blImg = buildMockImageFileRecord(
      'img-3',
      'bill-of-lading-photo.png',
      `
        BILL OF LADING
        Bill of Lading No: BL-MSKU-44102
        Invoice No: INV-2026-MULTI-01
        Shipper: Alexandria Marine Exports Ltd.
        Consignee: Gulf Horizon Logistics LLC
        Origin Country: Egypt
        Destination Country: UAE
        Port of Loading: Alexandria Port
        Port of Discharge: Jebel Ali Port
        Container No: MSKU9044120
        Incoterms: FOB
        Total Packages: 45
        Gross Weight: 19,100 kg
        Net Weight: 17,200 kg
      `
    );

    const consolidated = consolidateUploadedFiles([invoiceImg, packingImg, blImg]);
    expect(consolidated.segments.length).toBe(3);
    expect(consolidated.mergedFields.invoiceTotal).toBe(64200);
    expect(consolidated.mergedFields.packingListValue).toBe(59800);
    expect(consolidated.mergedFields.originPort).toBe('Alexandria Port');
    expect(consolidated.mergedFields.destinationPort).toBe('Jebel Ali Port');
    expect(consolidated.mergedFields.containerNumber).toBe('MSKU9044120');

    // Field source provenance tracks all contributing images
    expect(consolidated.fieldSources.exporterName).toEqual([
      'invoice-photo.png',
      'packing-list-photo.png',
      'bill-of-lading-photo.png',
    ]);
    expect(consolidated.fieldSources.originPort).toEqual(['bill-of-lading-photo.png']);

    const ship = createBlankShipment(fixedDate);
    ship.fields = { ...ship.fields, ...consolidated.mergedFields };
    ship.documentSegments = consolidated.segments;
    ship.uploadedFiles = [invoiceImg, packingImg, blImg];
    ship.fieldSources = consolidated.fieldSources;

    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);
    const codes = ev.issues.map((i) => i.code);
    expect(codes).toContain('CROSS_DOC_VALUE_MISMATCH');
    expect(codes).toContain('CROSS_DOC_GROSS_WEIGHT_MISMATCH');
    expect(codes).toContain('CROSS_DOC_PACKAGES_MISMATCH');
    expect(codes).toContain('CROSS_DOC_INCOTERMS_MISMATCH');

    expect(ev.crossDocComparisons.find((c) => c.id === 'cross-exporter')?.status).toBe('MATCHED');
    expect(ev.crossDocComparisons.find((c) => c.id === 'cross-net-weight')?.status).toBe('MATCHED');

    // Simulate removing bill-of-lading-photo.png and re-consolidating remaining 2 images
    const afterRemoval = consolidateUploadedFiles([invoiceImg, packingImg]);
    expect(afterRemoval.segments.length).toBe(2);
    expect(afterRemoval.mergedFields.originPort).toBeUndefined();
    expect(afterRemoval.mergedFields.containerNumber).toBeUndefined();

    const shipAfterRemoval = createBlankShipment(fixedDate);
    shipAfterRemoval.fields = { ...shipAfterRemoval.fields, ...afterRemoval.mergedFields };
    shipAfterRemoval.documentSegments = afterRemoval.segments;
    shipAfterRemoval.uploadedFiles = [invoiceImg, packingImg];
    const evAfterRemoval = evaluateShipmentCompliance(
      shipAfterRemoval,
      INITIAL_CUSTOMS_LAWS,
      fixedIso
    );
    const codesAfterRemoval = evAfterRemoval.issues.map((i) => i.code);
    expect(codesAfterRemoval).toContain('CROSS_DOC_VALUE_MISMATCH');
    expect(codesAfterRemoval).not.toContain('CROSS_DOC_GROSS_WEIGHT_MISMATCH');
    expect(codesAfterRemoval).not.toContain('CROSS_DOC_PACKAGES_MISMATCH');
    expect(codesAfterRemoval).not.toContain('CROSS_DOC_INCOTERMS_MISMATCH');
  });

  it('marks every shared field MATCHED with zero cross-doc errors across 4 consistent uploaded images', () => {
    const files: UploadedFileRecord[] = [
      buildMockImageFileRecord(
        'c-1',
        'invoice.png',
        `
          COMMERCIAL INVOICE
          Invoice No: INV-2026-MATCH-77
          Invoice Date: 09/12/2026
          Exporter: Alexandria Marine Exports Ltd.
          Importer: Gulf Horizon Logistics LLC
          Origin Country: Egypt
          Destination Country: UAE
          Port of Loading: Alexandria Port
          Port of Discharge: Jebel Ali Port
          HS Code: 8544.49
          Incoterms: CIF
          Total Packages: 42
          Total Amount: USD 64,200
          Gross Weight: 18,450 kg
          Net Weight: 17,200 kg
        `
      ),
      buildMockImageFileRecord(
        'c-2',
        'packing-list.png',
        `
          PACKING LIST
          Packing List No: PKL-MATCH-77
          Invoice No: INV-2026-MATCH-77
          Exporter: Alexandria Marine Exports Ltd.
          Importer: Gulf Horizon Logistics LLC
          Origin Country: Egypt
          Destination Country: UAE
          HS Code: 8544.49
          Incoterms: CIF
          Total Packages: 42
          Declared Value: USD 64,200
          Gross Weight: 18,450 kg
          Net Weight: 17,200 kg
        `
      ),
      buildMockImageFileRecord(
        'c-3',
        'bill-of-lading.png',
        `
          BILL OF LADING
          Bill of Lading No: BL-MATCH-77
          Invoice No: INV-2026-MATCH-77
          Shipper: Alexandria Marine Exports Ltd.
          Consignee: Gulf Horizon Logistics LLC
          Origin Country: Egypt
          Destination Country: UAE
          Port of Loading: Alexandria Port
          Port of Discharge: Jebel Ali Port
          Container No: MSKU1234567
          Incoterms: CIF
          Total Packages: 42
          Gross Weight: 18,450 kg
          Net Weight: 17,200 kg
        `
      ),
      buildMockImageFileRecord(
        'c-4',
        'certificate-of-origin.png',
        `
          CERTIFICATE OF ORIGIN
          Certificate of Origin No: COO-MATCH-77
          Invoice No: INV-2026-MATCH-77
          Exporter: Alexandria Marine Exports Ltd.
          Importer: Gulf Horizon Logistics LLC
          Origin Country: Egypt
          Destination Country: UAE
          HS Code: 8544.49
          Gross Weight: 18,450 kg
          Net Weight: 17,200 kg
        `
      ),
    ];

    const consolidated = consolidateUploadedFiles(files);
    const ship = createBlankShipment(fixedDate);
    ship.fields = { ...ship.fields, ...consolidated.mergedFields };
    ship.documentSegments = consolidated.segments;
    ship.uploadedFiles = files;

    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.crossDocComparisons.length).toBeGreaterThanOrEqual(10);
    expect(ev.crossDocComparisons.every((c) => c.status === 'MATCHED')).toBe(true);
    expect(ev.issues.some((i) => i.code.startsWith('CROSS_DOC_'))).toBe(false);
  });
});

describe('TradeFlow Agent Pro — Unified Broker Clearance Report (.docx & .pdf)', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';
  const tinyPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  it('builds 5-section report model with Risk Score, Duty/VAT estimate, rogue doc detection, and generates valid RTL/LTR Word (.docx) and PDF reports with embedded images', async () => {
    const [uae, , eu] = createDemoShipments(fixedDate);
    const rogueImg = buildMockImageFileRecord(
      'rogue-1',
      'rogue-invoice.png',
      `
        COMMERCIAL INVOICE
        Invoice No: INV-OTHER-999
        Exporter: Unrelated Freight Corp
        Importer: Unknown Buyer LLC
        Total Amount: USD 9,999
      `
    );
    rogueImg.previewDataUrl = `data:image/png;base64,${tinyPngBase64}`;
    rogueImg.qualityReport = {
      luminance: 42,
      contrast: 18,
      status: 'DARK_SCAN',
      messageEn: 'Dark scan detected — verify numbers manually.',
      messageAr: 'تم رصد مسح داكن — تحقق من الأرقام يدوياً.',
    };

    const ship = {
      ...eu,
      uploadedFiles: [rogueImg],
    };
    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);
    const sampleAudit = [
      {
        id: 'aud-test-1',
        timestamp: '2026-12-10T09:30:00.000Z',
        shipmentId: ship.id,
        shipmentRef: ship.fields.shipmentRef,
        actorRole: 'Compliance Officer' as const,
        actionType: 'DOCUMENT_UPLOADED' as const,
        summaryEn: `Uploaded rogue-invoice.png for ${ship.fields.shipmentRef}.`,
        summaryAr: `تم رفع rogue-invoice.png للشحنة ${ship.fields.shipmentRef}.`,
        verdictAtTime: ev.verdict,
      },
    ];

    const model = buildUnifiedBrokerReportModel(
      ship,
      ev,
      sampleAudit,
      'Compliance Officer',
      'en'
    );
    expect(model.riskScore).toBeGreaterThanOrEqual(35);
    expect(model.dutyEstimate.totalEstimatedTaxes).toBeGreaterThan(0);
    expect(model.rogueDocuments.length).toBe(1);
    expect(model.ocrWarnings.length).toBe(1);
    expect(model.prioritizedActions.some((a) => a.priority === 'CRITICAL')).toBe(true);
    expect(model.brokerGate.status).toBe('HOLD');
    expect(model.embeddedImages.length).toBe(1);

    // Test English Word (.docx)
    const docxBlobEn = await generateBrokerDocxReport(
      ship,
      ev,
      sampleAudit,
      'Compliance Officer',
      'en'
    );
    const zipEn = await JSZip.loadAsync(await docxBlobEn.arrayBuffer());
    const docXmlEn = await zipEn.file('word/document.xml')!.async('string');
    const relsXmlEn = await zipEn.file('word/_rels/document.xml.rels')!.async('string');
    expect(docXmlEn).toContain('Section 1');
    expect(docXmlEn).toContain('Section 2');
    expect(docXmlEn).toContain('Section 3');
    expect(docXmlEn).toContain('Section 4');
    expect(docXmlEn).toContain('Section 5');
    expect(docXmlEn).toContain('Indicative HS Duty');
    expect(docXmlEn).toContain('BROKER SUBMISSION GATE: HOLD');
    expect(docXmlEn).toContain('rogue-invoice.png');
    expect(docXmlEn).toContain('<w:drawing>');
    expect(zipEn.file('word/media/doc_img_1.png')).toBeTruthy();
    expect(relsXmlEn).toContain('media/doc_img_1.png');

    // Test Arabic RTL Word (.docx)
    const docxBlobAr = await generateBrokerDocxReport(
      uae,
      evaluateShipmentCompliance(uae, INITIAL_CUSTOMS_LAWS, fixedIso),
      sampleAudit,
      'Operations Specialist',
      'ar'
    );
    const zipAr = await JSZip.loadAsync(await docxBlobAr.arrayBuffer());
    const docXmlAr = await zipAr.file('word/document.xml')!.async('string');
    expect(docXmlAr).toContain('<w:bidi/>');
    expect(docXmlAr).toContain('تقرير التخليص الجمركي والامتثال الموحد');
    expect(docXmlAr).toContain('القسم ١');
    expect(docXmlAr).toContain('القسم ٥');
    expect(docXmlAr).toContain('بوابة تسليم المخلص الجمركي');

    // Test PDF (.pdf)
    const pdfBlob = await generateBrokerPdfReport(
      ship,
      ev,
      sampleAudit,
      'Compliance Officer',
      'en'
    );
    const pdfText = new TextDecoder('latin1').decode(await pdfBlob.arrayBuffer());
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfText).toContain('Section 1');
    expect(pdfText).toContain('Section 2');
    expect(pdfText).toContain('Section 3');
    expect(pdfText).toContain('Section 4');
    expect(pdfText).toContain('Section 5');
    expect(pdfText).toContain('rogue-invoice.png');
  });
});

describe('TradeFlow Agent Pro — Two-Phase Rule Pack Manager, HITL Approval & Rollback', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';

  it('keeps initial Draft Rule Pack strictly inactive pending HITL review until approved, then updates compliance, 5-section reports, and reverts cleanly on rollback', async () => {
    const initialState = createInitialRulePackState();
    expect(initialState.activePack.version).toBe(BASELINE_RULE_PACK_META.version);
    expect(initialState.draftPack?.status).toBe('DRAFT_INACTIVE_PENDING_HITL_REVIEW');
    expect(initialState.draftPack?.auto_activated).toBe(false);
    expect(initialState.draftPack?.draft_rule_pack.length).toBe(9);
    expect(initialState.rollbackHistory.length).toBe(0);

    const [uae, , eu] = createDemoShipments(fixedDate);

    // BEFORE activation: Scenario 1 (UAE, HS 8544.49) is READY 100% under v2026.11-baseline
    const beforeUaeEv = evaluateShipmentCompliance(uae, initialState.activeLaws, fixedIso);
    expect(beforeUaeEv.verdict).toBe('READY');
    expect(beforeUaeEv.scorePercent).toBe(100);
    expect(beforeUaeEv.matchedLaws.some((r) => r.ruleId === 'DRAFT-AE-ICP-12DIGIT-HS-2025')).toBe(
      false
    );

    // Importing JSON draft or PDF circular NEVER auto-activates
    const jsonImported = importRulePackFromJson(
      JSON.stringify(INITIAL_DRAFT_RULE_PACK),
      'ai_studio_code.json'
    );
    expect(jsonImported.status).toBe('DRAFT_INACTIVE_PENDING_HITL_REVIEW');
    expect(jsonImported.auto_activated).toBe(false);

    const pdfCircularBuf = await buildMultiPageFlatePdf([
      [
        'CUSTOMS CIRCULAR DECISION 2026-44',
        'Jurisdiction: Germany',
        'Effective Date: 2026-12-15',
        'Requires ICS2 ENS and Certificate of Origin for HS 8544 shipments.',
      ],
    ]);
    const pdfDraftFile = new File([pdfCircularBuf], 'de-customs-circular.pdf', {
      type: 'application/pdf',
    });
    const pdfImported = await importRulePackFromPdfFile(pdfDraftFile);
    expect(pdfImported.status).toBe('DRAFT_INACTIVE_PENDING_HITL_REVIEW');
    expect(pdfImported.auto_activated).toBe(false);
    expect(pdfImported.sourceType).toBe('Local PDF Draft');

    const afterPdfStage = stageDraftRulePack(initialState, pdfImported);
    expect(afterPdfStage.activePack.version).toBe(BASELINE_RULE_PACK_META.version);
    expect(afterPdfStage.activeLaws.length).toBe(INITIAL_CUSTOMS_LAWS.length);

    // Stage official seed draft -> inspect HITL flags -> Approve & Activate
    const inspectedState = markDraftFlagsInspected(initialState);
    expect(inspectedState.lastFlagsInspectedAt).toBeTruthy();

    const { nextState: activatedState, activatedPack, addedOrUpdatedCount } =
      approveAndActivateDraftPack(inspectedState, 'Compliance Officer');

    expect(addedOrUpdatedCount).toBe(9);
    expect(activatedPack.version).toBe('v2026.12-regulatory-sync');
    expect(activatedPack.effectiveDateRange).toBe(INITIAL_DRAFT_RULE_PACK.effectiveDateRange);
    expect(activatedPack.sourceType).toBe('Approved Draft JSON');
    expect(activatedState.rollbackHistory.length).toBe(1);

    // AFTER activation: Complete 12-digit demo Scenario 1 (8544.49.00.00.00) satisfies UAE 12-digit rule and stays READY 100%
    const afterUaeEv = evaluateShipmentCompliance(uae, activatedState.activeLaws, fixedIso);
    expect(afterUaeEv.matchedLaws.some((r) => r.ruleId === 'DRAFT-AE-ICP-12DIGIT-HS-2025')).toBe(
      true
    );
    expect(afterUaeEv.verdict).toBe('READY');
    expect(afterUaeEv.scorePercent).toBe(100);
    expect(afterUaeEv.issues.some((i) => i.code === 'RULE_PACK_12DIGIT_HS_ADVISORY')).toBe(false);

    // Real/incomplete shipment with only 6-digit HS "8544.49" MUST STILL trigger RULE_PACK_12DIGIT_HS_ADVISORY and INCOMPLETE
    const sixDigitUae = {
      ...uae,
      fields: { ...uae.fields, hsCode: '8544.49' },
    };
    const sixDigitEv = evaluateShipmentCompliance(sixDigitUae, activatedState.activeLaws, fixedIso);
    expect(sixDigitEv.issues.some((i) => i.code === 'RULE_PACK_12DIGIT_HS_ADVISORY')).toBe(true);
    expect(sixDigitEv.verdict).toBe('INCOMPLETE');
    expect(sixDigitEv.scorePercent).toBeLessThan(100);

    // Scenario 3 (EU) matches newly activated EU dual-use & ICS2 R3 rules
    const afterEuEv = evaluateShipmentCompliance(eu, activatedState.activeLaws, fixedIso);
    expect(afterEuEv.matchedLaws.some((r) => r.ruleId === 'DRAFT-EU-DE-ICS2-R3-2026')).toBe(true);
    expect(afterEuEv.matchedLaws.some((r) => r.ruleId === 'DRAFT-EU-DE-DUALUSE-2026-2288')).toBe(
      true
    );

    // 5-Section Word (.docx) & PDF reports include activated rule pack metadata while keeping all 5 sections
    const reportModel = buildUnifiedBrokerReportModel(
      uae,
      afterUaeEv,
      [],
      'Compliance Officer',
      'en',
      activatedPack
    );
    expect(reportModel.activeRulePack.version).toBe('v2026.12-regulatory-sync');

    const docxBlob = await generateBrokerDocxReport(
      uae,
      afterUaeEv,
      [],
      'Compliance Officer',
      'en',
      activatedPack
    );
    const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('v2026.12-regulatory-sync');
    expect(docXml).toContain(INITIAL_DRAFT_RULE_PACK.effectiveDateRange);
    expect(docXml).toContain('Approved Draft JSON');
    expect(docXml).toContain('Section 1');
    expect(docXml).toContain('Section 5');

    const pdfBlob = await generateBrokerPdfReport(
      uae,
      afterUaeEv,
      [],
      'Compliance Officer',
      'en',
      activatedPack
    );
    const pdfText = new TextDecoder('latin1').decode(await pdfBlob.arrayBuffer());
    expect(pdfText).toContain('v2026.12-regulatory-sync');
    expect(pdfText).toContain('Section 1');
    expect(pdfText).toContain('Section 5');

    // ROLLBACK immediately restores baseline pack and READY (100%) verdict
    const { nextState: rolledBackState, restoredPack } = rollbackToPreviousPack(activatedState);
    expect(restoredPack.version).toBe(BASELINE_RULE_PACK_META.version);
    expect(restoredPack.sourceType).toBe('Local Reference Baseline');
    expect(rolledBackState.rollbackHistory.length).toBe(0);

    const rolledBackUaeEv = evaluateShipmentCompliance(uae, rolledBackState.activeLaws, fixedIso);
    expect(rolledBackUaeEv.verdict).toBe('READY');
    expect(rolledBackUaeEv.scorePercent).toBe(100);
    expect(
      rolledBackUaeEv.matchedLaws.some((r) => r.ruleId === 'DRAFT-AE-ICP-12DIGIT-HS-2025')
    ).toBe(false);
  });
});

describe('TradeFlow Agent Pro — OCR Telemetry, Advisory Regulatory Radar & Pre-Clearance Gate', () => {
  const fixedDate = new Date('2026-12-10T00:00:00Z');
  const fixedIso = '2026-12-10';

  it('normalizes draft_rule_pack, rules, and top-level array JSON imports with deduplication by rule_id', () => {
    const state = createInitialRulePackState();

    // Format 1: { rules: [...] } with duplicate rule_id
    const rulesWrapper = importRulePackFromJson(
      JSON.stringify({
        rules: [
          {
            rule_id: 'CIRCULAR-TEST-1',
            jurisdiction_scope: 'destination',
            country_or_bloc: 'UAE',
            authority_name: 'UAE ICP',
            official_url: 'https://customs.gov.ae',
            hs_codes: ['8544'],
            document_types: ['Commercial Invoice'],
            effective_date: '2026-12-01',
            retrieved_at_utc: '2026-12-10T00:00:00Z',
            summary_of_change: 'Check updated declaration notes.',
            indicative_label:
              'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
            confidence_level: 'high',
            checksum_or_source_hash: 'abc123',
            hitl_review_flags: ['Confirm scope'],
          },
          {
            rule_id: 'CIRCULAR-TEST-1',
            jurisdiction_scope: 'destination',
            country_or_bloc: 'UAE',
            authority_name: 'UAE ICP',
            official_url: 'https://customs.gov.ae',
            hs_codes: ['8544'],
            document_types: ['Commercial Invoice'],
            effective_date: '2026-12-02',
            retrieved_at_utc: '2026-12-10T00:00:00Z',
            summary_of_change: 'Deduplicated update.',
            indicative_label:
              'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
            confidence_level: 'high',
            checksum_or_source_hash: 'abc124',
            hitl_review_flags: ['Confirm scope'],
          },
        ],
      }),
      'rules-wrapper.json'
    );
    expect(rulesWrapper.status).toBe('DRAFT_INACTIVE_PENDING_HITL_REVIEW');
    expect(rulesWrapper.auto_activated).toBe(false);
    expect(rulesWrapper.draft_rule_pack.length).toBe(1);
    expect(rulesWrapper.draft_rule_pack[0].summary_of_change).toBe('Deduplicated update.');

    // Merging into existing 9-rule draft yields 10 unique candidate rules without mutating active laws
    const mergedState = stageDraftRulePack(state, rulesWrapper, true);
    expect(mergedState.draftPack?.draft_rule_pack.length).toBe(10);
    expect(mergedState.activeLaws.length).toBe(INITIAL_CUSTOMS_LAWS.length);

    // Format 2: top-level array
    const arrayPack = importRulePackFromJson(
      JSON.stringify([
        {
          rule_id: 'CIRCULAR-TEST-2',
          jurisdiction_scope: 'origin',
          country_or_bloc: 'Egypt',
          authority_name: 'Egypt Customs',
          official_url: 'https://www.nafeza.gov.eg',
          hs_codes: ['*'],
          document_types: ['Certificate of Origin'],
          effective_date: '2026-12-05',
          retrieved_at_utc: '2026-12-10T00:00:00Z',
          summary_of_change: 'Top-level array rule.',
          indicative_label:
            'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
          confidence_level: 'medium',
          checksum_or_source_hash: 'def456',
          hitl_review_flags: ['Verify locally'],
        },
      ]),
      'top-array.json'
    );
    expect(arrayPack.draft_rule_pack.length).toBe(1);
    expect(arrayPack.status).toBe('DRAFT_INACTIVE_PENDING_HITL_REVIEW');
  });

  it('summarizes OCR performance, builds free advisory links, enforces pre-clearance Apply/Bypass gate, and propagates decisions to 5-section DOCX/PDF', async () => {
    const ocrSummaryBad = summarizeOcrPerformance([
      {
        docName: 'blurry-invoice.png',
        confidencePct: 60,
        extractedFields: 4,
        durationMs: 420,
        warnings: ['Low contrast'],
        retries: 1,
      },
      {
        docName: 'packing-list.png',
        confidencePct: 92,
        extractedFields: 8,
        durationMs: 280,
        warnings: [],
        retries: 0,
      },
    ]);
    expect(ocrSummaryBad.totalDocs).toBe(2);
    expect(ocrSummaryBad.avgConfidence).toBe(76);
    expect(ocrSummaryBad.totalFields).toBe(12);
    expect(ocrSummaryBad.totalDurationMs).toBe(700);
    expect(ocrSummaryBad.totalRetries).toBe(1);
    expect(ocrSummaryBad.needsManualOcrCheck).toBe(true);
    expect(ocrSummaryBad.lowConfidenceDocs).toEqual(['blurry-invoice.png']);
    expect(ocrSummaryBad.strengths.length).toBe(4);

    const searchLinks = buildFreeAdvisorySearchLinks({
      shipmentId: 'TF-EG-UAE-2026-001',
      origin: 'Egypt',
      destination: 'UAE',
      transit: ['Jebel Ali Port'],
      hsCodes: ['8544.49'],
      docTypes: ['Commercial Invoice', 'Certificate of Origin'],
    });
    expect(searchLinks.length).toBe(3);
    expect(searchLinks[0].url).toContain('https://www.google.com/search?q=');
    expect(searchLinks[0].label).toBe('Search Egypt Advisory');

    const notices: AdvisoryNotice[] = parseLocalAdvisoryPack(
      JSON.stringify([
        {
          id: 'ADV-UAE-01',
          title: 'UAE 12-Digit HS Circular Reference',
          jurisdiction: 'UAE',
          summary: 'Advisory verification notice for 12-digit tariff codes.',
        },
        {
          id: 'ADV-EG-02',
          title: 'Egypt Nafeza ACID Alignment Notice',
          jurisdiction: 'Egypt',
          summary: 'Advisory check on ACID declaration.',
        },
      ]),
      'advisory-pack.json'
    );
    expect(notices[0].precautionaryDisclaimer).toBe(
      'Precautionary Reference Only — Not an official customs ruling'
    );

    // Gate must block if pending decisions or short bypass justification (<10 chars) or unconfirmed low-confidence OCR
    const blockedGate = evaluateAdvisoryGateBeforeExport(
      notices,
      {
        'ADV-UAE-01': {
          noticeId: 'ADV-UAE-01',
          action: 'BYPASS_WITH_REASON',
          reason: 'too short',
          reviewer: 'Compliance Officer',
          decidedAtUtc: '2026-12-10T10:00:00Z',
        },
      },
      ocrSummaryBad
    );
    expect(blockedGate.canExportBrokerReport).toBe(false);
    expect(blockedGate.blockingReasons.length).toBe(3);

    // Valid Apply + Valid Bypass (>=10 chars) + Healthy OCR unlocks export & logs audit entries
    const ocrSummaryOk = summarizeOcrPerformance([
      {
        docName: 'clean-invoice.png',
        confidencePct: 95,
        extractedFields: 10,
        durationMs: 250,
        warnings: [],
        retries: 0,
      },
    ]);
    const validDecisions: Record<string, AdvisoryDecisionRecord> = {
      'ADV-UAE-01': {
        noticeId: 'ADV-UAE-01',
        action: 'BYPASS_WITH_REASON',
        reason: 'Cleared under existing PAFTA bilateral exemption for 2026 batch.',
        reviewer: 'Tariq Hassan',
        decidedAtUtc: '2026-12-10T10:05:00Z',
      },
      'ADV-EG-02': {
        noticeId: 'ADV-EG-02',
        action: 'COMPLY_AND_APPLY',
        reviewer: 'Tariq Hassan',
        decidedAtUtc: '2026-12-10T10:06:00Z',
      },
    };
    const clearedGate = evaluateAdvisoryGateBeforeExport(notices, validDecisions, ocrSummaryOk);
    expect(clearedGate.canExportBrokerReport).toBe(true);
    expect(clearedGate.blockingReasons.length).toBe(0);
    expect(clearedGate.auditEntries.map((e) => e.eventType)).toEqual([
      'ADVISORY_BYPASSED',
      'ADVISORY_APPLIED',
    ]);

    // Verify 5-section DOCX & PDF propagate both OCR quality and Advisory Decisions
    const [uae] = createDemoShipments(fixedDate);
    const ev = evaluateShipmentCompliance(uae, INITIAL_CUSTOMS_LAWS, fixedIso);
    const docxBlob = await generateBrokerDocxReport(
      uae,
      ev,
      [],
      'Compliance Officer',
      'en',
      BASELINE_RULE_PACK_META,
      { notices: clearedGate.normalizedNotices, decisions: validDecisions }
    );
    const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());
    const docXml = await zip.file('word/document.xml')!.async('string');
    expect(docXml).toContain('ADV-UAE-01');
    expect(docXml).toContain('BYPASSED');
    expect(docXml).toContain('APPLIED_ADVISORY');
    expect(docXml).toContain('Tariq Hassan');
    expect(docXml).toContain('PAFTA bilateral exemption');
    expect(docXml).toContain('Section 1');
    expect(docXml).toContain('Section 5');

    const pdfBlob = await generateBrokerPdfReport(
      uae,
      ev,
      [],
      'Compliance Officer',
      'en',
      BASELINE_RULE_PACK_META,
      { notices: clearedGate.normalizedNotices, decisions: validDecisions }
    );
    const pdfText = new TextDecoder('latin1').decode(await pdfBlob.arrayBuffer());
    expect(pdfText).toContain('ADV-UAE-01: BYPASSED');
    expect(pdfText).toContain('ADV-EG-02: APPLIED_ADVISORY');
    expect(pdfText).toContain('Section 1');
    expect(pdfText).toContain('Section 5');
  });
});

describe('TradeFlow Agent Pro — Maritime Sanitizer, OCR Gate, Multi-B/L Grouping & Free Zone Law 72/2017', () => {
  const fixedIso = '2026-12-10';

  it('quarantines OpenType font license streams and POS receipt noise and blocks numeric score & export', async () => {
    const posSanitized = sanitizeShipmentExtraction({
      fileName: 'thermal-slip.txt',
      pageNumber: 1,
      rawText: 'POS Terminal #4421 Cashier: Ahmed Shift #3 Z-Report Receipt #99102 Merchant ID 88412',
    });
    expect(posSanitized.quarantinedAsPosReceipt).toBe(true);
    expect(posSanitized.gateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');

    const fontSanitized = sanitizeShipmentExtraction({
      fileName: 'broken-font.pdf',
      pageNumber: 1,
      rawText: 'OpenType Layout Logic Copyright © 2004-2019 Hancock Typeface Corp. All rights reserved.',
      invoiceNumber: 'INV-123',
    });
    expect(fontSanitized.gateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');

    const corruptedTextFile = new File(
      [
        'OpenType Layout Logic\nCopyright © 2018 Hancock Font Foundry\nPOS Terminal #12 Shift #4 Z-Report Receipt #991',
      ],
      'corrupted-pos-scan.txt',
      { type: 'text/plain' }
    );
    const { record: parsedCorrupted } = await parseUploadedFileOffline(corruptedTextFile);
    expect(parsedCorrupted.ocrGateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');
    expect(parsedCorrupted.quarantinedAsPosReceipt).toBe(true);

    const shipment = createBlankShipment();
    const consolidated = consolidateUploadedFiles([parsedCorrupted]);
    const blockedShipment = {
      ...shipment,
      uploadedFiles: [parsedCorrupted],
      documentSegments: consolidated.segments,
      fields: { ...shipment.fields, ...consolidated.mergedFields },
      fieldProvenance: consolidated.fieldProvenance,
    };

    const ev = evaluateShipmentCompliance(blockedShipment, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.isNumericScoreBlocked).toBe(true);
    expect(ev.ocrGateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');
    expect(ev.scorePercent).toBe(0);
    expect(ev.verdict).toBe('UNVERIFIED_OR_CONFLICT');
    expect(ev.canSpecialistApprove).toBe(false);
    expect(ev.quarantinedFiles).toContain('corrupted-pos-scan.txt');

    const okSummary = summarizeOcrPerformance([
      {
        docName: 'placeholder.txt',
        confidencePct: 90,
        extractedFields: 5,
        durationMs: 100,
        warnings: [],
        retries: 0,
      },
    ]);
    const gate = evaluateAdvisoryGateBeforeExport([], {}, okSummary, {
      ocrGateStatus: ev.ocrGateStatus,
    });
    expect(gate.canExportBrokerReport).toBe(false);
    expect(gate.blockingReasons.some((r) => /OCR_CORRUPTED_REPROCESS_REQUIRED/i.test(r))).toBe(true);

    const reportModel = buildUnifiedBrokerReportModel(
      blockedShipment,
      ev,
      [],
      'Compliance Officer',
      'en'
    );
    expect(reportModel.verdictLabelEn).toContain('BLOCKED');
    const pdfBlob = await generateBrokerPdfReport(
      blockedShipment,
      ev,
      [],
      'Compliance Officer',
      'en'
    );
    const pdfText = new TextDecoder('latin1').decode(await pdfBlob.arrayBuffer());
    expect(pdfText).toContain('BLOCKED');
    expect(pdfText).not.toContain('Score: 0%');
  });

  it('normalizes mixed Arabic/Gregorian dates while isolating Shipped on Board and Payment timestamps from invoiceDate', () => {
    expect(normalizeDateToIso('١٥ أغسطس ٢٠٢٥')).toBe('2025-08-15');
    expect(normalizeDateToIso('2025/09/18')).toBe('2025-09-18');

    const blAndInvoiceText = `
      Commercial Invoice
      Invoice No: INV-FZ-2026-88
      Invoice Date: ١٥ أغسطس ٢٠٢٥
      Shipped on Board Date: 2025-09-02
      Payment Date: 2025-09-30 14:22
      Due Date: 2025-10-15
      B/L No: AEULPO2602
      Vessel: M/V PACIFIC TRADER
      Port of Loading: Qingdao
      Port of Discharge: Sokhna Port
      Origin Country: China
      Destination Country: Egypt
      Goods Description: Purified Terephthalic Acid (PTA) Fiber Grade
      Packages: 40 Jumbo Bags
      Net Weight: 44,000 kg
      Gross Weight: 44,400 kg
    `;
    const fields = extractFieldsFromText(blAndInvoiceText);
    expect(fields.invoiceDate).toBe('2025-08-15');
    expect(fields.etdDate).toBe('2025-09-02');
    expect(fields.blNumber).toBe('AEULPO2602');
    expect(fields.vesselName).toContain('PACIFIC TRADER');
    expect(fields.packagesCount).toBe(40);
    expect(fields.netWeightKg).toBe(44000);
    expect(fields.grossWeightKg).toBe(44400);

    const dict = mapShipmentFieldsToIsolatedDictionary(
      { ...createBlankShipment().fields, ...fields, hsCode: '2917.36' },
      { blNumber: [{ fileName: 'fz-packet.pdf', pageNumber: 2 }] }
    );
    expect(Object.keys(dict)).not.toContain('terminalId');
    expect(Object.keys(dict)).not.toContain('shiftId');
    for (const key of ISOLATED_SHIPMENT_DICTIONARY_KEYS) {
      expect(dict).toHaveProperty(key);
    }
    expect(dict.bl_number).toBe('AEULPO2602');
    expect(dict.hs_codes).toEqual(['2917.36']);
    expect(dict.provenance.bl_number).toEqual([{ fileName: 'fz-packet.pdf', pageNumber: 2 }]);
  });

  it('fuzzy-matches variant vessel & entity names and deduplicates identical pages while grouping distinct B/Ls (AEULPO2602, AEULPO2603, AEULPO2604)', async () => {
    expect(fuzzyMatchEntities('M/V PACIFIC TRADER', 'MV Pacific Trader S.A.').matched).toBe(true);
    expect(
      fuzzyMatchEntities('Alexandria Free Zone Petrochem Co.', 'Alexandria Free Zone Petrochem LLC')
        .matched
    ).toBe(true);
    expect(fuzzyMatchEntities('M/V PACIFIC TRADER', 'MSC AURORA').matched).toBe(false);

    const multiBlText = [
      [
        'Bill of Lading',
        'B/L No: AEULPO2602',
        'Vessel: M/V PACIFIC TRADER',
        'Port of Loading: Qingdao',
        'Port of Discharge: Sokhna Port',
        'Exporter: Qingdao Chem Ltd',
        'Importer: Suez Free Zone Co',
        'Net Weight: 20,000 kg',
      ].join('\n'),
      // Exact duplicate of AEULPO2602 page
      [
        'Bill of Lading',
        'B/L No: AEULPO2602',
        'Vessel: M/V PACIFIC TRADER',
        'Port of Loading: Qingdao',
        'Port of Discharge: Sokhna Port',
        'Exporter: Qingdao Chem Ltd',
        'Importer: Suez Free Zone Co',
        'Net Weight: 20,000 kg',
      ].join('\n'),
      [
        'Bill of Lading',
        'B/L No: AEULPO2603',
        'Vessel: M/V PACIFIC TRADER',
        'Port of Loading: Qingdao',
        'Port of Discharge: Sokhna Port',
        'Exporter: Qingdao Chem Ltd',
        'Importer: Suez Free Zone Co',
        'Net Weight: 30,000 kg',
      ].join('\n'),
      [
        'Bill of Lading',
        'B/L No: AEULPO2604',
        'Vessel: MSC AURORA',
        'Port of Loading: Ningbo',
        'Port of Discharge: Alexandria Port',
        'Exporter: Ningbo Polymers Inc',
        'Importer: Suez Free Zone Co',
        'Net Weight: 15,000 kg',
      ].join('\n'),
    ].join('\f');

    const packetFile = new File([multiBlText], 'three-bls-packet.txt', { type: 'text/plain' });
    const { record: parsed } = await parseUploadedFileOffline(packetFile);
    const dedup = deduplicateSegmentsAndPages(parsed.segments ?? []);
    expect(dedup.skippedDuplicates.length).toBe(1);
    expect(dedup.uniqueSegments.length).toBe(3);

    const consolidated = consolidateUploadedFiles([parsed]);
    expect(consolidated.deduplicatedCount).toBe(1);

    const base = createBlankShipment();
    const mergedFields = { ...base.fields, ...consolidated.mergedFields };
    const recon = reconcileCrossDocumentConsistency(consolidated.segments, mergedFields);
    expect(recon.blGroups.map((g) => g.blNumber)).toEqual([
      'AEULPO2602',
      'AEULPO2603',
      'AEULPO2604',
    ]);
    // Weights differ across distinct B/Ls (20k vs 30k vs 15k) — must NOT trigger false cross-B/L mismatch!
    expect(recon.comparisons.some((c) => c.status === 'MISMATCH')).toBe(false);
  });

  it('activates Egypt Free Zone Law 72/2017 Form 1 rules for PTA/QTA free-zone imports and prevents commercial false hard blocks', async () => {
    const fzPacketText = [
      'Free Zone Entry Request — Law 72/2017 Form 1 (نموذج 1 مناطق حرة)',
      'Form Ref: FZ-FORM1-2026-901',
      'B/L No: AEULPO2609',
      'Vessel: M/V NILE CARRIER',
      'Invoice No: INV-PTA-770',
      'Invoice Date: 2026-11-20',
      'Exporter: Sinopec Yizheng Chemical',
      'Importer: Egyptian Free Zone Polyester Co',
      'Origin Country: China',
      'Destination Country: Egypt',
      'Port of Loading: Shanghai',
      'Port of Discharge: Sokhna Free Zone',
      'Goods Description: Purified Terephthalic Acid (PTA)',
      'Net Weight: 22,000 kg',
      'Gross Weight: 22,300 kg',
      'Total Value: USD 21,500',
      'Attached Entity Verification: Power of Attorney (توكيل جمركي), Commercial Registry (سجل تجاري), Tax Card (بطاقة ضريبية), National ID (بطاقة رقم قومي)',
    ].join('\n');

    const file = new File([fzPacketText], 'law72-form1-packet.txt', { type: 'text/plain' });
    const { record: parsed } = await parseUploadedFileOffline(file);
    const consolidated = consolidateUploadedFiles([parsed]);

    expect(consolidated.mergedFields.regime).toBe('FREE_ZONE_IMPORT');
    expect(consolidated.mergedFields.freeZoneFormRef).toBe('FZ-FORM1-2026-901');
    expect(consolidated.mergedFields.entityDocs?.poa).toBe(true);
    expect(consolidated.mergedFields.entityDocs?.commercial_registry).toBe(true);
    expect(consolidated.mergedFields.entityDocs?.tax_card).toBe(true);
    expect(consolidated.mergedFields.entityDocs?.national_id).toBe(true);

    const base = createBlankShipment();
    const fzShipment = {
      ...base,
      uploadedFiles: [parsed],
      documentSegments: consolidated.segments,
      fields: { ...base.fields, ...consolidated.mergedFields },
      fieldProvenance: consolidated.fieldProvenance,
    };

    const ev = evaluateShipmentCompliance(fzShipment, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.matchedLaws.some((r) => r.ruleId === 'EG-FZ-LAW72-2017')).toBe(true);
    expect(ev.isNumericScoreBlocked).toBe(false);
    // Missing HS code under Free Zone Form 1 becomes contextual advisory rather than commercial hard error
    expect(ev.issues.some((i) => i.code === 'FREE_ZONE_CONTEXTUAL_REVIEW')).toBe(true);
    expect(ev.issues.some((i) => i.code === 'MISSING_PURPOSE_OR_HS' && i.severity === 'error')).toBe(
      false
    );
    // EG-ACI-2026-01 must NOT match Free Zone Form 1 and Nafeza/ACI is routed to contextual HITL review instead of MISSING_DOCS
    expect(ev.matchedLaws.some((r) => r.ruleId === 'EG-ACI-2026-01')).toBe(false);
    expect(ev.issues.some((i) => i.code === 'FREE_ZONE_NAFEZA_CONTEXTUAL_REVIEW')).toBe(true);
    expect(
      ev.missingRequiredDocs.some((d) => d.category === 'customs_declaration')
    ).toBe(false);
  });

  it('treats Adobe Acrobat/producer metadata, PDF dates (D:2026...), and high non-printable ratios as CORRUPTED and excludes them from consolidateUploadedFiles', async () => {
    const metadataCorrupted = new File(
      [
        '/Producer (Adobe Acrobat Pro 2026)\n/Creator (Acrobat Distiller)\n/CreationDate (D:20260412101500+02\'00\')\nInvoice No: INV-POLLUTED-999\nTotal Amount: USD 999999',
      ],
      'acrobat-meta-corrupted.txt',
      { type: 'text/plain' }
    );
    const { record: metaRec } = await parseUploadedFileOffline(metadataCorrupted);
    expect(metaRec.ocrGateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');
    expect(metaRec.quarantinedAsCorrupted).toBe(true);
    expect(Object.keys(metaRec.detectedFields).length).toBe(0);

    const binaryJunk = '\u0001\u0002\u0003\u0004\u0005\u0006\u0007\u0008'.repeat(12) + 'INV-JUNK-1';
    const junkFile = new File([binaryJunk], 'binary-garbled.txt', { type: 'text/plain' });
    const { record: junkRec } = await parseUploadedFileOffline(junkFile);
    expect(junkRec.ocrGateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');
    expect(Object.keys(junkRec.detectedFields).length).toBe(0);

    // Valid B/L mixed with corrupted metadata file -> consolidateUploadedFiles excludes corrupted fields while compliance stays BLOCKED
    const cleanBlFile = new File(
      [
        [
          'BILL OF LADING',
          'B/L No: AEULPO2602',
          'Vessel: M/V PACIFIC TRADER',
          'Exporter: Qingdao Chem Co Ltd',
          'Importer: Suez Free Zone Polyester Co',
          'Origin Country: China',
          'Destination Country: Egypt',
          'Net Weight: 44,000 kg',
          'Gross Weight: 44,400 kg',
        ].join('\n'),
      ],
      'clean-bl.txt',
      { type: 'text/plain' }
    );
    const { record: cleanRec } = await parseUploadedFileOffline(cleanBlFile);
    const consolidated = consolidateUploadedFiles([metaRec, junkRec, cleanRec]);

    expect(consolidated.mergedFields.blNumber).toBe('AEULPO2602');
    expect(consolidated.mergedFields.invoiceNumber).not.toBe('INV-POLLUTED-999');
    expect(consolidated.mergedFields.invoiceTotal).toBeUndefined();

    const ship = createBlankShipment();
    const blockedPacket = {
      ...ship,
      uploadedFiles: [metaRec, cleanRec],
      documentSegments: consolidated.segments,
      fields: { ...ship.fields, ...consolidated.mergedFields },
    };
    const ev = evaluateShipmentCompliance(blockedPacket, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ev.isNumericScoreBlocked).toBe(true);
    expect(ev.ocrGateStatus).toBe('OCR_CORRUPTED_REPROCESS_REQUIRED');
    expect(ev.scorePercent).toBe(0);
    expect(ev.issues[0]?.detailEn).toContain('acrobat-meta-corrupted.txt');
    expect(ev.issues[0]?.detailEn).not.toContain('clean-bl.txt');
  });

  it('scopes EG-ACI-2026-01 strictly to imports INTO Egypt (not exports from Egypt) while masking PII without touching B/L, vessel, HS, or weights', () => {
    const exportFromEgypt = createBlankShipment();
    exportFromEgypt.fields.regime = 'COMMERCIAL_EXPORT';
    exportFromEgypt.fields.originCountry = 'Egypt';
    exportFromEgypt.fields.destinationCountry = 'UAE';
    const exportLaws = matchApplicableLaws(exportFromEgypt.fields, INITIAL_CUSTOMS_LAWS);
    expect(exportLaws.some((r) => r.ruleId === 'EG-ACI-2026-01')).toBe(false);
    expect(exportLaws.some((r) => r.ruleId === 'EG-EXPORT-2026-01')).toBe(true);

    const importToEgypt = createBlankShipment();
    importToEgypt.fields.regime = 'COMMERCIAL_IMPORT';
    importToEgypt.fields.originCountry = 'China';
    importToEgypt.fields.destinationCountry = 'Egypt';
    const importLaws = matchApplicableLaws(importToEgypt.fields, INITIAL_CUSTOMS_LAWS);
    expect(importLaws.some((r) => r.ruleId === 'EG-ACI-2026-01')).toBe(true);

    const rawText = [
      'B/L No: AEULPO2602',
      'Vessel: M/V PACIFIC TRADER',
      'HS Code: 2917.36',
      'Net Weight: 44,000 kg',
      'Gross Weight: 44,400 kg',
      'National ID: 29001011234567',
      'Tax Card: TRN-884-210-991',
      'Passport No: A19283746',
      'Personal Address: 14 Corniche El Nil Street, Cairo',
    ].join('\n');

    const redacted = redactPiiText(rawText);
    expect(redacted).toContain('AEULPO2602');
    expect(redacted).toContain('M/V PACIFIC TRADER');
    expect(redacted).toContain('2917.36');
    expect(redacted).toContain('44,000 kg');
    expect(redacted).toContain('44,400 kg');
    expect(redacted).not.toContain('29001011234567');
    expect(redacted).not.toContain('TRN-884-210-991');
    expect(redacted).not.toContain('A19283746');
    expect(redacted).not.toContain('14 Corniche El Nil Street, Cairo');

    const sampleFields = {
      ...createBlankShipment().fields,
      blNumber: 'AEULPO2602',
      vesselName: 'M/V PACIFIC TRADER',
      hsCode: '2917.36',
      netWeightKg: 44000,
      grossWeightKg: 44400,
      importerName: 'Ahmed Hassan — National ID: 29001011234567',
      exporterName: 'Supplier Tax ID: 551-229-880 Address: 22 Harbor Road, Qingdao',
    };
    const maskedFields = redactShipmentFieldsForDemo(sampleFields);
    expect(maskedFields.blNumber).toBe('AEULPO2602');
    expect(maskedFields.vesselName).toBe('M/V PACIFIC TRADER');
    expect(maskedFields.netWeightKg).toBe(44000);
    expect(maskedFields.grossWeightKg).toBe(44400);
    expect(maskedFields.importerName).not.toContain('29001011234567');
    expect(maskedFields.exporterName).not.toContain('551-229-880');
    expect(maskedFields.exporterName).not.toContain('22 Harbor Road');
  });

  it('points Tesseract OCR worker/core/tessdata strictly to local offline /ocr/ assets with zero external CDNs', () => {
    const opts = getOfflineTesseractWorkerOptions();
    expect(opts.workerPath).toBe('/ocr/worker.min.js');
    expect(opts.corePath).toBe('/ocr');
    expect(opts.langPath).toBe('/ocr/tessdata');
    expect(opts.workerBlobURL).toBe(false);
    expect(opts.gzip).toBe(true);
    expect(JSON.stringify(opts)).not.toMatch(/https?:\/\//i);
  });

  it('extracts bilingual Arabic/English handwritten-style customs documents including Arabic-Indic numerals, ton conversion, and noisy dates', () => {
    const arabicHandwrittenText = [
      'فاتورة تجارية رقم INV-AR-2026-44',
      'تاريخ الفاتورة: 15/O8/2026',
      'الشاحن: شركة النيل للتصدير الهندسي',
      'المستورد: مؤسسة الخليج للتوريدات الصناعية',
      'رقم البوليصة: AEU9948210',
      'اسم الباخرة: M/V RED SEA STAR',
      'بلد المنشأ: الصين',
      'بلد الوصول: السعودية',
      'ميناء الشحن: شنغهاي',
      'ميناء التفريغ: جدة',
      'البند الجمركي: 8544 49',
      'بيان البضاعة: كابلات نحاسية معزولة للجهد المتوسط',
      'الوزن القائم: ١٨.٥ طن',
      'الوزن الصافي: ١٧٢٠٠ كجم',
      'عدد الطرود: ٤٠',
      'رقم الحاوية: MSKU8812340',
      'إجمالي الفاتورة: ٤٨٥٠٠ دولار أمريكي',
    ].join('\n');

    expect(detectDocumentCategoryFromText(arabicHandwrittenText)).toBe('commercial_invoice');
    const extracted = extractFieldsFromText(arabicHandwrittenText);
    expect(extracted.invoiceNumber).toBe('INV-AR-2026-44');
    expect(extracted.invoiceDate).toBe('2026-08-15');
    expect(extracted.exporterName).toContain('النيل للتصدير');
    expect(extracted.importerName).toContain('الخليج للتوريدات');
    expect(extracted.blNumber).toBe('AEU9948210');
    expect(extracted.vesselName).toBe('M/V RED SEA STAR');
    expect(extracted.originCountry).toBe('China');
    expect(extracted.destinationCountry).toBe('KSA');
    expect(extracted.hsCode).toBe('8544.49');
    expect(extracted.grossWeightKg).toBe(18500);
    expect(extracted.netWeightKg).toBe(17200);
    expect(extracted.packagesCount).toBe(40);
    expect(extracted.containerNumber).toBe('MSKU8812340');
    expect(extracted.invoiceCurrency).toBe('USD');
    expect(extracted.invoiceTotal).toBe(48500);
    expect(extracted.goodsDescriptionAr).toContain('كابلات نحاسية');
  });

  it('strictly rejects erroneous dates, placeholder strings, phone numbers, and bare calendar years misread as weights or totals', () => {
    expect(normalizeDateToIso('31/02/2026')).toBeNull();
    expect(normalizeDateToIso('2026-13-01')).toBeNull();
    expect(normalizeDateToIso('1985-05-10')).toBeNull();

    const noisyBogusDoc = [
      'Commercial Invoice',
      'Invoice No: DATE',
      'Invoice Date: 31/02/2026',
      'B/L No: N/A',
      'Vessel: TBA',
      'Shipper: +20-100-555-0192',
      'Consignee: غير محدد',
      'Origin Port: Signature',
      'Destination Port: None',
      'Gross Weight: 2026',
      'Net Weight: 999999999',
      'Packages: 9000000',
      'Invoice Total: 2026',
      'ETD: 30/02/2026',
    ].join('\n');

    const extracted = extractFieldsFromText(noisyBogusDoc);
    expect(extracted.invoiceNumber).toBeUndefined();
    expect(extracted.invoiceDate).toBeUndefined();
    expect(extracted.blNumber).toBeUndefined();
    expect(extracted.vesselName).toBeUndefined();
    expect(extracted.exporterName).toBeUndefined();
    expect(extracted.importerName).toBeUndefined();
    expect(extracted.originPort).toBeUndefined();
    expect(extracted.destinationPort).toBeUndefined();
    expect(extracted.grossWeightKg).toBeUndefined();
    expect(extracted.netWeightKg).toBeUndefined();
    expect(extracted.packagesCount).toBeUndefined();
    expect(extracted.invoiceTotal).toBeUndefined();
    expect(extracted.etdDate).toBeUndefined();
  });

  it('reconstructs PDF.js two-column lines, flags garbled font text as needing OCR, and applies adaptive handwriting binarization', () => {
    const lineText = reconstructPdfTextLinesFromItems([
      { str: 'Shipper:', transform: [1, 0, 0, 1, 40, 700], width: 45, height: 10 },
      { str: 'Invoice No: INV-2026-55', transform: [1, 0, 0, 1, 320, 700], width: 110, height: 10 },
      { str: 'Delta Marine Co.', transform: [1, 0, 0, 1, 40, 685], width: 90, height: 10 },
    ]);
    expect(lineText).toContain('Shipper: Delta Marine Co.');
    expect(lineText).toContain('Invoice No: INV-2026-55');
    expect(lineText).not.toContain('Shipper:  Invoice No:');
    expect(isPdfExtractedTextUsable(lineText)).toBe(true);
    expect(isPdfExtractedTextUsable('\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD abc')).toBe(false);
    expect(isPdfExtractedTextUsable('   ')).toBe(false);

    // Uneven lighting grayscale 24x24 patch with dark handwriting stroke (value 70) on shaded side (mean ~135)
    const w = 24;
    const h = 24;
    const grays = new Uint8Array(w * h).fill(150);
    for (let x = 6; x < 18; x++) {
      grays[12 * w + x] = 65;
    }
    const bin = applyAdaptiveHandwritingBinarization(grays, w, h);
    expect(bin.length).toBe(w * h);
    expect(bin[12 * w + 10]).toBeLessThan(128); // Stroke preserved as dark ink
    expect(bin[2 * w + 2]).toBe(255); // Background kept clean white
  });

  it('prevents Arabic substring false matches (الهندسي must not match الهند/India) and accepts shaped Arabic invoices without false corruption quarantine', () => {
    const arOnly = [
      'فاتورة تجارية',
      'رقم الفاتورة: INV-HW-2026-99',
      'تاريخ الفاتورة: 20/09/2026',
      'الشاحن: شركة النيل للتصدير الهندسي',
      'المستورد: مؤسسة المصرفي للقطرات الصناعية',
      'الوزن القائم: 14500 كجم',
      'الوزن الصافي: 13800 كجم',
      'عدد الطرود: 30',
      'إجمالي الفاتورة: 55000 دولار',
    ].join('\n');

    const extracted = extractFieldsFromText(arOnly);
    expect(extracted.originCountry).not.toBe('India');
    expect(extracted.destinationCountry).not.toBe('Egypt');
    expect(extracted.destinationCountry).not.toBe('Qatar');
    expect(extracted.grossWeightKg).toBe(14500);
    expect(extracted.netWeightKg).toBe(13800);
    expect(extracted.invoiceTotal).toBe(55000);

    // Shaped Arabic Presentation Forms + bidi mark must NOT be flagged as binary corruption noise
    const shapedArabicSanitized = sanitizeShipmentExtraction({
      fileName: 'ar-shaped.png',
      pageNumber: 1,
      rawText: '\u200Fﻓﺎﺗﻮﺭﺓ ﺗﺠﺎﺭﻳﺔ — ﺷﺮﻛﺔ ﺍﻟﻨﻴﻞ ﻟﻠﺘﺼﺪﻳﺮ — ﺍﻟﻮﺯﻥ ﺍﻟﻘﺎﺋﻢ: 14500 ﻛﺠﻢ\u200E',
      extractedFieldCount: 4,
    });
    expect(shapedArabicSanitized.noiseRatio).toBeLessThan(0.1);
    expect(shapedArabicSanitized.quarantinedAsCorrupted).toBe(false);
    expect(shapedArabicSanitized.gateStatus).toBe('READY_FOR_MATCH');
  });
});

describe('TradeFlow Agent Pro — Dynamic Document-Driven Fields & Legal Integrity Summary', () => {
  const fixedDate = new Date('2026-12-10T10:00:00Z');
  const fixedIso = '2026-12-10';

  it('shows only relevant core starter fields for a blank shipment and expands dynamically by uploaded documents without duplicate primary keys', async () => {
    const blank = createBlankShipment();
    const blankEv = evaluateShipmentCompliance(blank, INITIAL_CUSTOMS_LAWS, fixedIso);
    const blankGroups = buildDynamicDocumentFieldGroups(blank, blankEv);
    expect(blankGroups.length).toBe(1);
    expect(blankGroups[0].groupKind).toBe('core_intake');
    expect(blankGroups[0].primaryFields.some((f) => f.key === 'freeZoneFormRef')).toBe(false);
    expect(blankGroups[0].primaryFields.some((f) => f.key === 'purposeCode')).toBe(false);

    // Commercial Invoice + Packing List PDF -> dynamic per-document groups + cross-ref fields + no duplicate primary field keys
    const packetText = [
      'COMMERCIAL INVOICE\nInvoice No: INV-2026-301\nInvoice Date: 2026-12-01\nExporter: Delta Cables Ltd\nImporter: Gulf Grid LLC\nOrigin Country: Egypt\nDestination Country: UAE\nHS Code: 8544.49\nIncoterms: CIF\nCurrency: USD\nGrand Total: USD 50,000\nGoods: Copper Power Cables',
      'PACKING LIST\nPacking List No: PKL-301\nInvoice No: INV-2026-301\nExporter: Delta Cables Ltd\nImporter: Gulf Grid LLC\nGross Weight: 12,000 kg\nNet Weight: 11,400 kg\nPackages: 20\nDeclared Value: USD 50,000',
    ].join('\f');
    const file = new File([packetText], 'inv-pkl.txt', { type: 'text/plain' });
    const { record } = await parseUploadedFileOffline(file);
    const consolidated = consolidateUploadedFiles([record]);
    const ship = {
      ...blank,
      uploadedFiles: [record],
      documentSegments: consolidated.segments,
      fields: { ...blank.fields, ...consolidated.mergedFields },
      documents: blank.documents.map((d) => ({
        ...d,
        present: consolidated.segments.some((s) => s.category === d.category),
      })),
    };
    const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS, fixedIso);
    const groups = buildDynamicDocumentFieldGroups(ship, ev);

    const invGroup = groups.find((g) => g.category === 'commercial_invoice');
    const pklGroup = groups.find((g) => g.category === 'packing_list');
    expect(invGroup?.groupKind).toBe('attached_doc');
    expect(pklGroup?.groupKind).toBe('attached_doc');
    // Shared fields appear as cross-references in Packing List instead of duplicating primary inputs
    expect(pklGroup?.crossRefFields.some((r) => r.key === 'exporterName' && r.status === 'MATCHED')).toBe(true);
    expect(pklGroup?.crossRefFields.some((r) => r.key === 'invoiceNumber' && r.status === 'MATCHED')).toBe(true);

    // Zero duplicate primary field keys across all rendered document groups
    const allPrimaryKeys = groups.flatMap((g) => g.primaryFields.map((f) => f.key));
    expect(new Set(allPrimaryKeys).size).toBe(allPrimaryKeys.length);
    // Commercial shipment must NOT show irrelevant Service Purpose Code or Free Zone Form 1
    expect(allPrimaryKeys).not.toContain('purposeCode');
    expect(allPrimaryKeys).not.toContain('freeZoneFormRef');
  });

  it('omits physical cargo weights on Service Export invoices and flags Free Zone Form 1 and conflict/hold risks accurately', () => {
    const svc = createBlankShipment();
    svc.fields.regime = 'SERVICE_EXPORT';
    svc.fields.isServiceInvoice = true;
    svc.fields.purposeCode = 'P0802';
    svc.fields.invoiceNumber = 'INV-SVC-01';
    svc.fields.originCountry = 'India';
    svc.fields.destinationCountry = 'Germany';
    svc.documents = svc.documents.map((d) => ({
      ...d,
      present: d.category === 'commercial_invoice',
    }));
    const svcEv = evaluateShipmentCompliance(svc, INITIAL_CUSTOMS_LAWS, fixedIso);
    const svcGroups = buildDynamicDocumentFieldGroups(svc, svcEv);
    const svcKeys = svcGroups.flatMap((g) => g.primaryFields.map((f) => f.key));
    expect(svcKeys).toContain('purposeCode');
    expect(svcKeys).not.toContain('grossWeightKg');
    expect(svcKeys).not.toContain('containerNumber');

    // Scenario 1 (UAE READY) -> LEGALLY_INTEGRATED with zero hold/penalty risk, zero phytosanitary cert, all docs COMPLETE
    const [uae, ksa, eu] = createDemoShipments(fixedDate);
    const uaeEv = evaluateShipmentCompliance(uae, INITIAL_CUSTOMS_LAWS, fixedIso);
    const uaeGroups = buildDynamicDocumentFieldGroups(uae, uaeEv);
    const uaeIntegrity = buildLegalIntegritySummary(uae, uaeEv, uaeGroups);
    expect(uaeEv.verdict).toBe('READY');
    expect(uaeEv.issues).toHaveLength(0);
    expect(uaeEv.missingRequiredDocs).toHaveLength(0);
    expect(uaeEv.matchedLaws.some((l) => l.ruleId === 'EG-EXPORT-2026-01')).toBe(true);
    expect(uaeEv.matchedLaws.some((l) => l.ruleId === 'EG-ACI-2026-01')).toBe(false);
    expect(uaeEv.matchedLaws.flatMap((l) => l.requiredDocs)).not.toContain('phytosanitary_cert');
    expect(uae.fields.blNumber).toBe('BL-EGALY-9921');
    expect(uae.fields.vesselName).toBe('M/V NILE HARMONY');
    expect(uae.fields.acidOrLc).toBe('EXP-UCR-8841 / MIRSAL2-8841');
    expect(uaeGroups.every((g) => g.status === 'COMPLETE')).toBe(true);
    expect(uaeIntegrity.integrityStatus).toBe('LEGALLY_INTEGRATED');
    expect(uaeIntegrity.hasPenaltyOrHoldRisk).toBe(false);
    expect(uaeIntegrity.missingDocCount).toBe(0);

    // Scenario 2 (KSA INCOMPLETE) -> approaching ETA + missing SABER & COO
    const ksaEv = evaluateShipmentCompliance(ksa, INITIAL_CUSTOMS_LAWS, fixedIso);
    expect(ksaEv.verdict).toBe('INCOMPLETE');
    expect(ksaEv.missingRequiredDocs.length).toBeGreaterThanOrEqual(2);

    // Scenario 3 (EU CONFLICT) -> CONFLICT_HOLD_RISK with hold/penalty warning
    const euEv = evaluateShipmentCompliance(eu, INITIAL_CUSTOMS_LAWS, fixedIso);
    const euGroups = buildDynamicDocumentFieldGroups(eu, euEv);
    const euIntegrity = buildLegalIntegritySummary(eu, euEv, euGroups);
    expect(euIntegrity.integrityStatus).toBe('CONFLICT_HOLD_RISK');
    expect(euIntegrity.hasPenaltyOrHoldRisk).toBe(true);
    expect(euIntegrity.topRisks.length).toBeGreaterThan(0);

    // Free Zone shipment surfaces freeZoneFormRef dynamically
    const fz = createBlankShipment();
    fz.fields.regime = 'FREE_ZONE_IMPORT';
    fz.fields.originCountry = 'China';
    fz.fields.destinationCountry = 'Egypt';
    const fzEv = evaluateShipmentCompliance(fz, INITIAL_CUSTOMS_LAWS, fixedIso);
    const fzGroups = buildDynamicDocumentFieldGroups(fz, fzEv);
    const fzKeys = fzGroups.flatMap((g) => g.primaryFields.map((f) => f.key));
    expect(fzKeys).toContain('freeZoneFormRef');
    expect(fzKeys).not.toContain('acidOrLc');
  });
});

describe('TradeFlow Agent Pro — Bilingual AR↔EN Matching, Layout-Aware OCR & Pre-Insertion Review', () => {
  it('recognizes equivalent Arabic and English countries, ports, incoterms, currencies, companies, and vessels without false mismatches', () => {
    expect(areBilingualValuesEquivalent('مصر', 'Egypt', 'country').matched).toBe(true);
    expect(areBilingualValuesEquivalent('المملكة العربية السعودية', 'KSA', 'country').matched).toBe(true);
    expect(areBilingualValuesEquivalent('الإمارات', 'UAE', 'country').matched).toBe(true);
    expect(areBilingualValuesEquivalent('ألمانيا', 'Germany', 'country').matched).toBe(true);
    expect(areBilingualValuesEquivalent('مصر', 'China', 'country').matched).toBe(false);

    expect(areBilingualValuesEquivalent('ميناء الإسكندرية', 'Alexandria Port (EGALY)', 'port').matched).toBe(true);
    expect(areBilingualValuesEquivalent('جبل علي', 'Jebel Ali Port (AEJEA)', 'port').matched).toBe(true);
    expect(areBilingualValuesEquivalent('ميناء جدة الإسلامي', 'Jeddah Islamic Port (SAJED)', 'port').matched).toBe(true);
    expect(areBilingualValuesEquivalent('ميناء الإسكندرية', 'Jeddah Port', 'port').matched).toBe(false);

    expect(areBilingualValuesEquivalent('سيف', 'CIF', 'incoterms').matched).toBe(true);
    expect(areBilingualValuesEquivalent('فوب', 'FOB', 'incoterms').matched).toBe(true);
    expect(areBilingualValuesEquivalent('دولار أمريكي', 'USD', 'currency').matched).toBe(true);
    expect(areBilingualValuesEquivalent('يورو', 'EUR', 'currency').matched).toBe(true);

    expect(
      areBilingualValuesEquivalent('شركة النيل للكابلات', 'Nile Cables LLC', 'company').matched
    ).toBe(true);
    expect(
      areBilingualValuesEquivalent('شركة الفطيم للتوريدات الصناعية', 'Al Futtaim Industrial Supply LLC', 'company').matched
    ).toBe(true);
    expect(
      areBilingualValuesEquivalent('إم في باسيفيك تريدر', 'M/V Pacific Trader', 'vessel').matched
    ).toBe(true);
    // Genuine different entities must still fail
    expect(
      areBilingualValuesEquivalent('شركة النيل للكابلات', 'RheinMetallurgic GmbH', 'company').matched
    ).toBe(false);
  });

  it('reconciles an Arabic invoice against an English Bill of Lading with zero false bilingual errors while still catching real conflicts', () => {
    const arInvoice = {
      id: 'seg-ar-inv',
      pageOrSectionLabel: 'Arabic Invoice',
      pageNumber: 1,
      category: 'commercial_invoice' as const,
      titleEn: 'Commercial Invoice',
      titleAr: 'الفاتورة التجارية',
      confidence: 'high' as const,
      textSnippet: 'فاتورة تجارية',
      extractedFields: {
        invoiceNumber: 'INV-2026-777',
        exporterName: 'شركة النيل للكابلات',
        importerName: 'شركة الفطيم للتوريدات الصناعية',
        originCountry: 'مصر',
        destinationCountry: 'الإمارات',
        originPort: 'ميناء الإسكندرية',
        destinationPort: 'جبل علي',
        incoterms: 'سيف',
        invoiceCurrency: 'دولار أمريكي',
        invoiceTotal: 50000,
        hsCode: '8544.49',
      },
    };
    const enBl = {
      id: 'seg-en-bl',
      pageOrSectionLabel: 'English B/L',
      pageNumber: 2,
      category: 'bill_of_lading' as const,
      titleEn: 'Bill of Lading',
      titleAr: 'بوليصة الشحن',
      confidence: 'high' as const,
      textSnippet: 'Bill of Lading',
      vesselName: 'M/V Pacific Trader',
      extractedFields: {
        invoiceNumber: 'INV-2026-777',
        exporterName: 'Nile Cables LLC',
        importerName: 'Al Futtaim Industrial Supply LLC',
        originCountry: 'Egypt',
        destinationCountry: 'UAE',
        originPort: 'Alexandria Port (EGALY)',
        destinationPort: 'Jebel Ali Port (AEJEA)',
        incoterms: 'CIF',
        invoiceCurrency: 'USD',
        invoiceTotal: 50000,
        hsCode: '8544.49',
        vesselName: 'M/V Pacific Trader',
      },
    };

    const result = reconcileCrossDocumentConsistency([arInvoice, enBl], {
      ...createBlankShipment().fields,
      invoiceCurrency: 'USD',
    });
    const mismatches = result.comparisons.filter((c) => c.status === 'MISMATCH');
    expect(mismatches).toEqual([]);
    expect(result.issues).toEqual([]);
    expect(result.comparisons.find((c) => c.field === 'originCountry')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'destinationCountry')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'originPort')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'destinationPort')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'exporterName')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'importerName')?.status).toBe('MATCHED');
    expect(result.comparisons.find((c) => c.field === 'incoterms')?.status).toBe('MATCHED');

    // Real mismatch must still be caught!
    const badOrigin = {
      ...enBl,
      extractedFields: { ...enBl.extractedFields, originCountry: 'China' },
    };
    const badResult = reconcileCrossDocumentConsistency([arInvoice, badOrigin], {
      ...createBlankShipment().fields,
      invoiceCurrency: 'USD',
    });
    expect(badResult.comparisons.find((c) => c.field === 'originCountry')?.status).toBe('MISMATCH');
  });

  it('pairs boxed two-column header labels with values directly BELOW them instead of merging parallel columns', () => {
    // Row 1 (headers): "Shipper:" left | "Invoice No:" right
    // Row 2 (values):  "Nile Cables Ltd" left | "INV-2026-991" right
    const layoutText = reconstructLayoutAwareTextFromBoxes([
      { text: 'Shipper:', x0: 40, y0: 40, x1: 110, y1: 58, conf: 95 },
      { text: 'Invoice', x0: 400, y0: 40, x1: 455, y1: 58, conf: 95 },
      { text: 'No:', x0: 460, y0: 40, x1: 490, y1: 58, conf: 95 },
      { text: 'Nile', x0: 40, y0: 66, x1: 75, y1: 84, conf: 94 },
      { text: 'Cables', x0: 80, y0: 66, x1: 130, y1: 84, conf: 94 },
      { text: 'Ltd', x0: 135, y0: 66, x1: 162, y1: 84, conf: 94 },
      { text: 'INV-2026-991', x0: 400, y0: 66, x1: 520, y1: 84, conf: 96 },
    ]);

    expect(layoutText).toContain('Shipper: Nile Cables Ltd');
    expect(layoutText).toContain('Invoice No: INV-2026-991');

    const fields = extractFieldsFromText(layoutText);
    expect(fields.exporterName).toBe('Nile Cables Ltd');
    expect(fields.invoiceNumber).toBe('INV-2026-991');

    // Verify Tesseract TSV parser handles header-above-value + drops ultra-low-conf speckle
    const tsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t40\t30\t70\t16\t95\tConsignee:',
      '5\t1\t1\t1\t1\t2\t380\t30\t45\t16\t95\tPOL:',
      '5\t1\t1\t1\t1\t3\t600\t30\t6\t6\t5\t|',
      '5\t1\t1\t1\t2\t1\t40\t56\t40\t16\t92\tGulf',
      '5\t1\t1\t1\t2\t2\t86\t56\t38\t16\t92\tGrid',
      '5\t1\t1\t1\t2\t3\t130\t56\t32\t16\t92\tLLC',
      '5\t1\t1\t1\t2\t4\t380\t56\t88\t16\t93\tAlexandria',
    ].join('\n');
    const parsedTsv = reconstructTextFromTesseractTsv(tsv, '');
    expect(parsedTsv).toContain('Consignee: Gulf Grid LLC');
    expect(parsedTsv).toContain('POL: Alexandria');
  });

  it('rejects label echoes, cross-column type leaks, and invalid HS years in smart pre-insertion review', () => {
    const reviewed = reviewAndSanitizeExtractedFields({
      exporterName: 'Consignee',
      importerName: 'INV-2026-550',
      vesselName: '2026-12-01',
      originPort: 'Alexandria Port  |  Date: 2026-12-01',
      destinationPort: 'تاريخ الفاتورة',
      hsCode: '2026',
      invoiceNumber: 'INV-2026-550',
      incoterms: 'سيف',
      invoiceCurrency: 'دولار أمريكي',
      goodsDescriptionEn: 'USD',
    });

    expect(reviewed.cleaned.exporterName).toBeUndefined();
    expect(reviewed.cleaned.importerName).toBeUndefined();
    expect(reviewed.cleaned.vesselName).toBeUndefined();
    expect(reviewed.cleaned.destinationPort).toBeUndefined();
    expect(reviewed.cleaned.hsCode).toBeUndefined();
    expect(reviewed.cleaned.goodsDescriptionEn).toBeUndefined();
    expect(reviewed.cleaned.originPort).toBe('Alexandria Port');
    expect(reviewed.cleaned.invoiceNumber).toBe('INV-2026-550');
    expect(reviewed.cleaned.incoterms).toBe('CIF');
    expect(reviewed.cleaned.invoiceCurrency).toBe('USD');
    expect(reviewed.rejected.length).toBeGreaterThanOrEqual(6);
  });

  it('extracts logical entities (banks, companies, countries, ports, incoterms, currencies, references) regardless of document order without false Arabic substring hits', () => {
    expect(canonicalizeBankBilingual('البنك الأهلي المصري')).toBe('national bank of egypt');
    expect(canonicalizeBankBilingual('NBE')).toBe('national bank of egypt');
    expect(canonicalizeBankBilingual('البنك التجاري الدولي')).toBe('commercial international bank');
    expect(canonicalizeBankBilingual('CIB')).toBe('commercial international bank');
    expect(canonicalizeBankBilingual('بنك مصر')).toBe('banque misr');
    expect(canonicalizeBankBilingual('Banque Misr')).toBe('banque misr');

    const arMixedDoc = `
      شهادة منشأ وفحص هندسي
      الشحن عبر ميناء الإسكندرية إلى جبل علي
      الجهة الهندسية للمشروعات
      شركة النيل للكابلات ش.م.م
      البنك الأهلي المصري
      العملة: دولار أمريكي - شروط التسليم: سيف
      البلد: مصر إلى الإمارات
      المرجع: INV-2026-884
    `;
    const entities = extractLogicalEntitiesFromText(arMixedDoc);
    expect(entities.banks).toContain('البنك الأهلي المصري');
    expect(entities.companies.some((c) => c.includes('النيل للكابلات'))).toBe(true);
    expect(entities.countries.map((c) => c.canonical)).toContain('egypt');
    expect(entities.countries.map((c) => c.canonical)).toContain('uae');
    // "الهندسي" / "الهندسية" must NOT false-match India ("الهند")
    expect(entities.countries.map((c) => c.canonical)).not.toContain('india');
    expect(entities.ports.map((p) => p.canonical)).toContain('alexandria');
    expect(entities.ports.map((p) => p.canonical)).toContain('jebel ali');
    expect(entities.incoterms).toContain('CIF');
    expect(entities.currencies).toContain('USD');
    expect(entities.references).toContain('INV-2026-884');
  });

  it('finds equivalent bilingual facts anywhere in a rearranged document body and returns false when genuinely absent', () => {
    const rearrangedEnBody = `
      Letter of Credit Advice
      Terms: CIF Jebel Ali Port
      Beneficiary Reference: INV-2026-88
      Goods shipped from Egypt to United Arab Emirates.
      Issuing Bank: Banque Misr - Cairo Main Branch
      Seller Party: Nile Cables LLC
    `;
    expect(
      findEquivalentValueInDocumentText('مصر', rearrangedEnBody, [], 'country').found
    ).toBe(true);
    expect(
      findEquivalentValueInDocumentText('الإمارات', rearrangedEnBody, [], 'country').found
    ).toBe(true);
    expect(
      findEquivalentValueInDocumentText('ميناء جبل علي', rearrangedEnBody, [], 'port').found
    ).toBe(true);
    expect(
      findEquivalentValueInDocumentText('بنك مصر', rearrangedEnBody, [], 'bank').found
    ).toBe(true);
    expect(
      findEquivalentValueInDocumentText('شركة النيل للكابلات', rearrangedEnBody, [], 'company').found
    ).toBe(true);
    expect(
      findEquivalentValueInDocumentText('INV-2026-88', rearrangedEnBody, [], 'code').found
    ).toBe(true);
    // Absent facts must return false
    expect(
      findEquivalentValueInDocumentText('الصين', rearrangedEnBody, [], 'country').found
    ).toBe(false);
    expect(
      findEquivalentValueInDocumentText('CIB', rearrangedEnBody, [], 'bank').found
    ).toBe(false);
    expect(
      findEquivalentValueInDocumentText('INV-9999-00', rearrangedEnBody, [], 'code').found
    ).toBe(false);
  });

  it('avoids false mismatches on swapped/rearranged slots and AR/EN bank names while keeping real country, weight, and value conflicts', () => {
    const fillerPadding = 'GENERAL TERMS AND SHIPPING NOTES. '.repeat(48); // > 1500 chars
    const segInvoice = {
      id: 'seg-pos-inv',
      pageOrSectionLabel: 'Commercial Invoice',
      pageNumber: 1,
      category: 'commercial_invoice' as const,
      titleEn: 'Commercial Invoice',
      titleAr: 'الفاتورة التجارية',
      confidence: 'high' as const,
      textSnippet: [
        'COMMERCIAL INVOICE INV-2026-501',
        'Seller: Nile Cables LLC',
        'Buyer: Gulf Horizon Trading LLC',
        'Origin: Egypt | Destination: UAE',
        fillerPadding,
        'Payment through: البنك الأهلي المصري',
      ].join('\n'),
      extractedFields: {
        invoiceNumber: 'INV-2026-501',
        exporterName: 'Nile Cables LLC',
        importerName: 'Gulf Horizon Trading LLC',
        originCountry: 'Egypt',
        destinationCountry: 'UAE',
        invoiceCurrency: 'USD',
        invoiceTotal: 75000,
        grossWeightKg: 14000,
        netWeightKg: 13200,
      },
    };
    // Simulate a rearranged/swapped Arabic customs form where bank appears after char 1200
    const segRearranged = {
      id: 'seg-pos-lc',
      pageOrSectionLabel: 'Customs Form & L/C',
      pageNumber: 2,
      category: 'customs_declaration' as const,
      titleEn: 'Customs Declaration',
      titleAr: 'إقرار جمركي',
      confidence: 'high' as const,
      textSnippet: [
        'اعتماد مستندي وإقرار جمركي - INV-2026-501',
        'شركة النيل للكابلات - Gulf Horizon Trading LLC',
        'الشحن من مصر إلى الإمارات',
        fillerPadding,
        'Advising Bank: National Bank of Egypt',
      ].join('\n'),
      extractedFields: {
        invoiceNumber: 'INV-2026-501',
        // Deliberately swapped party slots simulating misaligned OCR layout on another document
        exporterName: 'Gulf Horizon Trading LLC',
        importerName: 'Nile Cables LLC',
        originCountry: 'مصر',
        destinationCountry: 'الإمارات',
        invoiceCurrency: 'USD',
        invoiceTotal: 75000,
        grossWeightKg: 14000,
        netWeightKg: 13200,
      },
    };

    const okResult = reconcileCrossDocumentConsistency([segInvoice, segRearranged], {
      ...createBlankShipment().fields,
      invoiceCurrency: 'USD',
    });
    expect(okResult.comparisons.filter((c) => c.status === 'MISMATCH')).toEqual([]);
    expect(okResult.issues).toEqual([]);
    const bankComp = okResult.comparisons.find((c) => c.id === 'cross-bank');
    expect(bankComp?.status).toBe('MATCHED');

    // Genuine contradiction: Doc B states China with NO mention of Egypt anywhere
    const segBadCountry = {
      ...segRearranged,
      textSnippet: 'Bill of Lading INV-2026-501\nShipped from China to UAE.\nAdvising Bank: National Bank of Egypt',
      extractedFields: {
        ...segRearranged.extractedFields,
        originCountry: 'China',
        destinationCountry: 'UAE',
      },
    };
    const badCountryRes = reconcileCrossDocumentConsistency([segInvoice, segBadCountry], {
      ...createBlankShipment().fields,
      invoiceCurrency: 'USD',
    });
    expect(badCountryRes.comparisons.find((c) => c.id === 'cross-origin')?.status).toBe('MISMATCH');

    // Genuine numeric conflicts (value & gross weight) MUST still fail strictly
    const segBadNumbers = {
      ...segRearranged,
      textSnippet: `${segRearranged.textSnippet}\nTotal: USD 75,000\nGross Weight: 14,000 kg`,
      extractedFields: {
        ...segRearranged.extractedFields,
        invoiceTotal: 69000,
        grossWeightKg: 15800,
      },
    };
    const badNumRes = reconcileCrossDocumentConsistency([segInvoice, segBadNumbers], {
      ...createBlankShipment().fields,
      invoiceCurrency: 'USD',
    });
    expect(badNumRes.comparisons.find((c) => c.id === 'cross-valuation')?.status).toBe('MISMATCH');
    expect(badNumRes.comparisons.find((c) => c.id === 'cross-gross-weight')?.status).toBe('MISMATCH');
  });

  it('preserves textSnippet content beyond 1200 chars so lower-half bank names are retained during classification', () => {
    const padding = 'LINE ITEM DESCRIPTION: COPPER CONTROL CABLE 4X16MM. '.repeat(35); // ~1750 chars
    const longDoc = [
      'COMMERCIAL INVOICE',
      'Invoice No: INV-2026-LONG-01',
      'Exporter: Nile Cables LLC',
      'Origin Country: Egypt',
      'Destination Country: UAE',
      padding,
      'Beneficiary Bank: Banque Misr',
    ].join('\n');
    const segs = splitAndClassifyDocumentSections(longDoc, 'long-invoice.pdf');
    expect(segs.length).toBe(1);
    expect((segs[0].textSnippet || '').length).toBeGreaterThan(1200);
    expect(segs[0].textSnippet).toContain('Banque Misr');
  });

  it('eliminates all AEULPO2601.pdf screenshot false mismatches (B/L reverse T&C, ADIB bank UAE leak, POA p2 misclassified as invoice, National ID, Tax Card, ET. كوريا الجنوبيه)', () => {
    const page1GafiForm1 = `
      هيئة العامة للاستثمار و المناطق الحرة
      نموذج رقم 1 ( م. ح ) F-FZS/I-02-01
      إقرار واردات للمنطقة الحرة
      اسم المشروع: اي في ال دنسري بولي استر
      ميناء الشحن: ULSAN
      بلد المنشأ: ET. كوريا الجنوبيه
      ميناء الوصول: ميناء بور سعيد
      اسم شركة الطيران/السفينة: MV.ANATOLIAN
      رقم الفاتورة و تاريخها: RFPT2607P1 | 16/07/2026
      رقم بوليصة الشحن: AEULPO2601
      PURIFIED TEREPHTHALIC ACID ( PTA )
      16667 باج
      قائم: 20050401.00
      صافي: 20000400.00
      دولار أمريكي 15000000.00
    `;
    const page2BlFront = `
      CODE NAME: "CONGENBILL". EDITION 1994
      Shipper
      GLOWIDE CO., LTD. 85
      85, CHEONGGYECHON-RO JONGNO-GU
      SEOUL 03190 KOREA
      BILL OF LADING B/L No. AEULPO2601
      Consignee
      TO THE ORDER OF ABU DHABI ISLAMIC BANK - EGYPT
      Notify address
      I.V.L DHUNSERI POLYESTER COMPANY, S.A.E,
      PRIVATE FREE ZONE SUEZ, EGYPT
      IMPORTER TAX ID: 281595348
      Vessel
      MV. ANATOLIAN EAGLE ULSAN SEA
      Port of loading: ULSAN SEAPORT IN SOUTH KOREA
      Port of discharge: PORT SAID IN EGYPT
      16,667 BAGS
      PURIFIED TEREPHTHALIC ACID (PTA)
      NET-WEIGHT: 20,000,400KGS
      GROSS WEIGHT: 20,050,401KGS
      THIS L/C NUMBER: ILC82-260591
      ACID NO.: 2815953481019610026
      ON BOARD DATE: AUG. 19, 2026
    `;
    const page3BlBack = `
      BILL OF LADING
      TO BE USED WITH CHARTER-PARTIES
      CODE NAME: "CONGENBILL" EDITION 1994
      (2) General Paramount Clause.
      (a) The Hague Rules ... in the country of destination ... shall apply.
      (c) prior to loading into and after discharge from the Vessel or while the cargo is in the charge of another Carrier
      (3) General average. ... York-Antwerp Rules 1994 ... renounce the Belgian Commercial Code, Part II, Art. 148.
      (4) New Jason Clause.
      (5) Both-to-Blame Collision Clause.
      For particulars of cargo, freight, Destination, etc., see overleaf.
    `;
    const page4NationalId = `
      جمهورية مصر العربية
      بطاقة تحقيق الشخصية
      السويس
      ٢٨٨١١٠٢٠٤٠٠١٧٣
      البطاقة سارية حتى ٢٠٢٧/٠٢/١٦
    `;
    const page5TaxCard = `
      جمهورية مصر العربية
      وزارة المالية
      مصلحة الضرائب المصرية
      شركة اي في ال دنسري بولي استر
      كود النشاط 8411
      البطاقة الضريبية
      يحظر استخدام هذه البطاقة إلا بمعرفة الممول
    `;
    const page6Poa1 = `
      وزارة العدل
      مصلحة الشهر العقاري والتوثيق
      توكيل رسمي عام
      رقم 3493 حرف ب السنة 2023
      لشركة اي في ال دنسري للبولي استر سجل تجاري رقم 3799
    `;
    const page7Poa2 = `
      و ذلك في التعامل مع مصلحة الجمارك و جميع الخطوط الملاحية
      بتخليص و صرف وسائل الشركة و كذلك التوقيع و استلام الشحنات الخاصة بنا لتوصيلها الى المنطقة الحرة
      سددت رسوم هذه الوثيقة بموجب ايصال رقم 599442 بتاريخ 24/07/2023
      هذا المحرر يحتوي على (2) صفحة
    `;

    const segs = splitAndClassifyDocumentSections(
      '',
      'AEULPO2601.pdf',
      [page1GafiForm1, page2BlFront, page3BlBack, page4NationalId, page5TaxCard, page6Poa1, page7Poa2]
    );
    expect(segs.length).toBe(7);

    // Page 1 = GAFI Form 1 (customs_declaration), clean origin South Korea & destination Egypt
    expect(segs[0].category).toBe('customs_declaration');
    expect(segs[0].isNonTransactional).toBe(false);
    expect(segs[0].extractedFields.originCountry).toBe('South Korea');
    expect(segs[0].extractedFields.destinationCountry).toBe('Egypt');
    expect(segs[0].extractedFields.blNumber).toBe('AEULPO2601');

    // Page 2 = B/L Front, clean shipper, clean vessel, South Korea origin, Egypt destination (NO UAE leak from ADIB bank!)
    expect(segs[1].category).toBe('bill_of_lading');
    expect(segs[1].isNonTransactional).toBe(false);
    expect(segs[1].extractedFields.exporterName).toBe('GLOWIDE CO., LTD');
    expect(segs[1].extractedFields.vesselName).toBe('MV. ANATOLIAN EAGLE');
    expect(segs[1].extractedFields.originCountry).toBe('South Korea');
    expect(segs[1].extractedFields.destinationCountry).toBe('Egypt');

    // Pages 3–7 MUST be flagged non-transactional and excluded from shipment field pollution & cross-doc comparison
    expect(segs[2].isNonTransactional).toBe(true);
    expect(segs[2].nonTransactionalReason).toBe('bl_terms_reverse');
    expect(segs[2].extractedFields.vesselName).toBeUndefined();
    expect(segs[2].extractedFields.originCountry).toBeUndefined();
    expect(segs[2].extractedFields.destinationCountry).toBeUndefined();

    expect(segs[3].isNonTransactional).toBe(true);
    expect(segs[3].nonTransactionalReason).toBe('national_id');
    expect(segs[3].extractedFields.entityDocs?.national_id).toBe(true);

    expect(segs[4].isNonTransactional).toBe(true);
    expect(segs[4].nonTransactionalReason).toBe('tax_card');
    expect(segs[4].extractedFields.entityDocs?.tax_card).toBe(true);

    expect(segs[5].isNonTransactional).toBe(true);
    expect(segs[5].nonTransactionalReason).toBe('power_of_attorney');
    expect(segs[5].extractedFields.entityDocs?.poa).toBe(true);

    expect(segs[6].isNonTransactional).toBe(true);
    expect(segs[6].nonTransactionalReason).toBe('power_of_attorney');
    expect(segs[6].extractedFields.exporterName).toBeUndefined();

    // Cross-document consistency MUST report ZERO false mismatches!
    const merged = mergeSegmentedPacketFields(segs);
    expect(merged.entityDocs?.poa).toBe(true);
    expect(merged.entityDocs?.tax_card).toBe(true);
    expect(merged.entityDocs?.national_id).toBe(true);
    expect(merged.originCountry).toBe('South Korea');
    expect(merged.destinationCountry).toBe('Egypt');

    const recon = reconcileCrossDocumentConsistency(segs, {
      ...createBlankShipment().fields,
      ...merged,
    });
    expect(recon.comparisons.filter((c) => c.status === 'MISMATCH')).toEqual([]);
    expect(recon.issues).toEqual([]);
    expect(recon.comparisons.find((c) => c.id === 'cross-origin')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-destination')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-vessel')?.status).toBe('MATCHED');

    // Smart reviewer also blocks standalone legal prose / invalid country / boilerplate vessel values
    const sanitized = reviewAndSanitizeExtractedFields({
      exporterName: 'بتخليص و صرف وسائل الشركة و كذلك التوقيع و استلام الشحنات الخاصة',
      vesselName: 'or while the cargo is in the charge of another Carrier',
      destinationCountry: 'shall apply',
      originCountry: 'ET. كوريا الجنوبيه',
    });
    expect(sanitized.cleaned.exporterName).toBeUndefined();
    expect(sanitized.cleaned.vesselName).toBeUndefined();
    expect(sanitized.cleaned.destinationCountry).toBeUndefined();
    expect(sanitized.cleaned.originCountry).toBe('South Korea');
  });

  it('extracts AEULPO2603.pdf (7-page CONGENBILL + GAFI Form 1 + Tax Card + ID + POA) cleanly with zero false mismatches and zero Source pollution', () => {
    const page1BlFront = `
      CODE NAME: "CONGENBILL". EDITION 1994
      Shipper                              BILL OF LADING   B/L No. AEULPO2603
      HYOSUNG TNC CORPORATION
      235, BANPO-DAERO SEOCHO-GU
      SEOUL KOREA , 06578
      REPUBLIC OF KOREA
      02 -707 -7745

      Consignee
      TO THE ORDER OF: EMIRATES NBD - S.A.E.

      Notify address
      I.V.L DHUNSERI POLYESTER COMPANY S.A.E.
      PRIVATE FREE ZONE SUEZ,
      ELDORADO INTEGRATED DEVELOPMENTS, SECTOR 2
      NORTH WEST GULF OF SUEZ,
      AIN SOKHNA, SUEZ, GOVERNORATE EGYPT.

      Vessel                Port of loading
      MV. ANATOLIAN EAGLE   ULSAN PORT IN SOUTH KOREA   SECOND ORIGINAL
      Port of discharge
      PORT SAID PORT IN EGYPT

      Shipper's description of goods                                Weight
      MANUFACTURER'S     2,728 BAGS                                 NET-WEIGHT   3,000.800 MT
      STANDARD                                                      GROSS WEIGHT 3,008.984 MT
      EXPORT MARKING     3000.8 MT OF PURIFIED TEREPHTHALIC ACID (PTA)

      *L/C REF. AND DATE.: ENEGLC26000230 AND JUL.21,2026
      *ACID NO.: 2815953481020010042
      *CLEAN ON BOARD
      ON BOARD DATE: AUG. 10, 2026

      IN WITNESS whereof the Master or Agent of the said Vessel has signed the number of Bills of Lading indicated below all of this tenor and date any one of which being accomplished the others shall be void.
      AS AGENT SUNWOO MARINE CO. LTD., FOR AND ON BEHALF OF THE MASTER OF MV. ANATOLIAN EAGLE CAPT. ARIF ATLAS
    `;
    const page2BlBack = `
      BILL OF LADING
      TO BE USED WITH CHARTER-PARTIES
      CODE NAME: "CONGENBILL" EDITION 1994
      (2) General Paramount Clause.
      (a) The Hague Rules ...
      (c) prior to loading into and after discharge from the Vessel or while the cargo is in the charge of another Carrier
      (3) General average. ... York-Antwerp Rules 1994 ... renounce the Belgian Commercial Code, Part II, Art. 148.
      (4) New Jason Clause.
      (5) Both-to-Blame Collision Clause.
      For particulars of cargo, freight, Destination, etc., see overleaf.
    `;
    const page3NationalId = `
      جمهورية مصر العربية
      بطاقة تحقيق الشخصية
      ٢٨٨١١٠٢٠٤٠٠١٧٣
      البطاقة سارية حتى ٢٠٢٧/٠٢/١٦
    `;
    const page4GafiForm1 = `
      الهيئة العامة للاستثمار و المناطق الحرة
      نموذج رقم 1 ( م.ح )   F-FZS/I-02-01
      رقم مسلسل عام: 9576
      التاريخ: 2026/08/09
      إقرار واردات للمنطقة الحرة
      اسم المشروع: اي في ال دنسري بولي استر
      ميناء الشحن: ULSAN
      بلد المنشأ: كوريا الجنوبيه
      ميناء الوصول: ميناء بور سعيد
      اسم شركة الطيران/السفينة: MV ANATOLIAN EAGLE
      رقم الفاتورة و تاريخها: { 6171-202607-1281-001 | 23/07/2026 }
      رقم بوليصة الشحن: AEULPO2603
      بالتطبيق لأحكام القانون رقم 72 لسنة 2017
      عدد الطرود و انواعها    اسم الصنف                               صافي        قائم        القيمة بالعملة الأجنبية    العملة
      2728 باج                PURIFIED TEREPHTHALIC ACID (PTA)        3000800.00  3008984.00  2250600.00                دولار امريكي
      3000800.00  3008984.00  إجمالي الأوزان
      روجعت بوليصة التأمين وتم ربط وتحصيل مقابل ضمان الهيئة ( 0.1% ) وقدره ( 1500.00 دولار امريكي )
      صادرة من شركة: إيليتز مصر للتأمين بمبلغ: 200000000
    `;
    const page5TaxCardBackAndFront = `
      جمهورية مصر العربية
      وزارة المالية
      كود النشاط 8411
      281-595-348
      This card should be used by the tax payer or his legal agent.
      If found, please hand it to the nearest tax office.
      In case of losing or stealing please call 16395 / (02) 27929911
    `;
    const page6Poa1 = `
      وزارة العدل
      مصلحة الشهر العقاري والتوثيق
      توكيل رسمي عام
      رقم 3493 حرف ب السنة 2023
      سجل تجاري رقم 3799
    `;
    const page7Poa2 = `
      بتخليص و صرف وسائل الشركة و كذلك التوقيع و استلام الشحنات الخاصة بنا لتوصيلها الى المنطقة الحرة
      سددت رسوم هذه الوثيقة بموجب ايصال رقم 599442
      هذا المحرر يحتوي على (2) صفحة
    `;

    const segs = splitAndClassifyDocumentSections(
      '',
      'AEULPO2603.pdf',
      [page1BlFront, page2BlBack, page3NationalId, page4GafiForm1, page5TaxCardBackAndFront, page6Poa1, page7Poa2]
    );
    expect(segs.length).toBe(7);

    // Page 1 = B/L Front
    expect(segs[0].category).toBe('bill_of_lading');
    expect(segs[0].isNonTransactional).toBe(false);
    expect(segs[0].extractedFields.blNumber).toBe('AEULPO2603');
    expect(segs[0].extractedFields.exporterName).toBe('HYOSUNG TNC CORPORATION');
    expect(segs[0].extractedFields.vesselName).toBe('MV. ANATOLIAN EAGLE');
    expect(segs[0].extractedFields.originPort).toContain('ULSAN');
    expect(segs[0].extractedFields.destinationPort).toContain('PORT SAID');
    expect(segs[0].extractedFields.originCountry).toBe('South Korea');
    expect(segs[0].extractedFields.destinationCountry).toBe('Egypt');
    expect(segs[0].extractedFields.netWeightKg).toBe(3000800);
    expect(segs[0].extractedFields.grossWeightKg).toBe(3008984);
    expect(segs[0].extractedFields.packagesCount).toBe(2728);
    expect(segs[0].extractedFields.goodsDescriptionEn?.toUpperCase()).toContain(
      'PURIFIED TEREPHTHALIC ACID'
    );
    expect(segs[0].extractedFields.goodsDescriptionEn).not.toBe('EXPORT MARKING');
    expect(segs[0].extractedFields.acidOrLc).toBe('2815953481020010042');

    // Page 4 = GAFI Form 1
    expect(segs[3].category).toBe('customs_declaration');
    expect(segs[3].isNonTransactional).toBe(false);
    expect(segs[3].extractedFields.freeZoneFormRef).toContain('F-FZS/I-02-01');
    expect(segs[3].extractedFields.invoiceTotal).toBe(2250600);
    expect(segs[3].extractedFields.invoiceCurrency).toBe('USD');
    expect(segs[3].extractedFields.netWeightKg).toBe(3000800);
    expect(segs[3].extractedFields.grossWeightKg).toBe(3008984);
    expect(segs[3].extractedFields.packagesCount).toBe(2728);
    expect(segs[3].extractedFields.vesselName).toBe('MV ANATOLIAN EAGLE');

    // Non-transactional pages 2, 3, 5, 6, 7 flagged properly
    expect(segs[1].isNonTransactional).toBe(true);
    expect(segs[1].nonTransactionalReason).toBe('bl_terms_reverse');
    expect(segs[2].isNonTransactional).toBe(true);
    expect(segs[2].nonTransactionalReason).toBe('national_id');
    expect(segs[4].isNonTransactional).toBe(true);
    expect(segs[4].nonTransactionalReason).toBe('tax_card');
    expect(segs[4].extractedFields.entityDocs?.tax_card).toBe(true);
    expect(segs[5].isNonTransactional).toBe(true);
    expect(segs[5].nonTransactionalReason).toBe('power_of_attorney');
    expect(segs[6].isNonTransactional).toBe(true);
    expect(segs[6].nonTransactionalReason).toBe('power_of_attorney');

    // Only Page 1 and Page 4 are transactional
    const txSegs = segs.filter((s) => !s.isNonTransactional);
    expect(txSegs.map((s) => s.pageNumber)).toEqual([1, 4]);

    const merged = mergeSegmentedPacketFields(segs);
    expect(merged.regime).toBe('FREE_ZONE_IMPORT');
    expect(merged.entityDocs?.tax_card).toBe(true);
    expect(merged.entityDocs?.national_id).toBe(true);
    expect(merged.entityDocs?.poa).toBe(true);
    expect(merged.vesselName).toBe('MV. ANATOLIAN EAGLE');
    expect(merged.exporterName).toBe('HYOSUNG TNC CORPORATION');
    expect(merged.netWeightKg).toBe(3000800);
    expect(merged.grossWeightKg).toBe(3008984);
    expect(merged.packagesCount).toBe(2728);
    expect(merged.invoiceTotal).toBe(2250600);
    expect(merged.freeZoneFormRef).toContain('F-FZS/I-02-01');

    const recon = reconcileCrossDocumentConsistency(segs, {
      ...createBlankShipment().fields,
      ...merged,
    });
    expect(recon.comparisons.filter((c) => c.status === 'MISMATCH')).toEqual([]);
    expect(recon.issues).toEqual([]);
    expect(recon.comparisons.find((c) => c.id === 'cross-vessel')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-net-weight')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-gross-weight')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-packages')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-origin')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-destination')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-origin-port')?.status).toBe('MATCHED');
    expect(recon.comparisons.find((c) => c.id === 'cross-dest-port')?.status).toBe('MATCHED');

    // Smart reviewer explicitly rejects "has signed the", "EXPORT MARKING", "BIL No. AEULPO2603", and "YESTER COMPANY S.A.E."
    const reviewed = reviewAndSanitizeExtractedFields({
      vesselName: 'has signed the',
      goodsDescriptionEn: 'EXPORT MARKING',
      exporterName: 'BIL No. AEULPO2603',
      originPort: 'YESTER COMPANY S.A.E.',
    });
    expect(reviewed.cleaned.vesselName).toBeUndefined();
    expect(reviewed.cleaned.goodsDescriptionEn).toBeUndefined();
    expect(reviewed.cleaned.exporterName).toBeUndefined();
    expect(reviewed.cleaned.originPort).toBeUndefined();
  });

  it('handles noisy Tesseract OCR quirks on AEULPO2603.pdf (BIL No. on Shipper line, POLYESTER substring, single-space Vessel+Port, and slightly garbled Arabic GAFI Form 1)', () => {
    const noisyBlPage1 = `
      Shipper BILL OF LADING BIL No. AEULPO2603
      HYOSUNG TNC CORPORATION
      235, BANPO-DAERO SEOCHO-GU
      SEOUL KOREA , 06578
      Consignee
      TO THE ORDER OF: EMIRATES NBD - S.A.E.
      Notify address
      I.V.L DHUNSERI POLYESTER COMPANY S.A.E.
      AIN SOKHNA, SUEZ, GOVERNORATE EGYPT.
      Vessel Port of loading
      MV. ANATOLIAN EAGLE ULSAN PORT IN SOUTH KOREA SECOND ORIGINAL
      Port of discharge
      PORT SAID PORT IN EGYPT
      2,728 BAGS   NET-WEIGHT 3,000.800 MT   GROSS WEIGHT 3,008.984 MT
      EXPORT MARKING   3000.8 MT OF PURIFIED TEREPHTHALIC ACID (PTA)
      *ACID NO.: 2815953481020010042
    `;
    const noisyGafiPage4 = `
      الهيئه العامه للاستثمار و المناطق الحره
      نموذح رقم 1 (م.ح) F-FZS/I-02-01
      رقم مسلسل عام: 9576
      افرار واردات للمنطقه الحره
      قرار ترخيص مزاوله رقم: 219/م لسنه: 2010
      ميناء الشحن: ULSAN
      بلد المنشا: كوريا الجنوبيه
      ميناء الوصول: ميناء بور سعيد
      اسم شركه الطيران/السفينه: MV ANATOLIAN EAGLE
      رقم بوليصه الشحن: AEULPO2603
      2728 باج PURIFIED TEREPHTHALIC ACID (PTA)
      3000800.00 3008984.00 2250600.00 دولار امريكى
      3000800.00 3008984.00 اجمالي الاوزان
      روجعت بوليصه التامين ومقابل ضمان الهيئه (0.1%) 1500.00 دولار امريكي
      بمبلغ: 200000000
    `;

    const segs = splitAndClassifyDocumentSections('', 'AEULPO2603.pdf', [noisyBlPage1, noisyGafiPage4]);
    expect(segs[0].category).toBe('bill_of_lading');
    expect(segs[0].extractedFields.exporterName).toBe('HYOSUNG TNC CORPORATION');
    expect(segs[0].extractedFields.originPort).toBe('ULSAN PORT IN SOUTH KOREA');
    expect(segs[0].extractedFields.destinationPort).toBe('PORT SAID PORT IN EGYPT');
    expect(segs[0].extractedFields.vesselName).toBe('MV. ANATOLIAN EAGLE');

    // Page 4 MUST classify as customs_declaration (never bill_of_lading) even with Arabic OCR typos
    expect(segs[1].category).toBe('customs_declaration');
    expect(segs[1].extractedFields.freeZoneFormRef).toContain('F-FZS/I-02-01');
    expect(segs[1].extractedFields.invoiceTotal).toBe(2250600);
    expect(segs[1].extractedFields.invoiceCurrency).toBe('USD');
  });

  it('rejects CONGENBILL shipped boilerplate in POL/POD and never confuses GAFI Form 1 Gross Weight (20050401) with Invoice Total Value (15500000)', () => {
    const gafi2601 = `
      الهيئه العامه للاستثمار و المناطق الحره
      نموذج رقم 1 (م.ح)
      رقم مسلسل عام: 10297
      اقرار واردات للمنطقه الحره
      ميناء الشحن: ULSAN
      بلد المنشا: كوريا الجنوبيه
      ميناء الوصول: ميناء بور سعيد
      اسم شركه الطيران/السفينه: MV.ANATOLIAN
      رقم بوليصه الشحن: AEULPO2601
      16667 باج PURIFIED TEREPHTHALIC ACID (PTA)
      20050401.00 20000400.00 15500000.00 دولار امريكي
      20000400.00 20050401.00 اجمالي الاوزان
      روجعت بوليصه التامين (0.1%) 9500.00 دولار امريكي
      بمبلغ: 200000000
    `;
    const bl2601 = `
      Shipper BILL OF LADING B/L No. AEULPO2601
      GLOWIDE CO., LTD.
      85, CHEONGGYECHON-RO JONGNO-GU
      SEOUL 03190 KOREA
      Vessel Port of loading
      MV. ANATOLIAN EAGLE ULSAN SEAPORT IN SOUTH KOREA FIRST ORIGINAL
      Port of discharge
      PORT SAID IN EGYPT
      16,667 BAGS  NET-WEIGHT 20,000,400KGS  GROSS WEIGHT 20,050,401KGS
      SHIPPED at the Port of loading in apparent good order and condition
      on board the Vessel for carriage to the Port of Discharge
      or so near there to as she may safely get the goods specified above.
    `;

    const segs = splitAndClassifyDocumentSections('', 'AEULPO2601.pdf', [gafi2601, bl2601]);
    expect(segs[0].category).toBe('customs_declaration');
    expect(segs[0].extractedFields.grossWeightKg).toBe(20050401);
    expect(segs[0].extractedFields.netWeightKg).toBe(20000400);
    expect(segs[0].extractedFields.invoiceTotal).toBe(15500000);
    expect(segs[0].extractedFields.invoiceTotal).not.toBe(20050401);
    expect(segs[0].extractedFields.invoiceCurrency).toBe('USD');

    expect(segs[1].category).toBe('bill_of_lading');
    expect(segs[1].extractedFields.originPort).toBe('ULSAN SEAPORT IN SOUTH KOREA');
    expect(segs[1].extractedFields.destinationPort).toBe('PORT SAID IN EGYPT');

    // Also verify when real top ports are omitted, boilerplate STILL never populates POL/POD
    const blBoilerplateOnly = `
      BILL OF LADING B/L No. AEULPO2601
      SHIPPED at the Port of loading in apparent good order and condition
      on board the Vessel for carriage to the Port of Discharge
      or so near there to as she may safely get the goods specified above.
    `;
    const onlySeg = splitAndClassifyDocumentSections('', 'bl-boilerplate.pdf', [blBoilerplateOnly]);
    expect(onlySeg[0].extractedFields.originPort).toBeUndefined();
    expect(onlySeg[0].extractedFields.destinationPort).toBeUndefined();

    // Smart reviewer directly rejects both exact boilerplate strings seen in screenshots
    const rev = reviewAndSanitizeExtractedFields({
      originPort: 'in apparent good order and condition',
      destinationPort: 'or so near there to as she may safely get the goods specified abo',
    });
    expect(rev.cleaned.originPort).toBeUndefined();
    expect(rev.cleaned.destinationPort).toBeUndefined();
  });

  it('preserves RTL Arabic word order, splits tilde-joined Vessel/POL, rejects FIRST ORIGINAL, matches Port Said AR/EN, and never masks South Korea vs Egypt Origin Country contradictions', () => {
    // 1. RTL Arabic word ordering + keeping English token LTR
    const rtlLine = reconstructLayoutAwareTextFromBoxes([
      { text: 'بلد', x0: 400, y0: 100, x1: 430, y1: 120 },
      { text: 'المنشأ:', x0: 340, y0: 100, x1: 395, y1: 120 },
      { text: 'كوريا', x0: 280, y0: 100, x1: 330, y1: 120 },
      { text: 'الجنوبية', x0: 200, y0: 100, x1: 270, y1: 120 },
      { text: 'ميناء', x0: 400, y0: 150, x1: 440, y1: 170 },
      { text: 'الشحن:', x0: 340, y0: 150, x1: 395, y1: 170 },
      { text: 'ULSAN', x0: 260, y0: 150, x1: 330, y1: 170 },
    ]);
    expect(rtlLine).toContain('بلد المنشأ: كوريا الجنوبية');
    expect(rtlLine).toContain('ميناء الشحن: ULSAN');

    // 2. Tilde-merged Vessel + POL splits cleanly and FIRST ORIGINAL stamp is never bound to Vessel
    const blTsvLayout = reconstructLayoutAwareTextFromBoxes([
      { text: 'Vessel', x0: 50, y0: 100, x1: 110, y1: 118 },
      { text: 'Port', x0: 280, y0: 100, x1: 320, y1: 118 },
      { text: 'of', x0: 325, y0: 100, x1: 345, y1: 118 },
      { text: 'loading', x0: 350, y0: 100, x1: 410, y1: 118 },
      { text: 'MV.', x0: 50, y0: 125, x1: 80, y1: 143 },
      { text: 'ANATOLIAN', x0: 85, y0: 125, x1: 175, y1: 143 },
      { text: 'EAGLE', x0: 180, y0: 125, x1: 235, y1: 143 },
      { text: '~~', x0: 242, y0: 125, x1: 262, y1: 143 },
      { text: 'ULSAN', x0: 280, y0: 125, x1: 335, y1: 143 },
      { text: 'SEAPORT', x0: 340, y0: 125, x1: 420, y1: 143 },
      { text: 'IN', x0: 425, y0: 125, x1: 445, y1: 143 },
      { text: 'SOUTH', x0: 450, y0: 125, x1: 505, y1: 143 },
      { text: 'KOREA', x0: 510, y0: 125, x1: 565, y1: 143 },
      { text: 'FIRST', x0: 52, y0: 158, x1: 105, y1: 176 },
      { text: 'ORIGINAL', x0: 110, y0: 158, x1: 195, y1: 176 },
    ]);
    expect(blTsvLayout).toContain('Vessel: MV. ANATOLIAN EAGLE');
    expect(blTsvLayout).toContain('Port of loading: ULSAN SEAPORT IN SOUTH KOREA');
    expect(blTsvLayout).not.toContain('Vessel: FIRST ORIGINAL');

    // 3. Bilingual Port Said matching ("PORT SAID IN EGYPT" <-> "ميناء بور سعيد")
    expect(areBilingualValuesEquivalent('ميناء بور سعيد', 'PORT SAID IN EGYPT', 'port').matched).toBe(true);
    expect(areBilingualValuesEquivalent('ULSAN', 'ULSAN SEAPORT IN SOUTH KOREA', 'port').matched).toBe(true);
    expect(areBilingualValuesEquivalent('ULSAN', 'PORT SAID IN EGYPT', 'port').matched).toBe(false);

    // 4. Smart reviewer strips trailing Latin OCR junk, vessel prefixes, bare "ميناء", and FIRST ORIGINAL
    const reviewed = reviewAndSanitizeExtractedFields({
      vesselName: 'FIRST ORIGINAL',
      originPort: 'MV. ANATOLIAN EAGLE ~~ ULSAN SEAPORT IN SOUTH KOREA',
      destinationPort: 'ميناء بورسعيد epee ge',
    });
    expect(reviewed.cleaned.vesselName).toBeUndefined();
    expect(reviewed.cleaned.originPort).toBe('ULSAN SEAPORT IN SOUTH KOREA');
    expect(reviewed.cleaned.destinationPort).toBe('ميناء بورسعيد');

    const barePortReviewed = reviewAndSanitizeExtractedFields({ destinationPort: 'ميناء' });
    expect(barePortReviewed.cleaned.destinationPort).toBeUndefined();

    // 5. CRITICAL: Origin Country contradiction (Page 1 South Korea vs Page 2 Egypt) MUST return MISMATCH
    const segP1 = {
      id: 'seg-dir-p1',
      pageOrSectionLabel: 'Page 1',
      pageNumber: 1,
      category: 'customs_declaration' as const,
      titleEn: 'Pre-Arrival Customs Declaration',
      titleAr: 'الإقرار الجمركي المسبق',
      confidence: 'high' as const,
      textSnippet: 'بلد المنشأ: كوريا الجنوبية\nميناء الشحن: ULSAN\nميناء الوصول: ميناء بور سعيد\nمصر',
      extractedFields: {
        originCountry: 'South Korea',
        destinationCountry: 'Egypt',
        originPort: 'ULSAN',
        destinationPort: 'ميناء بور سعيد',
      },
    };
    const segP2WrongOrigin = {
      id: 'seg-dir-p2',
      pageOrSectionLabel: 'Page 2',
      pageNumber: 2,
      category: 'bill_of_lading' as const,
      titleEn: 'Bill of Lading',
      titleAr: 'بوليصة الشحن',
      confidence: 'high' as const,
      textSnippet: 'Port of loading: ULSAN SEAPORT IN SOUTH KOREA\nPort of discharge: PORT SAID IN EGYPT',
      extractedFields: {
        originCountry: 'Egypt',
        destinationCountry: 'Egypt',
        originPort: 'ULSAN SEAPORT IN SOUTH KOREA',
        destinationPort: 'PORT SAID IN EGYPT',
      },
    };
    const mismatchCheck = reconcileCrossDocumentConsistency([segP1, segP2WrongOrigin], {
      ...createBlankShipment().fields,
    });
    expect(mismatchCheck.comparisons.find((c) => c.id === 'cross-origin')?.status).toBe('MISMATCH');
    expect(mismatchCheck.comparisons.find((c) => c.id === 'cross-origin-port')?.status).toBe('MATCHED');
    expect(mismatchCheck.comparisons.find((c) => c.id === 'cross-dest-port')?.status).toBe('MATCHED');
  });

  it('separates 4 shipments sharing MV. ANATOLIAN EAGLE, excludes Commercial Registry (تجارى), rejects clipped watermarks & OCR glitches, and prevents bank country leaks', () => {
    // 1. Filename reference extraction strips hash suffixes
    expect(extractShipmentRefFromFileName('AEULPO2602.pdf')).toBe('AEULPO2602');
    expect(extractShipmentRefFromFileName('AEULPO2604_9b5ec15c.pdf')).toBe('AEULPO2604');
    expect(extractShipmentRefFromFileName('invoice.pdf')).toBeUndefined();

    // 2. Grouping keeps AEULPO2601..2604 strictly separate even when sharing MV. ANATOLIAN EAGLE and OCR misses blNumber on p.2
    const makeSeg = (file: string, page: number, category: 'bill_of_lading' | 'customs_declaration', blNumber?: string) => ({
      id: `${file}:${page}`,
      sourceFileId: file,
      sourceFileName: file,
      pageOrSectionLabel: `${file} p.${page}`,
      pageNumber: page,
      category,
      titleEn: category,
      titleAr: category,
      confidence: 'high' as const,
      blNumber,
      vesselName: 'MV. ANATOLIAN EAGLE',
      textSnippet: '',
      extractedFields: { blNumber, vesselName: 'MV. ANATOLIAN EAGLE' },
    });
    const grouped = groupSegmentsByBlAndVessel([
      makeSeg('AEULPO2601.pdf', 2, 'bill_of_lading', 'AEULPO2601'),
      makeSeg('AEULPO2602.pdf', 2, 'bill_of_lading', undefined),
      makeSeg('AEULPO2602.pdf', 4, 'customs_declaration', 'AEULPO2602'),
      makeSeg('AEULPO2603.pdf', 1, 'bill_of_lading', 'AEULPO2603'),
      makeSeg('AEULPO2604.pdf', 1, 'bill_of_lading', 'AEULPO2604'),
      makeSeg('AEULPO2604.pdf', 5, 'customs_declaration', 'AEULPO2604'),
    ]);
    expect(grouped.length).toBe(4);
    expect(grouped.map((g) => g.group.groupKey).sort()).toEqual([
      'AEULPO2601',
      'AEULPO2602',
      'AEULPO2603',
      'AEULPO2604',
    ]);
    expect(grouped.find((g) => g.group.groupKey === 'AEULPO2602')?.segments.length).toBe(2);
    expect(grouped.find((g) => g.group.groupKey === 'AEULPO2604')?.segments.length).toBe(2);

    // 3. Commercial Registry standalone & continuation page with alef maqsura "تجارى"
    const crText = 'وزارة التموين والتجارة الداخلية - جهاز تنمية التجارة الداخلية\nمستخرج سجل تجارى رقم: 7745\nwww.itda.gov.eg\nعضو مجلس ادارة ممثل عن شركة ساوث اشيان بتروكيم ليمتد';
    expect(detectNonTransactionalPageReason(crText)).toBe('commercial_registry');
    expect(extractEntityDocsFromText(crText).commercial_registry).toBe(true);

    // 4. Rejects clipped watermarks ("FIRST ORIG", "FIR G", "THIRD ORIGINAL") and implausible OCR weights/packages
    const badReviewed = reviewAndSanitizeExtractedFields({
      vesselName: 'FIRST ORIG',
      originPort: 'THIRD ORIGINAL',
      destinationPort: 'FIR G',
      grossWeightKg: 17,
      netWeightKg: 3_000_000,
      packagesCount: 6,
      exporterName: 'TRICON ENERGY LTD. \u200fا 2 اا\u200e res',
    });
    expect(badReviewed.cleaned.vesselName).toBeUndefined();
    expect(badReviewed.cleaned.originPort).toBeUndefined();
    expect(badReviewed.cleaned.destinationPort).toBeUndefined();
    expect(badReviewed.cleaned.grossWeightKg).toBeUndefined();
    expect(badReviewed.cleaned.packagesCount).toBeUndefined();
    expect(badReviewed.cleaned.exporterName).toBe('TRICON ENERGY LTD');

    // 5. Strips bidi marks & trailing OCR garbage on Latin ports
    const cleanedPort = reviewAndSanitizeExtractedFields({
      originPort: '\u200eULSAN\u200f يلد \u200eTTC\u200f',
    });
    expect(cleanedPort.cleaned.originPort).toBe('ULSAN');

    // 6. Stitches wrapped bank tail line ("BANK - EGYPT") and never leaks UAE/Abu Dhabi from bank names
    const wrappedBlText = [
      'Shipper: TRICON ENERGY LTD. 1500 POST OAK BOULEVARD, HOUSTON TEXAS 77056 UNITED STATES',
      'Consignee:',
      'TO THE ORDER OF ABU DHABI ISLAMIC',
      'BANK - EGYPT',
      'Vessel Port of loading 8 \u200fأ\u200e AL',
      'MV. ANATOLIAN EAGLE ~~ ULSAN, SOUTH KOREA ST 0 NSESE ERE',
      'Fort of discharge FIR G',
      'PORT SAID EGYPTET',
      '2,500 BAGS TOTAL NET-WEIGHT 3000.00MT',
      'TOTAL GROSS WEIGHT 17',
    ].join('\n');
    const entities = extractLogicalEntitiesFromText(wrappedBlText);
    expect(entities.banks.some((b) => /ABU DHABI ISLAMIC\s+BANK\s*-\s*EGYPT/i.test(b))).toBe(true);
    expect(entities.countries.some((c) => c.canonical === 'uae')).toBe(false);
    expect(entities.ports.some((p) => p.canonical === 'abu dhabi')).toBe(false);

    const seg = reviewAndSanitizeExtractedFields(extractFieldsForSegment(wrappedBlText, 'bill_of_lading')).cleaned;
    expect(seg.exporterName).toBe('TRICON ENERGY LTD');
    expect(seg.originPort).toBe('ULSAN, SOUTH KOREA');
    expect(seg.destinationPort).toBe('PORT SAID EGYPT');
    expect(seg.originCountry).toBe('South Korea');
    expect(seg.grossWeightKg).toBeUndefined();
    expect(seg.netWeightKg).toBe(3_000_000);
    expect(seg.packagesCount).toBe(2500);
  });

  it('suppresses colored rubber-stamp ink, stretches faded scan contrast, skips blank pages, estimates micro-skew, and scores TSV confidence', () => {
    // 1. Stamp ink suppression lifts blue/red stamp pixels while keeping black text untouched
    const rgba = new Uint8ClampedArray([
      20, 20, 20, 255,     // black printed text -> MUST stay dark
      25, 70, 220, 255,    // blue rubber stamp -> MUST lift significantly toward white
      210, 35, 35, 255,    // red seal stamp -> MUST lift significantly toward white
      250, 250, 250, 255,  // white paper -> MUST stay white
    ]);
    const liftedCount = suppressColoredStampInkRgb(rgba);
    expect(liftedCount).toBe(2);
    expect(rgba[0]).toBe(20);
    expect(rgba[1]).toBe(20);
    expect(rgba[2]).toBe(20);
    expect(rgba[4]).toBeGreaterThan(180); // blue stamp lifted
    expect(rgba[9]).toBeGreaterThan(180); // red stamp lifted
    expect(rgba[12]).toBe(250);

    // 2. Auto-levels contrast stretch expands faded scan (95..195) toward full dynamic range
    const w = 24;
    const h = 24;
    const faded = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        faded[y * w + x] = y % 4 === 0 && x % 3 === 0 ? 95 : 195;
      }
    }
    const enhanced = stretchContrastAndSharpenGray(faded, w, h, 0.4);
    let minV = 255;
    let maxV = 0;
    for (let i = 0; i < enhanced.length; i++) {
      if (enhanced[i] < minV) minV = enhanced[i];
      if (enhanced[i] > maxV) maxV = enhanced[i];
    }
    expect(minV).toBeLessThan(20);
    expect(maxV).toBeGreaterThan(240);

    // 3. Blank page detection
    const blank = new Uint8Array(100).fill(252);
    expect(computeInkRatio(blank)).toBe(0);
    expect(computeInkRatio(faded)).toBeGreaterThan(0.05);

    // 4. Micro-deskew returns 0 for crisp upright horizontal text bars and detects ~3 deg tilt
    const sw = 120;
    const sh = 120;
    const upright = new Uint8Array(sw * sh).fill(250);
    const tilted = new Uint8Array(sw * sh).fill(250);
    const rad = (3 * Math.PI) / 180;
    for (let y = 16; y < sh - 16; y += 14) {
      for (let x = 10; x < sw - 10; x++) {
        upright[y * sw + x] = 15;
        upright[(y + 1) * sw + x] = 15;
        const ty = Math.round(y + (x - sw / 2) * Math.tan(rad));
        if (ty >= 0 && ty + 1 < sh) {
          tilted[ty * sw + x] = 15;
          tilted[(ty + 1) * sw + x] = 15;
        }
      }
    }
    expect(estimateFineSkewAngleDeg(upright, sw, sh)).toBe(0);
    const detectedTilt = estimateFineSkewAngleDeg(tilted, sw, sh);
    expect(Math.abs(detectedTilt)).toBeGreaterThanOrEqual(2);
    expect(Math.abs(detectedTilt)).toBeLessThanOrEqual(4.5);

    // 5. Weighted TSV mean confidence calculation
    const sampleTsv = [
      'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
      '5\t1\t1\t1\t1\t1\t10\t10\t80\t20\t95\tAEULPO2602',
      '5\t1\t1\t1\t1\t2\t100\t10\t20\t20\t45\tNO',
    ].join('\n');
    expect(computeTsvMeanConfidence(sampleTsv)).toBe(87);

    // 6. Cache clear helper works cleanly
    clearOcrResultCache();
  });

  it('boosts blue handwritten pen ink, flattens shadows, removes printed table grid lines, applies true Sauvola, post-corrects AR/EN OCR, and fuses multi-pass candidates', () => {
    // 1. Handwriting pen booster darkens BLUE ballpoint pen while lifting RED highlighter/stamp
    const hwRgba = new Uint8ClampedArray([
      45, 75, 195, 255,   // blue ballpoint pen handwriting -> MUST darken!
      215, 45, 45, 255,   // red stamp/highlighter -> MUST lighten!
      248, 248, 248, 255, // clean paper -> stays bright
    ]);
    expect(boostHandwrittenPenInkRgb(hwRgba)).toBe(1);
    expect(hwRgba[2]).toBeLessThan(110); // blue pen darkened significantly
    expect(hwRgba[4]).toBeGreaterThan(225); // red stamp lifted softly toward white
    expect(hwRgba[8]).toBe(248);

    // 2. Illumination flattening lifts shadowed corner paper (bg ~130) close to white without erasing dark ink (25)
    const w = 100;
    const h = 100;
    const shadowed = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const bg = x < 50 ? 130 : 245;
        shadowed[y * w + x] = y === 50 && x >= 15 && x <= 35 ? 25 : bg;
      }
    }
    const flat = normalizeBackgroundIlluminationGray(shadowed, w, h);
    expect(flat[10 * w + 10]).toBeGreaterThan(200); // shadow paper lifted to bright white
    expect(flat[50 * w + 25]).toBeLessThan(70);     // ink inside shadow stays crisp dark

    // 3. Table grid-line suppression removes long 1px horizontal/vertical borders while preserving short letters
    const tblW = 140;
    const tblH = 140;
    const tableImg = new Uint8Array(tblW * tblH).fill(252);
    for (let x = 10; x < 130; x++) tableImg[40 * tblW + x] = 20; // long horizontal border
    for (let y = 10; y < 130; y++) tableImg[y * tblW + 60] = 20; // long vertical border
    // Small letter block ("I" or dot) far from borders must stay untouched
    for (let y = 80; y < 95; y++) tableImg[y * tblW + 25] = 20;
    const debordered = suppressTableGridLinesGray(tableImg, tblW, tblH);
    expect(debordered[40 * tblW + 90]).toBe(255); // horizontal border erased
    expect(debordered[100 * tblW + 60]).toBe(255); // vertical border erased
    expect(debordered[87 * tblW + 25]).toBe(20);   // character stroke preserved!

    // 4. True Sauvola keeps uniform noisy blank paper clean white while isolating handwritten strokes
    const pen = new Uint8Array(w * h).fill(228);
    for (let y = 20; y < 40; y++) {
      pen[y * w + 30] = 110;
      pen[y * w + 31] = 110;
    }
    const sauvola = applyAdaptiveHandwritingBinarization(pen, w, h);
    expect(sauvola[80 * w + 80]).toBe(255); // blank paper stays clean white
    expect(sauvola[30 * w + 30]).toBe(0);   // faint pen stroke preserved black

    // 5. Bilingual post-correction repairs common EN/AR LSTM glitches & broken trade codes
    const corrected = postProcessBilingualOcrText(
      'B I L No. AEULPO 2602\nFort of discharge: PORT SAID\nNolify address: 1.V.L DHUNSERI S.AE\nالهيئة العامة للأستثمار - بوئيصة الفاثورة - اإسويس'
    );
    expect(corrected).toContain('B/L No. AEULPO2602');
    expect(corrected).toContain('Port of discharge: PORT SAID');
    expect(corrected).toContain('Notify address: I.V.L DHUNSERI S.A.E.');
    expect(corrected).toContain('للاستثمار');
    expect(corrected).toContain('بوليصة');
    expect(corrected).toContain('الفاتورة');
    expect(corrected).toContain('السويس');

    // 6. Ensemble fusion combines Pass 1 (BL + Vessel) with Pass 2 (missing Gross Weight) cleanly
    const fused = fuseOcrCandidateTexts([
      {
        text: 'B/L No. AEULPO2602\nVessel: MV. ANATOLIAN EAGLE\nPort of loading: ULSAN\nPort of discharge: PORT SAID',
        fieldCount: 4,
        charCount: 95,
        hasAnomaly: false,
        meanConf: 90,
      },
      {
        text: 'Total Net Weight: 3000.00 MT\nTotal Gross Weight: 3007.500 MT',
        fieldCount: 2,
        charCount: 55,
        hasAnomaly: false,
        meanConf: 82,
      },
    ]);
    expect(fused).toContain('AEULPO2602');
    expect(fused).toContain('3007500');
  });
});

describe('Gemini Grounded Regulatory Verification & Filtering', () => {
  it('validates safe HTTP(S) URLs and builds stable shipment corridor keys', () => {
    expect(isSafeHttpUrl('https://www.nafeza.gov.eg/ar')).toBe(true);
    expect(isSafeHttpUrl('http://customs.gov.eg')).toBe(true);
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,hi')).toBe(false);
    expect(isSafeHttpUrl('')).toBe(false);

    const k1 = buildShipmentCorridorKey({
      originCountry: 'South Korea',
      destinationCountry: 'Egypt',
      hsCode: '2917.36',
      regime: 'FREE_ZONE_IMPORT',
      isServiceInvoice: false,
    });
    const k2 = buildShipmentCorridorKey({
      originCountry: 'south korea',
      destinationCountry: 'egypt',
      hsCode: '291736',
      regime: 'FREE_ZONE_IMPORT',
      isServiceInvoice: false,
    });
    expect(k1).toBe(k2);
    expect(k1).toContain('south-korea__egypt__hs-291736__free-zone-import');

    const svcKey = buildShipmentCorridorKey({
      originCountry: 'India',
      destinationCountry: 'Germany',
      purposeCode: 'P0802',
      isServiceInvoice: true,
    });
    expect(svcKey).toContain('svc-p0802');
  });

  it('rejects ungrounded/unsafe rules, downgrades single-domain claims, and ranks multi-source official laws first', () => {
    const baseRule: CustomsLawRule = {
      ruleId: 'EG-NAFEZA-ACI-2026',
      jurisdiction: 'Egypt Customs Authority',
      jurisdictionRole: 'import',
      decisionRef: 'Decree 38/2021',
      titleEn: 'Mandatory ACI Filing via NAFEZA',
      titleAr: 'إلزامية نظام التسجيل المسبق للشحنات ACI',
      hsPrefixes: ['*'],
      originCountries: ['*'],
      destinationCountries: ['Egypt'],
      effectiveDate: '2026-01-01',
      lastUpdated: '2026-12-10',
      isRecentUpdate: true,
      updateSummaryEn: 'Updated ACI validation.',
      updateSummaryAr: 'تحديث التحقق من ACI.',
      requiredDocs: ['customs_declaration'],
      actionGuidanceEn: 'Obtain ACID before shipping.',
      actionGuidanceAr: 'احصل على ACID قبل الشحن.',
      severity: 'critical',
    };

    const result = auditAndFilterGroundedRegulations(
      [
        // Should be REJECTED (no safe citations and no officialUrl)
        {
          ...baseRule,
          ruleId: 'FAKE-UNGROUNDED-1',
          officialUrl: 'javascript:alert(1)',
          verifiedCitations: [
            {
              url: 'data:text/html,fake',
              title: 'Bad',
              domain: '',
              isOfficialDomain: false,
            },
          ],
        },
        // Single-domain rule claiming multi-source -> downgraded to verified_official
        {
          ...baseRule,
          ruleId: 'SINGLE-DOM-RULE',
          verificationStatus: 'verified_multi_source',
          officialUrl: 'https://www.gafi.gov.eg/English',
          verifiedCitations: [
            {
              url: 'https://www.gafi.gov.eg/English',
              title: 'GAFI',
              domain: 'gafi.gov.eg',
              isOfficialDomain: true,
            },
          ],
        },
        // Multi-source official rule -> ranked FIRST and kept verified_multi_source
        {
          ...baseRule,
          ruleId: 'EG-NAFEZA-ACI-2026',
          verificationStatus: 'verified_multi_source',
          officialUrl: 'https://www.nafeza.gov.eg/en',
          verifiedCitations: [
            {
              url: 'https://www.nafeza.gov.eg/en',
              title: 'NAFEZA',
              domain: 'nafeza.gov.eg',
              isOfficialDomain: true,
            },
            {
              url: 'https://customs.gov.eg/circulars',
              title: 'Egypt Customs',
              domain: 'customs.gov.eg',
              isOfficialDomain: true,
            },
          ],
        },
      ],
      [
        {
          ...baseRule,
          ruleId: 'SINGLE-DOM-RULE',
          lastUpdated: '2026-12-10',
        },
      ]
    );

    expect(result.rejectedCount).toBe(1);
    expect(result.verified.map((r) => r.ruleId)).toEqual([
      'EG-NAFEZA-ACI-2026',
      'SINGLE-DOM-RULE',
    ]);
    expect(result.verified[0].verificationStatus).toBe('verified_multi_source');
    expect(result.verified[0].sourceCount).toBe(2);
    expect(result.verified[1].verificationStatus).toBe('verified_official');
    expect(result.verified[1].sourceCount).toBe(1);
    expect(result.newOrUpdatedCount).toBe(1); // EG-NAFEZA-ACI-2026 is new; SINGLE-DOM-RULE already matches
    expect(result.uniqueSources.length).toBe(3);
  });
});

describe('Keyless Zero-API-Key Official Feed Parser & Cross-Source Audit', () => {
  it('parses RSS XML safely and filters off-topic vs corroborated/official customs notices', () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>Egypt Customs updates ACI NAFEZA circular 2026 - Reuters</title>
          <link>https://news.google.com/articles/1</link>
          <pubDate>Tue, 22 Dec 2026 08:00:00 GMT</pubDate>
          <description><![CDATA[Egypt Customs mandates updated ACI ACID validation via NAFEZA.]]></description>
          <source url="https://www.reuters.com">Reuters</source>
        </item>
        <item>
          <title>Egypt Customs updates ACI NAFEZA circular 2026 - Ahram Online</title>
          <link>https://news.google.com/articles/2</link>
          <pubDate>Tue, 22 Dec 2026 09:00:00 GMT</pubDate>
          <description>Egypt Customs updated ACI NAFEZA filing rules for Egyptian ports.</description>
          <source url="https://english.ahram.org.eg">Ahram Online</source>
        </item>
        <item>
          <title>Football club wins local match - Sports Daily</title>
          <link>https://news.google.com/articles/3</link>
          <pubDate>Tue, 22 Dec 2026 07:00:00 GMT</pubDate>
          <description>Sports update with no customs relevance.</description>
          <source url="https://sportsdaily.example">Sports Daily</source>
        </item>
        <item>
          <title>Unverified blog rumor on tariff changes - Random Blog</title>
          <link>https://news.google.com/articles/4</link>
          <pubDate>Tue, 22 Dec 2026 06:00:00 GMT</pubDate>
          <description>Single uncorroborated blog post mentioning tariff.</description>
          <source url="https://randomblog.example">Random Blog</source>
        </item>
      </channel></rss>`;

    const parsed = parseRssOrAtomXml(sampleRss, {
      feedId: 'gnews-en-corridor',
      defaultDomain: 'news.google.com',
      isOfficialFeed: false,
    });
    expect(parsed.length).toBe(4);
    expect(parsed[0].sourceDomain).toBe('reuters.com');
    expect(parsed[0].title).toBe('Egypt Customs updates ACI NAFEZA circular 2026');

    const officialItem = parseRssOrAtomXml(
      `<rss><channel><item>
        <title>WTO Trade Facilitation Update</title>
        <link>https://www.wto.org/english/news_e/news26_e/fac_e.htm</link>
        <pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate>
        <description>Official customs trade facilitation guidance.</description>
      </item></channel></rss>`,
      { feedId: 'wto-latest', defaultDomain: 'wto.org', isOfficialFeed: true }
    );

    const audited = crossAuditKeylessItems([...parsed, ...officialItem], {
      originCountry: 'South Korea',
      destinationCountry: 'Egypt',
      hsCode: '2917.36',
      tradeRegime: 'FREE_ZONE_IMPORT',
      isServiceInvoice: false,
      auditedAt: '2026-12-23T17:00:00.000Z',
    });

    // Football item + single uncorroborated blog rumor must be filtered out
    expect(audited.filteredOutCount).toBe(2);
    // Corroborated 2-source Egypt ACI notice + Official WTO notice survive
    expect(audited.verifiedRules.length).toBe(2);
    const aciRule = audited.verifiedRules.find((r) => r.titleEn.includes('ACI NAFEZA'));
    expect(aciRule?.verificationStatus).toBe('verified_multi_source');
    expect(aciRule?.sourceCount).toBe(2);
    const wtoRule = audited.verifiedRules.find((r) => r.titleEn.includes('WTO'));
    expect(wtoRule?.verificationStatus).toBe('verified_official');
    expect(wtoRule?.syncSource).toBe('keyless_official_feeds');
  });

  it('dynamically assigns export/import roles and covers Europe, Americas, Africa, and Asia portals', () => {
    const dir = getAllPortalsByRegion();
    expect(dir.europe.length).toBeGreaterThanOrEqual(5);
    expect(dir.americas.length).toBeGreaterThanOrEqual(3);
    expect(dir.africa.length).toBeGreaterThanOrEqual(5);
    expect(dir.asia.length).toBeGreaterThanOrEqual(7);
    expect(dir.international.length).toBeGreaterThanOrEqual(2);

    // Egypt -> Germany: Egypt portals must be EXPORT, EU/German portals must be IMPORT
    const egToDe = selectPortalsForCorridor('Egypt', 'Germany');
    expect(egToDe.find((p) => p.id === 'eg-nafeza')?.role).toBe('export');
    expect(egToDe.find((p) => p.id === 'de-zoll')?.role).toBe('import');
    expect(egToDe.find((p) => p.id === 'eu-taxud')?.role).toBe('import');

    // South Korea -> Egypt: Korea portal must be EXPORT, Egypt portals must be IMPORT
    const krToEg = selectPortalsForCorridor('South Korea', 'Egypt');
    expect(krToEg.find((p) => p.id === 'kr-customs')?.role).toBe('export');
    expect(krToEg.find((p) => p.id === 'eg-nafeza')?.role).toBe('import');

    // USA -> Brazil: Americas export & import roles + US ITA RSS included
    const usToBr = selectPortalsForCorridor('USA', 'Brazil');
    expect(usToBr.find((p) => p.id === 'us-trade')?.role).toBe('export');
    expect(usToBr.find((p) => p.id === 'br-receita')?.role).toBe('import');
    expect(selectRssFeedsForCorridor('USA', 'Brazil').some((f) => f.id === 'us-trade-rss')).toBe(true);

    // Regional fallback: Nigeria (no dedicated portal) -> China uses Africa AfCFTA as export & China MOFCOM as import
    const ngToCn = selectPortalsForCorridor('Nigeria', 'China');
    expect(ngToCn.find((p) => p.id === 'af-afcfta')?.role).toBe('export');
    expect(ngToCn.find((p) => p.id === 'cn-mofcom')?.role).toBe('import');
    expect(selectRssFeedsForCorridor('Nigeria', 'China').some((f) => f.id === 'au-africa-rss')).toBe(true);
  });

  it('localizes jurisdictions, decision refs, draft packs, live feeds, and alerts cleanly in Arabic', () => {
    // Baseline jurisdictions & decision refs
    for (const law of INITIAL_CUSTOMS_LAWS) {
      expect(localizeJurisdictionAr(law.jurisdiction)).toMatch(/[\u0600-\u06FF]/);
      expect(localizeDecisionRefAr(law.decisionRef)).toMatch(/[\u0600-\u06FF]/);
      expect(law.titleAr).toMatch(/[\u0600-\u06FF]/);
      expect(law.updateSummaryAr).toMatch(/[\u0600-\u06FF]/);
      expect(law.actionGuidanceAr).toMatch(/[\u0600-\u06FF]/);
    }

    // Enum & status helpers
    expect(localizeDraftStatusAr('DRAFT_INACTIVE_PENDING_HITL_REVIEW')).not.toContain('DRAFT_INACTIVE');
    expect(localizeSourceTypeAr('Local Reference Baseline')).toBe('قاعدة مرجعية محلية');
    expect(localizeVerdictAr('UNVERIFIED_OR_CONFLICT')).toBe('تعارض / غير متحقق');
    expect(localizeUrgencyAr('OVERDUE')).toBe('متأخر');
    expect(localizeUrgencyAr('CRITICAL')).toBe('حرج');
    expect(localizeUrgencyAr('WARNING')).toBe('تحذير');

    // Draft rule pack conversion must produce clean Arabic without raw English indicative_label
    const convertedDraft = convertDraftPackToCustomsLaws(INITIAL_DRAFT_RULE_PACK);
    expect(convertedDraft.length).toBeGreaterThan(0);
    for (const rule of convertedDraft) {
      expect(rule.titleAr).toMatch(/[\u0600-\u06FF]/);
      expect(rule.updateSummaryAr).not.toContain('Indicative — Pending Human Verification');
      expect(rule.actionGuidanceAr).not.toContain('https://');
      expect(localizeDecisionRefAr(rule.decisionRef)).not.toContain('https://');
    }

    // Alerts must never leak raw OVERDUE / CRITICAL / WARNING enum values in titleAr
    const shipments = createDemoShipments();
    for (const ship of shipments) {
      const ev = evaluateShipmentCompliance(ship, INITIAL_CUSTOMS_LAWS);
      const alerts = buildSystemAlertsForShipment(ship, ev, INITIAL_CUSTOMS_LAWS);
      for (const a of alerts) {
        expect(a.titleAr).toMatch(/[\u0600-\u06FF]/);
        expect(a.titleAr).not.toMatch(/\b(OVERDUE|CRITICAL|WARNING)\b/);
      }
    }

    // Live English RSS notices must generate readable Arabic titleAr & summaryAr
    const wtoItem = parseRssOrAtomXml(
      `<rss><channel><item>
        <title>WTO Goods Trade Barometer signals stable volume growth</title>
        <link>https://www.wto.org/english/news_e/news26_e/barom_e.htm</link>
        <pubDate>Wed, 23 Dec 2026 10:00:00 GMT</pubDate>
        <description>Global goods trade volume outlook remains above trend.</description>
      </item></channel></rss>`,
      { feedId: 'wto-latest', defaultDomain: 'wto.org', isOfficialFeed: true }
    );
    const audited = crossAuditKeylessItems(wtoItem, {
      originCountry: 'Egypt',
      destinationCountry: 'Germany',
      hsCode: '8481.80',
      tradeRegime: 'COMMERCIAL_IMPORT',
      isServiceInvoice: false,
      auditedAt: '2026-12-23T17:00:00.000Z',
    });
    expect(audited.verifiedRules.length).toBe(1);
    expect(audited.verifiedRules[0].titleAr).toMatch(/[\u0600-\u06FF]/);
    expect(audited.verifiedRules[0].titleAr).not.toContain('Barometer signals stable');
    expect(audited.verifiedRules[0].updateSummaryAr).not.toContain('outlook remains above trend');
  });

  it('localizes advisory gate notices, blocking reasons, roles, OCR strengths, and deduplicates country names in Arabic', () => {
    expect(localizeCountryOrBlocAr('United Arab Emirates (UAE)')).toBe('الإمارات العربية المتحدة');
    expect(localizeCountryOrBlocAr('Saudi Arabia (KSA)')).toBe('المملكة العربية السعودية');
    expect(localizeAdvisoryStatusAr('PENDING_DECISION')).toBe('بانتظار القرار');
    expect(localizeRoleAr('Operations Specialist')).toBe('أخصائي عمليات');
    expect(localizeSearchLinkLabelAr('Search Egypt Advisory')).toBe('بحث عن تعاميم مصر');
    expect(
      localizeOcrStrengthAr('Offline-first local execution (zero mandatory cloud APIs)')
    ).toMatch(/[\u0600-\u06FF]/);

    const demoShipment = createDemoShipments()[0]; // Egypt -> UAE
    const notices = deriveAdvisoryNoticesForShipment(
      demoShipment,
      INITIAL_DRAFT_RULE_PACK,
      BASELINE_RULE_PACK_META.packId,
      BASELINE_RULE_PACK_META.version,
      []
    );
    expect(notices.length).toBe(3);

    const ocrOk = summarizeOcrPerformance([]);
    const gate = evaluateAdvisoryGateBeforeExport(notices, {}, ocrOk);
    const titleById = new Map(notices.map((n) => [n.id, n.titleAr || '']));

    for (const n of notices) {
      expect(n.status).toBe('PENDING_DECISION');
      expect(n.titleAr).toMatch(/[\u0600-\u06FF]/);
      expect(n.titleAr).not.toContain('Egyptian Customs Authority');
      expect(n.titleAr).not.toContain('Federal Authority for Identity');
      expect(n.titleAr).not.toContain('الإمارات العربية المتحدة (الإمارات العربية المتحدة)');
      expect(n.summaryAr).toMatch(/[\u0600-\u06FF]/);
      expect(n.summaryAr).not.toContain('Mandatory expansion of Advance Cargo Information');
      expect(n.summaryAr).not.toContain('ECA Circular No. 19 of 2026 extends');
      expect(n.summaryAr).not.toContain('UAE Cabinet Decision No. 119/2024');
    }

    for (const reason of gate.blockingReasons) {
      const arReason = localizeAdvisoryBlockingReasonAr(reason, titleById);
      expect(arReason).toMatch(/[\u0600-\u06FF]/);
      expect(arReason).not.toContain('Pending advisory decision for');
      expect(arReason).not.toContain('Egyptian Customs Authority');
      expect(arReason).not.toContain('Federal Authority for Identity');
    }
  });

  it('prevents ordinary words like "orders" from matching as decisionRef and localizes ports and audit actions in Arabic', () => {
    expect(extractDecisionReference('Global customs orders rose during Q4')).toBeNull();
    expect(extractDecisionReference('New trade notices issued for exporters')).toBeNull();
    expect(extractDecisionReference('Updated export laws and circulars apply')).toBeNull();

    expect(extractDecisionReference('Egyptian Decree No. 43/2026 published')).toBe('Decree No. 43/2026');
    expect(extractDecisionReference('ECA Circular 19/2026 transit exemption')).toBe('Circular 19/2026');
    expect(extractDecisionReference('Executive Order 14193 tariffs')).toBe('Order 14193');
    expect(extractDecisionReference('Mandatory ICS2 pre-arrival filing')).toBe('ICS2');
    expect(extractDecisionReference('قرار رقم 43/2026 بشأن الاستيراد')).toBe('قرار رقم 43/2026');

    expect(localizeSearchLinkLabelAr('Search Alexandria Port (EGALY) Advisory')).toBe(
      'بحث عن تعاميم ميناء الإسكندرية (EGALY)'
    );
    expect(localizeSearchLinkLabelAr('Search Jebel Ali Port (AEJEA) Advisory')).toBe(
      'بحث عن تعاميم ميناء جبل علي (AEJEA)'
    );
    expect(localizeSearchLinkLabelAr('Search Jeddah Islamic Port (SAJED) Advisory')).toBe(
      'بحث عن تعاميم ميناء جدة الإسلامي (SAJED)'
    );

    expect(localizeAuditActionAr('SCENARIO_LOADED')).toBe('تحميل سيناريو');
    expect(localizeAuditActionAr('RULE_PACK_ACTIVATED')).toBe('تفعيل حزمة قواعد');
    expect(localizeAuditActionAr('EXPORT_GENERATED')).toBe('تصدير تقرير');
  });

  it('classifies NEW, AMENDED, SUPERSEDES, and DUPLICATE rules with Smart Diff and verifies offline snapshot checksums', () => {
    const baseLaws = INITIAL_CUSTOMS_LAWS;
    const sampleEgypt = baseLaws.find((l) => l.ruleId === 'EG-ACI-2026-01')!;
    expect(sampleEgypt).toBeDefined();

    // 1) Duplicate (same ruleId, same docs & dates)
    const dupRes = compareIncomingRuleWithStored({ ...sampleEgypt }, baseLaws);
    expect(dupRes.classification).toBe('DUPLICATE');
    expect(dupRes.matchedRuleId).toBe(sampleEgypt.ruleId);

    // 2) Amended via same country + decisionRef even with a brand-new LIVE ruleId
    const amendedRule: CustomsLawRule = {
      ...sampleEgypt,
      ruleId: 'LIVE-EG-AMEND-1',
      effectiveDate: '2027-01-15',
      lastUpdated: '2026-12-25',
      requiredDocs: [...sampleEgypt.requiredDocs, 'phytosanitary_cert'],
    };
    const amendRes = compareIncomingRuleWithStored(amendedRule, baseLaws);
    expect(amendRes.classification).toBe('AMENDED');
    expect(amendRes.matchedRuleId).toBe(sampleEgypt.ruleId);
    expect(amendRes.changes.effectiveDateChanged).toBe(true);
    expect(amendRes.changes.requiredDocsAdded).toContain('phytosanitary_cert');

    // 3) Supersedes via explicit replacement wording + matching decisionRef
    const supersedeRule: CustomsLawRule = {
      ...sampleEgypt,
      ruleId: 'LIVE-EG-SUP-2',
      effectiveDate: '2027-03-01',
      lastUpdated: '2026-12-25',
      titleEn: 'New Egyptian ACI Circular supersedes prior mandate',
      updateSummaryEn: 'This circular replaces and supersedes the previous ACI filing requirement.',
    };
    const supRes = compareIncomingRuleWithStored(supersedeRule, baseLaws);
    expect(supRes.classification).toBe('SUPERSEDES');
    expect(supRes.matchedRuleId).toBe(sampleEgypt.ruleId);

    // 4) Brand-new rule
    const brandNew: CustomsLawRule = {
      ...sampleEgypt,
      ruleId: 'BR-ANVISA-2027-01',
      jurisdiction: 'Brazil Customs Authority',
      decisionRef: 'IN RFB 9999/2027',
      originCountries: ['Brazil'],
      destinationCountries: ['Egypt'],
      titleEn: 'Brazil Medical Device Export Clearance Notice',
      updateSummaryEn: 'Completely distinct export declaration protocol for Brazil.',
      effectiveDate: '2027-02-01',
      lastUpdated: '2026-12-25',
    };
    const newRes = compareIncomingRuleWithStored(brandNew, baseLaws);
    expect(newRes.classification).toBe('NEW');

    // Batch summary counts
    const batch = summarizeSmartDiffBatch(
      [{ ...sampleEgypt }, amendedRule, supersedeRule, brandNew],
      baseLaws
    );
    expect(batch.duplicateCount).toBe(1);
    expect(batch.amendedCount).toBe(1);
    expect(batch.supersedesCount).toBe(1);
    expect(batch.newCount).toBe(1);

    // Snapshot checksum determinism and tamper detection
    const c1 = computeRulePackChecksum(baseLaws);
    const c2 = computeRulePackChecksum([...baseLaws].reverse());
    expect(c1).toBe(c2);
    expect(c1).toMatch(/^tf-[0-9a-f]{16}$/);

    const snap = buildVerifiedRulePackSnapshot(baseLaws, 'v2026.12-pinned', '2026-12-25T00:00:00Z');
    expect(verifyRulePackSnapshotChecksum(snap).valid).toBe(true);

    const tampered = {
      ...snap,
      laws: snap.laws.map((l, idx) => (idx === 0 ? { ...l, severity: 'info' as const } : l)),
    };
    expect(verifyRulePackSnapshotChecksum(tampered).valid).toBe(false);
  });

  it('deduplicates duplicate REG-UPD alerts, resolves country & responsible authority, and enforces temporal validity', () => {
    // 1. Deduplicate duplicate REG-UPD-10 and REG-UPD-11 alerts
    const deduped = deduplicateAlerts([
      {
        id: 'live-law-REG-UPD-11-111',
        group: 'LAW_UPDATE',
        severity: 'critical',
        titleEn: 'New Law Update Applied: REG-UPD-11',
        titleAr: 'تطبيق تحديث قانوني جديد: REG-UPD-11',
        descriptionEn: 'Old alert without country',
        descriptionAr: 'تنبيه قديم بدون دولة',
        timestamp: '2026-12-25T10:00:00Z',
        read: false,
      },
      {
        id: 'alert-law-REG-UPD-11-ship1',
        ruleId: 'REG-UPD-11',
        countryEn: 'United Arab Emirates',
        countryAr: 'الإمارات العربية المتحدة',
        authorityEn: 'Federal Authority for Identity, Citizenship, Customs and Port Security (ICP) & Dubai Customs',
        authorityAr: 'الهيئة الاتحادية للهوية والجمارك وأمن المنافذ (ICP) وجمارك دبي',
        group: 'LAW_UPDATE',
        severity: 'critical',
        titleEn: 'Rule Update: REG-UPD-11',
        titleAr: 'تحديث قانوني: REG-UPD-11',
        descriptionEn: 'Rich alert with country',
        descriptionAr: 'تنبيه غني بالدولة والجهة',
        timestamp: '2026-12-25T10:00:01Z',
        read: true,
      },
      {
        id: 'live-law-REG-UPD-10-100',
        group: 'LAW_UPDATE',
        severity: 'critical',
        titleEn: 'New Law Update Applied: REG-UPD-10',
        titleAr: 'تطبيق تحديث قانوني جديد: REG-UPD-10',
        descriptionEn: 'Alert 10a',
        descriptionAr: 'تنبيه 10 أ',
        timestamp: '2026-12-25T09:00:00Z',
        read: true,
      },
      {
        id: 'alert-law-REG-UPD-10-ship1',
        ruleId: 'REG-UPD-10',
        countryEn: 'Saudi Arabia',
        countryAr: 'المملكة العربية السعودية',
        authorityEn: 'Zakat, Tax and Customs Authority (ZATCA) & SASO (SABER)',
        authorityAr: 'هيئة الزكاة والضريبة والجمارك (ZATCA) والهيئة السعودية للمواصفات (سابر)',
        group: 'LAW_UPDATE',
        severity: 'warning',
        titleEn: 'Rule Update: REG-UPD-10',
        titleAr: 'تحديث قانوني: REG-UPD-10',
        descriptionEn: 'Alert 10b',
        descriptionAr: 'تنبيه 10 ب',
        timestamp: '2026-12-25T09:00:01Z',
        read: false,
      },
    ]);
    expect(deduped.length).toBe(2);
    const upd11 = deduped.find((a) => a.ruleId === 'REG-UPD-11')!;
    const upd10 = deduped.find((a) => a.ruleId === 'REG-UPD-10')!;
    expect(upd11.countryAr).toBe('الإمارات العربية المتحدة');
    expect(upd11.read).toBe(false);
    expect(upd10.countryAr).toBe('المملكة العربية السعودية');
    expect(upd10.severity).toBe('critical');
    expect(upd10.read).toBe(false);

    // 2. Country & authority resolver covers key jurisdictions
    const valMeta = resolveRuleCountryAndAuthority({
      ruleId: 'VAL-NAFEZAH-ORIGIN-2026',
      jurisdiction: 'Cross-Border Invoice Valuation & Origin Governance',
      destinationCountries: ['*'],
      titleEn: 'Valuation',
      updateSummaryEn: '',
    });
    expect(valMeta.countryAr).toContain('مصر');
    expect(valMeta.authorityAr).toContain('نافذة');

    const srvMeta = resolveRuleCountryAndAuthority({
      ruleId: 'SRV-PURPOSE-CODE-2026',
      jurisdiction: 'India (RBI / FEMA) Export of Services Control',
      originCountries: ['India'],
      destinationCountries: ['*'],
      titleEn: 'Purpose Code',
      updateSummaryEn: '',
    });
    expect(srvMeta.countryAr).toBe('الهند');
    expect(srvMeta.authorityAr).toContain('RBI');

    const uaeMeta = resolveRuleCountryAndAuthority({
      ruleId: 'REG-UPD-11',
      jurisdiction: 'UAE Customs Authority',
      destinationCountries: ['UAE'],
      titleEn: 'Emergency',
      updateSummaryEn: '',
    });
    expect(uaeMeta.countryAr).toBe('الإمارات العربية المتحدة');
    expect(uaeMeta.authorityAr).toContain('جمارك دبي');

    // 3. System alerts cite country, authority, and missing-doc rule IDs
    const [demoUae] = createDemoShipments(new Date('2026-12-10T00:00:00Z'));
    const extraLaw: CustomsLawRule = {
      ruleId: 'REG-UPD-99',
      jurisdiction: 'United Arab Emirates — Dubai Customs',
      titleEn: 'Emergency Phytosanitary Check',
      titleAr: 'فحص صحة نباتية طارئ',
      hsPrefixes: ['*'],
      destinationCountries: ['UAE'],
      effectiveDate: '2026-12-01',
      lastUpdated: '2026-12-01',
      isRecentUpdate: true,
      updateSummaryEn: 'Requires phytosanitary cert.',
      updateSummaryAr: 'يشترط شهادة الصحة النباتية.',
      requiredDocs: ['phytosanitary_cert'],
      actionGuidanceEn: 'Upload cert.',
      actionGuidanceAr: 'أرفق الشهادة.',
      severity: 'critical',
    };
    const lawsWithExtra = [extraLaw, ...INITIAL_CUSTOMS_LAWS];
    // Industrial HS 8544.49 must NOT trigger a phytosanitary missing-doc alert even for REG-UPD-99
    const evIndustrial = evaluateShipmentCompliance(demoUae, lawsWithExtra, '2026-12-10');
    const alertsIndustrial = buildSystemAlertsForShipment(demoUae, evIndustrial, lawsWithExtra);
    expect(alertsIndustrial.some((a) => a.group === 'UNFIXED_ERROR' && a.descriptionAr.includes('الشهادة الصحية'))).toBe(false);
    expect(evIndustrial.missingRequiredDocs).not.toContain('phytosanitary_cert');

    // Agricultural HS 0805.10 SHOULD trigger the REG-UPD-99 missing-doc alert with UAE authority attribution
    const agriUae = {
      ...demoUae,
      fields: {
        ...demoUae.fields,
        hsCode: '0805.10',
        goodsDescriptionEn: 'Fresh Valencia Oranges',
        goodsDescriptionAr: 'برتقال فالنسيا طازج',
      },
    };
    const ev = evaluateShipmentCompliance(agriUae, lawsWithExtra, '2026-12-10');
    const alerts = buildSystemAlertsForShipment(agriUae, ev, lawsWithExtra);
    const upd99Alert = alerts.find((a) => a.ruleId === 'REG-UPD-99' && a.group === 'LAW_UPDATE');
    expect(upd99Alert?.countryAr).toBe('الإمارات العربية المتحدة');
    expect(upd99Alert?.authorityAr).toContain('جمارك دبي');

    const missingAlert = alerts.find((a) => a.group === 'UNFIXED_ERROR' && a.descriptionAr.includes('المرجع التنظيمي'));
    expect(missingAlert).toBeDefined();
    expect(missingAlert?.countryAr).toBe('الإمارات العربية المتحدة');

    // 4. Temporal validity (validFrom, validTo, supersedesRuleId)
    const oldRule: CustomsLawRule = {
      ruleId: 'AE-OLD-2025',
      jurisdiction: 'UAE',
      titleEn: 'Old Rule 2025',
      titleAr: 'قاعدة قديمة 2025',
      hsPrefixes: ['85'],
      destinationCountries: ['UAE'],
      effectiveDate: '2025-01-01',
      validFrom: '2025-01-01',
      validTo: '2026-06-30',
      lastUpdated: '2025-01-01',
      isRecentUpdate: false,
      updateSummaryEn: 'Old',
      updateSummaryAr: 'قديم',
      requiredDocs: ['commercial_invoice'],
      actionGuidanceEn: 'Old',
      actionGuidanceAr: 'قديم',
      severity: 'info',
    };
    const futureRule: CustomsLawRule = {
      ...oldRule,
      ruleId: 'AE-FUTURE-2028',
      validFrom: '2028-01-01',
      validTo: undefined,
    };
    const activeReplacement: CustomsLawRule = {
      ...oldRule,
      ruleId: 'AE-NEW-2026',
      validFrom: '2026-01-01',
      validTo: undefined,
      supersedesRuleId: 'AE-BASE-2026',
    };
    const baseSuperseded: CustomsLawRule = {
      ...oldRule,
      ruleId: 'AE-BASE-2026',
      validFrom: '2026-01-01',
      validTo: undefined,
    };
    const shipmentFields2026 = { ...demoUae.fields, etdDate: '2026-12-10', hsCode: '8544.49' };
    expect(isRuleTemporallyValidForShipment(oldRule, shipmentFields2026)).toBe(false);
    expect(isRuleTemporallyValidForShipment(futureRule, shipmentFields2026)).toBe(false);
    expect(isRuleTemporallyValidForShipment(activeReplacement, shipmentFields2026)).toBe(true);

    const matchedIds = matchApplicableLaws(shipmentFields2026, [
      oldRule,
      futureRule,
      baseSuperseded,
      activeReplacement,
    ]).map((l) => l.ruleId);
    expect(matchedIds).toEqual(['AE-NEW-2026']);
  });
});

describe('Offline Sanctions & Denied-Party Screening (UN SC / OFAC)', () => {
  it('parses UN OpenSanctions & OFAC CSVs, matches Arabic/English entities, and avoids false positives', () => {
    const unCsv = [
      '"id","schema","name","aliases","birth_date","countries","addresses","identifiers","sanctions","phones","emails","program_ids"',
      '"NK-1","LegalEntity","KOREA UNITED DEVELOPMENT BANK","","","kp","Pyongyang","","DPRK","","","UN-SC1718"',
      '"NK-2","Person","THARWAT SALAH SHIHATA","ثروت صالح شحاته","1960","eg","","","Al-Qaida","","","UN-SCISIL"',
    ].join('\n');

    const unEntries = parseOpenSanctionsCsv(unCsv, 'UN_SC');
    expect(unEntries.length).toBe(2);
    expect(unEntries[1].aliases).toContain('ثروت صالح شحاته');

    const ofacCsv = [
      '306,"BANCO NACIONAL DE CUBA",-0- ,"CUBA",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"a.k.a. \'BNC\'."',
      '555,"OCEAN MARITIME MANAGEMENT COMPANY",-0- ,"DPRK",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0-',
    ].join('\n');
    const ofacEntries = parseOfacSdnCsv(ofacCsv);
    expect(ofacEntries.length).toBe(2);
    expect(ofacEntries[0].aliases).toContain('BNC');

    const snapshot = buildSanctionsSnapshot([...unEntries, ...ofacEntries], ['UN_SC', 'OFAC_SDN']);
    expect(snapshot.checksum).toMatch(/^sf-[0-9a-f]{16}$/);

    // Clear legitimate shipment
    const clearReport = screenShipmentAgainstSanctions(
      {
        exporterName: 'Nile Precision Cables S.A.E.',
        importerName: 'Al Futtaim Industrial Supply LLC',
        vesselName: 'M/V PACIFIC TRADER',
      },
      snapshot
    );
    expect(clearReport.status).toBe('CLEAR');
    expect(clearReport.matches.length).toBe(0);

    // Exact match with Arabic normalized alias
    expect(normalizeEntityName('ثروت صالح شحاتة')).toBe(normalizeEntityName('ثروت صالح شحاته'));
    const arHit = screenShipmentAgainstSanctions(
      {
        exporterName: 'ثروت صالح شحاتة',
        importerName: 'Al Futtaim Industrial Supply LLC',
      },
      snapshot
    );
    expect(arHit.status).toBe('REVIEW_REQUIRED');
    expect(arHit.matches[0].source).toBe('UN_SC');
    expect(arHit.matches[0].score).toBe(1);

    // Fuzzy/exact match with OFAC entity including legal suffix normalization
    const ofacHit = screenShipmentAgainstSanctions(
      {
        exporterName: 'Ocean Maritime Management Co., Ltd.',
        importerName: 'Global Supply LLC',
      },
      snapshot
    );
    expect(ofacHit.status).toBe('REVIEW_REQUIRED');
    expect(ofacHit.matches[0].source).toBe('OFAC_SDN');
    expect(ofacHit.matches[0].score).toBeGreaterThanOrEqual(0.9);
  });
});

describe('East Asia, South Asia & Eurasia Laws + L/C UCP 600 Discrepancy Checker', () => {
  it('matches China, India, South Korea, and Russia customs rules with country & authority resolution', () => {
    const [base] = createDemoShipments(new Date('2026-12-10T00:00:00Z'));

    // China -> UAE (HS 8544.49) should include CN-GACC-EXPORT-2026
    const cnExp = matchApplicableLaws(
      { ...base.fields, originCountry: 'China', destinationCountry: 'UAE', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(cnExp.some((r) => r.ruleId === 'CN-GACC-EXPORT-2026')).toBe(true);

    // Egypt -> China (HS 8544.49) should include CN-GACC-IMPORT-CCC-2026
    const cnImp = matchApplicableLaws(
      { ...base.fields, originCountry: 'Egypt', destinationCountry: 'China', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(cnImp.some((r) => r.ruleId === 'CN-GACC-IMPORT-CCC-2026')).toBe(true);

    // Egypt -> China (HS 0805.10 oranges) should include CN-GACC-AGRI-2026 (CIFER)
    const cnAgri = matchApplicableLaws(
      { ...base.fields, originCountry: 'Egypt', destinationCountry: 'China', hsCode: '0805.10' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(cnAgri.some((r) => r.ruleId === 'CN-GACC-AGRI-2026')).toBe(true);

    // India physical export & import (BIS)
    const inExp = matchApplicableLaws(
      { ...base.fields, originCountry: 'India', destinationCountry: 'UAE', hsCode: '8544.49', isServiceInvoice: false },
      INITIAL_CUSTOMS_LAWS
    );
    expect(inExp.some((r) => r.ruleId === 'IN-CBIC-ICEGATE-EXPORT-2026')).toBe(true);

    const inImp = matchApplicableLaws(
      { ...base.fields, originCountry: 'Egypt', destinationCountry: 'India', hsCode: '8544.49', isServiceInvoice: false },
      INITIAL_CUSTOMS_LAWS
    );
    expect(inImp.some((r) => r.ruleId === 'IN-CBIC-IMPORT-BIS-2026')).toBe(true);

    // South Korea export & KC import
    const krExp = matchApplicableLaws(
      { ...base.fields, originCountry: 'South Korea', destinationCountry: 'Egypt', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(krExp.some((r) => r.ruleId === 'KR-KCS-EXPORT-2026')).toBe(true);

    const krImp = matchApplicableLaws(
      { ...base.fields, originCountry: 'Egypt', destinationCountry: 'South Korea', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(krImp.some((r) => r.ruleId === 'KR-KCS-IMPORT-KC-2026')).toBe(true);

    // Russia export & EAEU EAC import
    const ruExp = matchApplicableLaws(
      { ...base.fields, originCountry: 'Russia', destinationCountry: 'Egypt', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(ruExp.some((r) => r.ruleId === 'RU-FTS-EXPORT-2026')).toBe(true);

    const ruImp = matchApplicableLaws(
      { ...base.fields, originCountry: 'China', destinationCountry: 'Russia', hsCode: '8544.49' },
      INITIAL_CUSTOMS_LAWS
    );
    expect(ruImp.some((r) => r.ruleId === 'RU-FTS-EAEU-EAC-2026')).toBe(true);

    // Alert country & authority resolver
    expect(
      resolveRuleCountryAndAuthority({
        ruleId: 'CN-GACC-IMPORT-CCC-2026',
        jurisdiction: 'China (GACC / SAMR)',
        destinationCountries: ['China'],
        titleEn: 'CCC',
        updateSummaryEn: '',
      }).countryAr
    ).toBe('الصين');
    expect(
      resolveRuleCountryAndAuthority({
        ruleId: 'KR-KCS-IMPORT-KC-2026',
        jurisdiction: 'South Korea (KCS)',
        destinationCountries: ['South Korea'],
        titleEn: 'KC',
        updateSummaryEn: '',
      }).countryAr
    ).toBe('كوريا الجنوبية');
    expect(
      resolveRuleCountryAndAuthority({
        ruleId: 'RU-FTS-EAEU-EAC-2026',
        jurisdiction: 'Russia / EAEU (FTS)',
        destinationCountries: ['Russia'],
        titleEn: 'EAC',
        updateSummaryEn: '',
      }).countryAr
    ).toContain('روسيا');
  });

  it('parses SWIFT MT700 L/C messages and detects UCP 600 discrepancies offline', () => {
    const [demoUae] = createDemoShipments(new Date('2026-12-25T00:00:00Z'));

    const swift = [
      ':20:LC2026-99881',
      ':31D:270125DUBAI',
      ':32B:USD64200,00',
      ':39A:05/05',
      ':44C:270110',
      ':44E:Alexandria Port (EGALY)',
      ':44F:Jebel Ali Port (AEJEA)',
      ':45A:CIF Insulated Copper Power Cables 1kV',
      ':50:Al Futtaim Industrial Supply LLC',
      ':59:Nile Precision Cables S.A.E.',
    ].join('\n');

    const parsed = parseLcText(swift);
    expect(parsed.lcNumber).toBe('LC2026-99881');
    expect(parsed.currency).toBe('USD');
    expect(parsed.amount).toBe(64200);
    expect(parsed.tolerancePct).toBe(5);
    expect(parsed.latestShipmentDate).toBe('2027-01-10');
    expect(parsed.expiryDate).toBe('2027-01-25');
    expect(parsed.incoterms).toBe('CIF');

    const cleanTerms = { ...createEmptyLcTerms(), ...parsed };
    const cleanReport = evaluateLcCompliance(cleanTerms, demoUae.fields);
    expect(cleanReport.status).toBe('CLEAN');
    expect(cleanReport.discrepancies.length).toBe(0);

    // Introduce multiple UCP 600 discrepancies
    const brokenTerms = {
      ...cleanTerms,
      currency: 'EUR',
      amount: 50000,
      tolerancePct: 0,
      latestShipmentDate: '2026-12-20',
      portOfDischarge: 'Rotterdam Port (NLRTM)',
      beneficiary: 'Completely Different Exporter Ltd',
    };
    const badReport = evaluateLcCompliance(brokenTerms, demoUae.fields);
    expect(badReport.status).toBe('DISCREPANCIES_FOUND');
    expect(badReport.criticalCount).toBeGreaterThanOrEqual(5);
    expect(badReport.discrepancies.some((d) => d.id === 'lc-currency')).toBe(true);
    expect(badReport.discrepancies.some((d) => d.id === 'lc-amount-over')).toBe(true);
    expect(badReport.discrepancies.some((d) => d.id === 'lc-late-shipment')).toBe(true);
    expect(badReport.discrepancies.some((d) => d.id === 'lc-pod')).toBe(true);
    expect(badReport.discrepancies.some((d) => d.id === 'lc-beneficiary')).toBe(true);
  });
});

describe('Port-Aware Shipment Classification, Legal Exemptions & Stale Law Sanitizer', () => {
  it('classifies Egypt export (EGALY -> AEJEA, HS 8544.49) accurately and exempts quarantine, import ACID, SABER, and EUR.1', () => {
    const [uae] = createDemoShipments(new Date('2026-12-10T00:00:00Z'));
    const profile = buildShipmentLegalProfile(uae.fields);
    expect(profile.tradeDirection).toBe('EXPORT_FROM_EGYPT');
    expect(profile.cargoClass).toBe('INDUSTRIAL_ELECTRICAL');
    expect(profile.transportMode).toBe('SEA');
    expect(profile.originCountryCode).toBe('EG');
    expect(profile.destinationCountryCode).toBe('AE');
    expect(profile.isAgriFood).toBe(false);
    expect(profile.isAcidImportRequired).toBe(false);
    expect(profile.isSaberRequired).toBe(false);
    expect(profile.isEur1RexRequired).toBe(false);
    const exemptCats = profile.exemptDocs.map((d) => d.category);
    expect(exemptCats).toContain('phytosanitary_cert');
    expect(exemptCats).toContain('saber_conformity');
    expect(exemptCats).toContain('eur1_rex_declaration');

    const laws = matchApplicableLaws(uae.fields, INITIAL_CUSTOMS_LAWS);
    expect(laws.some((l) => l.ruleId === 'EG-EXPORT-2026-01')).toBe(true);
    expect(laws.some((l) => l.ruleId === 'UAE-GCC-PAFTA-2026')).toBe(true);
    expect(laws.some((l) => l.ruleId === 'EG-ACI-2026-01')).toBe(false);
    expect(laws.some((l) => l.ruleId === 'AGRI-PHYTO-2026-04')).toBe(false);
  });

  it('infers countries from port LOCODEs even when country names are omitted and enforces import ACID only for Egypt imports', () => {
    const egImport = createBlankShipment();
    egImport.fields.regime = 'COMMERCIAL_IMPORT';
    egImport.fields.originCountry = '';
    egImport.fields.originPort = 'Shanghai Port (CNSHA)';
    egImport.fields.destinationCountry = '';
    egImport.fields.destinationPort = 'Alexandria Port (EGALY)';
    egImport.fields.hsCode = '8544.49';
    const profile = buildShipmentLegalProfile(egImport.fields);
    expect(profile.originCountryCode).toBe('CN');
    expect(profile.destinationCountryCode).toBe('EG');
    expect(profile.tradeDirection).toBe('IMPORT_TO_EGYPT');
    expect(profile.isAcidImportRequired).toBe(true);
    const laws = matchApplicableLaws(egImport.fields, INITIAL_CUSTOMS_LAWS);
    expect(laws.some((l) => l.ruleId === 'EG-ACI-2026-01')).toBe(true);
    expect(laws.some((l) => l.ruleId === 'CN-GACC-EXPORT-2026')).toBe(true);
    expect(laws.some((l) => l.ruleId === 'EG-EXPORT-2026-01')).toBe(false);
    expect(laws.flatMap((l) => l.requiredDocs)).not.toContain('phytosanitary_cert');
  });

  it('differentiates agricultural vs non-regulated industrial, transit, and air shipments accurately', () => {
    const agri = createBlankShipment();
    agri.fields.regime = 'COMMERCIAL_EXPORT';
    agri.fields.originPort = 'Alexandria Port (EGALY)';
    agri.fields.destinationPort = 'Hamburg Port (DEHAM)';
    agri.fields.hsCode = '0805.10';
    expect(buildShipmentLegalProfile(agri.fields).isAgriFood).toBe(true);
    expect(
      matchApplicableLaws(agri.fields, INITIAL_CUSTOMS_LAWS).flatMap((l) => l.requiredDocs)
    ).toContain('phytosanitary_cert');

    const ksaPaper = createBlankShipment();
    ksaPaper.fields.regime = 'COMMERCIAL_EXPORT';
    ksaPaper.fields.originPort = 'Ain Sokhna (EGSOK)';
    ksaPaper.fields.destinationPort = 'Jeddah (SAJED)';
    ksaPaper.fields.hsCode = '4819.10';
    const ksaPaperProfile = buildShipmentLegalProfile(ksaPaper.fields);
    expect(ksaPaperProfile.isSaberRequired).toBe(false);
    expect(
      matchApplicableLaws(ksaPaper.fields, INITIAL_CUSTOMS_LAWS).flatMap((l) => l.requiredDocs)
    ).not.toContain('saber_conformity');

    const transit = createBlankShipment();
    transit.fields.regime = 'TRANSIT';
    transit.fields.originPort = 'CNSHA';
    transit.fields.destinationPort = 'EGPSD';
    transit.fields.hsCode = '8544.49';
    const transitProfile = buildShipmentLegalProfile(transit.fields);
    expect(transitProfile.tradeDirection).toBe('TRANSIT');
    expect(transitProfile.isAcidImportRequired).toBe(false);
    expect(
      matchApplicableLaws(transit.fields, INITIAL_CUSTOMS_LAWS).some(
        (l) => l.ruleId === 'EG-ACI-2026-01'
      )
    ).toBe(false);

    const airImport = createBlankShipment();
    airImport.fields.regime = 'COMMERCIAL_IMPORT';
    airImport.fields.originPort = 'Dubai Airport (AEDXB)';
    airImport.fields.destinationPort = 'Cairo Int Airport (EGCAI)';
    airImport.fields.hsCode = '8517.62';
    const airProfile = buildShipmentLegalProfile(airImport.fields);
    expect(airProfile.transportMode).toBe('AIR');
    expect(airProfile.destinationFilingEn).toContain('8h');
  });

  it('sanitizes stale persisted REG-UPD phytosanitary rules on industrial HS codes and upgrades legacy EG-ACI wildcard rule', () => {
    const staleToxicRules: CustomsLawRule[] = [
      {
        ruleId: 'REG-UPD-99',
        jurisdiction: 'UAE',
        titleEn: 'Old Emergency Rule',
        titleAr: 'قاعدة قديمة خاطئة',
        hsPrefixes: ['85'],
        cargoScope: 'physical',
        destinationCountries: ['UAE'],
        effectiveDate: '2026-12-01',
        lastUpdated: '2026-12-01',
        isRecentUpdate: true,
        updateSummaryEn: 'Erroneous phyto rule for HS 85.',
        updateSummaryAr: 'قاعدة حجر زراعي خاطئة للبند 85.',
        requiredDocs: ['certificate_of_origin', 'phytosanitary_cert'],
        actionGuidanceEn: 'Upload phyto.',
        actionGuidanceAr: 'ارفع شهادة زراعية.',
        severity: 'critical',
      },
      {
        ruleId: 'EG-ACI-2026-01',
        jurisdiction: 'Egypt Export',
        jurisdictionRole: 'export',
        titleEn: 'Legacy wildcard ACID rule',
        titleAr: 'قاعدة قديمة',
        hsPrefixes: ['*'],
        originCountries: ['Egypt', '*'],
        destinationCountries: ['*'],
        effectiveDate: '2026-01-01',
        lastUpdated: '2026-01-01',
        isRecentUpdate: false,
        updateSummaryEn: '',
        updateSummaryAr: '',
        requiredDocs: ['customs_declaration'],
        actionGuidanceEn: '',
        actionGuidanceAr: '',
        severity: 'critical',
      },
    ];

    const res = sanitizeCustomsLaws(staleToxicRules);
    expect(res.modified).toBe(true);
    expect(res.laws.some((r) => r.ruleId === 'REG-UPD-99')).toBe(false);
    expect(res.laws.some((r) => r.ruleId === 'EG-EXPORT-2026-01')).toBe(true);
    const upgradedAci = res.laws.find((r) => r.ruleId === 'EG-ACI-2026-01')!;
    expect(upgradedAci.jurisdictionRole).toBe('import');
    expect(upgradedAci.destinationCountries).toEqual(['Egypt', 'EG']);
  });

  it('scopes v2026.12-regulatory-sync DRAFT-* rules accurately so TF-EG-UAE-2026-001 never gets import ACI, transit, or phytosanitary requirements', () => {
    const initial = createInitialRulePackState();
    const { nextState: activated } = approveAndActivateDraftPack(initial, 'Compliance Officer');
    const [uae] = createDemoShipments(new Date('2026-12-10T00:00:00Z'));

    // 1. Egypt -> UAE industrial sea export under v2026.12-regulatory-sync:
    //    NO import ACI, NO transit circular, NO phytosanitary cert, full 12-digit HS -> READY 100% (5/5 docs complete!)
    const uaeEv = evaluateShipmentCompliance(uae, activated.activeLaws, '2026-12-10');
    const matchedIds = uaeEv.matchedLaws.map((l) => l.ruleId);
    expect(matchedIds).toContain('EG-EXPORT-2026-01');
    expect(matchedIds).toContain('VAL-NAFEZAH-ORIGIN-2026');
    expect(matchedIds).toContain('UAE-GCC-PAFTA-2026');
    expect(matchedIds).toContain('DRAFT-AE-ICP-12DIGIT-HS-2025');
    expect(matchedIds).not.toContain('DRAFT-EG-ECA-ACI-AIR-2026');
    expect(matchedIds).not.toContain('DRAFT-EG-ECA-TRANSIT-CIRC19-2026');
    expect(matchedIds).not.toContain('DRAFT-INTL-WCO-IPPC-UN-2026');
    expect(uaeEv.missingRequiredDocs).toEqual([]);
    expect(uaeEv.verdict).toBe('READY');
    expect(uaeEv.scorePercent).toBe(100);
    expect(uaeEv.matchedLaws.flatMap((l) => l.requiredDocs)).not.toContain('phytosanitary_cert');

    // 2. Egypt IMPORT (China -> Alexandria) SHOULD match DRAFT-EG-ECA-ACI-AIR-2026
    const egyptImportFields = {
      ...uae.fields,
      regime: 'COMMERCIAL_IMPORT' as const,
      originCountry: 'China',
      originPort: 'Shanghai Port (CNSHA)',
      destinationCountry: 'Egypt',
      destinationPort: 'Alexandria Port (EGALY)',
    };
    const egImportIds = matchApplicableLaws(egyptImportFields, activated.activeLaws).map((r) => r.ruleId);
    expect(egImportIds).toContain('DRAFT-EG-ECA-ACI-AIR-2026');
    expect(egImportIds).not.toContain('DRAFT-EG-ECA-TRANSIT-CIRC19-2026');

    // 3. Indirect TRANSIT SHOULD match DRAFT-EG-ECA-TRANSIT-CIRC19-2026 and NOT import ACI
    const transitIds = matchApplicableLaws(
      { ...uae.fields, regime: 'TRANSIT' as const },
      activated.activeLaws
    ).map((r) => r.ruleId);
    expect(transitIds).toContain('DRAFT-EG-ECA-TRANSIT-CIRC19-2026');
    expect(transitIds).not.toContain('DRAFT-EG-ECA-ACI-AIR-2026');

    // 4. Agricultural cargo (HS 0805.10) SHOULD match DRAFT-INTL-WCO-IPPC-UN-2026
    const agriIds = matchApplicableLaws(
      { ...uae.fields, hsCode: '0805.10', goodsDescriptionEn: 'Fresh Oranges' },
      activated.activeLaws
    ).map((r) => r.ruleId);
    expect(agriIds).toContain('DRAFT-INTL-WCO-IPPC-UN-2026');

    // 5. sanitizeCustomsLaws repairs legacy persisted DRAFT-* rules from localStorage / IndexedDB
    const legacyDraftRules: CustomsLawRule[] = [
      {
        ruleId: 'DRAFT-EG-ECA-ACI-AIR-2026',
        jurisdiction: 'Egypt',
        jurisdictionRole: 'export',
        titleEn: 'Old Draft ACI',
        titleAr: 'قديم',
        hsPrefixes: ['*'],
        originCountries: ['Egypt', 'EG'],
        destinationCountries: ['*'],
        cargoScope: 'physical',
        effectiveDate: '2026-01-01',
        lastUpdated: '2026-12-18',
        isRecentUpdate: true,
        updateSummaryEn: '',
        updateSummaryAr: '',
        requiredDocs: ['commercial_invoice', 'customs_declaration'],
        actionGuidanceEn: '',
        actionGuidanceAr: '',
        severity: 'critical',
      },
      {
        ruleId: 'DRAFT-EG-ECA-TRANSIT-CIRC19-2026',
        jurisdiction: 'Egypt',
        jurisdictionRole: 'cross_border',
        titleEn: 'Old Draft Transit',
        titleAr: 'قديم',
        hsPrefixes: ['*'],
        originCountries: ['*'],
        destinationCountries: ['*'],
        effectiveDate: '2026-01-01',
        lastUpdated: '2026-12-18',
        isRecentUpdate: true,
        updateSummaryEn: '',
        updateSummaryAr: '',
        requiredDocs: ['bill_of_lading'],
        actionGuidanceEn: '',
        actionGuidanceAr: '',
        severity: 'info',
      },
      {
        ruleId: 'DRAFT-INTL-WCO-IPPC-UN-2026',
        jurisdiction: 'Global',
        jurisdictionRole: 'cross_border',
        titleEn: 'Old Draft IPPC',
        titleAr: 'قديم',
        hsPrefixes: ['*'],
        originCountries: ['*'],
        destinationCountries: ['*'],
        effectiveDate: '2026-01-01',
        lastUpdated: '2026-12-18',
        isRecentUpdate: true,
        updateSummaryEn: '',
        updateSummaryAr: '',
        requiredDocs: ['phytosanitary_cert'],
        actionGuidanceEn: '',
        actionGuidanceAr: '',
        severity: 'info',
      },
    ];
    const repaired = sanitizeCustomsLaws(legacyDraftRules);
    expect(repaired.modified).toBe(true);
    const repairedAci = repaired.laws.find((r) => r.ruleId === 'DRAFT-EG-ECA-ACI-AIR-2026')!;
    expect(repairedAci.jurisdictionRole).toBe('import');
    expect(repairedAci.destinationCountries).toEqual(['Egypt', 'EG']);
    expect(repairedAci.regimeScope).toEqual(['COMMERCIAL_IMPORT']);
    const repairedTransit = repaired.laws.find((r) => r.ruleId === 'DRAFT-EG-ECA-TRANSIT-CIRC19-2026')!;
    expect(repairedTransit.regimeScope).toEqual(['TRANSIT']);
    const repairedIppc = repaired.laws.find((r) => r.ruleId === 'DRAFT-INTL-WCO-IPPC-UN-2026')!;
    expect(repairedIppc.hsPrefixes).not.toContain('*');
    expect(repairedIppc.hsPrefixes).toContain('08');
    expect(repairedIppc.hsPrefixes).not.toContain('85');
  });

  it('keeps New Blank Shipment genuinely empty with 0 matched laws, 0 missing docs, 0% score, and no premature Egypt/exempt assumptions', () => {
    const blank = createBlankShipment(new Date('2027-01-01T00:00:00Z'));
    expect(blank.fields.originCountry).toBe('');
    expect(blank.fields.destinationCountry).toBe('');
    expect(blank.fields.incoterms).toBe('');
    expect(blank.fields.invoiceCurrency).toBe('');
    expect(blank.fields.etdDate).toBe('');
    expect(blank.fields.etaDate).toBe('');
    expect(blank.fields.docCutoffDate).toBe('');
    expect(blank.documents.every((d) => !d.required && !d.present)).toBe(true);

    const ev = evaluateShipmentCompliance(blank, INITIAL_CUSTOMS_LAWS, '2027-01-01');
    expect(ev.matchedLaws).toEqual([]);
    expect(ev.missingRequiredDocs).toEqual([]);
    expect(ev.scorePercent).toBe(0);
    expect(ev.canSpecialistApprove).toBe(false);
    expect(ev.issues.map((i) => i.code)).toEqual(['AWAITING_INTAKE']);
    expect(ev.issues[0].severity).toBe('info');
    expect(ev.shipmentProfile?.originCountryCode).toBeNull();
    expect(ev.shipmentProfile?.destinationCountryCode).toBeNull();
    expect(ev.shipmentProfile?.directionLabelEn).toContain('Awaiting');
    expect(ev.shipmentProfile?.cargoLabelEn).toContain('Awaiting');
    expect(ev.shipmentProfile?.transportLabelEn).toContain('Awaiting');
    expect(ev.shipmentProfile?.exemptDocs).toEqual([]);

    // As soon as real data is entered, full legal matching activates immediately
    const populated = {
      ...blank,
      fields: {
        ...blank.fields,
        regime: 'COMMERCIAL_EXPORT' as const,
        originCountry: 'Egypt',
        originPort: 'Alexandria Port (EGALY)',
        destinationCountry: 'UAE',
        destinationPort: 'Jebel Ali Port (AEJEA)',
        hsCode: '8544.49.00.00.00',
      },
    };
    const activeEv = evaluateShipmentCompliance(populated, INITIAL_CUSTOMS_LAWS, '2027-01-01');
    expect(activeEv.issues.some((i) => i.code === 'AWAITING_INTAKE')).toBe(false);
    expect(activeEv.matchedLaws.some((l) => l.ruleId === 'EG-EXPORT-2026-01')).toBe(true);
    expect(activeEv.missingRequiredDocs.length).toBeGreaterThan(0);
  });
});

