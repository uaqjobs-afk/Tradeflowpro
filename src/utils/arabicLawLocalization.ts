// Pure deterministic Arabic localization helpers for customs laws, jurisdictions,
// decision references, draft rule packs, live RSS notices, and system alerts.
// Keeps all internal English enums and *En fields completely unchanged.

const COUNTRY_AR_MAP: Array<[RegExp, string]> = [
  [/\bunited arab emirates\b|\buae\b/gi, 'الإمارات العربية المتحدة'],
  [/\bsaudi arabia\b|\bksa\b/gi, 'المملكة العربية السعودية'],
  [/\begypt\b/gi, 'مصر'],
  [/\bsouth korea\b|\bkorea\b/gi, 'كوريا الجنوبية'],
  [/\beuropean union\b|\beu member states\b|\beu-wide\b/gi, 'الاتحاد الأوروبي'],
  [/\beurope\b/gi, 'أوروبا'],
  [/\bgermany\b/gi, 'ألمانيا'],
  [/\bnetherlands\b/gi, 'هولندا'],
  [/\bfrance\b/gi, 'فرنسا'],
  [/\bitaly\b/gi, 'إيطاليا'],
  [/\bspain\b/gi, 'إسبانيا'],
  [/\bbelgium\b/gi, 'بلجيكا'],
  [/\bunited kingdom\b|\bgreat britain\b|\buk\b/gi, 'المملكة المتحدة'],
  [/\bunited states\b|\busa\b|\bu\.s\.\b/gi, 'الولايات المتحدة'],
  [/\bcanada\b/gi, 'كندا'],
  [/\bmexico\b/gi, 'المكسيك'],
  [/\bbrazil\b/gi, 'البرازيل'],
  [/\bindia\b/gi, 'الهند'],
  [/\bchina\b|\bprc\b/gi, 'الصين'],
  [/\brussian federation\b|\brussia\b/gi, 'روسيا'],
  [/\beaeu\b/gi, 'الاتحاد الاقتصادي الأوراسي'],
  [/\bjapan\b/gi, 'اليابان'],
  [/\bsingapore\b/gi, 'سنغافورة'],
  [/\bindonesia\b/gi, 'إندونيسيا'],
  [/\bturkey\b|\btürkiye\b/gi, 'تركيا'],
  [/\bmorocco\b/gi, 'المغرب'],
  [/\bsouth africa\b/gi, 'جنوب أفريقيا'],
  [/\bkenya\b/gi, 'كينيا'],
  [/\bnigeria\b/gi, 'نيجيريا'],
  [/\bglobal\b|\binternational\b|\bmultilateral baselines\b/gi, 'دولي / متعدد الأطراف'],
  [/\bEU\b/g, 'الاتحاد الأوروبي'],
];

const EXACT_JURISDICTION_AR_MAP: Record<string, string> = {
  'Egypt / Export Port Pre-Departure Mandate': 'مصر / إلزامية ميناء التصدير قبل المغادرة',
  'Cross-Border Invoice Valuation & Origin Governance': 'حوكمة التقييم الجمركي والمنشأ عبر الحدود',
  'India (RBI / FEMA) Export of Services Control': 'الهند (الاحتياطي الهندي / FEMA) — رقابة تصدير الخدمات',
  'Germany / EU Import Service Tax & Reverse-Charge (§ 13b UStG)':
    'ألمانيا / الاتحاد الأوروبي — ضريبة استيراد الخدمات والاحتساب العكسي (§ 13b UStG)',
  'Saudi Arabia (ZATCA / SASO) Import Clearance': 'السعودية (الزكاة والجمارك / ساسو) — التخليص الجمركي للواردات',
  'European Union (ICS2 Release 3) Import Security': 'الاتحاد الأوروبي — أمن الواردات (ICS2 الإصدار 3)',
  'United Arab Emirates (Dubai Customs / Mirsal 2) Import Rules':
    'الإمارات العربية المتحدة (جمارك دبي / مرسال 2) — قواعد الاستيراد',
  'Global Sanitary & Phytosanitary Export/Import Protocol':
    'البروتوكول الدولي للصحة النباتية والرقابة الصحية للاستيراد والتصدير',
  'Egypt Free Zone Regime (GAFI / Law 72/2017 Form 1)':
    'نظام المناطق الحرة في مصر (الهيئة العامة للاستثمار / قانون 72 لسنة 2017 — نموذج 1)',
  'International Port Mandate': 'توجيه دولي للموانئ',
  'International': 'دولي',
  'Global / Multilateral Baselines': 'المعايير الدولية متعددة الأطراف',
  'European Union / Germany': 'الاتحاد الأوروبي / ألمانيا',
  'China (GACC) Export Customs & CIQ Pre-Departure': 'الصين (الجمارك الصينية GACC) — تصدير وفحص CIQ المسبق',
  'China (GACC / SAMR) Import Customs & CCC Conformity': 'الصين (GACC / SAMR) — استيراد ومطابقة CCC',
  'China (GACC Decree 248/249) Imported Food & Agri Control': 'الصين (مرسوم 248/249 — CIFER) — رقابة الأغذية والزراعة',
  'India (CBIC / ICEGATE) Physical Cargo Export Control': 'الهند (CBIC / ICEGATE) — رقابة تصدير البضائع المادية',
  'India (CBIC / ICEGATE / BIS) Import Clearance & QCO': 'الهند (ICEGATE / BIS) — التخليص وشهادات الجودة',
  'South Korea (KCS / UNI-PASS) Export Clearance': 'كوريا الجنوبية (الجمارك الكورية KCS / UNI-PASS) — التصدير',
  'South Korea (KCS / KATS) Import Customs & KC Safety': 'كوريا الجنوبية (KCS / KATS) — الاستيراد وشهادة السلامة KC',
  'Russia (FTS / EAEU) Export Declaration & Dual-Use Control': 'روسيا (الجمارك الفيدرالية FTS) — التصدير والرقابة على الاستخدام المزدوج',
  'Russia / EAEU (FTS) Import Clearance & Mandatory EAC Conformity': 'روسيا والاتحاد الأوراسي (FTS / EAEU) — الاستيراد ومطابقة EAC',
};

