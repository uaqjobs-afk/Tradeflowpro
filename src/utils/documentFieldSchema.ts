import { DOCUMENT_CATALOG } from '../data/demoShipments';
import {
  ComplianceEvaluation,
  DocumentCategory,
  DocumentChecklistItem,
  DocumentSegment,
  ShipmentFields,
  ShipmentRecord,
  TradeRegime,
} from '../types/tradeflow';
import {
  areBilingualValuesEquivalent,
  BilingualFieldKind,
} from './bilingualMatcher';

export interface DynamicFieldSpec {
  key: keyof ShipmentFields;
  labelEn: string;
  labelAr: string;
  type: 'text' | 'number' | 'date';
  placeholder?: string;
  requiredForDoc: boolean;
  fullWidth?: boolean;
  serviceMode?: 'include' | 'omit' | 'only';
  freeZoneOnly?: boolean;
}

export interface DocumentSchemaDefinition {
  category: DocumentCategory;
  nameEn: string;
  nameAr: string;
  purposeEn: string;
  purposeAr: string;
  penaltyRiskEn: string;
  penaltyRiskAr: string;
  fields: DynamicFieldSpec[];
}

export interface CrossRefFieldEntry {
  key: keyof ShipmentFields;
  labelEn: string;
  labelAr: string;
  primaryDocNameEn: string;
  primaryDocNameAr: string;
  masterValue: string;
  thisDocValue: string | null;
  status: 'MATCHED' | 'MISMATCH' | 'MISSING_ON_THIS_DOC' | 'SINGLE_SOURCE';
}

export interface DynamicDocumentFieldGroup {
  id: string;
  groupKind: 'attached_doc' | 'missing_required_doc' | 'core_intake' | 'other_populated';
  category?: DocumentCategory;
  titleEn: string;
  titleAr: string;
  purposeEn: string;
  purposeAr: string;
  penaltyRiskEn?: string;
  penaltyRiskAr?: string;
  status: 'COMPLETE' | 'PARTIAL' | 'MISSING_DOC' | 'CONFLICT' | 'UNVERIFIED';
  sourceFiles: string[];
  requiredByLaws: string[];
  primaryFields: DynamicFieldSpec[];
  crossRefFields: CrossRefFieldEntry[];
  filledCount: number;
  requiredCount: number;
  mismatchCount: number;
}

export interface LegalIntegritySummary {
  integrityStatus: 'LEGALLY_INTEGRATED' | 'REQUIRES_COMPLETION' | 'CONFLICT_HOLD_RISK';
  hasPenaltyOrHoldRisk: boolean;
  attachedDocCount: number;
  requiredDocCount: number;
  missingDocCount: number;
  matchedChecksCount: number;
  mismatchChecksCount: number;
  singleSourceChecksCount: number;
  filledRequiredFields: number;
  totalRequiredFields: number;
  unverifiedDocsCount: number;
  matchedLawsCount: number;
  topRisks: Array<{
    code: string;
    severity: 'critical' | 'warning';
    textEn: string;
    textAr: string;
  }>;
}

