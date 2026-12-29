import {
  DocumentSegment,
  EntityDocsSummary,
  FieldProvenanceEntry,
  OcrGateStatus,
  ShipmentBlGroup,
  ShipmentFields,
  TradeRegime,
} from '../types/tradeflow';

export interface ShipmentExtractionCandidate {
  fileName: string;
  pageNumber: number;
  rawText: string;
  blNumber?: string;
  vesselName?: string;
  invoiceNumber?: string;
  netWeightKg?: number;
  grossWeightKg?: number;
  freeZoneFormRef?: string;
  extractedFieldCount?: number;
}

const POS_NOISE_PATTERNS = [
  /\b(pos|terminal|cashier|shift|z-?report|receipt\s*#|merchant\s*id)\b/i,
  /(ماكينة|إيصال|وردية|أمين الصندوق)/,
];

const ALLOWED_TEXT_NOISE_REGEX =
  /[^\x20-\x7E\u00A3\u00A5\u00A9\u00AE\u00B0\u00D7\u0600-\u06FF\u200C-\u200F\u2010-\u2027\u202A-\u202E\u2066-\u2069\u20AC\u20B9\u2122\uFB50-\uFDFF\uFE70-\uFEFF\s.,:/\-()]/g;

const FONT_STREAM_NOISE = [
  /opentype layout logic/i,
  /copyright\s*(?:\(c\)|©)?.*hancock/i,
  ALLOWED_TEXT_NOISE_REGEX,
];

const PDF_METADATA_NOISE_PATTERNS = [
  /\badobe\s+acrobat\b/i,
  /\bacrobat\s+distiller\b/i,
  /\b(?:pdfium|ghostscript|foxit\s+pdf|quartz\s+pdfcontext|pypdf|reportlab\s+pdf)\b/i,
  /\/(?:Producer|Creator|ModDate|CreationDate|Metadata)\b/i,
  /\bD:(?:19|20)\d{6,12}(?:[+\-Z]\d{2}'?\d{2}'?)?/i,
];

export function sanitizeShipmentExtraction(input: ShipmentExtractionCandidate) {
  const text = input.rawText ?? '';
  const nonPrintableMatches = text.match(ALLOWED_TEXT_NOISE_REGEX) ?? [];
  const noiseRatio = text.length === 0 ? 1 : nonPrintableMatches.length / text.length;

  const looksLikeFontStream =
    FONT_STREAM_NOISE[0].test(text) ||
    FONT_STREAM_NOISE[1].test(text) ||
    PDF_METADATA_NOISE_PATTERNS.some((rx) => rx.test(text));
  const looksLikePosReceipt = POS_NOISE_PATTERNS.some((rx) => rx.test(text));

  const hasCoreShipmentKey = Boolean(
    input.blNumber || input.freeZoneFormRef || input.invoiceNumber || input.vesselName
  );
  const hasRichShipmentFields =
    !looksLikeFontStream &&
    !looksLikePosReceipt &&
    noiseRatio <= 0.15 &&
    (input.extractedFieldCount ?? 0) >= 3;

  const corrupted =
    looksLikeFontStream || noiseRatio > 0.25 || (!hasCoreShipmentKey && !hasRichShipmentFields);

  return {
    fileName: input.fileName,
    pageNumber: input.pageNumber,
    quarantinedAsPosReceipt: looksLikePosReceipt && !hasCoreShipmentKey,
    quarantinedAsCorrupted: looksLikeFontStream || noiseRatio > 0.25,
    gateStatus: corrupted
      ? ('OCR_CORRUPTED_REPROCESS_REQUIRED' as const)
      : ('READY_FOR_MATCH' as const),
    noiseRatio: Number(noiseRatio.toFixed(3)),
    cleanedPreview: corrupted
      ? ''
      : text.replace(ALLOWED_TEXT_NOISE_REGEX, ' ').replace(/\s+/g, ' ').slice(0, 400),
  };
}

export function stripFontLicenseNoiseLines(text: string): string {
  if (!text) return '';
  return text
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/opentype layout logic/i.test(line) &&
        !/copyright\s*(?:\(c\)|©)?.*(?:hancock|monotype|adobe|linotype|font)/i.test(line) &&
        !/all rights reserved\.?\s*typeface/i.test(line) &&
        !PDF_METADATA_NOISE_PATTERNS.some((rx) => rx.test(line))
    )
    .join('\n')
    .trim();
}

export function hasPosReceiptNoise(text: string): boolean {
  return POS_NOISE_PATTERNS.some((rx) => rx.test(text));
}

export function hasFontStreamNoise(text: string): boolean {
  return (
    FONT_STREAM_NOISE[0].test(text) ||
    FONT_STREAM_NOISE[1].test(text) ||
    PDF_METADATA_NOISE_PATTERNS.some((rx) => rx.test(text))
  );
}

/** Strict isolated shipment field dictionary keys */
export const ISOLATED_SHIPMENT_DICTIONARY_KEYS = [
  'bl_number',
  'vessel_name',
  'port_of_loading',
  'port_of_discharge',
  'origin_country',
  'destination_country',
  'hs_codes',
  'commodity_description',
  'package_count',
  'net_weight_kg',
  'gross_weight_kg',
  'invoice_number',
  'acid_or_lc',
  'free_zone_form_ref',
  'entity_docs',
] as const;

export type IsolatedShipmentKey = (typeof ISOLATED_SHIPMENT_DICTIONARY_KEYS)[number];

export interface IsolatedShipmentDictionaryRecord {
  bl_number?: string;
  vessel_name?: string;
  port_of_loading?: string;
  port_of_discharge?: string;
  origin_country?: string;
  destination_country?: string;
  hs_codes?: string[];
  commodity_description?: string;
  package_count?: number;
  net_weight_kg?: number;
  gross_weight_kg?: number;
  invoice_number?: string;
  acid_or_lc?: string;
  free_zone_form_ref?: string;
  entity_docs: EntityDocsSummary;
  provenance: Partial<Record<IsolatedShipmentKey, FieldProvenanceEntry[]>>;
}

