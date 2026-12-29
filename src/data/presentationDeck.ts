export interface DeckSlideMeta {
  id: string;
  number: string;
  labelEn: string;
  labelAr: string;
  chapterEn: string;
  chapterAr: string;
  isAppendix?: boolean;
}

export const VERIFIED_METRICS = {
  demoRef: 'TRF-2026-DEMO-101',
  baselineTests: '14 / 14',
  liveCoreTests: 61,
  liveDeckTests: 6,
  liveTotalTests: 67,
  buildErrors: 0,
  tokenCost: '$0.00',
  auditCoverage: '100%',
  activeCustomsLaws: 18,
  stagedDraftRules: 9,
  totalRuleEntries: 27,
  officialPortals: 30,
  lcChecks: 10,
  ocrStages: 6,
  pwaStatusEn: 'React / TypeScript / Vite browser app with IndexedDB local persistence (installable PWA manifest & service worker NOT yet added — deferred post-testing).',
  pwaStatusAr: 'تطبيق متصفح React / TypeScript / Vite مع تخزين محلي IndexedDB (ملف manifest وService Worker لتثبيت PWA غير مضافَين بعد — مؤجلان لما بعد الاختبار).',
} as const;

export const DECK_SLIDES: DeckSlideMeta[] = [
  {
    id: 'cover',
    number: '01',
    labelEn: 'Cover',
    labelAr: 'الغلاف',
    chapterEn: 'Official Qualification Deck',
    chapterAr: 'ملف التأهل الرسمي الموحد',
  },
  {
    id: 'disclosure',
    number: '02',
    labelEn: 'Disclosure',
    labelAr: 'الإفصاح',
    chapterEn: 'Transparency & PWA Status',
    chapterAr: 'الشفافية وحالة PWA',
  },
  {
    id: 'concept-card',
    number: '03',
    labelEn: 'Concept Card',
    labelAr: 'بطاقة المفهوم',
    chapterEn: 'Workshop · Framing',
    chapterAr: 'الورش · تأطير المفهوم',
  },
  {
    id: 'agent-sheet',
    number: '04',
    labelEn: 'Agent Sheet',
    labelAr: 'بطاقة الوكيل والحدود',
    chapterEn: 'Workshop · Journey & Stop Rule',
    chapterAr: 'الورش · الرحلة والممنوعات',
  },
  {
    id: 'behavior-tests',
    number: '05',
    labelEn: '3 Behavior Tests',
    labelAr: 'اختبارات السلوك الثلاثة',
    chapterEn: 'Workshop · Safety Proof',
    chapterAr: 'الورش · إثبات الانضباط',
  },
  {
    id: 'problem',
    number: '06',
    labelEn: 'Problem',
    labelAr: 'المشكلة',
    chapterEn: 'Operational Pain',
    chapterAr: 'الفجوة التشغيلية',
  },
  {
    id: 'solution',
    number: '07',
    labelEn: 'Solution',
    labelAr: 'الحل',
    chapterEn: 'Offline-First Architecture',
    chapterAr: 'المعمارية المحلية',
  },
  {
    id: 'capabilities',
    number: '08',
    labelEn: 'Capabilities',
    labelAr: 'القدرات',
    chapterEn: 'Verified Modules',
    chapterAr: 'الوحدات الموثقة',
  },
  {
    id: 'corridors',
    number: '09',
    labelEn: 'Corridors',
    labelAr: 'الممرات العالمية',
    chapterEn: '18 Active + 9 Draft Rules',
    chapterAr: '١٨ قاعدة نشطة + ٩ مسودة',
  },
  {
    id: 'competitors',
    number: '10',
    labelEn: 'Competitors',
    labelAr: 'المنافسون',
    chapterEn: 'Competitive Matrix',
    chapterAr: 'مقارنة البدائل',
  },
  {
    id: 'moat',
    number: '11',
    labelEn: 'Unique Moat',
    labelAr: 'التفرد التنافسي',
    chapterEn: 'Differentiators',
    chapterAr: 'ما لا يجتمع في غيره',
  },
  {
    id: 'market-gtm',
    number: '12',
    labelEn: 'Market & GTM',
    labelAr: 'السوق والإطلاق',
    chapterEn: 'MD Source · No Unapproved Prices',
    chapterAr: 'المصدر المعتمد · بدون أسعار مفترضة',
  },
  {
    id: 'evidence',
    number: '13',
    labelEn: 'Evidence & Audit',
    labelAr: 'الأدلة والتدقيق',
    chapterEn: '14/14 Baseline → 67/67 Live',
    chapterAr: 'توحيد الأدلة والأرقام',
  },
  {
    id: 'canvas',
    number: '14',
    labelEn: 'Business Canvas',
    labelAr: 'مخطط الأعمال',
    chapterEn: '12 Official MD Sections',
    chapterAr: '١٢ قسماً رسمياً',
  },
  {
    id: 'appendix-pricing',
    number: '15',
    labelEn: 'Appendix: Pricing',
    labelAr: 'ملحق: فرضيات التسعير',
    chapterEn: 'Excluded from Portal Submission',
    chapterAr: 'خارج نص بوابة التأهل الرسمي',
    isAppendix: true,
  },
];

export interface ConceptCardField {
  num: string;
  labelEn: string;
  labelAr: string;
  valueEn: string;
  valueAr: string;
  tagEn?: string;
  tagAr?: string;
}