const EXACT_AUTHORITY_AR_MAP: Array<[RegExp, string]> = [
  [
    /Egyptian Customs Authority \(ECA\) & National Single Window \(Nafeza\)/gi,
    'مصلحة الجمارك المصرية والنافذة القومية الواحدة (نافذة)',
  ],
  [/Egyptian Customs Authority \(ECA\)/gi, 'مصلحة الجمارك المصرية'],
  [
    /National Single Window \(Nafeza\) \/ Egyptian Customs Authority \/ GOEIC/gi,
    'النافذة القومية الواحدة (نافذة) / مصلحة الجمارك المصرية / الهيئة العامة للرقابة على الصادرات والواردات',
  ],
  [
    /Reserve Bank of India \(RBI\), DGFT & Central Board of Indirect Taxes and Customs \(CBIC \/ ICEGATE\)/gi,
    'بنك الاحتياطي الهندي (RBI) ومديرية التجارة الخارجية والجمارك الهندية (ICEGATE)',
  ],
  [/Reserve Bank of India \(RBI\) \/ DGFT \/ CBIC \/ ICEGATE/gi, 'بنك الاحتياطي الهندي / التجارة الخارجية / الجمارك الهندية'],
  [
    /Federal Authority for Identity, Citizenship, Customs and Port Security \(ICP\) & Dubai Customs/gi,
    'الهيئة الاتحادية للهوية والجمارك وأمن المنافذ (ICP) وجمارك دبي',
  ],
  [
    /ICP \/ Dubai Trade & Dubai Customs \/ Abu Dhabi Customs \/ UAE Legislation/gi,
    'الهيئة الاتحادية للجمارك / دبي التجارية وجمارك دبي / جمارك أبوظبي',
  ],
  [
    /Zakat, Tax and Customs Authority \(ZATCA\) & Saudi Standards, Metrology and Quality Organization \(SASO \/ SABER\)/gi,
    'هيئة الزكاة والضريبة والجمارك (ZATCA) والهيئة السعودية للمواصفات (ساسو / سابر)',
  ],
  [/ZATCA & SASO \(SABER\)/gi, 'هيئة الزكاة والضريبة والجمارك وساسو (سابر)'],
  [
    /European Commission DG TAXUD & German Federal Customs \(Zoll \/ ATLAS\)/gi,
    'المفوضية الأوروبية للضرائب والجمارك (DG TAXUD) والجمارك الفيدرالية الألمانية (Zoll)',
  ],
  [
    /European Commission \(DG Trade\) & German Federal Office for Economic Affairs and Export Control \(BAFA\)/gi,
    'المفوضية الأوروبية للتجارة والمكتب الفيدرالي الألماني للرقابة على الصادرات (BAFA)',
  ],
  [
    /European Commission DG TAXUD \(CBAM Registry\) & German Zoll/gi,
    'المفوضية الأوروبية (سجل CBAM) والجمارك الألمانية (Zoll)',
  ],
  [
    /European Commission DG TAXUD \/ EUR-Lex \/ EU Sanctions Map \/ German Zoll \/ BAFA/gi,
    'المفوضية الأوروبية / EUR-Lex / خريطة العقوبات الأوروبية / الجمارك الألمانية / BAFA',
  ],
  [
    /World Customs Organization \(WCO\), International Plant Protection Convention \(IPPC\) & UN Security Council/gi,
    'منظمة الجمارك العالمية (WCO) والاتفاقية الدولية لوقاية النباتات (IPPC) ومجلس الأمن الدولي',
  ],
  [/WCO \/ IPPC \/ UN Security Council \/ WTO/gi, 'منظمة الجمارك العالمية / IPPC / مجلس الأمن / منظمة التجارة العالمية'],
  [/World Trade Organization \(WTO\)|WTO Latest Trade News/gi, 'منظمة التجارة العالمية (WTO)'],
  [/World Customs Organization \(WCO\)/gi, 'منظمة الجمارك العالمية (WCO)'],
  [/EUR-Lex Official EU Legislation/gi, 'بوابة التشريعات الأوروبية الرسمية (EUR-Lex)'],
  [/GOV\.UK Import\/Export Updates|\bGOV\.UK\b/gi, 'البوابة الحكومية البريطانية (GOV.UK)'],
  [/France Customs \(Douane RSS\)/gi, 'الجمارك الفرنسية الرسمية'],
  [/U\.S\. Trade Administration \(ITA RSS\)/gi, 'إدارة التجارة الدولية الأمريكية (ITA)'],
  [/African Union \/ AfCFTA Trade News/gi, 'الاتحاد الأفريقي / منطقة التجارة الحرة القارية (AfCFTA)'],
];

const DOC_TYPE_AR_MAP: Record<string, string> = {
  'Commercial Invoice': 'الفاتورة التجارية',
  'Service Commercial Invoice': 'فاتورة خدمات تجارية',
  'Packing List': 'قائمة التعبئة',
  'Air Waybill (AWB)': 'بوليصة الشحن الجوي (AWB)',
  'Bill of Lading (B/L)': 'بوليصة الشحن البحري (B/L)',
  'Transport Document (B/L / AWB / CMR / CIM)': 'مستند النقل (بوليصة شحن / AWB / CMR / CIM)',
  'Certificate of Origin': 'شهادة المنشأ',
  'GCC/PAFTA Certificate of Origin': 'شهادة منشأ خليجية / اتفاقية التيسير العربية (PAFTA)',
  'Pre-Arrival Customs Declaration (ACI / ACID)': 'الإقرار الجمركي المسبق (ACI / ACID)',
  'Transit Manifest': 'بيان الترانزيت (المانيفست)',
  'Non-Manipulation Certificate': 'شهادة عدم التلاعب',
  'Inward Remittance Message (IRM) / e-FIRC': 'إشعار التحويل البنكي الوارد (IRM / e-FIRC)',
  'SOFTEX Form (if STPI/SEZ)': 'نموذج SOFTEX (لمناطق البرمجيات والمناطق الاقتصادية)',
  'GST LUT / Export Declaration': 'إقرار تصدير الخدمات وضريبة GST',
  'Mirsal 2 / Customs Declaration': 'البيان الجمركي (مرسال 2)',
  'SASO SABER PCoC (Product Certificate of Conformity)': 'شهادة مطابقة المنتج — سابر (PCoC)',
  'SASO SABER SCoC (Shipment Certificate of Conformity)': 'شهادة مطابقة الإرسالية — سابر (SCoC)',
  'FASAH Customs Declaration': 'البيان الجمركي (فسح)',
  'Entry Summary Declaration (ENS / ICS2)': 'بيان الدخول الموجز (ENS / ICS2)',
  'EORI Registration': 'رقم التسجيل الاقتصادي الأوروبي (EORI)',
  'End-Use / End-User Undertaking': 'تعهد الاستخدام النهائي والمستفيد النهائي',
  'Dual-Use Classification / ECCN Check': 'تصنيف السلع ذات الاستخدام المزدوج (ECCN)',
  'Sanctions Screening Log': 'سجل فحص العقوبات الدولية',
  'TARIC Measure Check': 'فحص إجراءات التعريفة الأوروبية (TARIC)',
  'Authorised CBAM Declarant Registration': 'تسجيل المصرح المعتمد لآلية الكربون (CBAM)',
  'Embedded Emissions Report': 'تقرير الانبعاثات الكربونية المضمنة',
  'TARIC / REX Origin Declaration': 'إقرار منشأ TARIC / REX الأوروبي',
  'Phytosanitary Certificate (ISPM-12 / ePhyto)': 'شهادة الصحة النباتية الإلكترونية (ISPM-12 / ePhyto)',
  'UN Consolidated Sanctions Screening Record': 'سجل فحص قائمة العقوبات الموحدة للأمم المتحدة',
  'HS 2022/2027 Classification Reference': 'مرجع تصنيف النظام المنسق (HS 2022/2027)',
};