export function mapShipmentFieldsToIsolatedDictionary(
  fields: ShipmentFields,
  provenanceByField?: Partial<Record<keyof ShipmentFields, FieldProvenanceEntry[]>>,
  defaultSource: FieldProvenanceEntry = { fileName: 'Active Shipment', pageNumber: 1 }
): IsolatedShipmentDictionaryRecord {
  const prov: Partial<Record<IsolatedShipmentKey, FieldProvenanceEntry[]>> = {};
  const setProv = (dictKey: IsolatedShipmentKey, fieldKey: keyof ShipmentFields) => {
    const entries = provenanceByField?.[fieldKey];
    if (entries && entries.length > 0) {
      prov[dictKey] = entries;
    } else {
      const v = fields[fieldKey];
      if (v !== undefined && v !== null && v !== '' && v !== false) {
        prov[dictKey] = [defaultSource];
      }
    }
  };

  setProv('bl_number', 'blNumber');
  setProv('vessel_name', 'vesselName');
  setProv('port_of_loading', 'originPort');
  setProv('port_of_discharge', 'destinationPort');
  setProv('origin_country', 'originCountry');
  setProv('destination_country', 'destinationCountry');
  setProv('hs_codes', 'hsCode');
  setProv('commodity_description', 'goodsDescriptionEn');
  setProv('package_count', 'packagesCount');
  setProv('net_weight_kg', 'netWeightKg');
  setProv('gross_weight_kg', 'grossWeightKg');
  setProv('invoice_number', 'invoiceNumber');
  setProv('acid_or_lc', 'acidOrLc');
  setProv('free_zone_form_ref', 'freeZoneFormRef');

  const hsList = fields.hsCode
    ? fields.hsCode
        .split(/[,;/\s]+/)
        .map((s) => s.trim())
        .filter((s) => /\d{4}/.test(s))
    : [];

  return {
    bl_number: fields.blNumber || undefined,
    vessel_name: fields.vesselName || undefined,
    port_of_loading: fields.originPort || undefined,
    port_of_discharge: fields.destinationPort || undefined,
    origin_country: fields.originCountry || undefined,
    destination_country: fields.destinationCountry || undefined,
    hs_codes: hsList.length > 0 ? hsList : undefined,
    commodity_description: fields.goodsDescriptionEn || fields.goodsDescriptionAr || undefined,
    package_count: fields.packagesCount ?? undefined,
    net_weight_kg: fields.netWeightKg ?? undefined,
    gross_weight_kg: fields.grossWeightKg ?? undefined,
    invoice_number: fields.invoiceNumber || undefined,
    acid_or_lc: fields.acidOrLc || undefined,
    free_zone_form_ref: fields.freeZoneFormRef || undefined,
    entity_docs: fields.entityDocs ?? {
      poa: false,
      commercial_registry: false,
      tax_card: false,
      national_id: false,
    },
    provenance: prov,
  };
}