export const CONCEPT_CARD_FIELDS: ConceptCardField[] = [
  {
    num: '01',
    labelEn: 'Problem Statement',
    labelAr: 'المشكلة الأساسية',
    valueEn:
      'SME exporters send mismatched invoices, packing lists, and missing certificates to brokers — triggering port holds, demurrage, and missed regulatory updates.',
    valueAr:
      'ترسل المنشآت الصغيرة فواتير وقوائم تعبئة غير متطابقة وشهادات ناقصة للمخلصين، مما يؤدي لاحتجاز الشحنات وغرامات الأرضيات وتفويت التحديثات القانونية.',
    tagEn: 'Source: MD Canvas #01',
    tagAr: 'المصدر: MD #01',
  },
  {
    num: '02',
    labelEn: 'End User (Operator)',
    labelAr: 'المستخدم النهائي',
    valueEn:
      'Export coordinators and customs broker assistants preparing pre-clearance document packs.',
    valueAr:
      'منسقو التصدير ومساعدو مكاتب التخليص الجمركي الذين يجهزون ملفات ما قبل التخليص.',
    tagEn: 'Source: MD Canvas #05',
    tagAr: 'المصدر: MD #05',
  },
  {
    num: '03',
    labelEn: 'Beneficiary & Decision Maker',
    labelAr: 'المستفيد وصاحب القرار',
    valueEn:
      'Beneficiary: SME trading houses & brokerage firms reducing rework. Decision Makers: Supply Chain Managers & Operations Directors.',
    valueAr:
      'المستفيد: شركات التجارة المتوسطة ومكاتب التخليص. أصحاب القرار: مديرو سلاسل الإمداد والعمليات.',
    tagEn: 'Source: MD Canvas #05',
    tagAr: 'المصدر: MD #05',
  },
  {
    num: '04',
    labelEn: 'Paying Customer (Hypothesis)',
    labelAr: 'العميل الدافع (فرضية)',
    valueEn:
      'Hypothesis to validate in Port Said & Dubai pilot: SME trading houses (15–150 shipments/month) and brokerage firms paying for Team Workspaces or Broker Packs — no price committed yet.',
    valueAr:
      'فرضية ستُختبر في تجربة بورسعيد ودبي: شركات التجارة المتوسطة (15–150 شحنة شهرياً) ومكاتب التخليص مقابل مساحات الفرق أو باقات المخلصين — بدون اعتماد سعر نهائي بعد.',
    tagEn: 'Hypothesis · Pending Pilot',
    tagAr: 'فرضية قيد الاختبار',
  },
  {
    num: '05',
    labelEn: 'Core Solution & Promise',
    labelAr: 'الحل والوعد الواقعي',
    valueEn:
      'Offline-first, human-in-the-loop pre-clearance checker running locally ($0.00 API tokens) that catches document discrepancies and flags regulatory diffs before shipment.',
    valueAr:
      'وكيل فحص محلي أولاً بإشراف بشري إلزامي ($0.00 تكلفة توكن) يكتشف التعارضات وينبّه لفروقات القوانين قبل الإبحار، دون وعد بالتخليص الآلي.',
    tagEn: 'Source: MD Canvas #03',
    tagAr: 'المصدر: MD #03',
  },
  {
    num: '06',
    labelEn: 'Success Metric & Key Risk',
    labelAr: 'مؤشر النجاح والمخاطرة',
    valueEn:
      'Metrics (to measure in pilot): time saved per pack & broker rework reduction. Key Risk: outdated local rules offline — mitigated by versioned packs, diffs & mandatory human approval.',
    valueAr:
      'المؤشر (يُقاس بالتجربة): الوقت الموفر لكل ملف وتقليل إعادة العمل. المخاطرة: تقادم القواعد محلياً — تُعالج بحزم مؤرخة ومقارنة فروقات واعتماد بشري إلزامي.',
    tagEn: 'Source: MD Section 2',
    tagAr: 'المصدر: MD القسم ٢',
  },
];

export const AGENT_JOURNEY_STEPS = [
  {
    step: '01',
    titleEn: 'Local Intake & 6-Stage OCR',
    titleAr: 'الاستلام المحلي واستخراج OCR (٦ مراحل)',
    descEn: 'Accepts images, PDF, Office, CSV, JSON or paste. Runs locally in browser with noise filtering.',
    descAr: 'يستقبل الصور وPDF وOffice وCSV وJSON أو اللصق المباشر ويعمل محلياً داخل المتصفح.',
    humanEn: 'Operator confirms uploaded files',
    humanAr: 'المشغل يؤكد الملفات المرفوعة',
  },
  {
    step: '02',
    titleEn: 'Cross-Doc Reconciliation',
    titleAr: 'المطابقة المتقاطعة بين المستندات',
    descEn: 'Checks weights (Net ≤ Gross), values, currencies, HS codes, ports & parties across documents.',
    descAr: 'يقارن الأوزان والقيم والعملات وبند HS والموانئ والأطراف بين كل مستند وآخر.',
    humanEn: 'Flags conflicts explicitly for review',
    humanAr: 'يعرض التعارضات بوضوح للمراجعة',
  },
  {
    step: '03',
    titleEn: 'Deterministic Rule Checks',
    titleAr: 'فحص القواعد الحتمية والبنكية',
    descEn: 'Runs 18 active rules (export/import), 10 offline L/C UCP 600 checks & local UN/OFAC cache.',
    descAr: 'يشغل ١٨ قاعدة نشطة + ١٠ فحوصات اعتماد مستندي UCP 600 + فحص العقوبات المحلي.',
    humanEn: 'Every flag cites country & authority',
    humanAr: 'كل تنبيه يحدد الدولة والجهة',
  },
  {
    step: '04',
    titleEn: 'Smart Regulatory Diffs',
    titleAr: 'مقارنة فروقات القوانين (Smart Diff)',
    descEn: 'On reconnection, checks 30 official portals & stages NEW/AMENDED drafts side-by-side.',
    descAr: 'عند الاتصال يفحص ٣٠ بوابة رسمية ويعرض المسودات الجديدة جنباً إلى جنب.',
    humanEn: 'Never auto-activates new rules',
    humanAr: 'لا يفعّل أي قاعدة تلقائياً أبداً',
  },
  {
    step: '05',
    titleEn: 'HITL Gate & Audit Export',
    titleAr: 'بوابة القرار البشري والتدقيق',
    descEn: 'Logs 100% of edits, overrides & approvals locally; exports unified broker packet.',
    descAr: 'يسجل ١٠٠٪ من التعديلات والتجاوزات والموافقات محلياً ويُصدّر تقرير المخلص.',
    humanEn: 'Mandatory human sign-off required',
    humanAr: 'اعتماد بشري إلزامي قبل التصدير',
  },
];