const SOURCE_TYPE_AR_MAP: Record<string, string> = {
  'Local Reference Baseline': 'قاعدة مرجعية محلية',
  'Approved Draft JSON': 'مسودة JSON معتمدة',
  'Imported JSON Draft': 'مسودة JSON مستوردة',
  'Imported PDF Draft': 'مسودة PDF مستوردة',
  'Local Imported JSON': 'ملف JSON مستورد محلياً',
  'Verified Online Sync': 'مزامنة موثقة عبر الإنترنت',
  'Keyless Official Feeds': 'مصادر رسمية مباشرة بدون مفتاح',
};

const VERIFICATION_STATUS_AR_MAP: Record<string, string> = {
  verified_official_portal: 'بوابة رسمية موثقة',
  verified_official_portal_and_gated_workflows: 'بوابة رسمية موثقة (إجراءات تتطلب دخولاً)',
  verified_official_portal_and_interactive_tariff: 'بوابة رسمية موثقة (تعريفة تفاعلية)',
  verified_official_portal_and_login_gated_conformity: 'بوابة رسمية موثقة (مطابقة تتطلب حساباً)',
  verified_multi_source: 'موثق من عدة مصادر',
  verified_official: 'موثق من مصدر رسمي',
};

const FIELD_LABEL_AR_MAP: Record<string, string> = {
  shipmentRef: 'مرجع الشحنة',
  exporterName: 'اسم المصدّر / الشاحن',
  importerName: 'اسم المستورد / المرسل إليه',
  originCountry: 'بلد المنشأ / التصدير',
  originPort: 'ميناء الشحن / التصدير',
  destinationCountry: 'بلد الوصول / الاستيراد',
  destinationPort: 'ميناء التفريغ / الاستيراد',
  incoterms: 'شروط التسليم (Incoterms)',
  hsCode: 'رمز النظام المنسق (HS)',
  purposeCode: 'رمز الغرض',
  isServiceInvoice: 'نوع الفاتورة (خدمات)',
  goodsDescriptionEn: 'وصف البضاعة (إنجليزي)',
  goodsDescriptionAr: 'وصف البضاعة (عربي)',
  invoiceNumber: 'رقم الفاتورة',
  invoiceDate: 'تاريخ الفاتورة',
  invoiceCurrency: 'عملة الفاتورة',
  invoiceTotal: 'إجمالي الفاتورة',
  packingListValue: 'قيمة قائمة التعبئة',
  grossWeightKg: 'الوزن القائم (كجم)',
  netWeightKg: 'الوزن الصافي (كجم)',
  packagesCount: 'عدد الطرود / العبوات',
  containerNumber: 'رقم الحاوية',
  etdDate: 'تاريخ الشحن / الإبحار (ETD)',
  etaDate: 'تاريخ الوصول (ETA)',
  docCutoffDate: 'موعد إغلاق المستندات',
  blNumber: 'رقم بوليصة الشحن',
  vesselName: 'اسم الباخرة',
  acidOrLc: 'رقم ACID / الاعتماد المستندي',
  freeZoneFormRef: 'مرجع نموذج المنطقة الحرة',
  regime: 'النظام الجمركي',
};

const DRAFT_LOG_NOTES_AR: Record<string, string> = {
  Egypt:
    'تم التحقق من اشتراط رقم ACID المكون من 19 رقماً ومهل تقديم CargoX للشحن البحري (48 ساعة) والجوي (8 ساعات اعتباراً من 2026-01-01) وتحديثات تتبع UCR. يُنصح بمراجعة النص العربي الأصلي للمنشور 19/2026.',
  India:
    'تم التحقق من رمز الغرض P0802 للوائح RBI FEMA وربط إشعار التحويل البنكي e-FIRC/IRM والتمييز عن الشحن المادي عبر بوابة ICEGATE.',
  'United Arab Emirates (UAE)':
    'تم التحقق من قرار مجلس الوزراء 119/2024 وإعلان جمارك دبي 10/2025 للتوسيع إلى رمز HS من 12 رقماً. يجب مطابقة البنود تفصيلياً عبر مرسال 2.',
  'Saudi Arabia (KSA)':
    'تم التحقق من تحديثات التعريفة الجمركية المتكاملة لـ ZATCA وربط شهادات سابر (PCoC/SCoC) بمنصة فسح ومنع خطابات التعهد.',
  'European Union / Germany':
    'تم التحقق من التطبيق الكامل لنظام ICS2 الإصدار 3 والنظام النهائي لآلية الكربون CBAM وقاعدة بيانات TARIC واللائحة المفوضة (EU) 2026/2288 للسلع ذات الاستخدام المزدوج.',
  International:
    'تم التحقق من مرجعية تصنيف النظام المنسق لمنظمة الجمارك العالمية ومعايير الصحة النباتية IPPC ISPM-12 / ePhyto وقائمة عقوبات مجلس الأمن الموحدة.',
};