/** Detect entity documents (POA, Commercial Registry, Tax Card, National ID) */
export function extractEntityDocsFromText(text: string): EntityDocsSummary {
  const lower = text.toLowerCase();
  return {
    poa: /\b(?:poa|power\s+of\s+attorney|customs\s+authorization)\b|توكيل(?:\s+جمركي|\s+رسمي)?|تفويض\s+تخليص|الشهر\s*العقاري|بتخليص\s*و?\s*صرف\s*وسائل/i.test(
      lower
    ),
    commercial_registry:
      /\b(?:commercial\s+registr(?:y|ation)|cr\s*(?:no|#)|itda\.gov\.eg)\b|سجل\s*تجار[يى]|السجل\s*التجار[يى]|مستخرج\s*سجل|جهاز\s*تنمي[ةه]\s*التجار[ةه]|الادار[ةه]\s*المركزي[ةه]\s*للسجل/i.test(
        lower
      ),
    tax_card:
      /\b(?:tax\s*card|tax\s*registration\s*(?:no|id|card)|trn|16395)\b|this\s+card\s+should\s+be\s+used\s+by\s+the\s+tax\s*payer|tax\s*payer\s+or\s+his\s+legal\s+agent|nearest\s+tax\s+office|بطاق[ةه]\s*ضريبي[ةه]|البطاق[ةه]\s*الضريبي[ةه]|مصلح[ةه]\s*الضرائب|كود\s*النشاط|مأموري[ةه]\s*ضريبي[ةه]|ماموري[ةه]\s*ضريبي[ةه]/i.test(
        lower
      ),
    national_id:
      /\b(?:national\s*id|id\s*card\s*no)\b|بطاق[ةه]\s*(?:رقم\s*)?قومي|الرقم\s*القومي|بطاق[ةه]\s*تحقيق\s*الشخصي[ةه]/i.test(
        lower
      ),
  };
}

/** Detect shipment customs regime from extracted fields and text */
export function detectTradeRegime(
  rawText: string,
  fields: Partial<ShipmentFields>
): TradeRegime {
  if (
    fields.freeZoneFormRef ||
    /\b(?:law\s*(?:no\.?\s*)?72\s*(?:of\s*|\/)?\s*2017|free\s*zone(?:\s*import)?|gafi\s*free\s*zone|form\s*(?:no\.?\s*)?1\b|public\s*free\s*zone)\b|منطقة\s*حرة|المنطقة\s*الحرة|قانون\s*٧٢|قانون\s*72|استمارة\s*(?:١|1)|نموذج\s*(?:١|1)/i.test(
      rawText
    )
  ) {
    return 'FREE_ZONE_IMPORT';
  }
  if (fields.isServiceInvoice) {
    return 'SERVICE_EXPORT';
  }
  return 'COMMERCIAL_IMPORT';
}

/** Fuzzy entity matching for vessels, shipping lines, banks, and Free Zone companies */
function normalizeArabicLetters(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

const ENTITY_STOP_WORDS = new Set([
  'llc',
  'l.l.c',
  'ltd',
  'limited',
  'co',
  'company',
  'inc',
  'corp',
  'corporation',
  'gmbh',
  'pvt',
  'plc',
  'fzco',
  'fze',
  'fzllc',
  'sae',
  's.a.e',
  'the',
  'of',
  'for',
  'and',
  'al',
  'el',
  'bank',
  'شركة',
  'ش.م.م',
  'ذ.م.م',
  'للتجارة',
]);

const VESSEL_STOP_WORDS = new Set([
  'mv',
  'm.v',
  'm/v',
  'ss',
  'ms',
  'vsl',
  'vessel',
  'ship',
  'line',
  'lines',
  'shipping',
  'maritime',
  'container',
  'express',
  'الباخرة',
  'السفينة',
]);

export function normalizeEntityTokens(
  value: string,
  kind: 'vessel' | 'company' | 'bank' = 'company'
): string[] {
  const cleaned = normalizeArabicLetters(value.toLowerCase())
    .replace(/\b(?:m\/v|m\.v\.|s\/s|s\.a\.e\.?|l\.l\.c\.?|pvt\.?\s*ltd\.?)\b/gi, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const stopWords = kind === 'vessel' ? VESSEL_STOP_WORDS : ENTITY_STOP_WORDS;
  const tokens = cleaned
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  return tokens.length > 0
    ? tokens
    : cleaned
        .split(' ')
        .map((t) => t.trim())
        .filter(Boolean);
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function fuzzyMatchEntities(
  a: string,
  b: string,
  kind: 'vessel' | 'company' | 'bank' = 'company'
): {
  matched: boolean;
  score: number;
  normalizedA: string;
  normalizedB: string;
} {
  const tokensA = normalizeEntityTokens(a, kind);
  const tokensB = normalizeEntityTokens(b, kind);
  const normalizedA = tokensA.join(' ');
  const normalizedB = tokensB.join(' ');

  if (!normalizedA || !normalizedB) {
    return { matched: false, score: 0, normalizedA, normalizedB };
  }
  if (normalizedA === normalizedB) {
    return { matched: true, score: 1, normalizedA, normalizedB };
  }

  // Known shipping-line / bank abbreviations
  const aliases: Record<string, string> = {
    nbe: 'national bank egypt',
    cib: 'commercial international bank',
    msc: 'mediterranean shipping',
    cma: 'cma cgm',
    maersk: 'maersk',
  };
  const resolvedA = aliases[normalizedA] || normalizedA;
  const resolvedB = aliases[normalizedB] || normalizedB;
  if (resolvedA === resolvedB) {
    return { matched: true, score: 0.96, normalizedA: resolvedA, normalizedB: resolvedB };
  }

  // Containment check when shorter has >= 1 strong token (e.g., "MAERSK" vs "MAERSK LINE EGYPT")
  if (
    (resolvedA.length >= 4 && resolvedB.includes(resolvedA)) ||
    (resolvedB.length >= 4 && resolvedA.includes(resolvedB))
  ) {
    return { matched: true, score: 0.88, normalizedA: resolvedA, normalizedB: resolvedB };
  }

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let matchCount = 0;
  for (const ta of setA) {
    for (const tb of setB) {
      if (ta === tb) {
        matchCount += 1;
        break;
      }
      if (ta.length >= 4 && tb.length >= 4 && levenshteinDistance(ta, tb) <= 1) {
        matchCount += 0.9;
        break;
      }
    }
  }

  const minLen = Math.max(1, Math.min(setA.size, setB.size));
  const unionLen = Math.max(1, new Set([...setA, ...setB]).size);
  const overlapRatio = matchCount / minLen;
  const jaccard = matchCount / unionLen;
  const maxDist = Math.max(resolvedA.length, resolvedB.length);
  const editSim = 1 - levenshteinDistance(resolvedA, resolvedB) / Math.max(1, maxDist);

  const score = Number(Math.max(jaccard, overlapRatio * 0.85, editSim).toFixed(3));
  const matched = jaccard >= 0.6 || (overlapRatio >= 0.8 && minLen >= 2) || editSim >= 0.84;

  return {
    matched,
    score,
    normalizedA: resolvedA,
    normalizedB: resolvedB,
  };
}

/** Deterministic FNV-1a 32-bit hash for page/packet deduplication */
export function computeContentHash(rawText: string): string {
  const normalized = rawText
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Deduplicate identical pages/packets by (contentHash + B/L or serial key) while keeping distinct B/Ls intact */
export function deduplicateSegmentsAndPages(segments: DocumentSegment[]): {
  uniqueSegments: DocumentSegment[];
  skippedDuplicates: Array<{ fileName: string; pageNumber: number; key: string }>;
} {
  const seen = new Set<string>();
  const uniqueSegments: DocumentSegment[] = [];
  const skippedDuplicates: Array<{ fileName: string; pageNumber: number; key: string }> = [];

  for (const seg of segments) {
    const hash = seg.contentHash || computeContentHash(seg.textSnippet || '');
    const serialKey = (
      seg.blNumber ||
      seg.extractedFields.blNumber ||
      seg.referenceNumber ||
      seg.extractedFields.invoiceNumber ||
      seg.extractedFields.freeZoneFormRef ||
      'NO_SERIAL'
    )
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase();

    const dedupKey = `${hash}::${serialKey}`;
    if (seen.has(dedupKey)) {
      skippedDuplicates.push({
        fileName: seg.sourceFileName || seg.pageOrSectionLabel,
        pageNumber: seg.pageNumber,
        key: dedupKey,
      });
      continue;
    }
    seen.add(dedupKey);
    uniqueSegments.push({ ...seg, contentHash: hash });
  }

  return { uniqueSegments, skippedDuplicates };
}

/**
 * Extracts a likely shipment / B/L code from a file name (e.g. "AEULPO2602.pdf" -> "AEULPO2602",
 * "AEULPO2604_9b5ec15c.pdf" -> "AEULPO2604") while ignoring generic names like "invoice.pdf".
 */
export function extractShipmentRefFromFileName(fileName?: string): string | undefined {
  if (!fileName) return undefined;
  const stem = fileName
    .replace(/\.[^.]+$/, '')
    .replace(/_[0-9a-f]{6,10}$/i, '')
    .trim();
  const match = stem.match(/\b([A-Z]{4,8}\d{3,10})\b/i);
  if (match) return match[1].toUpperCase();
  return undefined;
}

/** Group packet segments by B/L number (with filename fallback) & fuzzy vessel name before cross-checking */
export function groupSegmentsByBlAndVessel(segments: DocumentSegment[]): Array<{
  group: ShipmentBlGroup;
  segments: DocumentSegment[];
}> {
  if (segments.length === 0) return [];

  const cleanBl = (val?: string) =>
    val ? val.replace(/[^A-Z0-9]/gi, '').toUpperCase() : '';

  const effectiveBlOf = (seg: DocumentSegment): string =>
    cleanBl(seg.blNumber || seg.extractedFields.blNumber) ||
    cleanBl(extractShipmentRefFromFileName(seg.sourceFileName));

  const distinctBls = new Set<string>();
  for (const seg of segments) {
    const blClean = effectiveBlOf(seg);
    if (blClean) distinctBls.add(blClean);
  }

  // When 0 or 1 distinct B/L exists across the entire packet, keep all segments in one unified group
  if (distinctBls.size <= 1) {
    const firstWithBl = segments.find((s) => s.blNumber || s.extractedFields.blNumber);
    const firstWithFileRef = segments.find((s) => extractShipmentRefFromFileName(s.sourceFileName));
    const firstWithVessel = segments.find((s) => s.vesselName || s.extractedFields.vesselName);
    const firstWithGross = segments.find((s) => s.extractedFields.grossWeightKg != null);
    const firstWithNet = segments.find((s) => s.extractedFields.netWeightKg != null);
    const firstWithPkg = segments.find((s) => s.extractedFields.packagesCount != null);
    const blNumber =
      firstWithBl?.blNumber ||
      firstWithBl?.extractedFields.blNumber ||
      (firstWithFileRef ? extractShipmentRefFromFileName(firstWithFileRef.sourceFileName) : undefined) ||
      undefined;
    const vesselName =
      firstWithVessel?.vesselName || firstWithVessel?.extractedFields.vesselName || undefined;
    const blClean = cleanBl(blNumber);
    const groupKey =
      blClean ||
      (vesselName ? `VSL-${normalizeEntityTokens(vesselName, 'vessel').join('-')}` : 'PKT-1');

    return [
      {
        group: {
          groupKey,
          blNumber,
          vesselName,
          segmentCount: segments.length,
          pages: segments.map((s) => ({
            fileName: s.sourceFileName || s.pageOrSectionLabel,
            pageNumber: s.pageNumber || 1,
          })),
          grossWeightKg: firstWithGross?.extractedFields.grossWeightKg ?? undefined,
          netWeightKg: firstWithNet?.extractedFields.netWeightKg ?? undefined,
          packagesCount: firstWithPkg?.extractedFields.packagesCount ?? undefined,
        },
        segments,
      },
    ];
  }

  // Multiple distinct B/Ls detected: group each B/L strictly separately so distinct shipments
  // carried on the SAME vessel (e.g. MV. ANATOLIAN EAGLE carrying AEULPO2601..2604) NEVER mix!
  const groups: Array<{
    groupKey: string;
    blNumber?: string;
    vesselName?: string;
    invoiceNumbers: Set<string>;
    segments: DocumentSegment[];
  }> = [];

  for (const seg of segments) {
    const segBlExplicit = seg.blNumber || seg.extractedFields.blNumber;
    const segBlFile = extractShipmentRefFromFileName(seg.sourceFileName);
    const segBlRaw = segBlExplicit || segBlFile;
    const segBlClean = cleanBl(segBlRaw);
    const segVessel = (seg.vesselName || seg.extractedFields.vesselName || '').trim();
    const segInvClean = cleanBl(seg.extractedFields.invoiceNumber);

    let targetGroup = groups.find((g) => {
      if (segBlClean && g.blNumber) {
        return cleanBl(g.blNumber) === segBlClean;
      }
      if (!segBlClean && segInvClean && g.invoiceNumbers.has(segInvClean)) {
        return true;
      }
      if (!segBlClean && segVessel && g.vesselName) {
        return fuzzyMatchEntities(segVessel, g.vesselName, 'vessel').matched;
      }
      return false;
    });

    if (!targetGroup && !segBlClean && !segVessel && groups.length > 0) {
      targetGroup = groups[groups.length - 1];
    }

    if (!targetGroup) {
      const groupKey =
        segBlClean ||
        (segVessel
          ? `VSL-${normalizeEntityTokens(segVessel, 'vessel').join('-')}`
          : `PKT-${groups.length + 1}`);
      targetGroup = {
        groupKey,
        blNumber: segBlRaw || undefined,
        vesselName: segVessel || undefined,
        invoiceNumbers: new Set<string>(),
        segments: [],
      };
      groups.push(targetGroup);
    }

    if (!targetGroup.blNumber && segBlRaw) targetGroup.blNumber = segBlRaw;
    if (!targetGroup.vesselName && segVessel) targetGroup.vesselName = segVessel;
    if (segInvClean) targetGroup.invoiceNumbers.add(segInvClean);
    targetGroup.segments.push(seg);
  }

  return groups.map((g) => {
    const pages: FieldProvenanceEntry[] = g.segments.map((s) => ({
      fileName: s.sourceFileName || s.pageOrSectionLabel,
      pageNumber: s.pageNumber || 1,
    }));
    const firstWithGross = g.segments.find((s) => s.extractedFields.grossWeightKg != null);
    const firstWithNet = g.segments.find((s) => s.extractedFields.netWeightKg != null);
    const firstWithPkg = g.segments.find((s) => s.extractedFields.packagesCount != null);
    return {
      group: {
        groupKey: g.groupKey,
        blNumber: g.blNumber,
        vesselName: g.vesselName,
        segmentCount: g.segments.length,
        pages,
        grossWeightKg: firstWithGross?.extractedFields.grossWeightKg ?? undefined,
        netWeightKg: firstWithNet?.extractedFields.netWeightKg ?? undefined,
        packagesCount: firstWithPkg?.extractedFields.packagesCount ?? undefined,
      },
      segments: g.segments,
    };
  });
}

/** Otsu global thresholding helper for grayscale pixel arrays (0..255) */
export function computeOtsuThreshold(histogram: Uint32Array | number[], totalPixels: number): number {
  if (totalPixels <= 0) return 145;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * (histogram[i] || 0);
  let sumB = 0;
  let wB = 0;
  let maxVariance = -1;
  let threshold = 145;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t] || 0;
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;
    sumB += t * (histogram[t] || 0);
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVariance) {
      maxVariance = betweenVar;
      threshold = t;
    }
  }
  return Math.max(70, Math.min(210, threshold));
}

/** Score horizontal text-line row-projection variance (higher => clearer horizontal text lines) */
export function scoreHorizontalProjection(
  grayPixels: Uint8Array,
  width: number,
  height: number
): number {
  if (width <= 0 || height <= 0 || grayPixels.length < width * height) return 0;
  const rowMeans = new Float64Array(height);
  let totalMean = 0;
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      rowSum += grayPixels[rowOffset + x];
    }
    const mean = rowSum / width;
    rowMeans[y] = mean;
    totalMean += mean;
  }
  const avg = totalMean / height;
  let variance = 0;
  for (let y = 0; y < height; y++) {
    const diff = rowMeans[y] - avg;
    variance += diff * diff;
  }
  return variance / height;
}

