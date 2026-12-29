import type { ShipmentFields } from '../types/tradeflow';

export interface LcTerms {
  lcNumber: string;
  issuingBank: string;
  beneficiary: string;
  applicant: string;
  currency: string;
  amount: number | null;
  tolerancePct: number; // e.g., 5 means +/-5% (UCP 600 Art. 30)
  expiryDate: string; // YYYY-MM-DD
  latestShipmentDate: string; // YYYY-MM-DD
  portOfLoading: string;
  portOfDischarge: string;
  incoterms: string;
  goodsDescription: string;
  presentationDays: number | null; // e.g., 21 days (UCP 600 Art. 14c default)
  partialShipmentsAllowed: boolean;
  transshipmentAllowed: boolean;
}

export type LcDiscrepancySeverity = 'critical' | 'warning' | 'info';

export interface LcDiscrepancy {
  id: string;
  ucpArticle: string;
  severity: LcDiscrepancySeverity;
  field: string;
  titleEn: string;
  titleAr: string;
  lcValue: string;
  shipmentValue: string;
  remediationEn: string;
  remediationAr: string;
}

export interface LcEvaluationReport {
  status: 'NO_TERMS' | 'CLEAN' | 'DISCREPANCIES_FOUND';
  checkedCount: number;
  criticalCount: number;
  warningCount: number;
  discrepancies: LcDiscrepancy[];
}

export function createEmptyLcTerms(): LcTerms {
  return {
    lcNumber: '',
    issuingBank: '',
    beneficiary: '',
    applicant: '',
    currency: 'USD',
    amount: null,
    tolerancePct: 0,
    expiryDate: '',
    latestShipmentDate: '',
    portOfLoading: '',
    portOfDischarge: '',
    incoterms: '',
    goodsDescription: '',
    presentationDays: 21,
    partialShipmentsAllowed: true,
    transshipmentAllowed: true,
  };
}

function normalizeParty(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\b(llc|ltd|limited|inc|incorporated|corp|co|company|gmbh|s\.?a\.?e\.?|s\.?a\.?|pvt|plc|fzco|fze|dmcc)\b/gi, ' ')
    .replace(/(شركة|ذ\.م\.م|ش\.م\.م|مؤسسة|مجموعة)/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

function partyNamesAlign(a: string, b: string): boolean {
  const na = normalizeParty(a);
  const nb = normalizeParty(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 6 && nb.length >= 6 && (na.includes(nb) || nb.includes(na))) {
    return true;
  }
  const ta = new Set(na.split(/\s+/).filter((t) => t.length >= 3));
  const tb = new Set(nb.split(/\s+/).filter((t) => t.length >= 3));
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const token of ta) {
    if (tb.has(token)) shared += 1;
  }
  return shared / Math.min(ta.size, tb.size) >= 0.7;
}

function normalizePortToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\([a-z]{5}\)/gi, ' ')
    .replace(/\b(port|of|harbor|harbour|terminal|islamic|east|west|ميناء)\b/gi, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim();
}

function portsAlign(lcPort: string, shipPort: string): boolean {
  const rawA = lcPort.toLowerCase();
  const rawB = shipPort.toLowerCase();
  // Match UN/LOCODE like EGALY / AEJEA / SAJED / DEHAM
  const locA = rawA.match(/\b([a-z]{5})\b/);
  const locB = rawB.match(/\b([a-z]{5})\b/);
  if (locA && locB && locA[1] === locB[1]) return true;

  const na = normalizePortToken(lcPort);
  const nb = normalizePortToken(shipPort);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;

  const ta = na.split(/\s+/).filter((t) => t.length >= 3);
  const tb = nb.split(/\s+/).filter((t) => t.length >= 3);
  return ta.some((token) => tb.includes(token));
}