const DRAFT_FLAG_TRANSLATIONS: Array<[RegExp, string]> = [
  [
    /air-freight express parcel de minimis/i,
    'تحقق من حدود الإعفاء للطرود الجوية السريعة (مثل ≤50 كجم أو ≤2000 دولار) مباشرةً من منشورات الجمارك المصرية قبل تفعيل الحظر الآلي.',
  ],
  [
    /CargoX e-KYC and Nafeza filing portals require authenticated session/i,
    'بوابات CargoX ونافذة تتطلب تسجيل دخول موثق؛ تعذر التحقق التلقائي من البصمة الرقمية لملفات المنشورات الداخلية.',
  ],
  [
    /Primary Circular No\. 19\/2026 PDF/i,
    'يتطلب منشور الجمارك رقم 19/2026 مراجعة بشرية للنص العربي الرسمي على موقع الجمارك المصرية قبل التفعيل.',
  ],
  [
    /STPI\/SEZ.*SOFTEX/i,
    'يجب على المراجع التأكد مما إذا كان المصدّر يعمل ضمن مناطق STPI/SEZ (مما يستوجب نموذج SOFTEX بدلاً من P0802).',
  ],
  [
    /end-of-transition cutoff for parallel 8-digit/i,
    'أكد موعد انتهاء الفترة الانتقالية للعمل المتوازي برموز 8 أرقام قبل فرض رموز 12 رقماً إلزامياً على مرسال 2.',
  ],
  [
    /Map 6-digit\/8-digit rule prefixes/i,
    'طابق رموز النظام المنسق المكونة من 6 أو 8 أرقام مع البنود الدقيقة المكونة من 12 رقماً في التعريفة الإماراتية الموحدة.',
  ],
  [
    /exact technical regulation mapping on saber\.sa/i,
    'تحقق من ربط اللائحة الفنية الدقيقة على منصة سابر لكل بند جمركي قبل حظر أو اعتماد الشحنات الكهربائية والصناعية.',
  ],
  [
    /Hijri\/Gregorian effective dates for MOF Decisions/i,
    'أكد تواريخ السريان الهجرية والميلادية لقرارات وزارة المالية السعودية داخل بوابة التعريفة الجمركية المتكاملة.',
  ],
  [
    /carrier\/freight-forwarder ENS filing responsibility/i,
    'تحقق من الجهة المسؤولة عن تقديم بيان ENS (الناقل أم وكيل الشحن) للرحلات متعددة الوسائط الداخلة إلى ألمانيا.',
  ],
  [
    /Delegated Regulation \(EU\) 2026\/2288 Annex I/i,
    'يتطلب مراجعة بشرية للمعايير الفنية بالملحق الأول للائحة الأوروبية 2026/2288 قبل ربط الصمامات أو اللوحات الصناعية بقوائم الاستخدام المزدوج.',
  ],
  [
    /exact CN codes in CBAM Annex I/i,
    'تحقق من رموز CN الدقيقة في الملحق الأول لآلية CBAM والحدود المعفاة قبل فرض حجز على شحنات الألمنيوم (الفصل 76).',
  ],
  [
    /national destination readiness for paperless IPPC ePhyto/i,
    'تأكد من جاهزية بلد الوصول لقبول شهادات الصحة النباتية الإلكترونية ePhyto مقابل الشهادات الورقية المختومة.',
  ],
];

export function localizeCountryOrBlocAr(value?: string): string {
  if (!value) return '';
  let out = value
    .trim()
    .replace(/United Arab Emirates\s*\(\s*UAE\s*\)/gi, 'United Arab Emirates')
    .replace(/Saudi Arabia\s*\(\s*KSA\s*\)/gi, 'Saudi Arabia')
    .replace(/European Union\s*\(\s*EU\s*\)/gi, 'European Union')
    .replace(/United States\s*\(\s*USA?\s*\)/gi, 'United States')
    .replace(/United Kingdom\s*\(\s*UK\s*\)/gi, 'United Kingdom');
  for (const [re, ar] of COUNTRY_AR_MAP) {
    out = out.replace(re, ar);
  }
  return out;
}

export function localizeAuthorityAr(value?: string): string {
  if (!value) return '';
  let out = value.trim();
  for (const [re, ar] of EXACT_AUTHORITY_AR_MAP) {
    out = out.replace(re, ar);
  }
  return localizeCountryOrBlocAr(out);
}

export function localizeJurisdictionAr(jurisdiction?: string): string {
  if (!jurisdiction) return '';
  const trimmed = jurisdiction.trim();
  if (EXACT_JURISDICTION_AR_MAP[trimmed]) {
    return EXACT_JURISDICTION_AR_MAP[trimmed];
  }
  const customsAuthMatch = trimmed.match(/^(.+?)\s+Customs Authority$/i);
  if (customsAuthMatch) {
    return `سلطة جمارك ${localizeCountryOrBlocAr(customsAuthMatch[1])}`;
  }
  const verifiedFeedMatch = trimmed.match(/^(.+?)\s*\(Verified Official Feed\)$/i);
  if (verifiedFeedMatch) {
    return `${localizeAuthorityAr(verifiedFeedMatch[1])} (موجز رسمي موثق)`;
  }
  const corridorMatch = trimmed.match(/^(.+?)\s+Trade Corridor$/i);
  if (corridorMatch) {
    return `المسار التجاري — ${localizeCountryOrBlocAr(corridorMatch[1])}`;
  }
  if (trimmed.includes(' — ')) {
    const [left, ...rest] = trimmed.split(' — ');
    return `${localizeCountryOrBlocAr(left)} — ${localizeAuthorityAr(rest.join(' — '))}`;
  }
  return localizeAuthorityAr(trimmed);
}