export interface RoiCropSpec {
  xPct: number; // 0 - 100
  yPct: number; // 0 - 100
  wPct: number; // 1 - 100
  hPct: number; // 1 - 100
  rotationDeg?: 0 | 90 | 180 | 270;
}

export interface EnhancedImageResult {
  standardDataUrl: string;
  highContrastDataUrl: string;
  adaptiveHandwritingDataUrl?: string;
  rotationAppliedDeg: number;
  skewAppliedDeg?: number;
  binarizedThreshold: number;
  isNearlyBlank?: boolean;
  inkRatio?: number;
}

/**
 * Lightens strongly saturated colored rubber-stamp ink (blue/red/purple/cyan stamps
 * like "FIRST ORIGINAL" or customs seals) toward paper white while preserving neutral
 * black/dark-gray printed text and Arabic/Latin characters underneath.
 */
export function suppressColoredStampInkRgb(rgba: Uint8ClampedArray): number {
  const pixelCount = Math.floor(rgba.length / 4);
  let suppressed = 0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = maxC - minC;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    // Target saturated mid/light ink (blue/red/purple/green stamps) while protecting very dark black text (luma < 45)
    if (chroma >= 42 && maxC >= 90 && luma >= 45) {
      const sat = chroma / Math.max(1, maxC);
      if (sat >= 0.34) {
        // Blend smoothly toward white proportional to stamp saturation so overlapping black text survives
        const lift = Math.min(0.92, (sat - 0.25) * 1.45);
        rgba[idx] = Math.min(255, Math.round(r + (255 - r) * lift));
        rgba[idx + 1] = Math.min(255, Math.round(g + (255 - g) * lift));
        rgba[idx + 2] = Math.min(255, Math.round(b + (255 - b) * lift));
        suppressed += 1;
      }
    }
  }
  return suppressed;
}

/**
 * Percentile contrast stretching (auto-levels p2..p98 -> 0..255) + gentle 3x3 unsharp mask
 * sharpening so thin Arabic dots (ن ت ث ي ة) and small maritime digits stay razor-sharp for LSTM.
 */
export function stretchContrastAndSharpenGray(
  grays: Uint8Array,
  width: number,
  height: number,
  sharpenAmount: number = 0.45
): Uint8Array {
  const total = width * height;
  if (total <= 0 || grays.length < total) return new Uint8Array(0);

  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) hist[grays[i]] += 1;

  const lowTarget = Math.floor(total * 0.018);
  const highTarget = Math.floor(total * 0.985);
  let acc = 0;
  let pLow = 0;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= lowTarget) {
      pLow = i;
      break;
    }
  }
  acc = 0;
  let pHigh = 255;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= highTarget) {
      pHigh = i;
      break;
    }
  }

  // Only stretch when the scan actually has compressed dynamic range or tinted paper
  const shouldStretch = pHigh - pLow >= 35 && (pLow > 18 || pHigh < 242);
  const stretched = new Uint8Array(total);
  if (shouldStretch) {
    const scale = 255 / Math.max(1, pHigh - pLow);
    for (let i = 0; i < total; i++) {
      const v = (grays[i] - pLow) * scale;
      stretched[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
    }
  } else {
    stretched.set(grays.subarray(0, total));
  }

  if (sharpenAmount <= 0 || width < 3 || height < 3) {
    return stretched;
  }

  // Lightweight 3x3 unsharp mask: out = center + amount * (center - 4-neighbor-blur)
  const out = new Uint8Array(stretched);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const c = stretched[idx];
      const blur =
        (stretched[idx - 1] + stretched[idx + 1] + stretched[idx - width] + stretched[idx + width]) *
        0.25;
      const val = c + (c - blur) * sharpenAmount;
      out[idx] = val <= 0 ? 0 : val >= 255 ? 255 : Math.round(val);
    }
  }
  return out;
}