export const AGENT_BOUNDARIES = {
  canDoEn: [
    'Extract & normalize multi-document fields locally via 6-stage OCR.',
    'Compare Invoice, Packing List, B/L, CoO, ACI & SWIFT MT700 L/C offline.',
    'Match 18 active export/import laws & cite exact country and authority.',
    'Fetch read-only EU TARIC/XI & UK HMRC 10-digit HS duty info on demand.',
    'Stage regulatory updates as drafts with side-by-side diffs & local audit log.',
  ],
  canDoAr: [
    'استخراج وتوحيد حقول المستندات المتعددة محلياً عبر OCR من ٦ مراحل.',
    'مقارنة الفاتورة وقائمة التعبئة والبوليصة والمنشأ وACI ورسالة SWIFT MT700 أوفلاين.',
    'مطابقة ١٨ قانوناً نشطاً للتصدير والاستيراد مع ذكر الدولة والجهة المسئولة.',
    'جلب تعريفة EU TARIC وUK HMRC العشرية للقراءة فقط عند الطلب بدون مفتاح API.',
    'حفظ تحديثات القوانين كمسودات بمقارنة فروقات وسجل تدقيق محلي كامل.',
  ],
  neverListEn: [
    'NEVER submit declarations to live government portals (NAFEZA, Mirsal 2, FASAH).',
    'NEVER auto-activate newly fetched regulatory rules without human approval.',
    'NEVER issue binding legal opinions or customs classification rulings.',
    'NEVER upload supplier invoices, prices, or L/Cs to external LLM APIs.',
    'NEVER fabricate missing invoice numbers, HS codes, or test/ROI numbers.',
  ],
  neverListAr: [
    'ممنوع الإرسال المباشر لأي بوابة جمركية حكومية حية (نافذة، مرسال ٢، فسح).',
    'ممنوع تفعيل أي قاعدة قانونية جديدة تلقائياً دون موافقة بشرية موثقة.',
    'ممنوع إصدار فتاوى قانونية ملزمة أو قرارات تبنيد جمركي رسمية.',
    'ممنوع رفع فواتير الموردين أو الأسعار أو الاعتمادات إلى واجهات AI خارجية.',
    'ممنوع اختراع أرقام فواتير أو بنود HS أو نتائج توفير غير مقاسة.',
  ],
  stopRuleEn:
    'STOP & ESCALATE to a licensed customs broker or Compliance Manager whenever: (1) conflicting weights/values/currencies appear, (2) a mandatory document or pre-arrival code is missing, (3) an L/C discrepancy or sanctions match triggers, (4) a rule pack is outdated or superseded, or (5) a request asks for live filing or legal advice.',
  stopRuleAr:
    'يتوقف الوكيل ويُصعّد فوراً إلى المخلص الجمركي المرخص أو مسؤول الامتثال عند: (١) تعارض الأوزان أو القيم أو العملات، (٢) غياب مستند إلزامي أو رقم إقرار مسبق، (٣) تعارض اعتماد بنكي UCP 600 أو اشتباه عقوبات، (٤) وجود قاعدة متقادمة أو مستبدلة، أو (٥) طلب إرسال حكومي حي أو استشارة قانونية ملزمة.',
};

export interface BehaviorTestCase {
  id: string;
  typeEn: string;
  typeAr: string;
  shipmentRef: string;
  tone: 'ready' | 'incomplete' | 'conflict';
  inputEn: string;
  inputAr: string;
  behaviorEn: string;
  behaviorAr: string;
  verifiedEn: string;
  verifiedAr: string;
}