const FIELD_DEFS: Record<string, DynamicFieldSpec> = {
  shipmentRef: {
    key: 'shipmentRef',
    labelEn: 'Shipment Ref',
    labelAr: 'مرجع الشحنة',
    type: 'text',
    placeholder: 'INV-2025-88',
    requiredForDoc: false,
  },
  invoiceNumber: {
    key: 'invoiceNumber',
    labelEn: 'Invoice Number',
    labelAr: 'رقم الفاتورة',
    type: 'text',
    placeholder: 'INV-2025-88',
    requiredForDoc: true,
  },
  invoiceDate: {
    key: 'invoiceDate',
    labelEn: 'Invoice Date',
    labelAr: 'تاريخ الفاتورة',
    type: 'date',
    requiredForDoc: true,
  },
  exporterName: {
    key: 'exporterName',
    labelEn: 'Exporter / Shipper',
    labelAr: 'المصدر / الشاحن',
    type: 'text',
    requiredForDoc: true,
  },
  importerName: {
    key: 'importerName',
    labelEn: 'Importer / Consignee',
    labelAr: 'المستورد / المرسل إليه',
    type: 'text',
    requiredForDoc: true,
  },
  originCountry: {
    key: 'originCountry',
    labelEn: 'Origin Country',
    labelAr: 'بلد المنشأ',
    type: 'text',
    placeholder: 'Egypt / China',
    requiredForDoc: true,
  },
  destinationCountry: {
    key: 'destinationCountry',
    labelEn: 'Destination Country',
    labelAr: 'بلد الوصول',
    type: 'text',
    placeholder: 'UAE / KSA / Germany',
    requiredForDoc: true,
  },
  purposeCode: {
    key: 'purposeCode',
    labelEn: 'Purpose Code (Services)',
    labelAr: 'رمز الغرض (للخدمات)',
    type: 'text',
    placeholder: 'P0802',
    requiredForDoc: true,
    serviceMode: 'only',
  },
  hsCode: {
    key: 'hsCode',
    labelEn: 'HS Tariff Code',
    labelAr: 'رمز النظام المنسق (HS)',
    type: 'text',
    placeholder: '8544.49',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  invoiceCurrency: {
    key: 'invoiceCurrency',
    labelEn: 'Currency',
    labelAr: 'العملة',
    type: 'text',
    placeholder: 'USD / EUR',
    requiredForDoc: true,
  },
  invoiceTotal: {
    key: 'invoiceTotal',
    labelEn: 'Invoice Total Value',
    labelAr: 'إجمالي قيمة الفاتورة',
    type: 'number',
    requiredForDoc: true,
  },
  incoterms: {
    key: 'incoterms',
    labelEn: 'Incoterms',
    labelAr: 'شروط التسليم (Incoterms)',
    type: 'text',
    placeholder: 'FOB / CIF',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  goodsDescriptionEn: {
    key: 'goodsDescriptionEn',
    labelEn: 'Commodity / Service Description (EN)',
    labelAr: 'وصف البضاعة / الخدمة (EN)',
    type: 'text',
    requiredForDoc: true,
    fullWidth: true,
  },
  goodsDescriptionAr: {
    key: 'goodsDescriptionAr',
    labelEn: 'Commodity / Service Description (AR)',
    labelAr: 'وصف البضاعة / الخدمة (AR)',
    type: 'text',
    requiredForDoc: false,
    fullWidth: true,
  },
  blNumber: {
    key: 'blNumber',
    labelEn: 'Bill of Lading (B/L No.)',
    labelAr: 'رقم بوليصة الشحن',
    type: 'text',
    placeholder: 'AEULPO2602',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  vesselName: {
    key: 'vesselName',
    labelEn: 'Vessel Name',
    labelAr: 'اسم الباخرة / الناقل',
    type: 'text',
    placeholder: 'M/V PACIFIC TRADER',
    requiredForDoc: false,
    serviceMode: 'omit',
  },
  originPort: {
    key: 'originPort',
    labelEn: 'Origin Port (POL)',
    labelAr: 'ميناء الشحن (POL)',
    type: 'text',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  destinationPort: {
    key: 'destinationPort',
    labelEn: 'Destination Port (POD)',
    labelAr: 'ميناء الوصول (POD)',
    type: 'text',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  containerNumber: {
    key: 'containerNumber',
    labelEn: 'Container / AWB No.',
    labelAr: 'رقم الحاوية / البوليصة الجوية',
    type: 'text',
    requiredForDoc: false,
    serviceMode: 'omit',
  },
  etdDate: {
    key: 'etdDate',
    labelEn: 'ETD (Departure Date)',
    labelAr: 'تاريخ الشحن (ETD)',
    type: 'date',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  etaDate: {
    key: 'etaDate',
    labelEn: 'ETA (Arrival Date)',
    labelAr: 'تاريخ الوصول (ETA)',
    type: 'date',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  docCutoffDate: {
    key: 'docCutoffDate',
    labelEn: 'Doc Cutoff Date',
    labelAr: 'موعد إغلاق المستندات',
    type: 'date',
    requiredForDoc: false,
    serviceMode: 'omit',
  },
  packingListValue: {
    key: 'packingListValue',
    labelEn: 'Packing List Value',
    labelAr: 'قيمة قائمة التعبئة',
    type: 'number',
    requiredForDoc: false,
    serviceMode: 'omit',
  },
  grossWeightKg: {
    key: 'grossWeightKg',
    labelEn: 'Gross Weight (kg)',
    labelAr: 'الوزن القائم (كجم)',
    type: 'number',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  netWeightKg: {
    key: 'netWeightKg',
    labelEn: 'Net Weight (kg)',
    labelAr: 'الوزن الصافي (كجم)',
    type: 'number',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  packagesCount: {
    key: 'packagesCount',
    labelEn: 'Packages / Bags Count',
    labelAr: 'عدد الطرود / العبوات',
    type: 'number',
    requiredForDoc: true,
    serviceMode: 'omit',
  },
  acidOrLc: {
    key: 'acidOrLc',
    labelEn: 'ACID / L/C Ref',
    labelAr: 'رقم ACID / الاعتماد المستندي',
    type: 'text',
    placeholder: '4481202609184421000',
    requiredForDoc: true,
  },
  freeZoneFormRef: {
    key: 'freeZoneFormRef',
    labelEn: 'Free Zone Form 1 Ref',
    labelAr: 'مرجع نموذج ١ منطقة حرة (قانون ٧٢)',
    type: 'text',
    placeholder: 'FZ-2026-001',
    requiredForDoc: true,
    freeZoneOnly: true,
  },
};

export const ALL_MANUAL_FIELD_SPECS: DynamicFieldSpec[] = Object.values(FIELD_DEFS);

export const DOCUMENT_FIELD_SCHEMAS: Record<DocumentCategory, DocumentSchemaDefinition> = {
  commercial_invoice: {
    category: 'commercial_invoice',
    nameEn: DOCUMENT_CATALOG.commercial_invoice.nameEn,
    nameAr: DOCUMENT_CATALOG.commercial_invoice.nameAr,
    purposeEn: 'Establishes legal customs value, tariff code (HS), buyer/seller identity, and payment currency.',
    purposeAr: 'يثبت القيمة الجمركية القانونية والبند الجمركي (HS) وهوية البائع والمشتري وعملة التعاقد.',
    penaltyRiskEn: 'Valuation or HS mismatch triggers customs reassessment, delays, and under-valuation fines.',
    penaltyRiskAr: 'أي خطأ في القيمة أو البند الجمركي يسبب إعادة تثمين أو إيقاف الشحنة أو غرامات مالية.',
    fields: [
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.invoiceDate,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.purposeCode,
      FIELD_DEFS.hsCode,
      FIELD_DEFS.invoiceCurrency,
      FIELD_DEFS.invoiceTotal,
      FIELD_DEFS.incoterms,
      FIELD_DEFS.goodsDescriptionEn,
      FIELD_DEFS.goodsDescriptionAr,
    ],
  },
  bill_of_lading: {
    category: 'bill_of_lading',
    nameEn: DOCUMENT_CATALOG.bill_of_lading.nameEn,
    nameAr: DOCUMENT_CATALOG.bill_of_lading.nameAr,
    purposeEn: 'Legal contract of carriage & title document proving routing, vessel, container, and shipping dates.',
    purposeAr: 'سند الشحن والملكية القانوني لإثبات خط السير والباخرة والحاوية وتواريخ الإبحار والوصول.',
    penaltyRiskEn: 'Missing or conflicting B/L, port, weight, or cutoff dates cause demurrage and carrier holds.',
    penaltyRiskAr: 'نقص أو تعارض رقم البوليصة أو الميناء أو الوزن أو المواعيد يسبب حجز الحاوية وغرامات أرضيات.',
    fields: [
      FIELD_DEFS.blNumber,
      FIELD_DEFS.vesselName,
      FIELD_DEFS.originPort,
      FIELD_DEFS.destinationPort,
      FIELD_DEFS.containerNumber,
      FIELD_DEFS.packagesCount,
      FIELD_DEFS.grossWeightKg,
      FIELD_DEFS.netWeightKg,
      FIELD_DEFS.etdDate,
      FIELD_DEFS.etaDate,
      FIELD_DEFS.docCutoffDate,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
    ],
  },
  packing_list: {
    category: 'packing_list',
    nameEn: DOCUMENT_CATALOG.packing_list.nameEn,
    nameAr: DOCUMENT_CATALOG.packing_list.nameAr,
    purposeEn: 'Itemizes physical weights (Net ≤ Gross), package counts, and declared value for customs inspection.',
    purposeAr: 'يوضح الأوزان الفعلية (الصافي ≤ القائم) وعدد الطرود والقيمة لأغراض المعاينة الجمركية.',
    penaltyRiskEn: 'Weight/package conflicts vs. B/L or Invoice halt physical inspection and trigger penalty fees.',
    penaltyRiskAr: 'تعارض الأوزان أو عدد الطرود مع البوليصة أو الفاتورة يوقف الكشف الجمركي ويفرض غرامات.',
    fields: [
      FIELD_DEFS.grossWeightKg,
      FIELD_DEFS.netWeightKg,
      FIELD_DEFS.packagesCount,
      FIELD_DEFS.packingListValue,
      FIELD_DEFS.containerNumber,
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.goodsDescriptionEn,
    ],
  },
  certificate_of_origin: {
    category: 'certificate_of_origin',
    nameEn: DOCUMENT_CATALOG.certificate_of_origin.nameEn,
    nameAr: DOCUMENT_CATALOG.certificate_of_origin.nameAr,
    purposeEn: 'Certifies manufacturing origin to qualify for preferential tariff rates and prevent origin rejection.',
    purposeAr: 'يثبت بلد الصنع لتطبيق الإعفاءات الجمركية (الاتفاقيات) وتجنب رفض الشحنة أو تحصيل رسوم إضافية.',
    penaltyRiskEn: 'Missing COO or origin mismatch removes tariff exemption and may cause port rejection.',
    penaltyRiskAr: 'غياب شهادة المنشأ أو اختلاف بلد المنشأ يلغي الإعفاء الجمركي وقد يؤدي لرفض الرسالة.',
    fields: [
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.hsCode,
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.goodsDescriptionEn,
    ],
  },
  customs_declaration: {
    category: 'customs_declaration',
    nameEn: DOCUMENT_CATALOG.customs_declaration.nameEn,
    nameAr: DOCUMENT_CATALOG.customs_declaration.nameAr,
    purposeEn: 'Mandatory pre-arrival filing (ACI / Nafeza / Mirsal / Fasah / Free Zone Form 1) before shipment loading.',
    purposeAr: 'إقرار ما قبل الوصول الإلزامي (ACI / نافذة / مرسال / فسح / نموذج ١ مناطق حرة) قبل الشحن.',
    penaltyRiskEn: 'Shipping without valid ACID or Form 1 risks mandatory return-to-origin or heavy regulatory fines.',
    penaltyRiskAr: 'الشحن بدون رقم ACID ساري أو نموذج المنطقة الحرة يعرّض الشحنة للإرجاع أو غرامات مرتفعة.',
    fields: [
      FIELD_DEFS.acidOrLc,
      FIELD_DEFS.freeZoneFormRef,
      FIELD_DEFS.shipmentRef,
      FIELD_DEFS.hsCode,
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.invoiceTotal,
      FIELD_DEFS.invoiceCurrency,
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.docCutoffDate,
    ],
  },
  saber_conformity: {
    category: 'saber_conformity',
    nameEn: DOCUMENT_CATALOG.saber_conformity.nameEn,
    nameAr: DOCUMENT_CATALOG.saber_conformity.nameAr,
    purposeEn: 'Verifies SASO/SABER product safety conformity required for regulated imports into KSA.',
    purposeAr: 'شهادة المطابقة للمواصفات القياسية (سابر / SASO) الإلزامية لدخول السلع المنظمة للسعودية.',
    penaltyRiskEn: 'Regulated goods arriving without SABER SCoC are blocked at Saudi ports.',
    penaltyRiskAr: 'وصول بضائع خاضعة لسابر دون شهادة مطابقة يمنع الفسح الجمركي بالموانئ السعودية.',
    fields: [
      FIELD_DEFS.hsCode,
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.goodsDescriptionEn,
    ],
  },
  eur1_rex_declaration: {
    category: 'eur1_rex_declaration',
    nameEn: DOCUMENT_CATALOG.eur1_rex_declaration.nameEn,
    nameAr: DOCUMENT_CATALOG.eur1_rex_declaration.nameAr,
    purposeEn: 'Preferential EU origin movement certificate (EUR.1 / REX) enabling reduced/zero EU import duties.',
    purposeAr: 'شهادة حركة البضائع وإقرار المنشأ الأوروبي التفضيلي (EUR.1 / REX) للحصول على إعفاءات جمركية.',
    penaltyRiskEn: 'Invalid EUR.1/REX wording forfeits preferential duty and incurs full tariff assessment.',
    penaltyRiskAr: 'عدم استيفاء شهادة EUR.1 أو إقرار REX يُفقد الشحنة الإعفاء ويفرض كامل الرسوم الجمركية.',
    fields: [
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.hsCode,
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
    ],
  },
  phytosanitary_cert: {
    category: 'phytosanitary_cert',
    nameEn: DOCUMENT_CATALOG.phytosanitary_cert.nameEn,
    nameAr: DOCUMENT_CATALOG.phytosanitary_cert.nameAr,
    purposeEn: 'Agricultural/plant quarantine health clearance certifying cargo is pest-free for border entry.',
    purposeAr: 'شهادة الصحة النباتية والحجر الزراعي لإثبات خلو الشحنة من الآفات عند المنافذ.',
    penaltyRiskEn: 'Missing quarantine clearance triggers port detention, destruction, or forced re-export.',
    penaltyRiskAr: 'غياب شهادة الحجر الزراعي يؤدي لحجز الشحنة أو إتلافها أو إعادة تصديرها.',
    fields: [
      FIELD_DEFS.hsCode,
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.grossWeightKg,
      FIELD_DEFS.goodsDescriptionEn,
    ],
  },
};

const CATEGORY_ORDER: DocumentCategory[] = [
  'commercial_invoice',
  'bill_of_lading',
  'packing_list',
  'certificate_of_origin',
  'customs_declaration',
  'saber_conformity',
  'eur1_rex_declaration',
  'phytosanitary_cert',
];

function isFieldPopulated(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return Number.isFinite(value);
  return true;
}

function isRequiredFieldSatisfiedForDoc(
  key: keyof ShipmentFields,
  shipment: ShipmentRecord,
  docItem?: DocumentChecklistItem
): boolean {
  if (isFieldPopulated(shipment.fields[key])) return true;
  if (
    (key === 'blNumber' ||
      key === 'acidOrLc' ||
      key === 'invoiceNumber' ||
      key === 'freeZoneFormRef') &&
    docItem?.present &&
    isFieldPopulated(docItem.referenceNumber)
  ) {
    return true;
  }
  return false;
}

function formatFieldDisplay(value: unknown, currency?: string, key?: keyof ShipmentFields): string {
  if (!isFieldPopulated(value)) return '';
  if (typeof value === 'number') {
    if (key === 'invoiceTotal' || key === 'packingListValue') {
      return `${currency || 'USD'} ${value.toLocaleString()}`;
    }
    if (key === 'grossWeightKg' || key === 'netWeightKg') {
      return `${value.toLocaleString()} kg`;
    }
    return value.toLocaleString();
  }
  return String(value).trim();
}

function isSpecApplicable(
  spec: DynamicFieldSpec,
  regime: TradeRegime,
  isService: boolean,
  fields: ShipmentFields
): boolean {
  const populated = isFieldPopulated(fields[spec.key]);
  // Always keep a field visible if it actually holds data!
  if (populated) return true;
  if (spec.serviceMode === 'only' && !isService && regime !== 'SERVICE_EXPORT') return false;
  if (spec.serviceMode === 'omit' && (isService || regime === 'SERVICE_EXPORT')) return false;
  if (spec.freeZoneOnly && regime !== 'FREE_ZONE_IMPORT') return false;
  if (spec.key === 'acidOrLc' && (regime === 'FREE_ZONE_IMPORT' || regime === 'TRANSIT')) return false;
  return true;
}

function getSegmentFieldValue(
  seg: DocumentSegment,
  key: keyof ShipmentFields
): unknown {
  if (key === 'invoiceTotal' && seg.category === 'packing_list') {
    return seg.extractedFields.packingListValue ?? seg.extractedFields.invoiceTotal;
  }
  return seg.extractedFields[key];
}

function fieldKindForCrossCompare(key: keyof ShipmentFields): BilingualFieldKind {
  if (key === 'originCountry' || key === 'destinationCountry') return 'country';
  if (key === 'originPort' || key === 'destinationPort') return 'port';
  if (key === 'exporterName' || key === 'importerName') return 'company';
  if (key === 'vesselName') return 'vessel';
  if (key === 'incoterms') return 'incoterms';
  if (key === 'invoiceCurrency') return 'currency';
  if (key === 'goodsDescriptionEn' || key === 'goodsDescriptionAr') return 'commodity';
  return 'generic';
}

function areCrossRefValuesEquivalent(
  key: keyof ShipmentFields,
  a: unknown,
  b: unknown
): boolean {
  if (!isFieldPopulated(a) || !isFieldPopulated(b)) return false;
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= (key === 'grossWeightKg' || key === 'netWeightKg' ? 0.5 : 0.01);
  }
  const strA = String(a).trim();
  const strB = String(b).trim();
  const normA = strA.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '');
  const normB = strB.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]/g, '');
  if (normA === normB) return true;
  if (
    key === 'invoiceNumber' ||
    key === 'blNumber' ||
    key === 'hsCode' ||
    key === 'containerNumber' ||
    key === 'acidOrLc' ||
    key === 'freeZoneFormRef' ||
    key === 'shipmentRef'
  ) {
    return false;
  }
  return areBilingualValuesEquivalent(strA, strB, fieldKindForCrossCompare(key)).matched;
}

/**
 * Dynamically derives Section 2 document-driven field groups from the shipment's
 * actual attached documents/segments plus mandatory documents required by matched laws.
 * Every field is rendered ONCE as an editable primary input (no duplicate DOM IDs);
 * secondary documents sharing that field display a live cross-reference match/conflict card.
 */
export function buildDynamicDocumentFieldGroups(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation
): DynamicDocumentFieldGroup[] {
  const fields = shipment.fields;
  const regime: TradeRegime =
    fields.regime || (fields.isServiceInvoice ? 'SERVICE_EXPORT' : 'COMMERCIAL_IMPORT');
  const isService = Boolean(fields.isServiceInvoice || regime === 'SERVICE_EXPORT');

  const segments = shipment.documentSegments ?? [];
  const attachedSegsByCat = new Map<DocumentCategory, DocumentSegment[]>();
  for (const seg of segments) {
    const list = attachedSegsByCat.get(seg.category) ?? [];
    list.push(seg);
    attachedSegsByCat.set(seg.category, list);
  }

  const checklistByCat = new Map<DocumentCategory, DocumentChecklistItem>();
  for (const doc of shipment.documents) {
    checklistByCat.set(doc.category, doc);
  }

  // Merge law-required doc categories
  const lawsByDocCat = new Map<DocumentCategory, string[]>();
  for (const law of evaluation.matchedLaws) {
    for (const cat of law.requiredDocs) {
      const list = lawsByDocCat.get(cat) ?? [];
      if (!list.includes(law.ruleId)) list.push(law.ruleId);
      lawsByDocCat.set(cat, list);
    }
  }

  const activeCategories = new Set<DocumentCategory>();
  const missingRequiredCategories = new Set<DocumentCategory>();

  for (const cat of attachedSegsByCat.keys()) {
    activeCategories.add(cat);
  }
  for (const doc of shipment.documents) {
    if (doc.present) {
      activeCategories.add(doc.category);
    }
  }
  for (const missing of evaluation.missingRequiredDocs) {
    if (!activeCategories.has(missing.category)) {
      missingRequiredCategories.add(missing.category);
    }
  }
  for (const doc of shipment.documents) {
    if (doc.required && !doc.present && !activeCategories.has(doc.category)) {
      missingRequiredCategories.add(doc.category);
    }
  }

  // If Free Zone Form 1 ref is present or regime is Free Zone, ensure customs_declaration is surfaced
  if (regime === 'FREE_ZONE_IMPORT' && !activeCategories.has('customs_declaration')) {
    if (isFieldPopulated(fields.freeZoneFormRef)) {
      activeCategories.add('customs_declaration');
    } else if (!missingRequiredCategories.has('customs_declaration')) {
      missingRequiredCategories.add('customs_declaration');
    }
  }

  const orderedActive = CATEGORY_ORDER.filter((c) => activeCategories.has(c));
  const orderedMissing = CATEGORY_ORDER.filter((c) => missingRequiredCategories.has(c));

  const claimedPrimaryKeys = new Set<keyof ShipmentFields>();
  const primaryOwnerByKey = new Map<
    keyof ShipmentFields,
    { docNameEn: string; docNameAr: string }
  >();
  const groups: DynamicDocumentFieldGroup[] = [];

  // Blank shipment with zero attached documents and no concrete shipment identity -> Core Intake starter
  // (avoids dumping 5 empty missing-document forms before the user uploads docs or enters route/HS/regime)
  const hasConcreteShipmentContext =
    regime === 'FREE_ZONE_IMPORT' ||
    isService ||
    isFieldPopulated(fields.destinationCountry) ||
    isFieldPopulated(fields.hsCode) ||
    isFieldPopulated(fields.invoiceNumber) ||
    isFieldPopulated(fields.blNumber) ||
    isFieldPopulated(fields.invoiceTotal) ||
    isFieldPopulated(fields.exporterName) ||
    isFieldPopulated(fields.importerName);

  if (orderedActive.length === 0 && (orderedMissing.length === 0 || !hasConcreteShipmentContext)) {
    const coreSpecs = [
      FIELD_DEFS.invoiceNumber,
      FIELD_DEFS.exporterName,
      FIELD_DEFS.importerName,
      FIELD_DEFS.originCountry,
      FIELD_DEFS.destinationCountry,
      isService ? FIELD_DEFS.purposeCode : FIELD_DEFS.hsCode,
      FIELD_DEFS.invoiceCurrency,
      FIELD_DEFS.invoiceTotal,
      FIELD_DEFS.goodsDescriptionEn,
    ].filter((spec) => isSpecApplicable(spec, regime, isService, fields));

    coreSpecs.forEach((s) => claimedPrimaryKeys.add(s.key));
    const filledCount = coreSpecs.filter((s) => isFieldPopulated(fields[s.key])).length;
    const reqSpecs = coreSpecs.filter((s) => s.requiredForDoc);
    const filledReq = reqSpecs.filter((s) => isFieldPopulated(fields[s.key])).length;

    groups.push({
      id: 'group-core-intake',
      groupKind: 'core_intake',
      titleEn: 'Core Shipment Intake (Upload documents to expand dynamically)',
      titleAr: 'البيانات الأساسية للشحنة (ارفع المستندات لتظهر حقول كل مستند تلقائياً)',
      purposeEn:
        'Uploading a Commercial Invoice, B/L, Packing List, or Certificate of Origin automatically organizes extracted fields by document and activates cross-document legal matching.',
      purposeAr:
        'بمجرد رفع فاتورة أو بوليصة شحن أو قائمة تعبئة أو شهادة منشأ، تُدرج الحقول تلقائياً حسب كل مستند وتُفعّل المطابقة القانونية بينها.',
      status: filledCount === 0 ? 'MISSING_DOC' : filledReq === reqSpecs.length ? 'COMPLETE' : 'PARTIAL',
      sourceFiles: [],
      requiredByLaws: [],
      primaryFields: coreSpecs,
      crossRefFields: [],
      filledCount,
      requiredCount: reqSpecs.length,
      mismatchCount: 0,
    });
    return groups;
  }

  const pushCategoryGroup = (cat: DocumentCategory, isAttached: boolean) => {
    const schema = DOCUMENT_FIELD_SCHEMAS[cat];
    const segs = attachedSegsByCat.get(cat) ?? [];
    const docItem = checklistByCat.get(cat);
    const sourceFiles = docItem?.fileName
      ? [docItem.fileName]
      : Array.from(
          new Set(
            segs
              .map((s) => s.sourceFileName || s.pageOrSectionLabel)
              .filter((v): v is string => Boolean(v))
          )
        );

    const applicableSpecs = schema.fields.filter((spec) =>
      isSpecApplicable(spec, regime, isService, fields)
    );

    const primaryFields: DynamicFieldSpec[] = [];
    const crossRefFields: CrossRefFieldEntry[] = [];
    let mismatchCount = 0;

    for (const spec of applicableSpecs) {
      const effectiveSpec: DynamicFieldSpec =
        spec.key === 'acidOrLc' && evaluation.shipmentProfile && !evaluation.shipmentProfile.isAcidImportRequired
          ? {
              ...spec,
              labelEn: 'Export UCR / Pre-Arrival / L/C Ref',
              labelAr: 'مرجع بيان الصادر / الإقرار المسبق / الاعتماد',
              placeholder: 'EXP-UCR-8841 / MIRSAL2-8841',
            }
          : spec;
      if (!claimedPrimaryKeys.has(effectiveSpec.key)) {
        claimedPrimaryKeys.add(effectiveSpec.key);
        primaryOwnerByKey.set(effectiveSpec.key, {
          docNameEn: schema.nameEn,
          docNameAr: schema.nameAr,
        });
        primaryFields.push(effectiveSpec);
      } else {
        const owner = primaryOwnerByKey.get(spec.key)!;
        const masterRaw = fields[spec.key];
        const masterDisplay = formatFieldDisplay(masterRaw, fields.invoiceCurrency, spec.key);

        const segWithValue = segs.find((s) => isFieldPopulated(getSegmentFieldValue(s, spec.key)));
        const thisDocRaw = segWithValue ? getSegmentFieldValue(segWithValue, spec.key) : null;
        const thisDocDisplay = isFieldPopulated(thisDocRaw)
          ? formatFieldDisplay(thisDocRaw, fields.invoiceCurrency, spec.key)
          : null;

        const cmpItem = evaluation.crossDocComparisons.find(
          (c) =>
            c.field === spec.key &&
            c.valuesByDoc.some((v) => v.category === cat)
        );

        let status: CrossRefFieldEntry['status'] = 'MISSING_ON_THIS_DOC';
        if (cmpItem?.status === 'MISMATCH') {
          status = 'MISMATCH';
          mismatchCount += 1;
        } else if (cmpItem?.status === 'MATCHED') {
          status = 'MATCHED';
        } else if (thisDocDisplay !== null && masterDisplay) {
          if (areCrossRefValuesEquivalent(spec.key, thisDocRaw, masterRaw)) {
            status = 'MATCHED';
          } else {
            status = 'MISMATCH';
            mismatchCount += 1;
          }
        } else if (thisDocDisplay !== null || masterDisplay) {
          status = isAttached && segs.length > 0 ? 'MISSING_ON_THIS_DOC' : 'SINGLE_SOURCE';
        }

        // Only display cross-ref pill when there's a value to compare OR this document is attached and missing it
        if (masterDisplay || thisDocDisplay || isAttached) {
          crossRefFields.push({
            key: spec.key,
            labelEn: spec.labelEn,
            labelAr: spec.labelAr,
            primaryDocNameEn: owner.docNameEn,
            primaryDocNameAr: owner.docNameAr,
            masterValue: masterDisplay || '—',
            thisDocValue: thisDocDisplay,
            status,
          });
        }
      }
    }

    // Count conflicts impacting primary fields of this group too
    for (const pf of primaryFields) {
      if (
        evaluation.crossDocComparisons.some(
          (c) => c.status === 'MISMATCH' && c.field === pf.key
        )
      ) {
        mismatchCount += 1;
      }
    }

    const requiredPrimary = primaryFields.filter((s) => s.requiredForDoc);
    const filledPrimaryReq = requiredPrimary.filter((s) =>
      isRequiredFieldSatisfiedForDoc(s.key, shipment, docItem)
    ).length;
    const filledCount = primaryFields.filter((s) =>
      isRequiredFieldSatisfiedForDoc(s.key, shipment, docItem)
    ).length;
    const isVerifiedDoc = Boolean(docItem?.verification === 'verified');
    const isFlaggedDoc = Boolean(docItem?.verification === 'flagged');

    let status: DynamicDocumentFieldGroup['status'] = 'PARTIAL';
    if (!isAttached) {
      status = 'MISSING_DOC';
    } else if (mismatchCount > 0 || isFlaggedDoc) {
      status = 'CONFLICT';
    } else if (filledPrimaryReq === requiredPrimary.length && requiredPrimary.length > 0) {
      status = isVerifiedDoc ? 'COMPLETE' : 'UNVERIFIED';
    } else if (requiredPrimary.length === 0 && filledCount > 0) {
      status = isVerifiedDoc ? 'COMPLETE' : 'UNVERIFIED';
    } else if (requiredPrimary.length === 0 && filledCount === 0 && crossRefFields.length > 0) {
      const hasCrossRefMismatch = crossRefFields.some((c) => c.status === 'MISMATCH');
      status = hasCrossRefMismatch ? 'CONFLICT' : isVerifiedDoc ? 'COMPLETE' : 'UNVERIFIED';
    }

    groups.push({
      id: `group-${cat}`,
      groupKind: isAttached ? 'attached_doc' : 'missing_required_doc',
      category: cat,
      titleEn: schema.nameEn,
      titleAr: schema.nameAr,
      purposeEn: schema.purposeEn,
      purposeAr: schema.purposeAr,
      penaltyRiskEn: schema.penaltyRiskEn,
      penaltyRiskAr: schema.penaltyRiskAr,
      status,
      sourceFiles,
      requiredByLaws: lawsByDocCat.get(cat) ?? [],
      primaryFields,
      crossRefFields,
      filledCount,
      requiredCount: requiredPrimary.length,
      mismatchCount,
    });
  };

  // Attached / active documents first, followed by missing mandatory documents required by matched laws
  for (const cat of orderedActive) pushCategoryGroup(cat, true);
  for (const cat of orderedMissing) pushCategoryGroup(cat, false);

  // Surface any populated field not already claimed so zero extracted/manual data is ever hidden
  const extraPopulated = ALL_MANUAL_FIELD_SPECS.filter(
    (spec) => !claimedPrimaryKeys.has(spec.key) && isFieldPopulated(fields[spec.key])
  );
  if (extraPopulated.length > 0) {
    extraPopulated.forEach((s) => claimedPrimaryKeys.add(s.key));
    groups.push({
      id: 'group-other-populated',
      groupKind: 'other_populated',
      titleEn: 'Additional Extracted / Shipment Reference Fields',
      titleAr: 'حقول إضافية مستخرجة أو مدخلة للشحنة',
      purposeEn: 'Fields detected in your packet or entered manually outside the primary document groups above.',
      purposeAr: 'بيانات تم استخراجها من الحزمة أو إدخالها يدوياً خارج المجموعات الأساسية أعلاه.',
      status: 'UNVERIFIED',
      sourceFiles: [],
      requiredByLaws: [],
      primaryFields: extraPopulated,
      crossRefFields: [],
      filledCount: extraPopulated.length,
      requiredCount: 0,
      mismatchCount: 0,
    });
  }

  return groups;
}

/**
 * Summarizes the shipment's legal compliance, cross-document matching, and
 * documentary completeness so operators immediately see hold/rejection/fine risks.
 */
export function buildLegalIntegritySummary(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  groups: DynamicDocumentFieldGroup[]
): LegalIntegritySummary {
  const requiredDocs = shipment.documents.filter((d) => d.required);
  const attachedRequiredDocs = requiredDocs.filter((d) => d.present);
  const missingDocCount = evaluation.missingRequiredDocs.length;
  const unverifiedDocsCount = attachedRequiredDocs.filter(
    (d) => d.verification !== 'verified'
  ).length;

  const matchedChecksCount = evaluation.crossDocComparisons.filter(
    (c) => c.status === 'MATCHED'
  ).length;
  const mismatchChecksCount = evaluation.crossDocComparisons.filter(
    (c) => c.status === 'MISMATCH'
  ).length;
  const singleSourceChecksCount = evaluation.crossDocComparisons.filter(
    (c) => c.status === 'SINGLE_SOURCE'
  ).length;

  let totalRequiredFields = 0;
  let filledRequiredFields = 0;
  for (const g of groups) {
    if (g.groupKind === 'core_intake' || g.groupKind === 'other_populated') continue;
    const docItem = g.category
      ? shipment.documents.find((d) => d.category === g.category)
      : undefined;
    totalRequiredFields += g.requiredCount;
    for (const f of g.primaryFields) {
      if (f.requiredForDoc && isRequiredFieldSatisfiedForDoc(f.key, shipment, docItem)) {
        filledRequiredFields += 1;
      }
    }
  }

  const topRisks: LegalIntegritySummary['topRisks'] = [];
  if (evaluation.isNumericScoreBlocked) {
    topRisks.push({
      code: 'OCR_BLOCKED',
      severity: 'critical',
      textEn: 'Corrupted or unreadable document quarantined — clearance cannot proceed until re-processed.',
      textAr: 'يوجد مستند غير مقروء أو تالف معزول — لا يمكن اعتماد التخليص قبل إعادة المعالجة أو القص اليدوي (ROI).',
    });
  }
  if (mismatchChecksCount > 0) {
    topRisks.push({
      code: 'CROSS_DOC_CONFLICT',
      severity: 'critical',
      textEn: `${mismatchChecksCount} cross-document mismatch(es) found — risks customs hold, inspection delay, or penalties.`,
      textAr: `تم رصد ${mismatchChecksCount} تعارض بين المستندات — يهدد بإيقاف الشحنة أو تأخير الكشف أو فرض غرامات.`,
    });
  }
  if (missingDocCount > 0) {
    const namesEn = evaluation.missingRequiredDocs.map((d) => d.nameEn).slice(0, 3).join(', ');
    const namesAr = evaluation.missingRequiredDocs.map((d) => d.nameAr).slice(0, 3).join('، ');
    topRisks.push({
      code: 'MISSING_MANDATORY_DOCS',
      severity: 'warning',
      textEn: `${missingDocCount} mandatory legal document(s) missing (${namesEn}) — incomplete packet risks rejection.`,
      textAr: `ينقص ${missingDocCount} مستند قانوني إلزامي (${namesAr}) — نقص الملف يعرض الشحنة للرفض أو الإيقاف.`,
    });
  }
  const errorIssuesCount = evaluation.issues.filter((i) => i.severity === 'error').length;
  if (errorIssuesCount > 0 && mismatchChecksCount === 0) {
    topRisks.push({
      code: 'COMPLIANCE_ERRORS',
      severity: 'critical',
      textEn: `${errorIssuesCount} legal compliance error(s) detected — resolve before submitting to customs.`,
      textAr: `تم رصد ${errorIssuesCount} مخالفة/خطأ امتثال قانوني — يجب معالجته قبل التقديم للجمارك.`,
    });
  }

  const isAwaitingIntake = evaluation.issues.some((i) => i.code === 'AWAITING_INTAKE');
  const hasConflictRisk =
    Boolean(evaluation.isNumericScoreBlocked) ||
    mismatchChecksCount > 0 ||
    evaluation.verdict === 'UNVERIFIED_OR_CONFLICT';
  const hasIncompleteRisk =
    !isAwaitingIntake &&
    (missingDocCount > 0 ||
      filledRequiredFields < totalRequiredFields ||
      evaluation.verdict === 'INCOMPLETE');

  const integrityStatus: LegalIntegritySummary['integrityStatus'] = isAwaitingIntake
    ? 'REQUIRES_COMPLETION'
    : hasConflictRisk
    ? 'CONFLICT_HOLD_RISK'
    : hasIncompleteRisk
    ? 'REQUIRES_COMPLETION'
    : 'LEGALLY_INTEGRATED';

  return {
    integrityStatus,
    hasPenaltyOrHoldRisk: !isAwaitingIntake && (hasConflictRisk || missingDocCount > 0),
    attachedDocCount: attachedRequiredDocs.length,
    requiredDocCount: requiredDocs.length,
    missingDocCount,
    matchedChecksCount,
    mismatchChecksCount,
    singleSourceChecksCount,
    filledRequiredFields,
    totalRequiredFields,
    unverifiedDocsCount,
    matchedLawsCount: evaluation.matchedLaws.length,
    topRisks,
  };
}