/** Measures fraction of dark text-ink pixels to skip genuinely blank PDF back pages quickly. */
export function computeInkRatio(grays: Uint8Array): number {
  if (grays.length === 0) return 0;
  let dark = 0;
  for (let i = 0; i < grays.length; i++) {
    if (grays[i] < 165) dark += 1;
  }
  return dark / grays.length;
}

/**
 * Fast coarse-to-fine micro-deskew estimator (-5 deg .. +5 deg) using horizontal row-projection
 * variance. Returns 0 for already-upright digital PDFs so sharp text is never unnecessarily resampled.
 */
export function estimateFineSkewAngleDeg(
  grays: Uint8Array,
  width: number,
  height: number
): number {
  if (width < 40 || height < 40 || grays.length < width * height) return 0;

  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const cx = width * 0.5;
    const cy = height * 0.5;
    const rowSums = new Float64Array(height);
    const rowCounts = new Uint32Array(height);
    // Sample every 2nd pixel for high speed (~4ms total on a 240px probe)
    for (let y = 0; y < height; y += 2) {
      const dy = y - cy;
      const rowOff = y * width;
      for (let x = 0; x < width; x += 2) {
        const dx = x - cx;
        const ry = Math.round(dx * sinA + dy * cosA + cy);
        if (ry >= 0 && ry < height) {
          rowSums[ry] += grays[rowOff + x];
          rowCounts[ry] += 1;
        }
      }
    }
    let total = 0;
    let validRows = 0;
    const means = new Float64Array(height);
    for (let y = 0; y < height; y++) {
      if (rowCounts[y] >= 8) {
        const m = rowSums[y] / rowCounts[y];
        means[y] = m;
        total += m;
        validRows += 1;
      }
    }
    if (validRows < 10) return 0;
    const avg = total / validRows;
    let variance = 0;
    for (let y = 0; y < height; y++) {
      if (rowCounts[y] >= 8) {
        const diff = means[y] - avg;
        variance += diff * diff;
      }
    }
    return variance / validRows;
  };

  const baseScore = scoreAngle(0);
  if (baseScore <= 1) return 0;

  let bestAngle = 0;
  let bestScore = baseScore;
  for (let deg = -5; deg <= 5; deg += 1) {
    if (deg === 0) continue;
    const s = scoreAngle(deg);
    if (s > bestScore) {
      bestScore = s;
      bestAngle = deg;
    }
  }

  // Refine around best coarse angle in 0.5 deg steps
  if (bestAngle !== 0) {
    for (const delta of [-0.5, 0.5]) {
      const cand = bestAngle + delta;
      if (cand >= -5.5 && cand <= 5.5) {
        const s = scoreAngle(cand);
        if (s > bestScore) {
          bestScore = s;
          bestAngle = cand;
        }
      }
    }
  }

  // Only apply deskew when row sharpness improves significantly (> 12%)
  return bestScore > baseScore * 1.12 ? bestAngle : 0;
}

/**
 * Preserves and darkens blue/indigo/black handwritten ballpoint pen strokes (Arabic & English)
 * while gently suppressing red/pink/yellow rubber stamps or highlighters.
 * Used specifically for the handwriting OCR pass so blue pen ink is never erased.
 */
export function boostHandwrittenPenInkRgb(rgba: Uint8ClampedArray): number {
  const pixelCount = Math.floor(rgba.length / 4);
  let boosted = 0;
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
    const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = maxC - minC;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    // Blue/indigo ballpoint pen ink: blue channel clearly leads red & green -> darken sharply for crisp OCR strokes
    if (b >= r + 18 && b >= g + 8 && luma < 210) {
      rgba[idx] = Math.max(0, Math.round(r * 0.35));
      rgba[idx + 1] = Math.max(0, Math.round(g * 0.38));
      rgba[idx + 2] = Math.max(0, Math.round(b * 0.45));
      boosted += 1;
    } else if (r >= b + 48 && r >= g + 35 && chroma >= 48 && luma >= 65) {
      // Red/pink stamp or highlighter overlapping handwriting -> lift softly toward white
      const lift = Math.min(0.85, (chroma / Math.max(1, maxC)) * 1.15);
      rgba[idx] = Math.min(255, Math.round(r + (255 - r) * lift));
      rgba[idx + 1] = Math.min(255, Math.round(g + (255 - g) * lift));
      rgba[idx + 2] = Math.min(255, Math.round(b + (255 - b) * lift));
    }
  }
  return boosted;
}

/**
 * Fast O(1)-per-pixel integral-image shadow & uneven-illumination normalization.
 * Flattens phone-camera shadows, folded paper shading, and gray scan backgrounds
 * to crisp white paper while preserving printed and handwritten strokes.
 */
export function normalizeBackgroundIlluminationGray(
  grays: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const total = width * height;
  if (total <= 0 || grays.length < total) return new Uint8Array(0);
  if (width < 24 || height < 24) return new Uint8Array(grays.subarray(0, total));

  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const gRow = y * width;
    const iRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += grays[gRow + x];
      integral[iRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }

  const radius = Math.max(18, Math.min(64, Math.round(Math.min(width, height) * 0.05)));
  const out = new Uint8Array(total);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const areaSum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localBg = areaSum / Math.max(1, count);
      const g = grays[y * width + x];
      if (localBg < 28) {
        out[y * width + x] = g;
      } else {
        // Gentle illumination divide: brightens shaded regions without over-amplifying clean white paper
        const targetBg = localBg < 238 ? Math.max(150, localBg) : 255;
        const v = (g * 248) / targetBg;
        out[y * width + x] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
      }
    }
  }
  return out;
}

/**
 * Removes long continuous printed table grid borders (horizontal & vertical lines)
 * while strictly preserving shorter letter strokes, Arabic dots, and digits.
 * Prevents Tesseract from reading vertical borders as `|`, `I`, `1`, or `ا` and
 * keeps adjacent table rows from gluing together.
 */