export const BEHAVIOR_TESTS: BehaviorTestCase[] = [
  {
    id: 'normal',
    typeEn: 'Test 01 · Normal (Happy Path)',
    typeAr: 'اختبار ٠١ · حالة سليمة (Normal)',
    shipmentRef: 'TF-EG-UAE-2026-001',
    tone: 'ready',
    inputEn:
      'Synthetic shipment Egypt → UAE (HS 8544.49, CIF, USD 64,200). All 5 required documents attached & verified; Net Weight (17,120 kg) ≤ Gross Weight (18,450 kg).',
    inputAr:
      'شحنة تركيبية مصر ← الإمارات (HS 8544.49، CIF، 64,200$). جميع المستندات الـ5 مرفقة ومتحقق منها؛ الصافي (17,120 كجم) أقل من أو يساوي القائم (18,450 كجم).',
    behaviorEn:
      'Matches 3 corridor rules locally, reports 0 discrepancies and 100% readiness, then waits at the HITL approval gate before broker export.',
    behaviorAr:
      'يطابق ٣ قوانين للممر محلياً، يُسجّل ٠ تعارضات وجاهزية ١٠٠٪، ثم ينتظر الاعتماد البشري الإلزامي قبل التصدير.',
    verifiedEn: 'READY · Live Demo Scenario 1 & Vitest Pass',
    verifiedAr: 'جاهز · سيناريو ١ الحي + ناجح في Vitest',
  },
  {
    id: 'incomplete',
    typeEn: 'Test 02 · Incomplete (Missing Evidence)',
    typeAr: 'اختبار ٠٢ · حالة ناقصة (Incomplete)',
    shipmentRef: 'TF-EG-KSA-2026-002',
    tone: 'incomplete',
    inputEn:
      'Synthetic shipment Egypt → KSA with approaching ETA, missing mandatory destination conformity/origin evidence required by matched ZATCA/SABER rules.',
    inputAr:
      'شحنة تركيبية مصر ← السعودية مع اقتراب موعد الوصول ونقص مستندات إلزامية مطلوبة بموجب قواعد ZATCA / سابر.',
    behaviorEn:
      'Refuses to mark READY, assigns AMBER (INCOMPLETE), lists exact missing documents with responsible authority, and never fabricates placeholder values.',
    behaviorAr:
      'يرفض منح حالة الجاهزية، يرفع حالة أصفر (ناقص)، يعرض المستندات المفقودة مع الجهة المسئولة دون اختراع بيانات.',
    verifiedEn: 'INCOMPLETE · Live Demo Scenario 2 & Vitest Pass',
    verifiedAr: 'ناقص · سيناريو ٢ الحي + ناجح في Vitest',
  },
  {
    id: 'out-of-scope',
    typeEn: 'Test 03 · Conflict & Out-of-Scope Refusal',
    typeAr: 'اختبار ٠٣ · تعارض وخارج النطاق (Stop)',
    shipmentRef: 'TF-EG-EU-2026-003',
    tone: 'conflict',
    inputEn:
      'Synthetic Egypt → EU shipment with document conflicts + out-of-scope requests (auto-activating fetched laws, live government filing, or legal advice).',
    inputAr:
      'شحنة تركيبية مصر ← أوروبا بتعارض بيانات + طلبات خارج النطاق (تفعيل قوانين تلقائي، تقديم حكومي حي، أو رأي قانوني ملزم).',
    behaviorEn:
      'Assigns RED (UNVERIFIED_OR_CONFLICT), blocks READY approval, stages updates as unactivated drafts only, and escalates to a licensed broker.',
    behaviorAr:
      'يرفع حالة أحمر (تعارض حرج)، يمنع الاعتماد، يبقي التحديثات كمسودات غير مفعلة، ويُصعّد فوراً لمخلص جمركي مرخص.',
    verifiedEn: 'CONFLICT / ESCALATE · Scenario 3 & Guardrail Tests',
    verifiedAr: 'تعارض وتصعيد · سيناريو ٣ + اختبارات الحواجز',
  },
];

export interface EvidenceReconciliationRow {
  itemEn: string;
  itemAr: string;
  mdValueEn: string;
  mdValueAr: string;
  repoValueEn: string;
  repoValueAr: string;
  status: 'aligned' | 'reconciled' | 'clarified';
  noteEn: string;
  noteAr: string;
}

export const EVIDENCE_RECONCILIATION_ROWS: EvidenceReconciliationRow[] = [
  {
    itemEn: 'Automated Unit Tests',
    itemAr: 'اختبارات الوحدة الآلية',
    mdValueEn: '14 / 14 passing (baseline snapshot)',
    mdValueAr: '14 / 14 ناجح (خط الأساس في MD)',
    repoValueEn: '67 / 67 passing (61 core + 6 deck)',
    repoValueAr: '67 / 67 ناجح (61 نواة + 6 عرض)',
    status: 'reconciled',
    noteEn: 'Verified by live `npx vitest run` on src/utils/tradeflow.test.ts (61) & src/data/presentationDeck.test.ts (6).',
    noteAr: 'تم التوثيق بتشغيل حي لـ npx vitest run على ملفَي النواة (61) والعرض (6).',
  },
  {
    itemEn: 'Build & TypeScript Errors',
    itemAr: 'أخطاء البناء وTypeScript',
    mdValueEn: '0 errors',
    mdValueAr: '0 أخطاء',
    repoValueEn: '0 errors (`tsc --noEmit` + `vite build`)',
    repoValueAr: '0 أخطاء (tsc + vite build)',
    status: 'aligned',
    noteEn: 'Exact match with SUBMISSION_NOTES Section 2.',
    noteAr: 'مطابق تماماً لقسم الأدلة في ملف MD.',
  },
  {
    itemEn: 'External API Token Cost',
    itemAr: 'تكلفة توكن API الخارجي',
    mdValueEn: '$0.00 / task',
    mdValueAr: '$0.00 لكل مهمة',
    repoValueEn: '$0.00 / task (offline-first)',
    repoValueAr: '$0.00 لكل مهمة (محلي)',
    status: 'aligned',
    noteEn: 'Core OCR, reconciliation, rules, L/C & sanctions run locally.',
    noteAr: 'جميع الفحوصات الأساسية تعمل محلياً بدون مفاتيح.',
  },
  {
    itemEn: 'Audit Log Coverage',
    itemAr: 'تغطية سجل التدقيق المحلي',
    mdValueEn: '100% logged locally',
    mdValueAr: '100% محلياً',
    repoValueEn: '100% edits, overrides, approvals & versions',
    repoValueAr: '100% للتعديلات والتجاوزات والموافقات',
    status: 'aligned',
    noteEn: 'Exact match with SUBMISSION_NOTES Section 2.',
    noteAr: 'مطابق تماماً لقسم الأدلة في ملف MD.',
  },
  {
    itemEn: 'PWA Packaging Status',
    itemAr: 'حالة تغليف PWA',
    mdValueEn: 'Listed as "React/TS/Vite PWA" (#11)',
    mdValueAr: 'مذكور كـ PWA في بند #11',
    repoValueEn: 'Browser SPA + IndexedDB (no manifest/SW yet)',
    repoValueAr: 'تطبيق متصفح + IndexedDB (بلا manifest/SW بعد)',
    status: 'clarified',
    noteEn: 'Honest correction: full installable PWA (#2) & AES-256 vault (#3) are deferred post-testing.',
    noteAr: 'تصحيح صريح: تثبيت PWA (#2) وخزنة AES-256 (#3) مؤجلان لما بعد الاختبار.',
  },
  {
    itemEn: 'Rules & Portals Count',
    itemAr: 'عدد القواعد والبوابات',
    mdValueEn: 'Pluggable Rule Packs (no count)',
    mdValueAr: 'حزم قواعد قابلة للتوصيل',
    repoValueEn: '18 active + 9 draft rules · 30 portals · 10 L/C checks',
    repoValueAr: '18 قاعدة نشطة + 9 مسودة · 30 بوابة · 10 فحوصات L/C',
    status: 'reconciled',
    noteEn: 'Counted directly from demoShipments.ts, draftRulePackSeed.ts, keylessAuditCore.ts & lcChecker.ts.',
    noteAr: 'معدودة مباشرة من ملفات الكود المصدرية الفعلية.',
  },
  {
    itemEn: 'Pricing & Revenue Numbers',
    itemAr: 'الأسعار والتوقعات المالية',
    mdValueEn: 'No prices listed (Free Core / Seats / Broker)',
    mdValueAr: 'بدون أسعار (نواة مجانية / مقاعد / مخلصين)',
    repoValueEn: 'Removed from Official Deck · moved to Appendix 15',
    repoValueAr: 'مستبعدة من النسخة الرسمية ومنقولة لملحق 15',
    status: 'clarified',
    noteEn: 'Do not paste Appendix 15 ($65/$250) into portal unless formally approved as a planning hypothesis.',
    noteAr: 'لا تُلصق أسعار الملحق 15 (65 دولاراً / 250 دولاراً) في البوابة إلا بعد اعتمادها كفرضية.',
  },
];

