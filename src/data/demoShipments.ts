import {
  CustomsLawRule,
  DocumentCategory,
  DocumentChecklistItem,
  ShipmentFields,
  ShipmentRecord,
} from '../types/tradeflow';

export function offsetIsoDate(daysOffset: number, baseDate: Date = new Date()): string {
  const copy = new Date(baseDate.getTime());
  copy.setUTCDate(copy.getUTCDate() + daysOffset);
  return copy.toISOString().slice(0, 10);
}

export const DOCUMENT_CATALOG: Record<
  DocumentCategory,
  { nameEn: string; nameAr: string }
> = {
  commercial_invoice: {
    nameEn: 'Commercial Invoice',
    nameAr: 'الفاتورة التجارية',
  },
  packing_list: {
    nameEn: 'Packing List',
    nameAr: 'قائمة التعبئة',
  },
  bill_of_lading: {
    nameEn: 'Bill of Lading / Air Waybill',
    nameAr: 'بوليصة الشحن البحري / الجوي',
  },
  certificate_of_origin: {
    nameEn: 'Certificate of Origin',
    nameAr: 'شهادة المنشأ',
  },
  saber_conformity: {
    nameEn: 'SABER Conformity Certificate (PCoC/SCoC)',
    nameAr: 'شهادة المطابقة سابر (SABER)',
  },
  eur1_rex_declaration: {
    nameEn: 'EUR.1 / REX Origin Declaration',
    nameAr: 'إقرار منشأ يورو ١ / REX الأوروبي',
  },
  phytosanitary_cert: {
    nameEn: 'Phytosanitary / Health Certificate',
    nameAr: 'الشهادة الصحية / الحجر الزراعي',
  },
  customs_declaration: {
    nameEn: 'Pre-Arrival Customs Declaration (ACI / Nafeza)',
    nameAr: 'الإقرار الجمركي المسبق (ACI / نافذة)',
  },
};

export function createChecklistFromCategories(
  requiredCategories: DocumentCategory[],
  presentMap: Partial<
    Record<
      DocumentCategory,
      {
        present: boolean;
        verified: boolean;
        flagged?: boolean;
        fileName?: string;
        referenceNumber?: string;
        notesEn?: string;
        notesAr?: string;
      }
    >
  > = {}
): DocumentChecklistItem[] {
  const allCategories: DocumentCategory[] = [
    'commercial_invoice',
    'packing_list',
    'bill_of_lading',
    'certificate_of_origin',
    'customs_declaration',
    'saber_conformity',
    'eur1_rex_declaration',
    'phytosanitary_cert',
  ];

  return allCategories
    .filter((cat) => requiredCategories.includes(cat) || presentMap[cat]?.present)
    .map((cat) => {
      const state = presentMap[cat];
      return {
        id: `doc-${cat}`,
        category: cat,
        nameEn: DOCUMENT_CATALOG[cat].nameEn,
        nameAr: DOCUMENT_CATALOG[cat].nameAr,
        required: requiredCategories.includes(cat),
        present: Boolean(state?.present),
        verification: state?.flagged
          ? 'flagged'
          : state?.verified
          ? 'verified'
          : 'pending',
        fileName: state?.fileName,
        referenceNumber: state?.referenceNumber,
        notesEn: state?.notesEn,
        notesAr: state?.notesAr,
      };
    });
}