export function suppressTableGridLinesGray(
  grays: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const total = width * height;
  if (total <= 0 || grays.length < total) return new Uint8Array(0);
  const out = new Uint8Array(grays.subarray(0, total));
  if (width < 80 || height < 80) return out;

  const inkThresh = 175;
  const minHorizRun = Math.max(95, Math.round(width * 0.22));
  const minVertRun = Math.max(90, Math.round(height * 0.16));

  // Erase long continuous horizontal lines (1-2px thick), preserving thicker glyph intersections
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    let runStart = -1;
    for (let x = 0; x <= width; x++) {
      const isDark = x < width && grays[row + x] < inkThresh;
      if (isDark && runStart === -1) {
        runStart = x;
      } else if (!isDark && runStart !== -1) {
        const runLen = x - runStart;
        if (runLen >= minHorizRun) {
          for (let rx = runStart; rx < x; rx++) {
            // Keep pixel dark if it belongs to a taller vertical character stroke crossing the rule
            const aboveDark = grays[row - width + rx] < inkThresh;
            const belowDark = grays[row + width + rx] < inkThresh;
            const above2Dark = y >= 2 && grays[row - 2 * width + rx] < inkThresh;
            const below2Dark = y + 2 < height && grays[row + 2 * width + rx] < inkThresh;
            if (!((aboveDark && above2Dark) || (belowDark && below2Dark))) {
              out[row + rx] = 255;
            }
          }
        }
        runStart = -1;
      }
    }
  }

  // Erase long continuous vertical lines (1-2px thick), preserving crossing horizontal strokes
  for (let x = 1; x < width - 1; x++) {
    let runStart = -1;
    for (let y = 0; y <= height; y++) {
      const isDark = y < height && grays[y * width + x] < inkThresh;
      if (isDark && runStart === -1) {
        runStart = y;
      } else if (!isDark && runStart !== -1) {
        const runLen = y - runStart;
        if (runLen >= minVertRun) {
          for (let ry = runStart; ry < y; ry++) {
            const idx = ry * width + x;
            const leftDark = grays[idx - 1] < inkThresh;
            const rightDark = grays[idx + 1] < inkThresh;
            const left2Dark = x >= 2 && grays[idx - 2] < inkThresh;
            const right2Dark = x + 2 < width && grays[idx + 2] < inkThresh;
            if (!((leftDark && left2Dark) || (rightDark && right2Dark))) {
              out[idx] = 255;
            }
          }
        }
        runStart = -1;
      }
    }
  }

  return out;
}

/**
 * True Sauvola local adaptive binarization (mean + standard deviation via dual integral images)
 * + dust despeckle + thin-stroke gap bridging. Tuned for faint Arabic & English handwriting
 * on uneven or noisy paper without generating salt-and-pepper noise on blank areas.
 */
export function applyAdaptiveHandwritingBinarization(
  grays: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const total = width * height;
  if (total <= 0 || grays.length < total) return new Uint8Array(0);

  // Build dual 2D integral images (sum + sum of squares) for O(1) local mean & stdDev
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  const integralSq = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    const gRow = y * width;
    const iRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < width; x++) {
      const val = grays[gRow + x];
      rowSum += val;
      rowSq += val * val;
      integral[iRow + x + 1] = integral[prevRow + x + 1] + rowSum;
      integralSq[iRow + x + 1] = integralSq[prevRow + x + 1] + rowSq;
    }
  }

  const radius = Math.max(10, Math.min(26, Math.round(Math.min(width, height) * 0.018)));
  const k = 0.22;
  const R = 128;
  const binary = new Uint8Array(total);

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);
      const idxBR = (y1 + 1) * stride + (x1 + 1);
      const idxTR = y0 * stride + (x1 + 1);
      const idxBL = (y1 + 1) * stride + x0;
      const idxTL = y0 * stride + x0;
      const areaSum = integral[idxBR] - integral[idxTR] - integral[idxBL] + integral[idxTL];
      const areaSq = integralSq[idxBR] - integralSq[idxTR] - integralSq[idxBL] + integralSq[idxTL];
      const localMean = areaSum / Math.max(1, count);
      const localVar = Math.max(0, areaSq / Math.max(1, count) - localMean * localMean);
      const localStd = Math.sqrt(localVar);
      // True Sauvola threshold: T = mu * (1 + k * (sigma / R - 1))
      const sauvolaT = localMean * (1 + k * (localStd / R - 1));
      const g = grays[y * width + x];
      const isInk = g < sauvolaT || (g < 72 && localMean > 105);
      binary[y * width + x] = isInk ? 0 : 255;
    }
  }

  // Morphological de-speckle + thin-stroke gap bridging (preserves Arabic diacritics & pen loops)
  const refined = new Uint8Array(binary);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      let inkNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (binary[(y + dy) * width + (x + dx)] < 128) {
            inkNeighbors += 1;
          }
        }
      }
      if (binary[idx] < 128 && inkNeighbors === 0) {
        refined[idx] = 255; // remove single-pixel dust speckle
      } else if (binary[idx] >= 128 && inkNeighbors >= 5) {
        refined[idx] = 20; // bridge broken faint cursive stroke gap
      }
    }
  }

  return refined;
}

export interface EnhanceImageOptions {
  /** 'fast' produces deskewed, stamp-suppressed, auto-leveled & sharpened grayscale PNG; 'high_contrast' adds Otsu PNG; 'handwriting' adds adaptive Sauvola PNG; 'full' builds all three. */
  mode?: 'fast' | 'high_contrast' | 'handwriting' | 'full';
  /** Target OCR width in pixels (default 1650px balances sharp Arabic/Latin dots with fast LSTM speed). */
  targetWidthPx?: number;
}

export interface OcrImageSession {
  standardDataUrl: string;
  rotationAppliedDeg: number;
  skewAppliedDeg: number;
  isNearlyBlank: boolean;
  inkRatio: number;
  width: number;
  height: number;
  /** Lazily generates table-cleaned Otsu binary PNG from the SAME decoded canvas (zero re-decode). */
  getHighContrastPng: () => { dataUrl: string; threshold: number };
  /** Lazily generates blue/black-pen-boosted true Sauvola handwriting PNG (zero re-decode). */
  getHandwritingPng: () => string;
  /** Lazily generates 180-degree rotated PNG for upside-down scans (zero re-decode). */
  getRotated180Png: () => string;
}

/**
 * Decodes, ROI-crops, auto-rotates (0/90°), micro-deskews (±5°), normalizes shadows,
 * removes colored stamps + table grid lines, and sharpens the image ONCE in memory,
 * exposing fast lazy closures for Pass 2 (Otsu), Pass 3 (Sauvola handwriting with blue
 * pen ink preserved), and 180° upside-down retry.
 */