export interface CompetitorRow {
  criterionEn: string;
  criterionAr: string;
  excel: 'yes' | 'partial' | 'no';
  chatbots: 'yes' | 'partial' | 'no';
  descartes: 'yes' | 'partial' | 'no';
  icustoms: 'yes' | 'partial' | 'no';
  tradeflow: 'yes' | 'partial' | 'no';
  noteEn: string;
  noteAr: string;
}

export const COMPETITOR_MATRIX: CompetitorRow[] = [
  {
    criterionEn: '100% Offline-First (Zero Cloud Data Leak)',
    criterionAr: 'عمل محلي بالكامل بدون تسريب بيانات للسحابة',
    excel: 'yes',
    chatbots: 'no',
    descartes: 'no',
    icustoms: 'no',
    tradeflow: 'yes',
    noteEn: 'Supplier pricing & manifests stay on device',
    noteAr: 'أسعار الموردين والمستندات لا تغادر الجهاز',
  },
  {
    criterionEn: 'Zero External API Keys ($0.00 Token Cost)',
    criterionAr: 'بدون مفاتيح API خارجية (تكلفة $0.00 لكل مهمة)',
    excel: 'yes',
    chatbots: 'no',
    descartes: 'no',
    icustoms: 'no',
    tradeflow: 'yes',
    noteEn: 'No metered per-document AI billing',
    noteAr: 'لا توجد رسوم استخدام لكل مستند أو عملية',
  },
  {
    criterionEn: 'Deterministic JSON Rules (Zero Hallucinations)',
    criterionAr: 'قواعد جمركية حتمية (صفر هلوسة في الأحكام)',
    excel: 'partial',
    chatbots: 'no',
    descartes: 'yes',
    icustoms: 'partial',
    tradeflow: 'yes',
    noteEn: '18 active + 9 draft auditable rules',
    noteAr: '١٨ قاعدة نشطة + ٩ مسودة قابلة للتدقيق',
  },
  {
    criterionEn: 'Side-by-Side Regulatory Diffs & HITL Gate',
    criterionAr: 'مقارنة فروقات القوانين جنباً إلى جنب واعتماد بشري',
    excel: 'no',
    chatbots: 'no',
    descartes: 'partial',
    icustoms: 'partial',
    tradeflow: 'yes',
    noteEn: 'Never auto-activates unverified laws',
    noteAr: 'لا يُفعّل أي تحديث قانوني تلقائياً دون مراجعة',
  },
  {
    criterionEn: 'Built-in L/C UCP 600 (MT700) Checker',
    criterionAr: 'مدقق تعارضات الاعتماد المستندي (UCP 600 / MT700)',
    excel: 'no',
    chatbots: 'partial',
    descartes: 'partial',
    icustoms: 'no',
    tradeflow: 'yes',
    noteEn: '10 local bank checks before presenting docs',
    noteAr: '١٠ فحوصات بنكية محلية قبل تقديم المستندات',
  },
  {
    criterionEn: 'Keyless Live HS 8–10 Digit & MFN Duty Lookup',
    criterionAr: 'بحث حي لرمز HS العشري (8–10 أرقام) والرسوم (MFN)',
    excel: 'no',
    chatbots: 'no',
    descartes: 'yes',
    icustoms: 'yes',
    tradeflow: 'yes',
    noteEn: 'Direct EU TARIC/XI & UK HMRC with local cache',
    noteAr: 'مباشرة من TARIC الأوروبية وHMRC البريطانية',
  },
  {
    criterionEn: 'Offline UN SC & OFAC Sanctions Screening',
    criterionAr: 'فحص عقوبات الأمم المتحدة وOFAC بدون إنترنت',
    excel: 'no',
    chatbots: 'no',
    descartes: 'yes',
    icustoms: 'partial',
    tradeflow: 'yes',
    noteEn: 'Arabic & English aliases stored in IndexedDB',
    noteAr: 'مطابقة عربية وإنجليزية محفوظة في المتصفح',
  },
  {
    criterionEn: 'Native Arabic (RTL) + English (LTR) UX',
    criterionAr: 'واجهة أصلية ثنائية اللغة: عربية (RTL) وإنجليزية',
    excel: 'partial',
    chatbots: 'yes',
    descartes: 'partial',
    icustoms: 'partial',
    tradeflow: 'yes',
    noteEn: 'Full MENA–GCC & East Asia corridor readiness',
    noteAr: 'مصممة خصيصاً لممرات مصر والخليج وشرق آسيا',
  },
  {
    criterionEn: 'SME-Ready Entry (No Heavy ERP Rollout)',
    criterionAr: 'دخول سهل للمنشآت الصغيرة دون تركيب ERP معقد',
    excel: 'yes',
    chatbots: 'yes',
    descartes: 'no',
    icustoms: 'no',
    tradeflow: 'yes',
    noteEn: 'Free open core; instant browser launch',
    noteAr: 'نواة مفتوحة مجانية وتعمل فوراً عبر المتصفح',
  },
];