export function localizeDecisionRefAr(decisionRef?: string): string {
  if (!decisionRef) return '';
  // Strip trailing " · https://..." because citations are rendered cleanly as clickable links
  let cleaned = decisionRef
    .replace(/\s*·\s*https?:\/\/\S+/gi, '')
    .trim();

  if (/^LIVE-(\d{4})(\d{2})(\d{2})$/i.test(cleaned)) {
    const m = cleaned.match(/^LIVE-(\d{4})(\d{2})(\d{2})$/i)!;
    return `إشعار حي ${m[1]}-${m[2]}-${m[3]}`;
  }

  cleaned = cleaned
    .replace(/Egypt Customs Export Regulations \(Form 13 \/ NAFEZA Export UCR\)/gi, 'لوائح التصدير الجمركية المصرية (نموذج 13 / نافذة UCR)')
    .replace(/Egypt Customs Decree/gi, 'قرار الجمارك المصرية')
    .replace(/Egypt Investment Law/gi, 'قانون الاستثمار المصري')
    .replace(/Free Zone Form 1 Transfer/gi, 'تحويل نموذج 1 للمناطق الحرة')
    .replace(/WTO Valuation Art\./gi, 'اتفاقية التقييم الجمركي (WTO) مادة')
    .replace(/Bilateral Origin Circular/gi, 'منشور قواعد المنشأ الثنائي')
    .replace(/RBI\/FED Master Direction/gi, 'التوجيه الرئيسي للبنك المركزي الهندي')
    .replace(/Purpose\s+/gi, 'رمز الغرض ')
    .replace(/EU VAT Directive Art\./gi, 'توجيه ضريبة القيمة المضافة الأوروبي مادة')
    .replace(/EU UCC ICS2 Release/gi, 'نظام الرقابة الأوروبي ICS2 الإصدار')
    .replace(/Dubai Customs Notice/gi, 'إعلان جمارك دبي')
    .replace(/Quarantine Decree/gi, 'قرار الحجر الزراعي')
    .replace(/\bZATCA \/ SASO Circular\b/gi, 'تعميم الزكاة والجمارك وساسو')
    .replace(/GACC Announcement \/ China Customs Single Window/gi, 'إعلان الجمارك الصينية / النافذة الواحدة (GACC)')
    .replace(/GACC Decree/gi, 'مرسوم الجمارك الصينية (GACC) رقم')
    .replace(/GACC Decrees/gi, 'مراسيم الجمارك الصينية (GACC)')
    .replace(/SAMR CCC Catalogue/gi, 'كتالوج المطابقة الصينية الإلزامية (CCC)')
    .replace(/CIFER Registration/gi, 'تسجيل منشآت الغذاء (CIFER)')
    .replace(/CBIC \/ DGFT Shipping Bill & ICEGATE Filing/gi, 'بوليصة التصدير الهندية (CBIC / ICEGATE)')
    .replace(/CBIC Bill of Entry & BIS Quality Control Orders/gi, 'بيان الاستيراد الهندي (ICEGATE) وأوامر جودة BIS')
    .replace(/Korea Customs Service UNI-PASS Export Mandate/gi, 'توجيه تصدير الجمارك الكورية (UNI-PASS)')
    .replace(/KCS UNI-PASS & KC Electrical\/Industrial Safety Act/gi, 'بيان UNI-PASS الكوري وقانون السلامة KC')
    .replace(/FTS Russia Electronic Export Declaration \/ EAEU Customs Code/gi, 'إقرار التصدير الإلكتروني الروسي (FTS) ومدونة الاتحاد الأوراسي')
    .replace(/EAEU Technical Regulations \(TR CU \/ EAC\) & Chestny ZNAK/gi, 'اللوائح الفنية الأوراسية (EAC) ووسم التتبع الروسي')
    .replace(/\bReg\./gi, 'لائحة')
    .replace(/\bDecree\s+(?:No\.?\s*)?/gi, 'قرار رقم ')
    .replace(/\bCircular\s+(?:No\.?\s*)?/gi, 'منشور رقم ')
    .replace(/\bDirective\s+(?:No\.?\s*)?/gi, 'توجيه رقم ')
    .replace(/\bRegulation\s+(?:No\.?\s*)?/gi, 'لائحة رقم ')
    .replace(/\bNotice\s+(?:No\.?\s*)?/gi, 'إعلان رقم ')
    .replace(/\bLaw\s+(?:No\.?\s*)?/gi, 'قانون رقم ')
    .replace(/\bOrder\s+(?:No\.?\s*)?/gi, 'أمر رقم ')
    .replace(/\bResolution\s+(?:No\.?\s*)?/gi, 'قرار رقم ');

  return cleaned;
}

export function localizeDocTypeAr(docType: string): string {
  const trimmed = docType.trim();
  if (DOC_TYPE_AR_MAP[trimmed]) return DOC_TYPE_AR_MAP[trimmed];
  const lower = trimmed.toLowerCase();
  if (/commercial invoice/.test(lower)) return 'الفاتورة التجارية';
  if (/packing list/.test(lower)) return 'قائمة التعبئة';
  if (/bill of lading/.test(lower)) return 'بوليصة الشحن البحري (B/L)';
  if (/air waybill|awb/.test(lower)) return 'بوليصة الشحن الجوي (AWB)';
  if (/certificate of origin/.test(lower)) return 'شهادة المنشأ';
  if (/saber|pcoc|scoc/.test(lower)) return 'شهادة مطابقة سابر (SABER)';
  if (/eur\.?1|rex/.test(lower)) return 'إقرار منشأ يورو 1 / REX';
  if (/phyto|health/.test(lower)) return 'شهادة الصحة النباتية';
  if (/customs declaration|aci|acid|ens|ics2/.test(lower)) return 'الإقرار الجمركي المسبق';
  return trimmed;
}

export function localizeIndicativeLabelAr(label?: string): string {
  if (!label) return 'استرشادي — بانتظار المراجعة البشرية واعتماد حزمة القواعد';
  if (/Indicative\s*[—-]\s*Pending Human Verification/i.test(label)) {
    return 'استرشادي — بانتظار المراجعة البشرية واعتماد حزمة القواعد (ليس حكماً جمركياً رسمياً)';
  }
  return /[\u0600-\u06FF]/.test(label)
    ? label
    : 'استرشادي — بانتظار المراجعة البشرية واعتماد حزمة القواعد';
}

export function localizeSourceTypeAr(sourceType?: string): string {
  if (!sourceType) return 'قاعدة مرجعية محلية';
  return SOURCE_TYPE_AR_MAP[sourceType] || (/[\u0600-\u06FF]/.test(sourceType) ? sourceType : 'مصدر محلي');
}