export async function prepareOcrImageSession(
  imageSource: string | File,
  roi?: RoiCropSpec,
  targetWidthPxInput?: number
): Promise<OcrImageSession | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const targetWidthPx = Math.max(960, Math.min(2200, targetWidthPxInput ?? 1650));

  let srcUrl = typeof imageSource === 'string' ? imageSource : '';
  let revokeUrl = false;
  if (!srcUrl && imageSource instanceof File) {
    srcUrl = URL.createObjectURL(imageSource);
    revokeUrl = true;
  }
  if (!srcUrl) return null;

  try {
    const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = srcUrl;
    });

    const natW = loaded.naturalWidth || loaded.width || 1000;
    const natH = loaded.naturalHeight || loaded.height || 800;

    // 1. Apply optional ROI crop rectangle in original image coords
    const sx = roi ? Math.round((Math.max(0, Math.min(99, roi.xPct)) / 100) * natW) : 0;
    const sy = roi ? Math.round((Math.max(0, Math.min(99, roi.yPct)) / 100) * natH) : 0;
    const sw = roi ? Math.max(10, Math.round((Math.max(1, Math.min(100, roi.wPct)) / 100) * natW)) : natW;
    const sh = roi ? Math.max(10, Math.round((Math.max(1, Math.min(100, roi.hPct)) / 100) * natH)) : natH;

    // 2. Determine 0/90 rotation + fine micro-deskew (±5°) on a tiny probe canvas
    let rotationDeg: 0 | 90 | 180 | 270 = roi?.rotationDeg ?? 0;
    let skewDeg = 0;
    if (!roi?.rotationDeg) {
      const probeW = 200;
      const probeH = Math.max(48, Math.round((sh / Math.max(1, sw)) * probeW));
      const pCanvas = document.createElement('canvas');
      pCanvas.width = probeW;
      pCanvas.height = probeH;
      const pCtx = pCanvas.getContext('2d');
      if (pCtx) {
        pCtx.fillStyle = '#ffffff';
        pCtx.fillRect(0, 0, probeW, probeH);
        pCtx.drawImage(loaded, sx, sy, sw, sh, 0, 0, probeW, probeH);
        const data0 = pCtx.getImageData(0, 0, probeW, probeH).data;
        const gray0 = new Uint8Array(probeW * probeH);
        for (let i = 0; i < gray0.length; i++) {
          gray0[i] = Math.round(0.299 * data0[i * 4] + 0.587 * data0[i * 4 + 1] + 0.114 * data0[i * 4 + 2]);
        }
        const score0 = scoreHorizontalProjection(gray0, probeW, probeH);

        const gray90 = new Uint8Array(probeW * probeH);
        for (let y = 0; y < probeW; y++) {
          for (let x = 0; x < probeH; x++) {
            const origX = y;
            const origY = probeH - 1 - x;
            gray90[y * probeH + x] = gray0[origY * probeW + origX];
          }
        }
        const score90 = scoreHorizontalProjection(gray90, probeH, probeW);
        if (score90 > score0 * 1.8 && score90 > 20) {
          rotationDeg = 90;
          skewDeg = estimateFineSkewAngleDeg(gray90, probeH, probeW);
        } else {
          skewDeg = estimateFineSkewAngleDeg(gray0, probeW, probeH);
        }
      }
    }

    const rotatedSwap = rotationDeg === 90 || rotationDeg === 270;
    const baseW = rotatedSwap ? sh : sw;
    const baseH = rotatedSwap ? sw : sh;
    let scale = 1;
    if (baseW < targetWidthPx * 0.88) {
      scale = Math.min(2.6, targetWidthPx / Math.max(1, baseW));
    } else if (baseW > targetWidthPx * 1.15) {
      scale = targetWidthPx / baseW;
    }
    const maxDimAfterScale = Math.max(baseW * scale, baseH * scale);
    if (maxDimAfterScale > 2400) {
      scale *= 2400 / maxDimAfterScale;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(baseW * scale));
    canvas.height = Math.max(1, Math.round(baseH * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(((rotationDeg + skewDeg) * Math.PI) / 180);
    const drawW = Math.round(sw * scale);
    const drawH = Math.round(sh * scale);
    ctx.drawImage(loaded, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    const width = canvas.width;
    const height = canvas.height;
    const imgData = ctx.getImageData(0, 0, width, height);
    const pixelCount = width * height;
    // Preserve original oriented RGB bytes so Pass 3 (handwriting) can boost BLUE pen ink without stamp suppression erasing it!
    const originalRgbCopy = new Uint8ClampedArray(imgData.data);

    // 3. Pass 1: suppress colored stamps -> normalize shadows -> remove table grid lines -> auto-level + sharpen -> lossless PNG
    const d = imgData.data;
    suppressColoredStampInkRgb(d);
    const printedGrays = new Uint8Array(pixelCount);
    for (let i = 0; i < pixelCount; i++) {
      printedGrays[i] = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    }

    const inkRatio = computeInkRatio(printedGrays);
    const isNearlyBlank = inkRatio < 0.004;

    const cleanPrintedGrays = isNearlyBlank
      ? printedGrays
      : stretchContrastAndSharpenGray(
          suppressTableGridLinesGray(
            normalizeBackgroundIlluminationGray(printedGrays, width, height),
            width,
            height
          ),
          width,
          height,
          0.48
        );

    const writeGrayToCanvas = (grays: Uint8Array): string => {
      const target = imgData.data;
      for (let i = 0; i < pixelCount; i++) {
        const v = grays[i];
        const idx = i * 4;
        target[idx] = v;
        target[idx + 1] = v;
        target[idx + 2] = v;
        target[idx + 3] = 255;
      }
      ctx.putImageData(imgData, 0, 0);
      return canvas.toDataURL('image/png');
    };

    const standardDataUrl = writeGrayToCanvas(cleanPrintedGrays);

    let cachedHighContrast: { dataUrl: string; threshold: number } | null = null;
    let cachedHandwriting: string | null = null;
    let cachedRot180: string | null = null;

    const getHighContrastPng = (): { dataUrl: string; threshold: number } => {
      if (cachedHighContrast) return cachedHighContrast;
      const hist = new Uint32Array(256);
      for (let i = 0; i < pixelCount; i++) hist[cleanPrintedGrays[i]] += 1;
      const threshold = computeOtsuThreshold(hist, pixelCount);
      const bin = new Uint8Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        bin[i] = cleanPrintedGrays[i] < threshold ? 0 : 255;
      }
      cachedHighContrast = { dataUrl: writeGrayToCanvas(bin), threshold };
      return cachedHighContrast;
    };

    const getHandwritingPng = (): string => {
      if (cachedHandwriting) return cachedHandwriting;
      // Start from ORIGINAL un-suppressed RGB copy so BLUE ballpoint pen handwriting is boosted instead of erased!
      const hwRgb = new Uint8ClampedArray(originalRgbCopy);
      boostHandwrittenPenInkRgb(hwRgb);
      const hwGrays = new Uint8Array(pixelCount);
      for (let i = 0; i < pixelCount; i++) {
        hwGrays[i] = Math.round(
          0.299 * hwRgb[i * 4] + 0.587 * hwRgb[i * 4 + 1] + 0.114 * hwRgb[i * 4 + 2]
        );
      }
      const flatHw = normalizeBackgroundIlluminationGray(hwGrays, width, height);
      const adaptiveBin = applyAdaptiveHandwritingBinarization(flatHw, width, height);
      cachedHandwriting =
        adaptiveBin.length === pixelCount ? writeGrayToCanvas(adaptiveBin) : standardDataUrl;
      return cachedHandwriting;
    };

    const getRotated180Png = (): string => {
      if (cachedRot180) return cachedRot180;
      const rotCanvas = document.createElement('canvas');
      rotCanvas.width = width;
      rotCanvas.height = height;
      const rCtx = rotCanvas.getContext('2d');
      if (!rCtx) return standardDataUrl;
      writeGrayToCanvas(cleanPrintedGrays);
      rCtx.translate(width / 2, height / 2);
      rCtx.rotate(Math.PI);
      rCtx.drawImage(canvas, -width / 2, -height / 2);
      cachedRot180 = rotCanvas.toDataURL('image/png');
      return cachedRot180;
    };

    return {
      standardDataUrl,
      rotationAppliedDeg: rotationDeg,
      skewAppliedDeg: skewDeg,
      isNearlyBlank,
      inkRatio,
      width,
      height,
      getHighContrastPng,
      getHandwritingPng,
      getRotated180Png,
    };
  } catch {
    return null;
  } finally {
    if (revokeUrl) URL.revokeObjectURL(srcUrl);
  }
}