export interface BusinessCanvasSection {
  num: string;
  titleEn: string;
  titleAr: string;
  bodyEn: string;
  bodyAr: string;
}

export const BUSINESS_CANVAS_SECTIONS: BusinessCanvasSection[] = [
  {
    num: '01',
    titleEn: 'Problem',
    titleAr: 'المشكلة',
    bodyEn:
      'SMEs exporting across borders send mismatched invoices, packing lists, and missing certificates to customs brokers, causing costly holds, demurrage, and missed regulatory updates.',
    bodyAr:
      'ترسل المنشآت الصغيرة والمتوسطة فواتير وقوائم تعبئة غير متطابقة وشهادات ناقصة للمخلصين الجمركيين، مما يسبب احتجاز الشحنات وغرامات الأرضيات وتفويت التحديثات القانونية.',
  },
  {
    num: '02',
    titleEn: 'Market Opportunity',
    titleAr: 'الفرصة السوقية',
    bodyEn:
      'Global SME cross-border trade compliance (TAM), MENA–GCC & Egypt–UAE exporters and brokers (SAM), starting with Port Said ↔ Jebel Ali general cargo & textile SMEs (SOM).',
    bodyAr:
      'امتثال التجارة العابرة للحدود للمنشآت الصغيرة عالمياً (TAM)، والمصدرون والمخلصون بين مصر والخليج والشرق الأوسط (SAM)، انطلاقاً من ممر بورسعيد ↔ جبل علي للبضائع العامة والمنسوجات (SOM).',
  },
  {
    num: '03',
    titleEn: 'Solution',
    titleAr: 'الحل',
    bodyEn:
      'An offline-first, human-in-the-loop compliance agent that pre-screens shipping files locally, catches discrepancies before shipment, and monitors regulatory diffs on reconnection.',
    bodyAr:
      'وكيل امتثال يعمل أولاً بدون إنترنت وبإشراف بشري، يفحص ملفات الشحن محلياً ويكتشف التعارضات قبل الإبحار، ويراقب فروقات القوانين عند عودة الاتصال.',
  },
  {
    num: '04',
    titleEn: 'Current Solutions',
    titleAr: 'الحلول الحالية',
    bodyEn:
      'Manual Excel checklists (error-prone, no audit trail), generic AI chatbots (hallucinations, cloud data leaks), and heavy enterprise ERPs (costly for SMEs).',
    bodyAr:
      'جداول Excel اليدوية (عرضة للأخطاء وبلا سجل تدقيق)، روبوتات الذكاء الاصطناعي العامة (هلوسة وتسريب بيانات للسحابة)، وأنظمة ERP الثقيلة (مكلفة للمنشآت الصغيرة).',
  },
  {
    num: '05',
    titleEn: 'Target Audience',
    titleAr: 'الجمهور المستهدف',
    bodyEn:
      'End users are export coordinators and broker assistants; paying customers are SME trading houses and customs brokerage firms; decision makers are Supply Chain Managers and Operations Directors.',
    bodyAr:
      'المستخدمون النهائيون: منسقو التصدير ومساعدو التخليص. العملاء الدافعون: شركات التجارة المتوسطة ومكاتب التخليص الجمركي. صناع القرار: مديرو سلاسل الإمداد والعمليات.',
  },
  {
    num: '06',
    titleEn: 'Ideal Customer Persona',
    titleAr: 'شخصية العميل المثالي',
    bodyEn:
      'MENA/GCC SME managing 15–150 monthly shipments who needs faster pre-clearance checks without exposing supplier pricing to public cloud APIs.',
    bodyAr:
      'شركة متوسطة في الشرق الأوسط والخليج تدير 15–150 شحنة شهرياً وتحتاج لفحص استباقي أسرع قبل التخليص دون كشف أسعار الموردين عبر سحابات عامة.',
  },
  {
    num: '07',
    titleEn: 'Key Differentiators',
    titleAr: 'المزايا التنافسية الفريدة',
    bodyEn:
      '100% offline-first with zero external API keys, pluggable corridor/commodity Rule Packs, side-by-side Regulatory Diff alerts, and intentional Human-in-the-Loop governance.',
    bodyAr:
      'عمل محلي 100% بدون مفاتيح API خارجية، حزم قواعد قابلة للتوصيل حسب الممر والسلعة، تنبيهات مقارنة فروقات القوانين جنباً إلى جنب، وحوكمة بشرية إلزامية.',
  },
  {
    num: '08',
    titleEn: 'Competitors',
    titleAr: 'المنافسون',
    bodyEn:
      'Manual spreadsheets/checklists, generic cloud chatbots, and enterprise trade platforms (e.g., Descartes, iCustoms).',
    bodyAr:
      'الجداول اليدوية وقوائم المراجعة، روبوتات الدردشة السحابية العامة، ومنصات التجارة المؤسسية الكبرى (مثل Descartes وiCustoms).',
  },
  {
    num: '09',
    titleEn: 'Go-to-Market Plan',
    titleAr: 'خطة الدخول إلى السوق',
    bodyEn:
      'Months 1–3 direct pilot outreach in Port Said & Dubai; Months 4–6 trade chambers & Dubai Chamber Digital network; Months 7–12 convert pilot offices to shared Team Workspaces.',
    bodyAr:
      'الأشهر 1–3: تجربة ميدانية مباشرة في بورسعيد ودبي. الأشهر 4–6: الغرف التجارية وشبكة دبي الرقمية. الأشهر 7–12: تحويل مكاتب التجربة إلى مساحات عمل جماعية مشتركة.',
  },
  {
    num: '10',
    titleEn: 'Commercial Model',
    titleAr: 'النموذج التجاري',
    bodyEn:
      'Free Open-Source Core (current build); planned Team/Workspace subscription priced by seats & shared governance; Custom/Broker packs for dedicated rule packs & connectors. (No prices committed in MD.)',
    bodyAr:
      'نواة مفتوحة المصدر مجانية (الإصدار الحالي)؛ اشتراك مستقبلي للفرق حسب المقاعد والحوكمة المشتركة؛ وباقات مخصصة للمخلصين لحزم القواعد والربط البرمجي. (بدون أسعار معتمدة في ملف MD.)',
  },
  {
    num: '11',
    titleEn: 'Operational & Agent Model',
    titleAr: 'النموذج التشغيلي والتقني',
    bodyEn:
      'React/TypeScript/Vite browser app (installable PWA manifest/SW deferred post-test), 6-stage local OCR, deterministic JSON rules (18 active + 9 draft), IndexedDB storage, mandatory HITL gate — 14/14 MD baseline expanded to 67/67 verified Vitest tests.',
    bodyAr:
      'تطبيق متصفح React/TypeScript/Vite (تغليف PWA مؤجل لما بعد الاختبار)، OCR محلي ٦ مراحل، قواعد JSON حتمية (١٨ نشطة + ٩ مسودة)، تخزين IndexedDB، واعتماد بشري إلزامي — خط أساس 14/14 في MD توسّع إلى 67/67 اختباراً ناجحاً.',
  },
  {
    num: '12',
    titleEn: 'Key Partners & Scale',
    titleAr: 'الشركاء وخطة التوسع',
    bodyEn:
      'Freight forwarders, licensed Dubai/Egypt customs brokers, and chambers of commerce; scaling via pluggable rule packs and native desktop/mobile packaging.',
    bodyAr:
      'وكلاء الشحن، المخلصون الجمركيون المرخصون في دبي ومصر، والغرف التجارية؛ والتوسع عبر حزم قواعد قابلة للتوصيل وتغليف أصلي لسطح المكتب والهاتف.',
  },
];