export function localizeDraftStatusAr(status?: string): string {
  if (status === 'DRAFT_INACTIVE_PENDING_HITL_REVIEW') {
    return 'مسودة غير مفعّلة — بانتظار المراجعة البشرية';
  }
  return status || '';
}

export function localizeVerdictAr(verdict: string): string {
  if (verdict === 'READY') return 'جاهز للتخليص';
  if (verdict === 'INCOMPLETE') return 'غير مكتمل';
  if (verdict === 'UNVERIFIED_OR_CONFLICT') return 'تعارض / غير متحقق';
  return verdict;
}

export function localizeUrgencyAr(urgency: string): string {
  if (urgency === 'OVERDUE') return 'متأخر';
  if (urgency === 'CRITICAL') return 'حرج';
  if (urgency === 'WARNING') return 'تحذير';
  if (urgency === 'ON_TRACK') return 'في الموعد';
  return urgency;
}

export function localizeConfidenceAr(level?: string): string {
  if (level === 'high') return 'عالية';
  if (level === 'medium') return 'متوسطة';
  if (level === 'low') return 'منخفضة';
  return level || '';
}

export function localizeVerificationStatusAr(status?: string): string {
  if (!status) return '';
  return VERIFICATION_STATUS_AR_MAP[status] || status;
}

export function localizeAdvisoryStatusAr(status: string): string {
  if (status === 'APPLIED_ADVISORY') return 'مطبّق استرشادياً';
  if (status === 'BYPASSED') return 'تم التجاوز مع توثيق السبب';
  if (status === 'PENDING_DECISION' || status === 'PENDING_REVIEW') return 'بانتظار القرار';
  return status;
}

const ROLE_AR_MAP: Record<string, string> = {
  'Operations Specialist': 'أخصائي عمليات',
  'Compliance Officer': 'مسؤول امتثال',
  'Customs Manager': 'مدير جمارك',
  'Assigned Reviewer': 'المراجع المختص',
};

export function localizeRoleAr(role?: string): string {
  if (!role) return '';
  return ROLE_AR_MAP[role.trim()] || role;
}

const OCR_STRENGTH_AR_MAP: Record<string, string> = {
  'Offline-first local execution (zero mandatory cloud APIs)':
    'تشغيل محلي كامل بدون اتصال (دون إلزام بأي واجهة سحابية)',
  'Per-shipment isolation & cross-shipment conflict detection':
    'عزل كامل لكل شحنة وكشف التعارضات عبر الشحنات',
  'Draft-to-Active rule packs with instant rollback':
    'حزم قواعد قابلة للمراجعة قبل التفعيل مع تراجع فوري',
  'Immutable audit trail & 5-section broker report export':
    'سجل تدقيق غير قابل للتعديل وتصدير تقرير مخلص من 5 أقسام',
};

export function localizeOcrStrengthAr(strength: string): string {
  return OCR_STRENGTH_AR_MAP[strength] || strength;
}

export function localizeOcrWarningAr(warning: string): string {
  if (/[\u0600-\u06FF]/.test(warning)) return warning;
  if (/Quarantined non-shipment|POS receipt/i.test(warning)) {
    return 'تم عزل المستند لأنه إيصال دفع/غير تجاري لا يخص الشحنة.';
  }
  if (/OCR_CORRUPTED_REPROCESS_REQUIRED/i.test(warning)) {
    return 'قراءة OCR غير صالحة أو تالفة — أعد المعالجة أو استخدم القص اليدوي.';
  }
  if (/Sparse\/fallback OCR/i.test(warning)) {
    return 'استخراج OCR جزئي — يرجى مراجعة القيم يدوياً قبل التخليص.';
  }
  if (/0 fields automatically extracted/i.test(warning)) {
    return 'لم يُستخرج أي حقل تلقائياً من هذا الملف.';
  }
  if (/dark/i.test(warning)) {
    return 'جودة المسح داكنة — يُنصح بتحسين الإضاءة أو رفع نسخة أوضح.';
  }
  if (/low contrast|contrast/i.test(warning)) {
    return 'تباين الصورة منخفض — يرجى التحقق من دقة القراءة.';
  }
  return warning;
}

const PORT_AR_MAP: Array<[RegExp, string]> = [
  [/\bAlexandria Port\b/gi, 'ميناء الإسكندرية'],
  [/\bPort Said(?: East| West)?(?: Port)?\b/gi, 'ميناء بورسعيد'],
  [/\bDamietta Port\b/gi, 'ميناء دمياط'],
  [/\bAin Sokhna Port\b|\bSokhna Port\b/gi, 'ميناء العين السخنة'],
  [/\bSuez Port\b/gi, 'ميناء السويس'],
  [/\bCairo(?: International)? Airport\b/gi, 'مطار القاهرة الدولي'],
  [/\bJebel Ali Port\b/gi, 'ميناء جبل علي'],
  [/\bKhalifa Port\b/gi, 'ميناء خليفة'],
  [/\bSharjah Port\b|\bPort Khalid\b/gi, 'ميناء الشارقة'],
  [/\bDubai(?: International)? Airport\b/gi, 'مطار دبي الدولي'],
  [/\bJeddah Islamic Port\b|\bJeddah Port\b/gi, 'ميناء جدة الإسلامي'],
  [/\bKing Abdulaziz Port\b|\bDammam Port\b/gi, 'ميناء الملك عبدالعزيز (الدمام)'],
  [/\bYanbu Port\b/gi, 'ميناء ينبع'],
  [/\bJubail Port\b/gi, 'ميناء الجبيل'],
  [/\bRotterdam(?: Port)?\b/gi, 'ميناء روتردام'],
  [/\bHamburg(?: Port)?\b/gi, 'ميناء هامبورغ'],
  [/\bAntwerp(?:-Bruges)?(?: Port)?\b/gi, 'ميناء أنتويرب'],
  [/\bMarseille(?: Port)?\b/gi, 'ميناء مارسيليا'],
  [/\bGenoa(?: Port)?\b/gi, 'ميناء جنوة'],
  [/\bValencia(?: Port)?\b/gi, 'ميناء فالنسيا'],
  [/\bShanghai(?: Port)?\b/gi, 'ميناء شنغهاي'],
  [/\bSingapore(?: Port)?\b/gi, 'ميناء سنغافورة'],
  [/\bMumbai Port\b|\bNhava Sheva\b|\bJNPT\b/gi, 'ميناء مومباي (JNPT)'],
  [/\bChennai Port\b/gi, 'ميناء تشيناي'],
  [/\bBusan(?: Port)?\b/gi, 'ميناء بوسان'],
  [/\bNew York(?:\/New Jersey)? Port\b/gi, 'ميناء نيويورك'],
  [/\bLos Angeles Port\b/gi, 'ميناء لوس أنجلوس'],
  [/\bSavannah Port\b/gi, 'ميناء سافانا'],
  [/\bTangier(?:-Med)? Port\b/gi, 'ميناء طنجة المتوسط'],
  [/\bDurban Port\b/gi, 'ميناء ديربان'],
  [/\bMombasa Port\b/gi, 'ميناء مومباسا'],
  [/\bLagos Port\b/gi, 'ميناء لاغوس'],
];