function parseSwiftDate(raw: string): string {
  const clean = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  // SWIFT YYMMDD format (e.g., 270125 -> 2027-01-25)
  const m = clean.match(/^(\d{2})(\d{2})(\d{2})$/);
  if (m) {
    const yy = Number(m[1]);
    const yyyy = yy >= 70 ? 1900 + yy : 2000 + yy;
    return `${yyyy}-${m[2]}-${m[3]}`;
  }
  const dmy = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

function parseNumericAmount(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;
  // SWIFT MT700 uses comma as decimal separator: 64200,00
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    const val = Number(cleaned.replace(',', '.'));
    return Number.isFinite(val) ? val : null;
  }
  const val = Number(cleaned.replace(/,/g, ''));
  return Number.isFinite(val) ? val : null;
}

/**
 * Offline parser for SWIFT MT700 tagged L/C messages AND plain bilingual key-value L/C notes.
 * Runs 100% locally in the browser.
 */
export function parseLcText(rawText: string): Partial<LcTerms> {
  const text = rawText.replace(/\r\n/g, '\n');
  const out: Partial<LcTerms> = {};

  // Detect SWIFT MT700 tags first
  const tagMap = new Map<string, string>();
  const swiftMatches = text.matchAll(/^:(\d{2}[A-Z]?):\s*([\s\S]*?)(?=^:\d{2}[A-Z]?:|\Z)/gm);
  for (const m of swiftMatches) {
    tagMap.set(m[1].toUpperCase(), m[2].trim());
  }

  if (tagMap.has('20')) out.lcNumber = tagMap.get('20')!.split('\n')[0].trim();
  if (tagMap.has('31D')) {
    const dm = tagMap.get('31D')!.match(/(\d{6})/);
    if (dm) out.expiryDate = parseSwiftDate(dm[1]);
  }
  if (tagMap.has('32B')) {
    const cm = tagMap.get('32B')!.match(/([A-Z]{3})\s*([\d.,]+)/i);
    if (cm) {
      out.currency = cm[1].toUpperCase();
      out.amount = parseNumericAmount(cm[2]);
    }
  }
  if (tagMap.has('39A')) {
    const tm = tagMap.get('39A')!.match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
    if (tm) out.tolerancePct = Math.max(Number(tm[1]), Number(tm[2]));
  }
  if (tagMap.has('43P')) {
    out.partialShipmentsAllowed = !/not\s*allowed|prohibited/i.test(tagMap.get('43P')!);
  }
  if (tagMap.has('43T')) {
    out.transshipmentAllowed = !/not\s*allowed|prohibited/i.test(tagMap.get('43T')!);
  }
  if (tagMap.has('44C')) {
    const sm = tagMap.get('44C')!.match(/(\d{6}|\d{4}-\d{2}-\d{2})/);
    if (sm) out.latestShipmentDate = parseSwiftDate(sm[1]);
  }
  if (tagMap.has('44E')) out.portOfLoading = tagMap.get('44E')!.split('\n')[0].trim();
  if (tagMap.has('44F')) out.portOfDischarge = tagMap.get('44F')!.split('\n')[0].trim();
  if (tagMap.has('45A')) {
    const desc = tagMap.get('45A')!;
    out.goodsDescription = desc.replace(/\s+/g, ' ').trim();
    const inc = desc.match(/\b(FOB|CIF|CFR|EXW|DDP|DAP|CIP|CPT|FCA)\b/i);
    if (inc) out.incoterms = inc[1].toUpperCase();
  }
  if (tagMap.has('48')) {
    const pm = tagMap.get('48')!.match(/(\d{1,2})\s*days?/i);
    if (pm) out.presentationDays = Number(pm[1]);
  }
  if (tagMap.has('50')) out.applicant = tagMap.get('50')!.split('\n')[0].trim();
  if (tagMap.has('59')) out.beneficiary = tagMap.get('59')!.split('\n')[0].trim();

  // Plain bilingual key-value fallbacks (only populate missing fields)
  const kv = (patterns: RegExp[]): string => {
    for (const re of patterns) {
      const m = text.match(re);
      if (m?.[1]) return m[1].trim();
    }
    return '';
  };

  if (!out.lcNumber) {
    const v = kv([/(?:L\/C|LC|Letter of Credit|رقم الاعتماد)(?:\s*No\.?|\s*Number|\s*Ref)?\s*[:#]\s*([^\n|]+)/i]);
    if (v) out.lcNumber = v;
  }
  if (!out.issuingBank) {
    const v = kv([/(?:Issuing Bank|البنك المصدر)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.issuingBank = v;
  }
  if (!out.beneficiary) {
    const v = kv([/(?:Beneficiary|المستفيد|Exporter)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.beneficiary = v;
  }
  if (!out.applicant) {
    const v = kv([/(?:Applicant|طالب الاعتماد|Importer)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.applicant = v;
  }
  if (out.amount == null) {
    const v = kv([/(?:Amount|قيمة الاعتماد|المبلغ)\s*[:]\s*(?:([A-Z]{3})\s*)?([\d.,]+)/i]);
    const amtMatch = text.match(/(?:Amount|قيمة الاعتماد|المبلغ)\s*[:]\s*(?:([A-Z]{3})\s*)?([\d.,]+)/i);
    if (amtMatch) {
      if (amtMatch[1]) out.currency = amtMatch[1].toUpperCase();
      out.amount = parseNumericAmount(amtMatch[2]);
    } else if (v) {
      out.amount = parseNumericAmount(v);
    }
  }
  if (!out.currency) {
    const v = kv([/(?:Currency|العملة)\s*[:]\s*([A-Z]{3})/i]);
    if (v) out.currency = v.toUpperCase();
  }
  if (!out.expiryDate) {
    const v = kv([/(?:Expiry|Expiry Date|تاريخ الانتهاء)\s*[:]\s*(\d{4}-\d{2}-\d{2}|\d{6}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i]);
    if (v) out.expiryDate = parseSwiftDate(v);
  }
  if (!out.latestShipmentDate) {
    const v = kv([/(?:Latest Shipment|Last Ship(?:ment)? Date|آخر تاريخ شحن)\s*[:]\s*(\d{4}-\d{2}-\d{2}|\d{6}|\d{1,2}[/-]\d{1,2}[/-]\d{4})/i]);
    if (v) out.latestShipmentDate = parseSwiftDate(v);
  }
  if (!out.portOfLoading) {
    const v = kv([/(?:Port of Loading|POL|ميناء الشحن)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.portOfLoading = v;
  }
  if (!out.portOfDischarge) {
    const v = kv([/(?:Port of Discharge|POD|ميناء الوصول|ميناء التفريغ)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.portOfDischarge = v;
  }
  if (!out.incoterms) {
    const v = kv([/(?:Incoterms?|شروط التسليم)\s*[:]\s*(FOB|CIF|CFR|EXW|DDP|DAP|CIP|CPT|FCA)/i]);
    if (v) out.incoterms = v.toUpperCase();
  }
  if (!out.goodsDescription) {
    const v = kv([/(?:Goods|Description of Goods|وصف البضاعة)\s*[:]\s*([^\n|]+)/i]);
    if (v) out.goodsDescription = v;
  }

  return out;
}

function significantKeywords(text: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'per', 'as', 'in', 'of', 'to', 'on', 'by', 'grade', 'type', 'new',
    'في', 'من', 'إلى', 'على', 'مع', 'أو',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stop.has(w));
}

export function evaluateLcCompliance(
  terms: LcTerms,
  fields: ShipmentFields
): LcEvaluationReport {
  const hasAnyTerm = Boolean(
    terms.lcNumber.trim() ||
      terms.amount != null ||
      terms.beneficiary.trim() ||
      terms.applicant.trim() ||
      terms.expiryDate.trim() ||
      terms.latestShipmentDate.trim() ||
      terms.portOfLoading.trim() ||
      terms.portOfDischarge.trim() ||
      terms.goodsDescription.trim()
  );

  if (!hasAnyTerm) {
    return {
      status: 'NO_TERMS',
      checkedCount: 0,
      criticalCount: 0,
      warningCount: 0,
      discrepancies: [],
    };
  }

  const discrepancies: LcDiscrepancy[] = [];
  let checkedCount = 0;

  // 1. Beneficiary vs Exporter (UCP 600 Art. 18a)
  if (terms.beneficiary.trim() && fields.exporterName.trim()) {
    checkedCount += 1;
    if (!partyNamesAlign(terms.beneficiary, fields.exporterName)) {
      discrepancies.push({
        id: 'lc-beneficiary',
        ucpArticle: 'UCP 600 Art. 18(a)',
        severity: 'critical',
        field: 'exporterName',
        titleEn: 'Beneficiary mismatch with Commercial Invoice exporter',
        titleAr: 'اختلاف اسم المستفيد في الاعتماد عن اسم المصدّر في الفاتورة',
        lcValue: terms.beneficiary,
        shipmentValue: fields.exporterName,
        remediationEn: 'Invoice must be issued exactly in the name of the L/C beneficiary.',
        remediationAr: 'يجب إصدار الفاتورة التجارية بنفس اسم المستفيد الوارد في الاعتماد المستندي تماماً.',
      });
    }
  }

  // 2. Applicant vs Importer (UCP 600 Art. 18a)
  if (terms.applicant.trim() && fields.importerName.trim()) {
    checkedCount += 1;
    if (!partyNamesAlign(terms.applicant, fields.importerName)) {
      discrepancies.push({
        id: 'lc-applicant',
        ucpArticle: 'UCP 600 Art. 18(a)',
        severity: 'critical',
        field: 'importerName',
        titleEn: 'Applicant mismatch with Commercial Invoice importer',
        titleAr: 'اختلاف اسم طالب الاعتماد عن اسم المستورد في الفاتورة',
        lcValue: terms.applicant,
        shipmentValue: fields.importerName,
        remediationEn: 'Amend the invoice consignee/bill-to entity to match the L/C applicant.',
        remediationAr: 'عدّل بيانات المشتري/المستورد في الفاتورة لتطابق طالب الاعتماد البنكي.',
      });
    }
  }

  // 3. Currency exact match (UCP 600 Art. 18b)
  if (terms.currency.trim() && fields.invoiceCurrency.trim()) {
    checkedCount += 1;
    if (terms.currency.trim().toUpperCase() !== fields.invoiceCurrency.trim().toUpperCase()) {
      discrepancies.push({
        id: 'lc-currency',
        ucpArticle: 'UCP 600 Art. 18(b)',
        severity: 'critical',
        field: 'invoiceCurrency',
        titleEn: 'Invoice currency differs from L/C currency',
        titleAr: 'اختلاف عملة الفاتورة عن عملة الاعتماد المستندي',
        lcValue: terms.currency.toUpperCase(),
        shipmentValue: fields.invoiceCurrency.toUpperCase(),
        remediationEn: 'Reissue the invoice in the exact currency specified in SWIFT MT700 field :32B:.',
        remediationAr: 'أعد إصدار الفاتورة بنفس العملة المحددة في حقل 32B بالاعتماد المستندي.',
      });
    }
  }

  // 4. Amount & Tolerance Check (UCP 600 Art. 18 / Art. 30)
  if (terms.amount != null && terms.amount > 0 && fields.invoiceTotal != null && fields.invoiceTotal > 0) {
    checkedCount += 1;
    const tol = Math.max(0, Math.min(20, Number(terms.tolerancePct) || 0));
    const maxAllowed = terms.amount * (1 + tol / 100);
    if (fields.invoiceTotal > maxAllowed + 0.01) {
      discrepancies.push({
        id: 'lc-amount-over',
        ucpArticle: 'UCP 600 Art. 18 / Art. 30',
        severity: 'critical',
        field: 'invoiceTotal',
        titleEn: 'Invoice total exceeds L/C maximum credit amount',
        titleAr: 'إجمالي الفاتورة يتجاوز السقف المالي المسموح للاعتماد المستندي',
        lcValue: `${terms.currency} ${terms.amount.toLocaleString()}${tol > 0 ? ` (±${tol}%)` : ''}`,
        shipmentValue: `${fields.invoiceCurrency} ${fields.invoiceTotal.toLocaleString()}`,
        remediationEn: 'Reduce invoice total within the permitted credit cap or request an L/C amendment from the issuing bank.',
        remediationAr: 'خفّض قيمة الفاتورة ضمن السقف المسموح أو اطلب تعديلاً رسمياً (Amendment) من البنك المصدر.',
      });
    }
  }

  // 5. Latest Shipment Date vs ETD (UCP 600 Art. 14 / 20)
  if (/^\d{4}-\d{2}-\d{2}$/.test(terms.latestShipmentDate) && /^\d{4}-\d{2}-\d{2}$/.test(fields.etdDate)) {
    checkedCount += 1;
    if (fields.etdDate > terms.latestShipmentDate) {
      discrepancies.push({
        id: 'lc-late-shipment',
        ucpArticle: 'UCP 600 Art. 14 / Art. 20',
        severity: 'critical',
        field: 'etdDate',
        titleEn: 'Late shipment: ETD is after L/C latest shipment date',
        titleAr: 'تأخر الشحن: تاريخ المغادرة (ETD) بعد آخر موعد شحن مسموح في الاعتماد',
        lcValue: terms.latestShipmentDate,
        shipmentValue: fields.etdDate,
        remediationEn: 'Request an extension amendment on field :44C: before presenting the bill of lading.',
        remediationAr: 'اطلب تمديد آخر تاريخ شحن (حقل 44C) من البنك قبل تقديم بوليصة الشحن.',
      });
    }
  }

  // 6. Expiry Date vs ETD / Doc Cutoff (UCP 600 Art. 6)
  if (/^\d{4}-\d{2}-\d{2}$/.test(terms.expiryDate)) {
    const compareDate = /^\d{4}-\d{2}-\d{2}$/.test(fields.etdDate) ? fields.etdDate : '';
    if (compareDate) {
      checkedCount += 1;
      if (compareDate > terms.expiryDate) {
        discrepancies.push({
          id: 'lc-expired',
          ucpArticle: 'UCP 600 Art. 6(d)',
          severity: 'critical',
          field: 'etdDate',
          titleEn: 'L/C expired before shipment departure date',
          titleAr: 'انتهاء صلاحية الاعتماد المستندي قبل تاريخ مغادرة الشحنة',
          lcValue: terms.expiryDate,
          shipmentValue: compareDate,
          remediationEn: 'Do not ship until issuing bank amends and extends L/C expiry (:31D:).',
          remediationAr: 'لا تشحن قبل استلام تعديل رسمي من البنك يمدد تاريخ صلاحية الاعتماد (حقل 31D).',
        });
      }
    }
  }

  // 7. Port of Loading (POL) (UCP 600 Art. 20a)
  if (terms.portOfLoading.trim() && fields.originPort.trim()) {
    checkedCount += 1;
    if (!portsAlign(terms.portOfLoading, fields.originPort)) {
      discrepancies.push({
        id: 'lc-pol',
        ucpArticle: 'UCP 600 Art. 20(a)(iii)',
        severity: 'critical',
        field: 'originPort',
        titleEn: 'Port of loading differs from L/C terms',
        titleAr: 'اختلاف ميناء الشحن (POL) عن الميناء المحدد في الاعتماد',
        lcValue: terms.portOfLoading,
        shipmentValue: fields.originPort,
        remediationEn: 'Confirm B/L shows the exact Port of Loading stated in :44E: or obtain bank amendment.',
        remediationAr: 'تأكد من ذكر نفس ميناء الشحن المحدد في حقل 44E بالبوليصة أو اطلب تعديل الاعتماد.',
      });
    }
  }

  // 8. Port of Discharge (POD) (UCP 600 Art. 20a)
  if (terms.portOfDischarge.trim() && fields.destinationPort.trim()) {
    checkedCount += 1;
    if (!portsAlign(terms.portOfDischarge, fields.destinationPort)) {
      discrepancies.push({
        id: 'lc-pod',
        ucpArticle: 'UCP 600 Art. 20(a)(iii)',
        severity: 'critical',
        field: 'destinationPort',
        titleEn: 'Port of discharge differs from L/C terms',
        titleAr: 'اختلاف ميناء الوصول/التفريغ (POD) عن الميناء المحدد في الاعتماد',
        lcValue: terms.portOfDischarge,
        shipmentValue: fields.destinationPort,
        remediationEn: 'Align destination port with :44F: on the bill of lading prior to presentation.',
        remediationAr: 'وحّد ميناء الوصول مع حقل 44F في بوليصة الشحن قبل تقديم المستندات للبنك.',
      });
    }
  }

  // 9. Incoterms alignment
  if (terms.incoterms.trim() && fields.incoterms.trim()) {
    checkedCount += 1;
    if (terms.incoterms.trim().toUpperCase() !== fields.incoterms.trim().toUpperCase()) {
      discrepancies.push({
        id: 'lc-incoterms',
        ucpArticle: 'UCP 600 Art. 14(d)',
        severity: 'warning',
        field: 'incoterms',
        titleEn: 'Incoterms mismatch between L/C and invoice',
        titleAr: 'اختلاف شروط التسليم (Incoterms) بين الاعتماد والفاتورة',
        lcValue: terms.incoterms.toUpperCase(),
        shipmentValue: fields.incoterms.toUpperCase(),
        remediationEn: 'Verify freight/insurance charges and align Incoterms across invoice and L/C.',
        remediationAr: 'تحقق من تكاليف الشحن والتأمين ووحّد شرط التسليم بين الفاتورة والاعتماد.',
      });
    }
  }

  // 10. Goods Description correspondence (UCP 600 Art. 18c)
  const lcGoodsTokens = significantKeywords(terms.goodsDescription);
  const shipGoodsText = `${fields.goodsDescriptionEn} ${fields.goodsDescriptionAr}`;
  if (lcGoodsTokens.length >= 2 && shipGoodsText.trim().length > 0) {
    checkedCount += 1;
    const shipLower = shipGoodsText.toLowerCase();
    const matched = lcGoodsTokens.filter((tok) => shipLower.includes(tok));
    const ratio = matched.length / lcGoodsTokens.length;
    if (ratio < 0.45) {
      discrepancies.push({
        id: 'lc-goods-desc',
        ucpArticle: 'UCP 600 Art. 18(c)',
        severity: 'warning',
        field: 'goodsDescriptionEn',
        titleEn: 'Invoice goods description may not correspond closely to L/C',
        titleAr: 'وصف البضاعة في الفاتورة لا يتطابق بشكل كافٍ مع وصف الاعتماد',
        lcValue: terms.goodsDescription,
        shipmentValue: fields.goodsDescriptionEn || fields.goodsDescriptionAr,
        remediationEn: 'Commercial invoice description must correspond word-for-word with L/C field :45A:.',
        remediationAr: 'يفضل أن يتطابق وصف البضاعة في الفاتورة التجارية نصياً مع حقل 45A بالاعتماد البنكي.',
      });
    }
  }

  const criticalCount = discrepancies.filter((d) => d.severity === 'critical').length;
  const warningCount = discrepancies.filter((d) => d.severity === 'warning').length;

  return {
    status: discrepancies.length === 0 ? 'CLEAN' : 'DISCREPANCIES_FOUND',
    checkedCount,
    criticalCount,
    warningCount,
    discrepancies,
  };
}