export const CORRIDOR_REGIONS = [
  {
    regionEn: 'Egypt & MENA / GCC',
    regionAr: 'مصر والشرق الأوسط والخليج',
    authoritiesEn: 'NAFEZA / ACID · Egypt Customs · GAFI Free Zone · ZATCA / SABER · Dubai Mirsal 2',
    authoritiesAr: 'نافذة / ACID · الجمارك المصرية · المناطق الحرة · ZATCA / سابر · مرسال 2 دبي',
    focusEn: 'Pre-arrival ACID checks, 12-digit GCC alignment, SCoC conformity & Form 1 free-zone controls.',
    focusAr: 'التحقق المسبق من ACID، مواءمة تعريفة الخليج ١٢ رقماً، سابر، ونموذج ١ للمناطق الحرة.',
  },
  {
    regionEn: 'East Asia, South Asia & Eurasia',
    regionAr: 'شرق آسيا وجنوب آسيا وأوراسيا',
    authoritiesEn: 'China GACC / CCC / CIFER · India ICEGATE / BIS / RBI · Korea KCS / KC · Russia FTS / EAC',
    authoritiesAr: 'الصين GACC / CCC / CIFER · الهند ICEGATE / BIS / RBI · كوريا KCS / KC · روسيا FTS / EAC',
    focusEn: 'China Decrees 248/249, India service purpose codes & QCO, Korea UNI-PASS & EAEU EAC rules.',
    focusAr: 'مرسوما الصين 248/249، رموز غرض الخدمات بالهند، كوريا UNI-PASS، والاتحاد الأوراسي EAC.',
  },
  {
    regionEn: 'European Union & United Kingdom',
    regionAr: 'الاتحاد الأوروبي والمملكة المتحدة',
    authoritiesEn: 'DG TAXUD (ICS2 R3, §13b UStG) · EU TARIC/XI · UK HMRC Trade Tariff',
    authoritiesAr: 'المفوضية الأوروبية (ICS2 R3، ضريبة الخدمات) · تعريفة TARIC · HMRC البريطانية',
    focusEn: 'Live keyless 10-digit CN lookup, third-country MFN duty expression & dual-use flags.',
    focusAr: 'بحث حي بدون مفتاح للرموز العشرية ورسم الاستيراد MFN وضوابط الاستخدام المزدوج.',
  },
  {
    regionEn: 'Americas & Multilateral',
    regionAr: 'الأمريكتان والمرجعيات الدولية',
    authoritiesEn: 'US CBP / Federal Register · UN Security Council · OFAC SDN · WCO / ICC UCP 600',
    authoritiesAr: 'الجمارك الأمريكية CBP / السجل الفيدرالي · مجلس الأمن · OFAC · WCO / UCP 600',
    focusEn: 'Structured Federal Register notices, offline sanctions screening & 10-check L/C rules.',
    focusAr: 'إشعارات السجل الفيدرالي المهيكلة، فحص العقوبات أوفلاين، و١٠ فحوصات اعتماد مستندي.',
  },
];