const AUDIT_ACTION_AR_MAP: Record<string, string> = {
  SCENARIO_LOADED: 'تحميل سيناريو',
  DOCUMENT_UPLOADED: 'رفع مستند',
  OCR_SIMULATED: 'محاكاة قراءة OCR',
  OCR_REPROCESSED: 'إعادة معالجة OCR',
  FIELD_UPDATED: 'تعديل حقل',
  VERIFICATION_TOGGLED: 'تحديث التحقق',
  LAW_UPDATED: 'تحديث قانوني',
  RULE_PACK_IMPORTED: 'استيراد حزمة قواعد',
  RULE_PACK_ACTIVATED: 'تفعيل حزمة قواعد',
  RULE_PACK_ROLLED_BACK: 'تراجع عن حزمة قواعد',
  ADVISORY_APPLIED: 'تطبيق إشعار احترازي',
  ADVISORY_BYPASSED: 'تجاوز إشعار احترازي',
  OCR_QUARANTINED: 'عزل مستند OCR',
  CLEARANCE_APPROVED: 'اعتماد التخليص',
  CLEARANCE_BLOCKED: 'حظر التخليص',
  EXPORT_GENERATED: 'تصدير تقرير',
};

export function localizeAuditActionAr(actionType: string): string {
  return AUDIT_ACTION_AR_MAP[actionType] || actionType;
}

export function localizePortOrCountryAr(value: string): string {
  let out = value.trim();
  for (const [re, ar] of PORT_AR_MAP) {
    out = out.replace(re, ar);
  }
  return localizeCountryOrBlocAr(out);
}

export function localizeSearchLinkLabelAr(label: string): string {
  const m = label.match(/^Search\s+(.+?)\s+Advisory$/i);
  if (m) {
    return `بحث عن تعاميم ${localizePortOrCountryAr(m[1])}`;
  }
  return label;
}

export function localizeAdvisoryTitleAr(title: string): string {
  if (/[\u0600-\u06FF]/.test(title)) return title;
  if (title.includes(' — ')) {
    const [authority, country] = title.split(' — ');
    return `${localizeAuthorityAr(authority)} — ${localizeCountryOrBlocAr(country)}`;
  }
  return localizeAuthorityAr(title);
}

export function localizeAdvisoryBlockingReasonAr(
  reason: string,
  titleById?: Map<string, string>
): string {
  if (/[\u0600-\u06FF]/.test(reason)) return reason;

  if (/OCR_CORRUPTED_REPROCESS_REQUIRED/i.test(reason)) {
    return 'خطر قراءة تالفة في OCR: يرجى إعادة المسح أو استخدام القص اليدوي قبل تصدير تقرير المخلص.';
  }

  const lowOcrMatch = reason.match(/^Low OCR confidence or zero-field docs detected:\s*(.+)$/i);
  if (lowOcrMatch) {
    return `تم رصد مستندات منخفضة الثقة أو بدون حقول مستخرجة: ${lowOcrMatch[1]}`;
  }

  const pendingMatch = reason.match(/^Pending advisory decision for\s+(\S+)\s*\((.+)\)$/i);
  if (pendingMatch) {
    const id = pendingMatch[1];
    const localizedTitle = titleById?.get(id) || localizeAdvisoryTitleAr(pendingMatch[2]);
    return `بانتظار قرار بشري للإشعار ${id} (${localizedTitle})`;
  }

  const bypassReasonMatch = reason.match(/^Bypass reason required \(>=10 chars\) for\s+(\S+)$/i);
  if (bypassReasonMatch) {
    return `يجب كتابة مبرر تجاوز لا يقل عن 10 أحرف للإشعار ${bypassReasonMatch[1]}`;
  }

  const reviewerMatch = reason.match(/^Reviewer name required to bypass\s+(\S+)$/i);
  if (reviewerMatch) {
    return `اسم المراجع مطلوب لتجاوز الإشعار ${reviewerMatch[1]}`;
  }

  return reason;
}

export function localizeAdvisorySummaryAr(
  title: string,
  summary: string,
  jurisdiction: string
): string {
  if (/[\u0600-\u06FF]/.test(summary)) return summary;
  const authAr = localizeAdvisoryTitleAr(title);
  const countryAr = localizeCountryOrBlocAr(jurisdiction);
  return `إشعار تنظيمي احترازي صادر عن ${authAr}${countryAr ? ` (${countryAr})` : ''}. نُشر النص الأصلي باللغة الإنجليزية — يرجى مراجعة رابط المصدر الرسمي أدناه قبل اتخاذ قرار التطبيق أو التجاوز.`;
}

export function localizeDateRangeAr(range?: string): string {
  if (!range) return '';
  return range.replace(/\s+to\s+/gi, ' إلى ');
}

export function localizeSectionLabelAr(sectionLabel: string): string {
  if (!sectionLabel) return '';
  return sectionLabel
    .replace(/\bCommercial Invoice\b/gi, 'الفاتورة التجارية')
    .replace(/\bPacking List\b/gi, 'قائمة التعبئة')
    .replace(/\bBill of Lading\b/gi, 'بوليصة الشحن')
    .replace(/\bCertificate of Origin\b/gi, 'شهادة المنشأ')
    .replace(/\bCustoms Declaration\b/gi, 'الإقرار الجمركي')
    .replace(/\bPage\s+(\d+)/gi, 'صفحة $1');
}