export const INITIAL_CUSTOMS_LAWS: CustomsLawRule[] = [
  {
    ruleId: 'EG-ACI-2026-01',
    jurisdiction: 'Egypt / Import Port Pre-Arrival Mandate (NAFEZA / ACID)',
    jurisdictionRole: 'import',
    decisionRef: 'Egypt Customs Law 207/2020 & Decree 38/2021 (NAFEZA / ACID)',
    titleEn: 'Mandatory Import Pre-Arrival Cargo Information (ACID) — Sea ≥48h / Air ≥8h',
    titleAr: 'إلزامية التسجيل المسبق للواردات المصرية (ACID) — بحري ٤٨ ساعة / جوي ٨ ساعات',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    regimeScope: ['COMMERCIAL_IMPORT'],
    originCountries: ['*'],
    destinationCountries: ['Egypt', 'EG'],
    effectiveDate: '2026-01-15',
    lastUpdated: '2026-12-01',
    isRecentUpdate: false,
    updateSummaryEn:
      'Applies strictly to physical commercial IMPORTS into Egypt (Alexandria, Damietta, Port Said, Ain Sokhna, Cairo Airport). Requires a 19-digit ACID via CargoX (≥48h sea / ≥8h air). Does NOT apply to Egyptian exports, Free Zone transfers (Law 72/2017), or indirect transit.',
    updateSummaryAr:
      'ينطبق حصراً على الواردات التجارية المادية إلى مصر (الإسكندرية، دمياط، بورسعيد، السخنة، مطار القاهرة). يشترط رقم ACID من ١٩ رقماً عبر CargoX (بحري ٤٨ ساعة / جوي ٨ ساعات). لا ينطبق على الصادرات المصرية أو المناطق الحرة أو الترانزيت غير المباشر.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Obtain a 19-digit ACID on NAFEZA before vessel loading, transmit documents via CargoX, and ensure Net Weight ≤ Gross Weight across Invoice and Packing List.',
    actionGuidanceAr:
      'استخرج رقم ACID من ١٩ رقماً عبر منصة نافذة قبل التحميل وارفع المستندات على CargoX مع تطابق الوزن الصافي ≤ القائم.',
    severity: 'critical',
  },
  {
    ruleId: 'EG-EXPORT-2026-01',
    jurisdiction: 'Egypt / Export Port Customs Clearance (Form 13 / NAFEZA UCR)',
    jurisdictionRole: 'export',
    decisionRef: 'Egypt Customs Export Regulations (Form 13 / NAFEZA Export UCR)',
    titleEn: 'Egypt Export Declaration (Form 13 / UCR) & Aligned Packing/Origin Packet — No Import ACID Required',
    titleAr: 'بيان الصادر الجمركي المصري (نموذج ١٣ / نافذة UCR) وتطابق المنشأ — لا يتطلب ACID استيراد',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    regimeScope: ['COMMERCIAL_IMPORT', 'COMMERCIAL_EXPORT'],
    originCountries: ['Egypt', 'EG'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-12-01',
    isRecentUpdate: false,
    updateSummaryEn:
      'Physical exports departing Egyptian ports (EGALY, EGPSD, EGSOK, EGDAM, EGCAI) require an Export Customs Declaration (Form 13 / NAFEZA UCR), Commercial Invoice, Packing List, B/L, and Certificate of Origin. Egyptian import ACID is NOT required for exports.',
    updateSummaryAr:
      'تتطلب الصادرات المادية من الموانئ المصرية (الإسكندرية، بورسعيد، السخنة، دمياط، مطار القاهرة) بيان صادر جمركي (نموذج ١٣ / نافذة UCR)، فاتورة تجارية، قائمة تعبئة، بوليصة شحن، وشهادة منشأ. لا يُطلب رقم ACID الخاص بالاستيراد للصادرات.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Submit Export Declaration (Form 13 / UCR) before port cutoff, align Net ≤ Gross weight across Packing List and B/L, and attach preferential C/O (PAFTA / EUR.1) if applicable.',
    actionGuidanceAr:
      'قدّم بيان الصادر (نموذج ١٣ / UCR) قبل موعد إغلاق الميناء وطابق الوزن الصافي ≤ القائم وأرفق شهادة المنشأ التفضيلية (PAFTA / EUR.1) عند الانطباق.',
    severity: 'warning',
  },
  {
    ruleId: 'VAL-NAFEZAH-ORIGIN-2026',
    jurisdiction: 'Cross-Border Invoice Valuation & Origin Governance',
    jurisdictionRole: 'cross_border',
    decisionRef: 'WTO Valuation Art. 1 / Bilateral Origin Circular 2026',
    titleEn: 'Commercial Invoice Valuation, Currency & Origin Verification (NAFEZA / Customs Valuation)',
    titleAr: 'حوكمة تقييم الفاتورة التجارية والعملة والتحقق من بلد المنشأ (نافذة / القيمة الجمركية)',
    hsPrefixes: ['*'],
    cargoScope: 'all',
    originCountries: ['*'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-22',
    isRecentUpdate: true,
    updateSummaryEn:
      'Updated Nov 2026: Requires explicit invoice number, issue date, exporter/importer legal names, currency valuation, and origin attribution on every cross-border invoice.',
    updateSummaryAr:
      'تحديث نوفمبر ٢٠٢٦: يشترط وضوح رقم الفاتورة وتاريخ الإصدار والكيانات القانونية للمصدر والمستورد والعملة وبلد المنشأ في كل فاتورة عابرة للحدود.',
    requiredDocs: ['commercial_invoice'],
    actionGuidanceEn:
      'Confirm Invoice Number, Invoice Date, Origin Country, and Total Amount match supporting payment/remittance records prior to bank or customs submission.',
    actionGuidanceAr:
      'تأكد من تطابق رقم الفاتورة وتاريخها وبلد المنشأ والقيمة الإجمالية مع مستندات التحويل البنكي أو البيان الجمركي قبل التقديم.',
    severity: 'info',
  },
  {
    ruleId: 'SRV-PURPOSE-CODE-2026',
    jurisdiction: 'India (RBI / FEMA) Export of Services Control',
    jurisdictionRole: 'export',
    decisionRef: 'RBI/FED Master Direction 16/2026 (Purpose P08xx)',
    titleEn: 'Cross-Border Software & Consulting Service Invoice — Purpose Code (P08xx) & Tax Compliance',
    titleAr: 'فواتير الخدمات البرمجية والاستشارية العابرة للحدود — رمز الغرض (P08xx) والامتثال الضريبي',
    hsPrefixes: ['*'],
    purposePrefixes: ['P08', 'P01', 'P10', 'P'],
    originCountries: ['India', 'IN', '*'],
    cargoScope: 'service',
    destinationCountries: ['*'],
    effectiveDate: '2026-02-01',
    lastUpdated: '2026-11-29',
    isRecentUpdate: true,
    updateSummaryEn:
      'Updated Nov 2026: Cross-border IT & software invoices (e.g. Purpose Code P0802) require Commercial Invoice, Purpose Code classification, and Electronic Remittance / Customs-Tax Declaration; physical packing weights are exempt.',
    updateSummaryAr:
      'تحديث نوفمبر ٢٠٢٦: فواتير خدمات البرمجيات والاستشارات (مثل رمز الغرض P0802) تتطلب الفاتورة التجارية وتصنيف رمز الغرض والإقرار الضريبي/البنكي الإلكتروني، مع الإعفاء من أوزان التعبئة المادية.',
    requiredDocs: ['commercial_invoice', 'customs_declaration'],
    actionGuidanceEn:
      'Verify Purpose Code (e.g., P0802 for Software Consultancy/Implementation), confirm zero-rated export service tax/LUT or withholding compliance, and attach bank remittance / customs declaration.',
    actionGuidanceAr:
      'تحقق من رمز الغرض (مثل P0802 لاستشارات وتطوير البرمجيات)، وأكد استيفاء الإعفاء الضريبي أو الاستقطاع وأرفق إقرار التحويل/التخليص الإلكتروني.',
    severity: 'warning',
  },
  {
    ruleId: 'EU-DE-SERVICE-VAT-2026',
    jurisdiction: 'Germany / EU Import Service Tax & Reverse-Charge (§ 13b UStG)',
    jurisdictionRole: 'import',
    decisionRef: 'DE § 13b UStG / EU VAT Directive Art. 196',
    titleEn: 'Destination Import Compliance for Cross-Border IT Services (Reverse-Charge VAT & Consignee Audit)',
    titleAr: 'امتثال استيراد الخدمات التقنية في ألمانيا والاتحاد الأوروبي (الاحتساب العكسي لضريبة القيمة المضافة)',
    hsPrefixes: ['*'],
    cargoScope: 'service',
    originCountries: ['*'],
    destinationCountries: ['Germany', 'DE', 'EU', 'Netherlands', 'France', 'Italy', 'Spain', 'Belgium'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-25',
    isRecentUpdate: true,
    updateSummaryEn:
      'Requires complete German/EU consignee legal identity and cross-border invoice amount/currency validation for § 13b UStG reverse-charge accounting and AWV reporting.',
    updateSummaryAr:
      'يشترط اكتمال الاسم القانوني وعنوان المستورد الألماني/الأوروبي والتحقق من قيمة وعملة الفاتورة لإقرار ضريبة الاحتساب العكسي § 13b UStG.',
    requiredDocs: ['commercial_invoice'],
    actionGuidanceEn:
      'Verify Consignee legal entity & Germany/EU address match vendor master records, record § 13b UStG reverse-charge note, and verify payment currency.',
    actionGuidanceAr:
      'تحقق من الكيان القانوني وعنوان المستورد في ألمانيا/أوروبا وسجل ملاحظة الاحتساب العكسي § 13b UStG وطابق عملة الدفع.',
    severity: 'info',
  },
  {
    ruleId: 'KSA-ZATCA-SABER-2026',
    jurisdiction: 'Saudi Arabia (ZATCA / SASO) Import Clearance',
    jurisdictionRole: 'import',
    decisionRef: 'ZATCA / SASO Circular 2026-SABER-14',
    titleEn: 'ZATCA E-Invoicing & Mandatory SABER Shipment Certificate (SCoC) Prior to Vessel Arrival',
    titleAr: 'متطلبات هيئة الزكاة والجمارك (ZATCA) وشهادة مطابقة سابر (SCoC) قبل وصول السفينة',
    hsPrefixes: ['84', '85', '73', '39', '94'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['KSA', 'Saudi Arabia', 'SA'],
    effectiveDate: '2026-03-01',
    lastUpdated: '2026-11-18',
    isRecentUpdate: true,
    updateSummaryEn:
      'Updated Nov 2026: ZATCA enforces automated hold at Jeddah & Dammam ports if SABER SCoC and Chamber-attested Certificate of Origin are missing 24h before ETA.',
    updateSummaryAr:
      'تحديث نوفمبر ٢٠٢٦: تفرض الجمارك السعودية حجزاً آلياً في ميناء جدة والدمام عند غياب شهادة سابر (SCoC) وشهادة المنشأ المصدقة قبل الوصول بـ ٢٤ ساعة.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'saber_conformity',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Issue SABER SCoC in SASO portal using the exact 6-8 digit HS Code and upload attested Certificate of Origin before Doc Cutoff.',
    actionGuidanceAr:
      'أصدر شهادة الإرسالية في منصة سابر بنفس رمز النظام المنسق (HS Code) وارفق شهادة المنشأ المصدقة قبل موعد إغلاق المستندات.',
    severity: 'critical',
  },
  {
    ruleId: 'EU-ICS2-REX-2026',
    jurisdiction: 'European Union (ICS2 Release 3) Import Security',
    jurisdictionRole: 'import',
    decisionRef: 'EU UCC ICS2 Release 3 / Reg. 2026/ICS2',
    titleEn: 'EU ICS2 Pre-Loading ENS Filing & EUR.1 / REX Preferential Origin Rules',
    titleAr: 'نظام الرقابة على الواردات الأوروبي (ICS2) وإقرار المنشأ التفضيلي EUR.1 / REX',
    hsPrefixes: ['84', '85', '61', '62', '07', '08', '76'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['EU', 'Germany', 'Netherlands', 'France', 'Italy', 'Spain', 'Belgium', 'DE', 'NL'],
    effectiveDate: '2026-04-01',
    lastUpdated: '2026-11-28',
    isRecentUpdate: true,
    updateSummaryEn:
      'Updated Nov 2026: Maritime shipments into Rotterdam/Hamburg require 6-digit HS codes per item, EUR.1 or REX statement, and zero weight discrepancies.',
    updateSummaryAr:
      'تحديث نوفمبر ٢٠٢٦: الشحنات البحرية إلى روتردام وهامبورغ تتطلب رمز HS من ٦ أرقام، وشهادة EUR.1 أو REX، وتطابقاً تاماً في الأوزان.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'eur1_rex_declaration',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Resolve any weight/value mismatch immediately, attach signed EUR.1/REX origin declaration, and submit ICS2 ENS entry 24h prior to vessel loading.',
    actionGuidanceAr:
      'عالج أي تعارض في الوزن أو القيمة فوراً، وأرفق إقرار المنشأ EUR.1/REX المعتمد، وقدّم بيان ICS2 قبل شحن السفينة بـ ٢٤ ساعة.',
    severity: 'critical',
  },
  {
    ruleId: 'UAE-GCC-PAFTA-2026',
    jurisdiction: 'United Arab Emirates (Dubai Customs / Mirsal 2) Import Rules',
    jurisdictionRole: 'import',
    decisionRef: 'Dubai Customs Notice 09/2026 (PAFTA / Mirsal 2)',
    titleEn: 'GCC Greater Arab Free Trade Area (PAFTA) Duty Exemption Documentation',
    titleAr: 'ضوابط الإعفاء الجمركي لاتفاقية التيسير العربية (PAFTA) في موانئ الإمارات',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['UAE', 'United Arab Emirates', 'AE'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-09-12',
    isRecentUpdate: false,
    updateSummaryEn:
      'Eligible shipments receive 0% customs duty when Commercial Invoice, Packing List, B/L, and Arab League Certificate of Origin align cleanly.',
    updateSummaryAr:
      'تستفيد الشحنات المؤهلة من إعفاء جمركي ٠٪ عند تطابق الفاتورة وقائمة التعبئة وبوليصة الشحن وشهادة المنشأ العربية.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Confirm Certificate of Origin states "Arab League PAFTA" and ensure Mirsal 2 pre-declaration matches Commercial Invoice currency and totals.',
    actionGuidanceAr:
      'تأكد من ذكر اتفاقية التيسير العربية في شهادة المنشأ وتطابق عملة وإجمالي الفاتورة مع بيان مرسال ٢ المسبق.',
    severity: 'info',
  },
  {
    ruleId: 'AGRI-PHYTO-2026-04',
    jurisdiction: 'Global Sanitary & Phytosanitary Export/Import Protocol',
    jurisdictionRole: 'cross_border',
    decisionRef: 'IPPC ISPM-12 / Quarantine Decree 2026',
    titleEn: 'Perishable & Agricultural HS 07-24 Cold-Chain & Phytosanitary Certification',
    titleAr: 'شهادة الصحة النباتية وسلسلة التبريد للحاصلات الزراعية والغذائية (الفصول ٠٧-٢٤)',
    hsPrefixes: ['07', '08', '09', '10', '19', '20'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['*'],
    effectiveDate: '2026-02-10',
    lastUpdated: '2026-11-05',
    isRecentUpdate: true,
    updateSummaryEn:
      'Requires original Phytosanitary Certificate issued within 7 days of ETD and gross/net tare verification.',
    updateSummaryAr:
      'يتطلب شهادة صحة نباتية أصلية صادرة خلال ٧ أيام من تاريخ الشحن مع مطابقة الوزن القائم والصافي.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'phytosanitary_cert',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Obtain Quarantine Phytosanitary Certificate before container gate-in to avoid cold-storage demurrage.',
    actionGuidanceAr:
      'استخرج شهادة الحجر الزراعي قبل دخول الحاوية للميناء لتجنب غرامات أرضيات التبريد.',
    severity: 'warning',
  },
  {
    ruleId: 'EG-FZ-LAW72-2017',
    jurisdiction: 'Egypt Free Zone Regime (GAFI / Law 72/2017 Form 1)',
    jurisdictionRole: 'import',
    decisionRef: 'Egypt Investment Law 72/2017 — Free Zone Form 1 Transfer',
    titleEn: 'Public/Private Free Zone Import Clearance (Form 1, B/L & Entity Legal Packet)',
    titleAr: 'التخليص الجمركي للمناطق الحرة (قانون الاستثمار ٧٢/٢٠١٧ — نموذج ١ ومستندات الكيان)',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    regimeScope: 'FREE_ZONE_IMPORT',
    originCountries: ['*'],
    destinationCountries: ['Egypt', 'EG', '*'],
    effectiveDate: '2017-06-01',
    lastUpdated: '2026-11-10',
    isRecentUpdate: false,
    updateSummaryEn:
      'Free Zone transfers under Law 72/2017 rely on Free Zone Form 1, matched Bill of Lading / vessel weights, and entity dossier (POA, Commercial Registry, Tax Card, National ID); standard commercial duty settlement items are reviewed contextually.',
    updateSummaryAr:
      'تخليص المناطق الحرة وفق قانون ٧٢ لسنة ٢٠١٧ يعتمد على نموذج ١ ومطابقة بوليصة الشحن والأوزان وملف الشركة (التوكيل، السجل التجاري، البطاقة الضريبية، الرقم القومي) مع معاملة بنود الاستيراد التجاري كحالات مراجعة سياقية.',
    requiredDocs: ['bill_of_lading', 'packing_list'],
    actionGuidanceEn:
      'Verify Free Zone Form 1 reference, B/L number & vessel alignment, and confirm Entity Docs (POA, Commercial Registry, Tax Card, National ID) prior to gate-in.',
    actionGuidanceAr:
      'تحقق من مرجع نموذج ١ للمنطقة الحرة وتطابق بوليصة الشحن واسم السفينة واستيفاء مستندات الشركة (التوكيل والسجل التجاري والبطاقة الضريبية والرقم القومي).',
    severity: 'warning',
  },
  // === EAST ASIA, SOUTH ASIA & EURASIA (الصين · الهند · كوريا الجنوبية · روسيا) ===
  {
    ruleId: 'CN-GACC-EXPORT-2026',
    jurisdiction: 'China (GACC) Export Customs & CIQ Pre-Departure',
    jurisdictionRole: 'export',
    decisionRef: 'GACC Announcement / China Customs Single Window 2026',
    titleEn: 'China GACC Export Declaration, 13-Digit HS/CIQ & Pre-Loading Manifest',
    titleAr: 'إقرار التصدير الجمركي الصيني (GACC) ورمز HS (١٣ رقماً) ومانيفست ما قبل التحميل',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    originCountries: ['China', 'CN', 'PRC'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-20',
    isRecentUpdate: true,
    updateSummaryEn:
      'Physical exports from China require China Single Window customs declaration, 13-digit HS/CIQ classification, USCI exporter code, and 24-hour advance manifest filing aligned with Commercial Invoice and Packing List.',
    updateSummaryAr:
      'تتطلب الصادرات المادية من الصين إقرار النافذة الواحدة الصينية، ورمز النظام المنسق مع ملحق CIQ (١٣ رقماً)، ورمز الائتمان الاجتماعي للمصدّر (USCI)، وتقديم المانيفست قبل التحميل بـ ٢٤ ساعة.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Confirm Chinese exporter USCI, CCPIT/GACC Certificate of Origin, accurate gross/net weights, and advance manifest submission 24h before vessel loading at Shanghai/Ningbo/Shenzhen/Qingdao.',
    actionGuidanceAr:
      'تحقق من رمز المصدّر الصيني (USCI)، وشهادة المنشأ المعتمدة من CCPIT أو الجمارك الصينية، وتطابق الأوزان وتقديم المانيفست قبل التحميل بـ ٢٤ ساعة.',
    severity: 'critical',
  },
  {
    ruleId: 'CN-GACC-IMPORT-CCC-2026',
    jurisdiction: 'China (GACC / SAMR) Import Customs & CCC Conformity',
    jurisdictionRole: 'import',
    decisionRef: 'GACC Decree 261 / SAMR CCC Catalogue 2026',
    titleEn: 'China Import 24-Hour Advance Manifest & Mandatory CCC / CIQ Inspection',
    titleAr: 'متطلبات الاستيراد إلى الصين (GACC) — المانيفست المسبق وشهادة المطابقة الإلزامية (CCC)',
    hsPrefixes: ['84', '85', '39', '73', '87', '94'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['China', 'CN', 'PRC'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-15',
    isRecentUpdate: true,
    updateSummaryEn:
      'Regulated industrial, electrical, machinery, and plastic imports into China require 24h advance manifest, consignee USCI, Certificate of Origin, and China Compulsory Certification (CCC) or official exemption letter.',
    updateSummaryAr:
      'تتطلب الواردات الصناعية والكهربائية والآلات والبلاستيك إلى الصين تقديم مانيفست مسبق قبل ٢٤ ساعة، ورمز المستورد (USCI)، وشهادة منشأ، وشهادة المطابقة الصينية الإلزامية (CCC) أو خطاب إعفاء رسمي.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Verify HS classification matches the China CCC catalogue, ensure importer USCI appears on the B/L, and attach valid CCC certificate or SAMR exemption prior to port arrival.',
    actionGuidanceAr:
      'تحقق من خضوع البند الجمركي لقائمة المطابقة الصينية (CCC)، وذكر رمز المستورد (USCI) في البوليصة، وإرفاق شهادة CCC أو خطاب الإعفاء قبل الوصول.',
    severity: 'critical',
  },
  {
    ruleId: 'CN-GACC-AGRI-2026',
    jurisdiction: 'China (GACC Decree 248/249) Imported Food & Agri Control',
    jurisdictionRole: 'import',
    decisionRef: 'GACC Decrees 248 & 249 (CIFER Registration)',
    titleEn: 'China Overseas Food Manufacturer Registration (CIFER) & Phytosanitary Entry',
    titleAr: 'تسجيل مصانع الغذاء الخارجية في الصين (مرسوم 248/249 — CIFER) والصحة النباتية',
    hsPrefixes: ['07', '08', '09', '10', '19', '20', '21', '22'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['China', 'CN', 'PRC'],
    effectiveDate: '2022-01-01',
    lastUpdated: '2026-10-18',
    isRecentUpdate: true,
    updateSummaryEn:
      'All food and agricultural exporters shipping to China must display a valid GACC CIFER registration number on inner/outer packaging and submit official Phytosanitary/Health certificates.',
    updateSummaryAr:
      'يجب على مصدّري الأغذية والحاصلات الزراعية للصين طباعة رقم تسجيل المنشأة في نظام (CIFER) على العبوات وإرفاق شهادة الصحة النباتية أو الصحية الرسمية.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'phytosanitary_cert',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Verify active CIFER registration number matches packaging labels and attach original Phytosanitary Certificate before vessel loading.',
    actionGuidanceAr:
      'تأكد من سريان رقم تسجيل CIFER وتطابقه مع ملصقات العبوات وإرفاق شهادة الحجر الزراعي الأصلية قبل التحميل.',
    severity: 'critical',
  },
  {
    ruleId: 'IN-CBIC-ICEGATE-EXPORT-2026',
    jurisdiction: 'India (CBIC / ICEGATE) Physical Cargo Export Control',
    jurisdictionRole: 'export',
    decisionRef: 'CBIC / DGFT Shipping Bill & ICEGATE Filing 2026',
    titleEn: 'India ICEGATE Shipping Bill, IEC Code & Aligned Export Valuation',
    titleAr: 'بوليصة الشحن التصديرية الهندية (ICEGATE) ورمز المستورد/المصدر (IEC) وتطابق القيمة',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    originCountries: ['India', 'IN'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-12',
    isRecentUpdate: true,
    updateSummaryEn:
      'Physical exports from India require an ICEGATE Shipping Bill, valid Importer-Exporter Code (IEC), 8-digit ITC-HS code, and LUT/IGST tax alignment with Commercial Invoice totals.',
    updateSummaryAr:
      'تتطلب الصادرات المادية من الهند تقديم Shipping Bill عبر بوابة ICEGATE، ورمز IEC سارٍ، وتصنيف ITC-HS (٨ أرقام)، ومطابقة الضريبة أو LUT مع إجمالي الفاتورة التجارية.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Verify exporter IEC & GSTIN/LUT reference, 8-digit ITC-HS code, and Let Export Order (LEO) alignment before container gate-in.',
    actionGuidanceAr:
      'تحقق من رمز IEC ورقم الضريبة (GSTIN/LUT)، وتصنيف HS الهندي (٨ أرقام)، وتطابق أمر السماح بالتصدير قبل دخول الحاوية للميناء.',
    severity: 'warning',
  },
  {
    ruleId: 'IN-CBIC-IMPORT-BIS-2026',
    jurisdiction: 'India (CBIC / ICEGATE / BIS) Import Clearance & QCO',
    jurisdictionRole: 'import',
    decisionRef: 'CBIC Bill of Entry & BIS Quality Control Orders 2026',
    titleEn: 'India ICEGATE Bill of Entry, 8-Digit ITC-HS & Mandatory BIS / CRS Certification',
    titleAr: 'بيان الاستيراد الهندي (ICEGATE) وشهادة الجودة الإلزامية (BIS / CRS)',
    hsPrefixes: ['84', '85', '72', '73', '39', '94'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['India', 'IN'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-21',
    isRecentUpdate: true,
    updateSummaryEn:
      'Imports of electrical, steel, machinery, and polymer products into India require timely ICEGATE Bill of Entry (within 1 day of arrival), 8-digit ITC-HS, and valid BIS/CRS compliance under active QCOs.',
    updateSummaryAr:
      'تشترط الواردات الكهربائية والفولاذية والآلات والبوليمرات إلى الهند تقديم بيان الاستيراد عبر ICEGATE خلال يوم من الوصول مع شهادة الجودة الهندية الإلزامية (BIS / CRS).',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Confirm whether the 8-digit ITC-HS code falls under a mandatory BIS QCO, attach test/CRS license details, and verify Bill of Entry filing deadline to prevent late-filing fees.',
    actionGuidanceAr:
      'تحقق من خضوع رمز ITC-HS لمتطلبات BIS الإلزامية وأرفق رقم الترخيص أو شهادة المطابقة لتجنب غرامات التأخير في بيان الاستيراد.',
    severity: 'critical',
  },
  {
    ruleId: 'KR-KCS-EXPORT-2026',
    jurisdiction: 'South Korea (KCS / UNI-PASS) Export Clearance',
    jurisdictionRole: 'export',
    decisionRef: 'Korea Customs Service UNI-PASS Export Mandate 2026',
    titleEn: 'South Korea KCS UNI-PASS Export Declaration & Preferential C/O Control',
    titleAr: 'إقرار التصدير الجمركي الكوري (KCS / UNI-PASS) وشهادة المنشأ التفضيلية',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    originCountries: ['South Korea', 'Korea', 'KR'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-16',
    isRecentUpdate: true,
    updateSummaryEn:
      'Physical cargo leaving South Korea requires UNI-PASS Export Declaration acceptance before vessel loading at Busan/Incheon/Ulsan, with 10-digit HSK code and FTA Certificate of Origin when claimed.',
    updateSummaryAr:
      'يتطلب التصدير المادي من كوريا الجنوبية اعتماد إقرار UNI-PASS قبل التحميل في موانئ بوسان/إنشيون/أولسان مع رمز HSK (١٠ أرقام) وشهادة منشأ اتفاقية التجارة الحرة عند الاستفادة منها.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Confirm UNI-PASS export declaration number, 10-digit HSK classification, and strict gross/net weight alignment with the B/L prior to cutoff.',
    actionGuidanceAr:
      'تأكد من رقم إقرار التصدير في UNI-PASS وتصنيف HSK من ١٠ أرقام وتطابق الأوزان مع بوليصة الشحن قبل موعد الإغلاق.',
    severity: 'warning',
  },
  {
    ruleId: 'KR-KCS-IMPORT-KC-2026',
    jurisdiction: 'South Korea (KCS / KATS) Import Customs & KC Safety',
    jurisdictionRole: 'import',
    decisionRef: 'KCS UNI-PASS & KC Electrical/Industrial Safety Act 2026',
    titleEn: 'South Korea Import Declaration, 10-Digit HSK & Mandatory KC Certification',
    titleAr: 'الاستيراد إلى كوريا الجنوبية — بيان UNI-PASS وشهادة السلامة الإلزامية (KC)',
    hsPrefixes: ['84', '85', '39', '94'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['South Korea', 'Korea', 'KR'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-19',
    isRecentUpdate: true,
    updateSummaryEn:
      'Electrical, electronic, and consumer-industrial goods imported into South Korea require UNI-PASS customs filing with 10-digit HSK code and valid KC safety/EMC mark approval.',
    updateSummaryAr:
      'تتطلب المعدات الكهربائية والإلكترونية والمنتجات الصناعية المستوردة لكوريا الجنوبية تقديم بيان UNI-PASS برمز HSK (١٠ أرقام) واعتماد علامة السلامة الكورية (KC).',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Verify KC safety/EMC certification number before arrival and confirm commercial invoice matches contract currency and Incoterms.',
    actionGuidanceAr:
      'تحقق من رقم شهادة السلامة الكورية (KC) قبل الوصول وتأكد من تطابق الفاتورة التجارية مع العملة وشروط التسليم.',
    severity: 'critical',
  },
  {
    ruleId: 'RU-FTS-EXPORT-2026',
    jurisdiction: 'Russia (FTS / EAEU) Export Declaration & Dual-Use Control',
    jurisdictionRole: 'export',
    decisionRef: 'FTS Russia Electronic Export Declaration / EAEU Customs Code',
    titleEn: 'Russia FTS Electronic Export Declaration & Dual-Use / Sanctions Screening',
    titleAr: 'إقرار التصدير الإلكتروني الروسي (FTS) والرقابة على السلع مزدوجة الاستخدام والعقوبات',
    hsPrefixes: ['*'],
    cargoScope: 'physical',
    originCountries: ['Russia', 'Russian Federation', 'RU'],
    destinationCountries: ['*'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-14',
    isRecentUpdate: true,
    updateSummaryEn:
      'Exports from Russia require FTS electronic declaration with 10-digit EAEU TN VED code, passport of transaction / currency control reference, and mandatory sanctions & dual-use screening.',
    updateSummaryAr:
      'تتطلب الصادرات من روسيا إقراراً إلكترونياً عبر مصلحة الجمارك الفيدرالية (FTS) برمز TN VED (١٠ أرقام)، ومرجع الرقابة النقدية، وفحصاً إلزامياً لقوائم العقوبات والسلع مزدوجة الاستخدام.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Screen exporter, carrier, and payment bank against UN SC / OFAC sanctions lists offline before contracting, and confirm 10-digit TN VED classification and ST-1/non-preferential C/O.',
    actionGuidanceAr:
      'افحص المصدّر والناقل والبنك مقابل قوائم العقوبات أوفلاين قبل التعاقد، وتحقق من رمز TN VED (١٠ أرقام) وشهادة المنشأ المعتمدة.',
    severity: 'critical',
  },
  {
    ruleId: 'RU-FTS-EAEU-EAC-2026',
    jurisdiction: 'Russia / EAEU (FTS) Import Clearance & Mandatory EAC Conformity',
    jurisdictionRole: 'import',
    decisionRef: 'EAEU Technical Regulations (TR CU / EAC) & Chestny ZNAK 2026',
    titleEn: 'Russia / EAEU Import Declaration, Mandatory EAC (TR CU) & Labeling Compliance',
    titleAr: 'الاستيراد إلى روسيا والاتحاد الأوراسي (FTS / EAEU) — شهادة المطابقة EAC ووسم التتبع',
    hsPrefixes: ['84', '85', '39', '61', '62', '73', '94'],
    cargoScope: 'physical',
    originCountries: ['*'],
    destinationCountries: ['Russia', 'Russian Federation', 'RU', 'EAEU'],
    effectiveDate: '2026-01-01',
    lastUpdated: '2026-11-23',
    isRecentUpdate: true,
    updateSummaryEn:
      'Imports into Russia/EAEU require 10-digit TN VED declaration, valid EAC Certificate or Declaration of Conformity (TR CU), bilingual Russian labeling, Chestny ZNAK traceability code for covered goods, and sanctions compliance review.',
    updateSummaryAr:
      'تشترط الواردات إلى روسيا والاتحاد الأوراسي بيان TN VED (١٠ أرقام)، وشهادة أو إقرار المطابقة الأوراسية (EAC)، وملصقات باللغة الروسية، ورمز التتبع (Chestny ZNAK) للسلع المشمولة مع مراجعة قيود العقوبات.',
    requiredDocs: [
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ],
    actionGuidanceEn:
      'Verify counterparty & payment channel sanctions clearance locally, attach registered EAC (TR CU) declaration/certificate, and ensure HS/TN VED matches invoice and packing list exactly.',
    actionGuidanceAr:
      'تحقق محلياً من خلو الأطراف وقنوات الدفع من العقوبات، وأرفق شهادة المطابقة الأوراسية (EAC)، وتأكد من تطابق رمز TN VED مع الفاتورة وقائمة التعبئة.',
    severity: 'critical',
  },
];

export function createDemoShipments(baseDate: Date = new Date()): ShipmentRecord[] {
  // Scenario 1: TF-EG-UAE-2026-001 (Green READY)
  const s1Fields: ShipmentFields = {
    shipmentRef: 'TF-EG-UAE-2026-001',
    exporterName: 'Nile Precision Cables S.A.E.',
    importerName: 'Al Futtaim Industrial Supply LLC',
    originCountry: 'Egypt',
    originPort: 'Alexandria Port (EGALY)',
    destinationCountry: 'UAE',
    destinationPort: 'Jebel Ali Port (AEJEA)',
    incoterms: 'CIF',
    hsCode: '8544.49.00.00.00',
    purposeCode: '',
    isServiceInvoice: false,
    goodsDescriptionEn: 'Insulated Copper Power Cables (1kV Industrial Grade)',
    goodsDescriptionAr: 'كابلات طاقة نحاسية معزولة (جهد ١ كيلوفولت صناعي)',
    invoiceNumber: 'INV-2026-8841',
    invoiceDate: offsetIsoDate(2, baseDate),
    invoiceCurrency: 'USD',
    invoiceTotal: 64200,
    packingListValue: 64200,
    grossWeightKg: 18450,
    netWeightKg: 17120,
    packagesCount: 42,
    containerNumber: 'MSKU4829104',
    etdDate: offsetIsoDate(9, baseDate),
    etaDate: offsetIsoDate(16, baseDate),
    docCutoffDate: offsetIsoDate(7, baseDate),
    blNumber: 'BL-EGALY-9921',
    vesselName: 'M/V NILE HARMONY',
    acidOrLc: 'EXP-UCR-8841 / MIRSAL2-8841',
    regime: 'COMMERCIAL_EXPORT',
  };

  // Scenario 2: TF-EG-KSA-2026-002 (Amber INCOMPLETE + Approaching Arrival)
  const s2Fields: ShipmentFields = {
    shipmentRef: 'TF-EG-KSA-2026-002',
    exporterName: 'Delta Electro-Mechanical Industries',
    importerName: 'Riyadh Grid Contracting Co.',
    originCountry: 'Egypt',
    originPort: 'Ain Sokhna Port (EGSOK)',
    destinationCountry: 'KSA',
    destinationPort: 'Jeddah Islamic Port (SAJED)',
    incoterms: 'FOB',
    hsCode: '8537.10',
    purposeCode: '',
    isServiceInvoice: false,
    goodsDescriptionEn: 'Low-Voltage Industrial Switchgear Control Panels',
    goodsDescriptionAr: 'لوحات توزيع وتحكم كهربائية منخفضة الجهد',
    invoiceNumber: 'INV-2026-9104',
    invoiceDate: offsetIsoDate(-3, baseDate),
    invoiceCurrency: 'USD',
    invoiceTotal: 112500,
    packingListValue: 112500,
    grossWeightKg: 9840,
    netWeightKg: 8950,
    packagesCount: 18,
    containerNumber: 'CMAU7731920',
    etdDate: offsetIsoDate(-2, baseDate),
    etaDate: offsetIsoDate(2, baseDate),
    docCutoffDate: offsetIsoDate(1, baseDate),
    blNumber: 'BL-EGSOK-3120',
    vesselName: 'M/V RED SEA TRADER',
    acidOrLc: 'ZATCA-441029',
    regime: 'COMMERCIAL_EXPORT',
  };

  // Scenario 3: TF-EG-EU-2026-003 (Red UNVERIFIED_OR_CONFLICT + Overdue Cutoff)
  const s3Fields: ShipmentFields = {
    shipmentRef: 'TF-EG-EU-2026-003',
    exporterName: 'Cairo Valves & Hydraulics Group',
    importerName: 'RheinMetallurgic GmbH',
    originCountry: 'Egypt',
    originPort: 'Port Said East (EGPSD)',
    destinationCountry: 'Germany',
    destinationPort: 'Hamburg Port (DEHAM)',
    incoterms: 'CIF',
    hsCode: '8481.80',
    purposeCode: '',
    isServiceInvoice: false,
    goodsDescriptionEn: 'High-Pressure Cast Steel Industrial Valves',
    goodsDescriptionAr: 'صمامات صناعية فولاذية عالية الضغط',
    invoiceNumber: 'INV-2026-9350',
    invoiceDate: offsetIsoDate(-5, baseDate),
    invoiceCurrency: 'EUR',
    invoiceTotal: 84500,
    packingListValue: 79200,
    grossWeightKg: 12800,
    netWeightKg: 14200,
    packagesCount: 30,
    containerNumber: 'HLXU9044128',
    etdDate: offsetIsoDate(1, baseDate),
    etaDate: offsetIsoDate(11, baseDate),
    docCutoffDate: offsetIsoDate(-1, baseDate),
    blNumber: 'BL-EGPSD-7780',
    vesselName: 'M/V EURO HORIZON',
    acidOrLc: '',
    regime: 'COMMERCIAL_EXPORT',
  };

  const verifiedAllFields = (fields: ShipmentFields) => {
    const map: ShipmentRecord['fieldVerification'] = {};
    (Object.keys(fields) as (keyof ShipmentFields)[]).forEach((k) => {
      map[k] = 'verified';
    });
    return map;
  };

  return [
    {
      id: 'ship-uae-001',
      labelEn: 'Compliant & Ready',
      labelAr: 'مكتمل وجاهز للتخليص',
      fields: s1Fields,
      fieldVerification: verifiedAllFields(s1Fields),
      documents: createChecklistFromCategories(
        [
          'commercial_invoice',
          'packing_list',
          'bill_of_lading',
          'certificate_of_origin',
          'customs_declaration',
        ],
        {
          commercial_invoice: { present: true, verified: true, fileName: 'INV-2026-8841.pdf', referenceNumber: 'INV-2026-8841' },
          packing_list: { present: true, verified: true, fileName: 'PKL-2026-8841.xlsx', referenceNumber: 'PKL-8841' },
          bill_of_lading: { present: true, verified: true, fileName: 'BL-MSKU4829104.pdf', referenceNumber: 'BL-EGALY-9921' },
          certificate_of_origin: { present: true, verified: true, fileName: 'COO-PAFTA-8841.pdf', referenceNumber: 'COO-EG-44021' },
          customs_declaration: { present: true, verified: true, fileName: 'EXP-MIRSAL2-8841.json', referenceNumber: 'MIRSAL2-AEJEA-8841' },
        }
      ),
      uploadedFiles: [],
    },
    {
      id: 'ship-ksa-002',
      labelEn: 'Approaching Arrival + Missing Docs',
      labelAr: 'وصول وشيك + مستندات ناقصة',
      fields: s2Fields,
      fieldVerification: {
        shipmentRef: 'verified',
        exporterName: 'verified',
        importerName: 'verified',
        hsCode: 'verified',
        invoiceTotal: 'verified',
        grossWeightKg: 'verified',
        netWeightKg: 'verified',
        etaDate: 'pending',
      },
      documents: createChecklistFromCategories(
        [
          'commercial_invoice',
          'packing_list',
          'bill_of_lading',
          'certificate_of_origin',
          'saber_conformity',
          'customs_declaration',
        ],
        {
          commercial_invoice: { present: true, verified: true, fileName: 'INV-2026-9104.pdf', referenceNumber: 'INV-2026-9104' },
          packing_list: { present: true, verified: true, fileName: 'PKL-2026-9104.csv', referenceNumber: 'PKL-9104' },
          bill_of_lading: { present: true, verified: false, fileName: 'BL-CMAU7731920.pdf', referenceNumber: 'BL-EGSOK-3120' },
          customs_declaration: { present: true, verified: false, fileName: 'FASAH-PRE-9104.json', referenceNumber: 'ZATCA-441029' },
          certificate_of_origin: { present: false, verified: false },
          saber_conformity: { present: false, verified: false },
        }
      ),
      uploadedFiles: [],
    },
    {
      id: 'ship-eu-003',
      labelEn: 'Weight/Value Conflict + Critical Delay Risk',
      labelAr: 'تعارض أوزان وقيمة + خطر تأخير حرج',
      fields: s3Fields,
      fieldVerification: {
        shipmentRef: 'verified',
        invoiceTotal: 'flagged',
        packingListValue: 'flagged',
        grossWeightKg: 'flagged',
        netWeightKg: 'flagged',
        docCutoffDate: 'flagged',
      },
      documents: createChecklistFromCategories(
        [
          'commercial_invoice',
          'packing_list',
          'bill_of_lading',
          'certificate_of_origin',
          'eur1_rex_declaration',
          'customs_declaration',
        ],
        {
          commercial_invoice: { present: true, verified: false, flagged: true, fileName: 'INV-2026-9350.pdf', referenceNumber: 'INV-2026-9350' },
          packing_list: { present: true, verified: false, flagged: true, fileName: 'PKL-2026-9350.xlsx', referenceNumber: 'PKL-9350' },
          bill_of_lading: { present: true, verified: false, fileName: 'BL-HLXU9044128.pdf', referenceNumber: 'BL-EGPSD-7780' },
          certificate_of_origin: { present: true, verified: false, fileName: 'COO-9350.pdf', referenceNumber: 'COO-9350' },
          eur1_rex_declaration: { present: false, verified: false },
          customs_declaration: { present: false, verified: false },
        }
      ),
      uploadedFiles: [],
    },
  ];
}

export function createFreshEmptyFields(): ShipmentFields {
  return {
    shipmentRef: '',
    exporterName: '',
    importerName: '',
    originCountry: '',
    originPort: '',
    destinationCountry: '',
    destinationPort: '',
    incoterms: '',
    hsCode: '',
    purposeCode: '',
    isServiceInvoice: false,
    goodsDescriptionEn: '',
    goodsDescriptionAr: '',
    invoiceNumber: '',
    invoiceDate: '',
    invoiceCurrency: '',
    invoiceTotal: null,
    packingListValue: null,
    grossWeightKg: null,
    netWeightKg: null,
    packagesCount: null,
    containerNumber: '',
    etdDate: '',
    etaDate: '',
    docCutoffDate: '',
    blNumber: '',
    vesselName: '',
    acidOrLc: '',
    freeZoneFormRef: '',
    regime: 'COMMERCIAL_IMPORT',
    entityDocs: {
      poa: false,
      commercial_registry: false,
      tax_card: false,
      national_id: false,
    },
  };
}

export function createBlankShipment(baseDate: Date = new Date()): ShipmentRecord {
  const uniqueSuffix = String(Math.floor(100 + Math.random() * 900));
  return {
    id: `ship-new-${Date.now()}`,
    labelEn: 'New Blank Shipment',
    labelAr: 'شحنة جديدة فارغة',
    fields: {
      shipmentRef: `TF-NEW-2026-${uniqueSuffix}`,
      exporterName: '',
      importerName: '',
      originCountry: 'Egypt',
      originPort: '',
      destinationCountry: '',
      destinationPort: '',
      incoterms: 'FOB',
      hsCode: '',
      purposeCode: '',
      isServiceInvoice: false,
      goodsDescriptionEn: '',
      goodsDescriptionAr: '',
      invoiceNumber: '',
      invoiceDate: '',
      invoiceCurrency: 'USD',
      invoiceTotal: null,
      packingListValue: null,
      grossWeightKg: null,
      netWeightKg: null,
      packagesCount: null,
      containerNumber: '',
      etdDate: offsetIsoDate(6, baseDate),
      etaDate: offsetIsoDate(14, baseDate),
      docCutoffDate: offsetIsoDate(4, baseDate),
      blNumber: '',
      vesselName: '',
      acidOrLc: '',
      freeZoneFormRef: '',
      regime: 'COMMERCIAL_IMPORT',
      entityDocs: {
        poa: false,
        commercial_registry: false,
        tax_card: false,
        national_id: false,
      },
    },
    fieldVerification: {},
    documents: createChecklistFromCategories([
      'commercial_invoice',
      'packing_list',
      'bill_of_lading',
      'certificate_of_origin',
      'customs_declaration',
    ]),
    uploadedFiles: [],
  };
}