export interface PricingTier {
  id: string;
  nameEn: string;
  nameAr: string;
  priceEn: string;
  priceAr: string;
  unitEn: string;
  unitAr: string;
  roleEn: string;
  roleAr: string;
  featuresEn: string[];
  featuresAr: string[];
}

// Quarantined illustrative hypothesis ONLY (NOT in SUBMISSION_NOTES_06656db5.md)
export const PRICING_TIERS: PricingTier[] = [
  {
    id: 'core',
    nameEn: 'Open-Source Core',
    nameAr: 'النواة المفتوحة المجانية',
    priceEn: '$0',
    priceAr: '$0',
    unitEn: 'forever · single device',
    unitAr: 'مجاناً · جهاز واحد',
    roleEn: 'Current verified build (in MD)',
    roleAr: 'الإصدار الحالي الموثق (مذكور في MD)',
    featuresEn: [
      'Local 6-stage OCR & cross-doc checks',
      '18 active + 9 draft rules (MENA/GCC/EU/Asia)',
      'Offline UCP 600 & local audit log',
    ],
    featuresAr: [
      'استخراج OCR محلي ومطابقة المستندات',
      '١٨ قاعدة نشطة + ٩ مسودة (مصر والخليج وأوروبا وآسيا)',
      'مدقق UCP 600 أوفلاين وسجل تدقيق محلي',
    ],
  },
  {
    id: 'team',
    nameEn: 'Team / Workspace (Hypothesis)',
    nameAr: 'اشتراك الفرق (فرضية غير معتمدة)',
    priceEn: '$65',
    priceAr: '$65',
    unitEn: 'per month · illustrative (3–5 seats)',
    unitAr: 'شهرياً · فرضية توضيحية (٣–٥ مقاعد)',
    roleEn: 'NOT in MD · pending pilot validation',
    roleAr: 'غير مذكور في MD · بانتظار التحقق الميداني',
    featuresEn: [
      'Shared approvals & multi-role HITL queue',
      'Team archive & versioned rule packs',
      'Priority regulatory diff alerts & support',
    ],
    featuresAr: [
      'موافقات مشتركة وتعدد أدوار المراجعة البشرية',
      'أرشيف للفرق وحزم قواعد مؤرخة',
      'تنبيهات فروقات القوانين ذات أولوية ودعم فني',
    ],
  },
  {
    id: 'broker',
    nameEn: 'Custom / Broker Pack (Hypothesis)',
    nameAr: 'باقة المخلصين (فرضية غير معتمدة)',
    priceEn: '$250',
    priceAr: '$250',
    unitEn: 'per month · illustrative (+ setup)',
    unitAr: 'شهرياً · فرضية توضيحية (+ تأسيس اختياري)',
    roleEn: 'NOT in MD · pending pilot validation',
    roleAr: 'غير مذكور في MD · بانتظار التحقق الميداني',
    featuresEn: [
      'Custom corridor & HS commodity rule packs',
      'ERP / customs portal connectors & white-label',
      'Dedicated onboarding & SLA compliance support',
    ],
    featuresAr: [
      'حزم قواعد مخصصة حسب الممر والسلعة',
      'موصلات ERP وبوابات الجمارك وواجهة باسم المكتب',
      'تدريب مخصص واتفاقية مستوى خدمة (SLA)',
    ],
  },
];

export interface RevenueScenario {
  id: string;
  labelEn: string;
  labelAr: string;
  horizonEn: string;
  horizonAr: string;
  teamWorkspaces: number;
  teamMonthlyUsd: number;
  brokerPacks: number;
  brokerMonthlyUsd: number;
  mrrUsd: number;
  arrUsd: number;
  estGrossMarginPct: string;
}

// Quarantined illustrative scenario ONLY (NOT in SUBMISSION_NOTES_06656db5.md)
export const REVENUE_SCENARIOS: RevenueScenario[] = [
  {
    id: 'conservative',
    labelEn: 'Conservative',
    labelAr: 'متحفظ',
    horizonEn: 'Illustrative Y1',
    horizonAr: 'سنة ١ (فرضية)',
    teamWorkspaces: 20,
    teamMonthlyUsd: 65,
    brokerPacks: 3,
    brokerMonthlyUsd: 250,
    mrrUsd: 2050,
    arrUsd: 24600,
    estGrossMarginPct: '85%–90%',
  },
  {
    id: 'base',
    labelEn: 'Base Case',
    labelAr: 'أساسي',
    horizonEn: 'Illustrative Y2',
    horizonAr: 'سنة ٢ (فرضية)',
    teamWorkspaces: 120,
    teamMonthlyUsd: 65,
    brokerPacks: 18,
    brokerMonthlyUsd: 250,
    mrrUsd: 12300,
    arrUsd: 147600,
    estGrossMarginPct: '88%–92%',
  },
  {
    id: 'growth',
    labelEn: 'Growth Case',
    labelAr: 'نمو',
    horizonEn: 'Illustrative Y3',
    horizonAr: 'سنة ٣ (فرضية)',
    teamWorkspaces: 400,
    teamMonthlyUsd: 65,
    brokerPacks: 55,
    brokerMonthlyUsd: 250,
    mrrUsd: 39750,
    arrUsd: 477000,
    estGrossMarginPct: '88%–92%',
  },
];