/** Auto-rotate (0/90), micro-deskew (±5°), remove stamps/shadows/grid-lines, sharpen, and optionally binarize on offscreen Canvas */
export async function cropRotateAndEnhanceImage(
  imageSource: string | File,
  roi?: RoiCropSpec,
  options?: EnhanceImageOptions
): Promise<EnhancedImageResult | null> {
  const mode = options?.mode ?? 'full';
  const session = await prepareOcrImageSession(imageSource, roi, options?.targetWidthPx);
  if (!session) return null;

  if (mode === 'fast' || session.isNearlyBlank) {
    return {
      standardDataUrl: session.standardDataUrl,
      highContrastDataUrl: session.standardDataUrl,
      adaptiveHandwritingDataUrl: undefined,
      rotationAppliedDeg: session.rotationAppliedDeg,
      skewAppliedDeg: session.skewAppliedDeg,
      binarizedThreshold: 128,
      isNearlyBlank: session.isNearlyBlank,
      inkRatio: session.inkRatio,
    };
  }

  let highContrastDataUrl = session.standardDataUrl;
  let binarizedThreshold = 128;
  if (mode === 'high_contrast' || mode === 'full') {
    const hc = session.getHighContrastPng();
    highContrastDataUrl = hc.dataUrl;
    binarizedThreshold = hc.threshold;
  }

  let adaptiveHandwritingDataUrl: string | undefined;
  if (mode === 'handwriting' || mode === 'full') {
    adaptiveHandwritingDataUrl = session.getHandwritingPng();
  }

  return {
    standardDataUrl: session.standardDataUrl,
    highContrastDataUrl,
    adaptiveHandwritingDataUrl,
    rotationAppliedDeg: session.rotationAppliedDeg,
    skewAppliedDeg: session.skewAppliedDeg,
    binarizedThreshold,
    isNearlyBlank: session.isNearlyBlank,
    inkRatio: session.inkRatio,
  };
}

/** Extract embedded JPEG (/DCTDecode) image XObjects from scanned PDFs for offline image OCR */
export function extractEmbeddedImagesFromPdfBuffer(buffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(buffer);
  const raw = new TextDecoder('latin1').decode(bytes);
  const dataUrls: string[] = [];

  const objRegex = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  for (const match of raw.matchAll(objRegex)) {
    const body = match[2];
    if (!/\/Subtype\s*\/Image\b/i.test(body) || !/\/DCTDecode\b/i.test(body)) continue;
    const bodyOffset = (match.index ?? 0) + match[0].indexOf(body);
    const streamTagIdx = body.indexOf('stream');
    const endStreamIdx = body.lastIndexOf('endstream');
    if (streamTagIdx < 0 || endStreamIdx <= streamTagIdx) continue;

    let dataStart = bodyOffset + streamTagIdx + 'stream'.length;
    if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
    else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) dataStart += 1;
    let dataEnd = bodyOffset + endStreamIdx;
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd--;
    if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd--;

    const slice = bytes.subarray(dataStart, dataEnd);
    if (slice.length < 32) continue;

    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < slice.length; i += chunkSize) {
      binary += String.fromCharCode(...slice.subarray(i, Math.min(slice.length, i + chunkSize)));
    }
    if (typeof btoa === 'function') {
      dataUrls.push(`data:image/jpeg;base64,${btoa(binary)}`);
    }
    if (dataUrls.length >= 6) break;
  }

  return dataUrls;
}

export function normalizeGateStatusFromSanitizer(
  fileName: string,
  pageNumber: number,
  rawText: string,
  fields: Partial<ShipmentFields>
): {
  ocrGateStatus: OcrGateStatus;
  quarantinedAsPosReceipt: boolean;
  noiseRatio: number;
} {
  const extractedFieldCount = Object.values(fields).filter(
    (v) => v !== undefined && v !== null && v !== '' && v !== false
  ).length;
  const res = sanitizeShipmentExtraction({
    fileName,
    pageNumber,
    rawText,
    blNumber: fields.blNumber,
    vesselName: fields.vesselName,
    invoiceNumber: fields.invoiceNumber,
    netWeightKg: fields.netWeightKg ?? undefined,
    grossWeightKg: fields.grossWeightKg ?? undefined,
    freeZoneFormRef: fields.freeZoneFormRef,
    extractedFieldCount,
  });
  return {
    ocrGateStatus: res.gateStatus,
    quarantinedAsPosReceipt: res.quarantinedAsPosReceipt,
    noiseRatio: res.noiseRatio,
  };
}

/**
 * Redacts personal & entity tax/ID PII for championship demo captures while leaving
 * B/L numbers, vessel names, HS codes, ports, and aggregate cargo weights untouched.
 */
export function redactPiiText(text: string): string {
  if (!text) return text;
  let out = text;
  // 14-digit Egyptian National IDs
  out = out.replace(/\b[23]\d{13}\b/g, '[REDACTED-NATIONAL-ID]');
  // Labeled National IDs / Identity numbers
  out = out.replace(
    /((?:national\s*id(?:\s*no\.?)?|id\s*card\s*(?:no\.?|#)|الرقم\s*القومي|رقم\s*البطاقة)\s*[:\-=#]?\s*)([A-Z0-9\-\s]{6,22})/gi,
    '$1[REDACTED-ID]'
  );
  // Tax IDs / Tax Card / TRN
  out = out.replace(
    /((?:tax\s*(?:id|card|reg(?:istration)?\s*(?:no|id|#)|no\.?)|trn|tin|vat\s*(?:id|no\.?)|الرقم\s*الضريبي|بطاقة\s*ضريبية)\s*[:\-=#]?\s*)([A-Z0-9\-]{5,24})/gi,
    '$1[REDACTED-TAX-ID]'
  );
  // Passport numbers
  out = out.replace(
    /((?:passport\s*(?:no\.?|number|#)?|رقم\s*الجواز)\s*[:\-=#]?\s*)([A-Z0-9\-]{5,18})/gi,
    '$1[REDACTED-PASSPORT]'
  );
  // Personal/street addresses (stop at newline or delimiter)
  out = out.replace(
    /((?:personal\s+address|street\s+address|consignee\s+address|shipper\s+address|address|العنوان)\s*[:\-]\s*)([^\n;|]{6,120})/gi,
    '$1[REDACTED-ADDRESS]'
  );
  return out;
}

export function redactShipmentFieldsForDemo(fields: ShipmentFields): ShipmentFields {
  return {
    ...fields,
    exporterName: redactPiiText(fields.exporterName),
    importerName: redactPiiText(fields.importerName),
    goodsDescriptionEn: redactPiiText(fields.goodsDescriptionEn),
    goodsDescriptionAr: redactPiiText(fields.goodsDescriptionAr),
    acidOrLc: fields.acidOrLc ? redactPiiText(fields.acidOrLc) : fields.acidOrLc,
  };
}

/** Render a lightweight offline canvas preview image for text/PDF pages so ROI cropper works visually */
export function renderTextPagePreviewDataUrl(title: string, rawText: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 840;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(title.slice(0, 68), 44, 64);

    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(44, 82);
    ctx.lineTo(canvas.width - 44, 82);
    ctx.stroke();

    ctx.fillStyle = '#334155';
    ctx.font = '15px monospace';
    const lines = (rawText || '(No text layer extracted — select crop region or rotate)')
      .split(/\r?\n/)
      .slice(0, 42);
    let y = 114;
    for (const line of lines) {
      ctx.fillText(line.slice(0, 78), 44, y);
      y += 22;
    }

    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