export function localizeFieldKeyAr(key: string): string {
  return FIELD_LABEL_AR_MAP[key] || key;
}

export function localizeDraftFlagAr(flagText: string): string {
  if (/[\u0600-\u06FF]/.test(flagText)) return flagText;
  for (const [re, ar] of DRAFT_FLAG_TRANSLATIONS) {
    if (re.test(flagText)) return ar;
  }
  return `ملاحظة مراجعة بشرية: يرجى التحقق من النص الأصلي في البوابة الرسمية (${flagText.slice(0, 120)}${flagText.length > 120 ? '…' : ''})`;
}

export function localizeDraftLogNoteAr(jurisdiction: string, fallbackNote: string): string {
  if (/[\u0600-\u06FF]/.test(fallbackNote)) return fallbackNote;
  if (DRAFT_LOG_NOTES_AR[jurisdiction]) return DRAFT_LOG_NOTES_AR[jurisdiction];
  return `تم التحقق من البوابة الرسمية لـ ${localizeCountryOrBlocAr(jurisdiction)}. يُنصح بمراجعة تفاصيل المنشور قبل التفعيل.`;
}

const DOC_CAT_AR_MAP: Record<string, string> = {
  commercial_invoice: 'الفاتورة التجارية',
  packing_list: 'قائمة التعبئة',
  bill_of_lading: 'بوليصة الشحن',
  certificate_of_origin: 'شهادة المنشأ',
  saber_conformity: 'شهادة المطابقة سابر',
  eur1_rex_declaration: 'إقرار منشأ EUR.1 / REX',
  phytosanitary_cert: 'شهادة الصحة النباتية',
  customs_declaration: 'الإقرار الجمركي المسبق',
};

// Produces honest, readable Arabic headline/summary for live RSS notices originally published in English
export function localizeExternalNoticeToArabic(input: {
  title: string;
  description: string;
  sourceName: string;
  requiredDocs: string[];
  role: 'export' | 'import' | 'cross_border';
  pubDate: string;
  decisionRef: string;
  sourceCount: number;
  isOfficial: boolean;
  originCountry?: string;
  destinationCountry?: string;
}): { titleAr: string; summaryAr: string } {
  const combined = `${input.title} ${input.description}`.toLowerCase();
  const sourceAr = localizeAuthorityAr(input.sourceName) || input.sourceName;

  // Identify notice topic in plain Arabic
  let topicAr = 'إشعار تنظيمي وتجاري رسمي';
  if (/tariff|duty|duties|customs rate|anti-dumping/.test(combined)) {
    topicAr = 'تحديث حول التعريفة والرسوم الجمركية';
  } else if (/ban|prohibit|suspend|restrict|sanction/.test(combined)) {
    topicAr = 'تنبيه قيود أو حظر أو عقوبات تجارية';
  } else if (/barometer|outlook|forecast|statistics|report|volume/.test(combined)) {
    topicAr = 'تقرير ومؤشر رسمي لحركة التجارة الدولية';
  } else if (/services|digital|e-commerce|electronic|vat|tax/.test(combined)) {
    topicAr = 'تحديث ضريبي وتنظيمي لتجارة الخدمات والتجارة الإلكترونية';
  } else if (/dispute|panel|ruling|appeal|arbitration/.test(combined)) {
    topicAr = 'تحديث حول نزاعات وإجراءات التجارة الدولية';
  } else if (/free zone|transit|corridor|port|maritime|shipping/.test(combined)) {
    topicAr = 'تحديث حول إجراءات الموانئ والترانزيت والمناطق الحرة';
  } else if (/certificate of origin|rules of origin|eur\.?1|rex|fta|pafta/.test(combined)) {
    topicAr = 'تحديث حول قواعد وشهادات المنشأ';
  } else if (/phyto|sanitary|food|agriculture|health|quarantine/.test(combined)) {
    topicAr = 'تحديث حول اشتراطات الصحة النباتية والحجر الزراعي';
  } else if (/ics2|aci|acid|nafeza|pre-arrival|manifest|declaration/.test(combined)) {
    topicAr = 'تحديث حول الإقرار الجمركي والتسجيل المسبق للشحنات';
  } else if (/decree|circular|regulation|directive|law|notice|amendment/.test(combined)) {
    topicAr = 'تعميم أو تعديل تشريعي جمركي رسمي';
  } else if (/export/.test(combined) && !/import/.test(combined)) {
    topicAr = 'تحديث إجراءات التصدير';
  } else if (/import/.test(combined) && !/export/.test(combined)) {
    topicAr = 'تحديث إجراءات الاستيراد';
  }

  const roleAr =
    input.role === 'export'
      ? `جهة التصدير${input.originCountry ? ` (${localizeCountryOrBlocAr(input.originCountry)})` : ''}`
      : input.role === 'import'
      ? `جهة الاستيراد${input.destinationCountry ? ` (${localizeCountryOrBlocAr(input.destinationCountry)})` : ''}`
      : 'الإطار الدولي العابر للحدود';

  const docsAr = input.requiredDocs
    .map((d) => DOC_CAT_AR_MAP[d] || d)
    .filter(Boolean)
    .join('، ');

  const refAr = localizeDecisionRefAr(input.decisionRef);
  const titleAr = `${topicAr} — ${sourceAr}`;
  const verifyLabel =
    input.sourceCount >= 2
      ? `تمت مطابقته عبر ${input.sourceCount} مصادر مستقلة`
      : 'صادر مباشرةً من مصدر رسمي معتمد';

  const summaryAr = [
    `${verifyLabel} بتاريخ ${input.pubDate} ضمن ${roleAr}.`,
    refAr ? `المرجع: ${refAr}.` : '',
    docsAr ? `المستندات المرتبطة للمراجعة: ${docsAr}.` : '',
    'نُشر النص الأصلي لهذا الإشعار باللغة الإنجليزية لدى الجهة المصدرة — يرجى فتح رابط المصدر الموثق أدناه لمراجعة التفاصيل الرسمية قبل التفعيل.',
  ]
    .filter(Boolean)
    .join(' ');

  return { titleAr, summaryAr };
}
