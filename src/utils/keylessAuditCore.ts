import { localizeExternalNoticeToArabic } from './arabicLawLocalization.ts';

export type PortalRegion = 'europe' | 'americas' | 'africa' | 'asia' | 'international';

export interface OfficialPortalTarget {
  id: string;
  nameEn: string;
  nameAr: string;
  url: string;
  domain: string;
  region: PortalRegion;
  countries: string[];
  role: 'export' | 'import' | 'cross_border';
}

export interface OfficialRssFeedTarget {
  id: string;
  label: string;
  url: string;
  domain: string;
  region: PortalRegion;
  countries: string[]; // ['*'] for international
  lang: 'en' | 'ar';
}

export interface ParsedFeedItem {
  title: string;
  link: string;
  pubDate: string; // YYYY-MM-DD
  description: string;
  sourceName: string;
  sourceDomain: string;
  feedId: string;
  isOfficialFeed: boolean;
}

export interface KeylessPortalStatus {
  id: string;
  nameEn: string;
  nameAr: string;
  url: string;
  domain: string;
  region: PortalRegion;
  role: 'export' | 'import' | 'cross_border';
  reachable: boolean;
  httpStatus: number | null;
  checkedAt: string;
}

export interface KeylessAuditCandidateRule {
  ruleId: string;
  jurisdiction: string;
  jurisdictionRole: 'export' | 'import' | 'cross_border';
  decisionRef: string;
  titleEn: string;
  titleAr: string;
  hsPrefixes: string[];
  originCountries: string[];
  destinationCountries: string[];
  cargoScope: 'physical' | 'service' | 'all';
  effectiveDate: string;
  lastUpdated: string;
  isRecentUpdate: boolean;
  updateSummaryEn: string;
  updateSummaryAr: string;
  requiredDocs: string[];
  actionGuidanceEn: string;
  actionGuidanceAr: string;
  severity: 'critical' | 'warning' | 'info';
  officialUrl: string;
  verificationStatus: 'verified_multi_source' | 'verified_official';
  verifiedCitations: Array<{
    url: string;
    title: string;
    domain: string;
    isOfficialDomain: boolean;
  }>;
  sourceCount: number;
  officialDomainCount: number;
  verificationNoteEn: string;
  verificationNoteAr: string;
  auditedAt: string;
  syncSource: 'keyless_official_feeds';
}

const REGION_KEYWORDS: Record<Exclude<PortalRegion, 'international'>, string[]> = {
  europe: [
    'eu', 'europe', 'european', 'germany', 'deutschland', 'france', 'italy', 'spain', 'netherlands',
    'holland', 'belgium', 'poland', 'portugal', 'greece', 'sweden', 'norway', 'denmark', 'finland',
    'austria', 'switzerland', 'ireland', 'uk', 'united kingdom', 'britain', 'turkey', 'turkiye',
    'romania', 'czech', 'hungary', 'hamburg', 'rotterdam', 'antwerp', 'london', 'istanbul',
    'أوروبا', 'ألمانيا', 'فرنسا', 'إيطاليا', 'إسبانيا', 'هولندا', 'بلجيكا', 'بريطانيا', 'تركيا', 'بولندا', 'اليونان',
  ],
  americas: [
    'usa', 'us', 'united states', 'america', 'canada', 'mexico', 'brazil', 'argentina', 'chile',
    'colombia', 'peru', 'panama', 'houston', 'new york', 'los angeles', 'santos', 'miami', 'montreal',
    'أمريكا', 'الولايات المتحدة', 'كندا', 'المكسيك', 'البرازيل', 'الأرجنتين', 'تشيلي', 'كولومبيا', 'بنما',
  ],
  africa: [
    'egypt', 'eg', 'morocco', 'algeria', 'tunisia', 'libya', 'sudan', 'south africa', 'kenya',
    'nigeria', 'ghana', 'ethiopia', 'tanzania', 'senegal', 'ivory coast', 'angola', 'port said',
    'alexandria', 'suez', 'damietta', 'sokhna', 'casablanca', 'tangier', 'durban', 'mombasa', 'lagos',
    'مصر', 'بورسعيد', 'الإسكندرية', 'السويس', 'دمياط', 'السخنة', 'المغرب', 'الجزائر', 'تونس', 'ليبيا',
    'السودان', 'جنوب أفريقيا', 'كينيا', 'نيجيريا', 'أفريقيا', 'إفريقيا',
  ],
  asia: [
    'asia', 'saudi', 'ksa', 'uae', 'united arab emirates', 'dubai', 'abu dhabi', 'qatar', 'kuwait',
    'bahrain', 'oman', 'jordan', 'iraq', 'south korea', 'korea', 'china', 'japan', 'india',
    'singapore', 'malaysia', 'indonesia', 'vietnam', 'thailand', 'taiwan', 'pakistan', 'bangladesh',
    'philippines', 'hong kong', 'ulsan', 'busan', 'shanghai', 'ningbo', 'shenzhen', 'jebel ali',
    'jeddah', 'dammam', 'mumbai', 'nhava sheva', 'tokyo', 'yokohama', 'jakarta',
    'آسيا', 'السعودية', 'الإمارات', 'دبي', 'أبوظبي', 'قطر', 'الكويت', 'البحرين', 'عمان', 'الأردن',
    'كوريا', 'الصين', 'اليابان', 'الهند', 'سنغافورة', 'ماليزيا', 'إندونيسيا', 'فيتنام', 'تايلاند', 'باكستان',
  ],
};

// Strict SSRF-safe allow-list of empirically verified government & intergovernmental customs authorities
export const OFFICIAL_PORTAL_ALLOWLIST: OfficialPortalTarget[] = [
  // === AFRICA (أفريقيا) ===
  {
    id: 'eg-nafeza',
    nameEn: 'NAFEZA (Egypt Single Window / ACI)',
    nameAr: 'نافذة (المنصة القومية للتجارة الخارجية / ACI)',
    url: 'https://www.nafeza.gov.eg/en',
    domain: 'nafeza.gov.eg',
    region: 'africa',
    countries: ['egypt', 'eg', 'مصر', 'port said', 'بورسعيد', 'alexandria', 'الإسكندرية', 'suez', 'السويس', 'damietta', 'sokhna'],
    role: 'import',
  },
  {
    id: 'eg-customs',
    nameEn: 'Egypt Customs Authority',
    nameAr: 'مصلحة الجمارك المصرية',
    url: 'https://www.customs.gov.eg',
    domain: 'customs.gov.eg',
    region: 'africa',
    countries: ['egypt', 'eg', 'مصر'],
    role: 'import',
  },
  {
    id: 'eg-gafi',
    nameEn: 'GAFI (Egypt Free Zones — Law 72/2017)',
    nameAr: 'الهيئة العامة للاستثمار والمناطق الحرة (قانون 72)',
    url: 'https://www.gafi.gov.eg',
    domain: 'gafi.gov.eg',
    region: 'africa',
    countries: ['egypt', 'eg', 'مصر'],
    role: 'import',
  },
  {
    id: 'ma-douane',
    nameEn: 'Morocco Customs (ADII)',
    nameAr: 'إدارة الجمارك والضرائب غير المباشرة — المغرب',
    url: 'https://www.douane.gov.ma',
    domain: 'douane.gov.ma',
    region: 'africa',
    countries: ['morocco', 'ma', 'casablanca', 'tangier', 'المغرب'],
    role: 'cross_border',
  },
  {
    id: 'za-sars',
    nameEn: 'South Africa Revenue Service (SARS Customs)',
    nameAr: 'مصلحة الضرائب والجمارك — جنوب أفريقيا (SARS)',
    url: 'https://www.sars.gov.za',
    domain: 'sars.gov.za',
    region: 'africa',
    countries: ['south africa', 'za', 'durban', 'cape town', 'جنوب أفريقيا'],
    role: 'cross_border',
  },
  {
    id: 'ke-kra',
    nameEn: 'Kenya Revenue Authority (KRA Customs)',
    nameAr: 'هيئة الإيرادات والجمارك الكينية (KRA)',
    url: 'https://www.kra.go.ke',
    domain: 'kra.go.ke',
    region: 'africa',
    countries: ['kenya', 'ke', 'mombasa', 'nairobi', 'كينيا'],
    role: 'cross_border',
  },
  {
    id: 'af-afcfta',
    nameEn: 'AfCFTA Secretariat (Pan-African Trade)',
    nameAr: 'أمانة منطقة التجارة الحرة القارية الأفريقية (AfCFTA)',
    url: 'https://au-afcfta.org',
    domain: 'au-afcfta.org',
    region: 'africa',
    countries: ['africa', 'af', 'egypt', 'morocco', 'south africa', 'kenya', 'nigeria', 'ghana', 'tunisia', 'algeria', 'أفريقيا', 'إفريقيا'],
    role: 'cross_border',
  },

  // === EUROPE (أوروبا) ===
  {
    id: 'eu-taxud',
    nameEn: 'European Commission — Taxation & Customs',
    nameAr: 'المفوضية الأوروبية — الضرائب والجمارك (ICS2/TARIC)',
    url: 'https://taxation-customs.ec.europa.eu/index_en',
    domain: 'taxation-customs.ec.europa.eu',
    region: 'europe',
    countries: ['eu', 'european union', 'germany', 'de', 'netherlands', 'france', 'italy', 'spain', 'belgium', 'poland', 'portugal', 'greece', 'sweden', 'austria', 'ireland', 'أوروبا', 'ألمانيا'],
    role: 'cross_border',
  },
  {
    id: 'de-zoll',
    nameEn: 'German Customs (Zoll)',
    nameAr: 'الجمارك الألمانية (Zoll)',
    url: 'https://www.zoll.de/EN/Home/home_node.html',
    domain: 'zoll.de',
    region: 'europe',
    countries: ['germany', 'de', 'hamburg', 'berlin', 'ألمانيا'],
    role: 'cross_border',
  },
  {
    id: 'uk-gov',
    nameEn: 'UK Import & Export Portal (GOV.UK / HMRC)',
    nameAr: 'بوابة الاستيراد والتصدير البريطانية (HMRC / GOV.UK)',
    url: 'https://www.gov.uk/topic/business-tax/import-export',
    domain: 'gov.uk',
    region: 'europe',
    countries: ['uk', 'united kingdom', 'britain', 'gb', 'london', 'بريطانيا'],
    role: 'cross_border',
  },
  {
    id: 'fr-douane',
    nameEn: 'French Customs (Douane Française)',
    nameAr: 'الجمارك الفرنسية (Douane)',
    url: 'https://www.douane.gouv.fr',
    domain: 'douane.gouv.fr',
    region: 'europe',
    countries: ['france', 'fr', 'marseille', 'paris', 'فرنسا'],
    role: 'cross_border',
  },
  {
    id: 'es-aeat',
    nameEn: 'Spain Tax & Customs Agency (AEAT)',
    nameAr: 'الوكالة الإسبانية للضرائب والجمارك (AEAT)',
    url: 'https://sede.agenciatributaria.gob.es',
    domain: 'sede.agenciatributaria.gob.es',
    region: 'europe',
    countries: ['spain', 'es', 'valencia', 'barcelona', 'إسبانيا'],
    role: 'cross_border',
  },
  {
    id: 'tr-trade',
    nameEn: 'Türkiye Ministry of Trade & Customs',
    nameAr: 'وزارة التجارة والجمارك التركية',
    url: 'https://www.trade.gov.tr',
    domain: 'trade.gov.tr',
    region: 'europe',
    countries: ['turkey', 'turkiye', 'tr', 'istanbul', 'mersin', 'تركيا'],
    role: 'cross_border',
  },

  // === AMERICAS (أمريكا) ===
  {
    id: 'us-trade',
    nameEn: 'U.S. International Trade Administration',
    nameAr: 'إدارة التجارة الدولية الأمريكية (ITA)',
    url: 'https://www.trade.gov',
    domain: 'trade.gov',
    region: 'americas',
    countries: ['usa', 'us', 'united states', 'america', 'houston', 'new york', 'los angeles', 'miami', 'أمريكا', 'الولايات المتحدة'],
    role: 'cross_border',
  },
  {
    id: 'br-receita',
    nameEn: 'Brazil Federal Revenue & Customs (Receita Federal)',
    nameAr: 'هيئة الإيرادات والجمارك البرازيلية (Receita Federal)',
    url: 'https://www.gov.br/receitafederal/pt-br',
    domain: 'gov.br',
    region: 'americas',
    countries: ['brazil', 'br', 'santos', 'rio', 'البرازيل'],
    role: 'cross_border',
  },
  {
    id: 'mx-snice',
    nameEn: 'Mexico Foreign Trade Service (SNICE)',
    nameAr: 'النظام الوطني للتجارة الخارجية — المكسيك (SNICE)',
    url: 'https://www.snice.gob.mx',
    domain: 'snice.gob.mx',
    region: 'americas',
    countries: ['mexico', 'mx', 'veracruz', 'المكسيك'],
    role: 'cross_border',
  },

  // === ASIA (آسيا) ===
  {
    id: 'sa-zatca',
    nameEn: 'Saudi ZATCA (Customs & Tax)',
    nameAr: 'هيئة الزكاة والضريبة والجمارك السعودية (ZATCA)',
    url: 'https://zatca.gov.sa/en/Pages/default.aspx',
    domain: 'zatca.gov.sa',
    region: 'asia',
    countries: ['saudi arabia', 'saudi', 'ksa', 'sa', 'jeddah', 'dammam', 'السعودية'],
    role: 'cross_border',
  },
  {
    id: 'sa-saber',
    nameEn: 'SABER Conformity Platform',
    nameAr: 'منصة سابر للمطابقة (SABER)',
    url: 'https://saber.sa',
    domain: 'saber.sa',
    region: 'asia',
    countries: ['saudi arabia', 'saudi', 'ksa', 'sa', 'السعودية'],
    role: 'cross_border',
  },
  {
    id: 'ae-dubaitrade',
    nameEn: 'Dubai Trade (Mirsal 2)',
    nameAr: 'دبي التجارية (مرسال 2)',
    url: 'https://www.dubaitrade.ae',
    domain: 'dubaitrade.ae',
    region: 'asia',
    countries: ['uae', 'united arab emirates', 'dubai', 'abu dhabi', 'jebel ali', 'ae', 'الإمارات', 'دبي'],
    role: 'cross_border',
  },
  {
    id: 'kr-customs',
    nameEn: 'Korea Customs Service (KCS)',
    nameAr: 'هيئة الجمارك الكورية (KCS)',
    url: 'https://www.customs.go.kr/english/main.do',
    domain: 'customs.go.kr',
    region: 'asia',
    countries: ['south korea', 'korea', 'kr', 'ulsan', 'busan', 'كوريا'],
    role: 'cross_border',
  },
  {
    id: 'cn-mofcom',
    nameEn: 'China Ministry of Commerce (MOFCOM)',
    nameAr: 'وزارة التجارة الصينية (MOFCOM)',
    url: 'https://www.mofcom.gov.cn',
    domain: 'mofcom.gov.cn',
    region: 'asia',
    countries: ['china', 'cn', 'shanghai', 'ningbo', 'shenzhen', 'qingdao', 'الصين'],
    role: 'cross_border',
  },
  {
    id: 'jp-customs',
    nameEn: 'Japan Customs (Ministry of Finance)',
    nameAr: 'الجمارك اليابانية',
    url: 'https://www.customs.go.jp/english/',
    domain: 'customs.go.jp',
    region: 'asia',
    countries: ['japan', 'jp', 'tokyo', 'yokohama', 'osaka', 'اليابان'],
    role: 'cross_border',
  },
  {
    id: 'sg-customs',
    nameEn: 'Singapore Customs',
    nameAr: 'جمارك سنغافورة',
    url: 'https://www.customs.gov.sg',
    domain: 'customs.gov.sg',
    region: 'asia',
    countries: ['singapore', 'sg', 'سنغافورة'],
    role: 'cross_border',
  },
  {
    id: 'in-rbi',
    nameEn: 'Reserve Bank of India (Trade & FEMA)',
    nameAr: 'بنك الاحتياطي الهندي (RBI / FEMA)',
    url: 'https://www.rbi.org.in',
    domain: 'rbi.org.in',
    region: 'asia',
    countries: ['india', 'in', 'mumbai', 'chennai', 'bengaluru', 'الهند'],
    role: 'cross_border',
  },
  {
    id: 'cn-gacc',
    nameEn: 'China Customs (GACC)',
    nameAr: 'الإدارة العامة للجمارك الصينية (GACC)',
    url: 'http://english.customs.gov.cn',
    domain: 'customs.gov.cn',
    region: 'asia',
    countries: ['china', 'cn', 'prc', 'shanghai', 'ningbo', 'shenzhen', 'qingdao', 'الصين'],
    role: 'cross_border',
  },
  {
    id: 'in-icegate',
    nameEn: 'India CBIC / ICEGATE',
    nameAr: 'الجمارك الهندية (CBIC / ICEGATE)',
    url: 'https://www.icegate.gov.in',
    domain: 'icegate.gov.in',
    region: 'asia',
    countries: ['india', 'in', 'mumbai', 'chennai', 'bengaluru', 'nhava sheva', 'الهند'],
    role: 'cross_border',
  },
  {
    id: 'ru-fts',
    nameEn: 'Russia Federal Customs Service (FTS)',
    nameAr: 'مصلحة الجمارك الفيدرالية الروسية (FTS)',
    url: 'https://customs.gov.ru',
    domain: 'customs.gov.ru',
    region: 'asia',
    countries: ['russia', 'russian federation', 'ru', 'eaeu', 'moscow', 'st petersburg', 'novorossiysk', 'روسيا'],
    role: 'cross_border',
  },
  {
    id: 'id-beacukai',
    nameEn: 'Indonesia Customs & Excise (Bea Cukai)',
    nameAr: 'الجمارك الإندونيسية (Bea Cukai)',
    url: 'https://www.beacukai.go.id',
    domain: 'beacukai.go.id',
    region: 'asia',
    countries: ['indonesia', 'id', 'jakarta', 'إندونيسيا'],
    role: 'cross_border',
  },

  // === INTERNATIONAL (دولي) ===
  {
    id: 'intl-wto',
    nameEn: 'World Trade Organization (WTO)',
    nameAr: 'منظمة التجارة العالمية (WTO)',
    url: 'https://www.wto.org/english/tratop_e/cusval_e/cusval_e.htm',
    domain: 'wto.org',
    region: 'international',
    countries: ['*'],
    role: 'cross_border',
  },
  {
    id: 'intl-wco',
    nameEn: 'World Customs Organization (WCO)',
    nameAr: 'منظمة الجمارك العالمية (WCO)',
    url: 'https://www.wcoomd.org/en/media/newsroom.aspx',
    domain: 'wcoomd.org',
    region: 'international',
    countries: ['*'],
    role: 'cross_border',
  },
];

export const OFFICIAL_RSS_ALLOWLIST: OfficialRssFeedTarget[] = [
  {
    id: 'wto-latest',
    label: 'WTO Latest Trade News',
    url: 'https://www.wto.org/library/rss/latest_news_e.xml',
    domain: 'wto.org',
    region: 'international',
    countries: ['*'],
    lang: 'en',
  },
  {
    id: 'eurlex-legislation',
    label: 'EUR-Lex Official EU Legislation',
    url: 'https://eur-lex.europa.eu/EN/display-feed.rss?rssId=161',
    domain: 'eur-lex.europa.eu',
    region: 'europe',
    countries: ['eu', 'european union', 'germany', 'de', 'netherlands', 'france', 'italy', 'spain', 'belgium', 'poland', 'أوروبا', 'ألمانيا'],
    lang: 'en',
  },
  {
    id: 'uk-gov-customs',
    label: 'GOV.UK Import/Export Updates',
    url: 'https://www.gov.uk/search/all.atom?keywords=customs+import+export',
    domain: 'gov.uk',
    region: 'europe',
    countries: ['uk', 'united kingdom', 'britain', 'gb', 'بريطانيا'],
    lang: 'en',
  },
  {
    id: 'fr-douane-rss',
    label: 'France Customs (Douane RSS)',
    url: 'https://www.douane.gouv.fr/rss.xml',
    domain: 'douane.gouv.fr',
    region: 'europe',
    countries: ['france', 'fr', 'فرنسا'],
    lang: 'en',
  },
  {
    id: 'us-trade-rss',
    label: 'U.S. Trade Administration (ITA RSS)',
    url: 'https://www.trade.gov/rss.xml',
    domain: 'trade.gov',
    region: 'americas',
    countries: ['usa', 'us', 'united states', 'america', 'canada', 'mexico', 'brazil', 'أمريكا', 'كندا', 'المكسيك', 'البرازيل'],
    lang: 'en',
  },
  {
    id: 'au-africa-rss',
    label: 'African Union / AfCFTA Trade News',
    url: 'https://www.au.int/en/rss.xml',
    domain: 'au.int',
    region: 'africa',
    countries: ['africa', 'egypt', 'morocco', 'south africa', 'kenya', 'nigeria', 'ghana', 'algeria', 'tunisia', 'مصر', 'أفريقيا', 'إفريقيا'],
    lang: 'en',
  },
  {
    id: 'rbi-press',
    label: 'Reserve Bank of India (RBI)',
    url: 'https://www.rbi.org.in/pressreleases_rss.xml',
    domain: 'rbi.org.in',
    region: 'asia',
    countries: ['india', 'in', 'الهند'],
    lang: 'en',
  },
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'over', 'after', 'about',
  'will', 'have', 'has', 'are', 'was', 'were', 'been', 'new', 'news', 'says', 'more',
  'under', 'amid', 'after', 'before', 'how', 'why', 'what', 'when', 'who', 'its', 'their',
  'على', 'من', 'في', 'إلى', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'تم', 'بعد', 'قبل', 'حول', 'بين',
]);

const CUSTOMS_RELEVANCE_TERMS = [
  'customs', 'tariff', 'tariffs', 'duty', 'duties', 'import', 'imports', 'export', 'exports',
  'trade', 'nafeza', 'acid', 'aci', 'free zone', 'bill of lading', 'hs code', 'wto', 'wco',
  'zatca', 'saber', 'fasah', 'mirsal', 'ics2', 'cbam', 'eur.1', 'certificate of origin',
  'phytosanitary', 'circular', 'decree', 'regulation', 'customs law', 'vat', 'reverse charge',
  'rbi', 'fema', 'dgft', 'cbic', 'anti-dumping', 'sanctions', 'clearance', 'port', 'maritime',
  'جمارك', 'جمركية', 'جمركي', 'تعريفة', 'استيراد', 'تصدير', 'نافذة', 'مناطق حرة', 'منطقة حرة',
  'منشور', 'قرار', 'قانون', 'تعميم', 'منشأ', 'بوليصة', 'تخليص', 'رسوم', 'ضريبة', 'تجارة', 'شحن', 'ميناء',
];

export function isOfficialAuthorityDomain(domain: string): boolean {
  const d = domain.toLowerCase().replace(/^www\./, '');
  if (!d) return false;
  return (
    /(?:^|\.)gov(?:\.[a-z]{2,3})?$/.test(d) ||
    /(?:^|\.)go\.[a-z]{2,3}$/.test(d) ||
    /(?:^|\.)gouv\.[a-z]{2,3}$/.test(d) ||
    /(?:^|\.)gob\.[a-z]{2,3}$/.test(d) ||
    /(?:^|\.)gc\.ca$/.test(d) ||
    /(?:^|\.)europa\.eu$/.test(d) ||
    /(?:^|\.)int$/.test(d) ||
    d === 'wto.org' ||
    d === 'wcoomd.org' ||
    d === 'au-afcfta.org' ||
    d === 'au.int' ||
    d === 'saber.sa' ||
    d === 'dubaitrade.ae' ||
    d === 'rbi.org.in' ||
    d === 'zoll.de' ||
    d === 'beacukai.go.id' ||
    d === 'mofcom.gov.cn' ||
    /(?:nafeza|customs|gafi|zatca|fasah|goeic|cbic|dgft|tax\.gov|mof\.gov|douane|sars\.gov|kra\.go|snice\.gob|agenciatributaria|trade\.gov)/.test(d)
  );
}

export function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractXmlTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normalizeDate(raw: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return new Date().toISOString().slice(0, 10);
  return new Date(parsed).toISOString().slice(0, 10);
}

export function parseRssOrAtomXml(
  xml: string,
  meta: { feedId: string; defaultDomain: string; isOfficialFeed: boolean }
): ParsedFeedItem[] {
  if (!xml || typeof xml !== 'string') return [];
  const items: ParsedFeedItem[] = [];

  // RSS <item>
  const rssBlocks = xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  for (const block of rssBlocks.slice(0, 30)) {
    const rawTitle = extractXmlTag(block, 'title');
    let link = extractXmlTag(block, 'link');
    if (!link) {
      const guid = extractXmlTag(block, 'guid');
      if (/^https?:\/\//i.test(guid)) link = guid;
    }
    if (!rawTitle || !/^https?:\/\//i.test(link)) continue;

    // Extract Google News <source url="...">Publisher</source> when present
    const srcMatch = block.match(/<source(?:\s+url="([^"]+)")?[^>]*>([\s\S]*?)<\/source>/i);
    const sourceUrl = srcMatch?.[1] || '';
    const sourceNameRaw = srcMatch?.[2] ? decodeXmlEntities(srcMatch[2]) : '';
    const sourceDomain = sourceUrl
      ? extractHostname(sourceUrl)
      : extractHostname(link) || meta.defaultDomain;

    // Strip trailing " - Publisher Name" from Google News titles
    const cleanTitle =
      sourceNameRaw && rawTitle.endsWith(` - ${sourceNameRaw}`)
        ? rawTitle.slice(0, rawTitle.length - sourceNameRaw.length - 3).trim()
        : rawTitle;

    const description = extractXmlTag(block, 'description').slice(0, 420);
    const pubDate = normalizeDate(
      extractXmlTag(block, 'pubDate') || extractXmlTag(block, 'dc:date')
    );

    items.push({
      title: cleanTitle.slice(0, 220),
      link: link.trim(),
      pubDate,
      description,
      sourceName: sourceNameRaw || sourceDomain || meta.defaultDomain,
      sourceDomain: sourceDomain || meta.defaultDomain,
      feedId: meta.feedId,
      isOfficialFeed: meta.isOfficialFeed || isOfficialAuthorityDomain(sourceDomain),
    });
  }

  // Atom <entry> fallback
  if (items.length === 0) {
    const atomBlocks = xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) ?? [];
    for (const block of atomBlocks.slice(0, 30)) {
      const title = extractXmlTag(block, 'title');
      const linkAttr = block.match(/<link[^>]+href="([^"]+)"/i)?.[1] || '';
      const link = decodeXmlEntities(linkAttr);
      if (!title || !/^https?:\/\//i.test(link)) continue;
      const sourceDomain = extractHostname(link) || meta.defaultDomain;
      const description = (
        extractXmlTag(block, 'summary') || extractXmlTag(block, 'content')
      ).slice(0, 420);
      const pubDate = normalizeDate(
        extractXmlTag(block, 'updated') || extractXmlTag(block, 'published')
      );
      items.push({
        title: title.slice(0, 220),
        link: link.trim(),
        pubDate,
        description,
        sourceName: sourceDomain,
        sourceDomain,
        feedId: meta.feedId,
        isOfficialFeed: meta.isOfficialFeed || isOfficialAuthorityDomain(sourceDomain),
      });
    }
  }

  return items;
}

export function inferRegionFromCountry(country: string): Exclude<PortalRegion, 'international'> | null {
  const low = (country || '').toLowerCase().trim();
  if (!low) return null;
  for (const [region, tokens] of Object.entries(REGION_KEYWORDS) as Array<[
    Exclude<PortalRegion, 'international'>,
    string[],
  ]>) {
    if (tokens.some((tok) => (tok.length <= 2 ? new RegExp(`\\b${tok}\\b`, 'i').test(low) : low.includes(tok)))) {
      return region;
    }
  }
  return null;
}

function matchesCountryTokens(hay: string, tokens: string[]): boolean {
  return tokens.some((tok) => {
    if (tok === '*') return false;
    return tok.length <= 2
      ? new RegExp(`(?:^|[^a-z])${tok}(?:$|[^a-z])`, 'i').test(hay)
      : hay.includes(tok);
  });
}

export function selectPortalsForCorridor(
  originCountry: string,
  destinationCountry: string
): OfficialPortalTarget[] {
  const originLow = (originCountry || '').toLowerCase().trim();
  const destLow = (destinationCountry || '').toLowerCase().trim();
  const originRegion = inferRegionFromCountry(originLow);
  const destRegion = inferRegionFromCountry(destLow);

  const selected = new Map<string, OfficialPortalTarget>();
  const addPortal = (p: OfficialPortalTarget, role: 'export' | 'import' | 'cross_border', maxForList?: number) => {
    if (selected.has(p.id)) return;
    if (maxForList !== undefined) {
      const count = Array.from(selected.values()).filter((x) => x.role === role).length;
      if (count >= maxForList) return;
    }
    selected.set(p.id, { ...p, role });
  };

  // 1. Exact country match — Export side (originCountry)
  if (originLow) {
    for (const p of OFFICIAL_PORTAL_ALLOWLIST) {
      if (p.region !== 'international' && matchesCountryTokens(originLow, p.countries)) {
        addPortal(p, 'export', 4);
      }
    }
    // Regional fallback for export side if no country-specific portal matched yet
    const exportCount = Array.from(selected.values()).filter((x) => x.role === 'export').length;
    if (exportCount === 0 && originRegion) {
      for (const p of OFFICIAL_PORTAL_ALLOWLIST) {
        if (p.region === originRegion) {
          addPortal(p, 'export', 2);
        }
      }
    }
  }

  // 2. Exact country match — Import side (destinationCountry)
  if (destLow) {
    for (const p of OFFICIAL_PORTAL_ALLOWLIST) {
      if (p.region !== 'international' && matchesCountryTokens(destLow, p.countries)) {
        addPortal(p, 'import', 4);
      }
    }
    // Regional fallback for import side if no country-specific portal matched yet
    const importCount = Array.from(selected.values()).filter((x) => x.role === 'import').length;
    if (importCount === 0 && destRegion) {
      for (const p of OFFICIAL_PORTAL_ALLOWLIST) {
        if (p.region === destRegion) {
          addPortal(p, 'import', 2);
        }
      }
    }
  }

  // 3. International trade baselines (WTO / WCO)
  for (const p of OFFICIAL_PORTAL_ALLOWLIST) {
    if (p.region === 'international') {
      addPortal(p, 'cross_border');
    }
  }

  return Array.from(selected.values()).slice(0, 12);
}

export function getAllPortalsByRegion(): Record<PortalRegion, OfficialPortalTarget[]> {
  return {
    europe: OFFICIAL_PORTAL_ALLOWLIST.filter((p) => p.region === 'europe'),
    americas: OFFICIAL_PORTAL_ALLOWLIST.filter((p) => p.region === 'americas'),
    africa: OFFICIAL_PORTAL_ALLOWLIST.filter((p) => p.region === 'africa'),
    asia: OFFICIAL_PORTAL_ALLOWLIST.filter((p) => p.region === 'asia'),
    international: OFFICIAL_PORTAL_ALLOWLIST.filter((p) => p.region === 'international'),
  };
}

export function selectRssFeedsForCorridor(
  originCountry: string,
  destinationCountry: string
): OfficialRssFeedTarget[] {
  const hay = `${originCountry} ${destinationCountry}`.toLowerCase();
  const originRegion = inferRegionFromCountry(originCountry);
  const destRegion = inferRegionFromCountry(destinationCountry);

  return OFFICIAL_RSS_ALLOWLIST.filter(
    (f) =>
      f.countries.includes('*') ||
      matchesCountryTokens(hay, f.countries) ||
      (originRegion && f.region === originRegion && (f.id === 'eurlex-legislation' || f.id === 'us-trade-rss' || f.id === 'au-africa-rss')) ||
      (destRegion && f.region === destRegion && (f.id === 'eurlex-legislation' || f.id === 'us-trade-rss' || f.id === 'au-africa-rss'))
  );
}

export function buildCorridorSearchQueries(input: {
  originCountry: string;
  destinationCountry: string;
  hsCode: string;
  purposeCode: string;
  tradeRegime: string;
  isServiceInvoice: boolean;
}): Array<{ id: string; url: string; lang: 'en' | 'ar' }> {
  const dest = input.destinationCountry.trim() || 'Egypt';
  const orig = input.originCountry.trim();
  const hs4 = input.hsCode.replace(/[^0-9]/g, '').slice(0, 4);
  const regimeHint =
    input.tradeRegime === 'FREE_ZONE_IMPORT'
      ? ' "free zone" OR "Law 72" OR "ACI" OR "NAFEZA"'
      : input.isServiceInvoice
      ? ` "service export" OR "VAT" OR "${input.purposeCode || 'reverse charge'}"`
      : ' customs OR tariff OR import OR export OR decree OR circular';

  const enQuery = `${dest}${orig ? ` OR ${orig}` : ''} (${regimeHint.trim()})${hs4 ? ` OR "HS ${hs4}"` : ''} when:180d`;
  const queries: Array<{ id: string; url: string; lang: 'en' | 'ar' }> = [
    {
      id: 'gnews-en-corridor',
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(enQuery)}&hl=en-US&gl=US&ceid=US:en`,
      lang: 'en',
    },
  ];

  // Add Arabic regulatory search for Arab trade corridors or Egypt/KSA/UAE
  const arabCorridor = /egypt|eg|مصر|saudi|ksa|السعودية|uae|dubai|الإمارات|port said|alexandria|suez/i.test(
    `${orig} ${dest}`
  );
  if (arabCorridor) {
    const arQuery =
      input.tradeRegime === 'FREE_ZONE_IMPORT'
        ? 'جمارك OR "المناطق الحرة" OR "نافذة" OR "قانون 72" OR "قرار" OR "منشور"'
        : `جمارك OR تعريفة OR استيراد OR تصدير OR "قرار جمركي" OR نافذة`;
    queries.push({
      id: 'gnews-ar-corridor',
      url: `https://news.google.com/rss/search?q=${encodeURIComponent(arQuery)}&hl=ar&gl=EG&ceid=EG:ar`,
      lang: 'ar',
    });
  }

  return queries;
}

function tokenize(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  return new Set(cleaned);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) {
    if (b.has(t)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function extractDecisionReference(text: string): string | null {
  const patterns = [
    /\b(?:Law|Decree|Circular|Directive|Regulation|Order|Resolution|Notice)\s+(?:No\.?\s*)?(?=[\w/-]*\d)[A-Z0-9/-]{1,18}\b/i,
    /(?:قانون|قرار|منشور|تعميم|لائحة)\s*(?:رقم\s*)?[0-9/\\-]{1,14}/,
    /\bACI\b|\bACID\b|\bNAFEZA\b|\bICS2\b|\bCBAM\b|\bSABER\b|\bFASAH\b|\bZATCA\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return m[0].trim().slice(0, 50);
  }
  return null;
}

function inferRequiredDocs(text: string): string[] {
  const low = text.toLowerCase();
  const docs = new Set<string>();
  if (/invoice|فاتورة|vat|ضريبة/.test(low)) docs.add('commercial_invoice');
  if (/packing|تعبئة|وزن|weight/.test(low)) docs.add('packing_list');
  if (/bill of lading|b\/l|awb|بوليصة|شحن/.test(low)) docs.add('bill_of_lading');
  if (/origin|منشأ|pafta|fta/.test(low)) docs.add('certificate_of_origin');
  if (/saber|conformity|مطابقة|سابر/.test(low)) docs.add('saber_conformity');
  if (/eur\.?1|rex/.test(low)) docs.add('eur1_rex_declaration');
  if (/phyto|health|صحة|حجر|زراعي/.test(low)) docs.add('phytosanitary_cert');
  if (/aci|acid|nafeza|نافذة|customs|جمارك|declaration|إقرار|إفراج|free zone|مناطق حرة|decree|قرار|منشور/.test(low)) {
    docs.add('customs_declaration');
  }
  if (docs.size === 0) docs.add('customs_declaration');
  return Array.from(docs);
}

function isRelevantToCustoms(text: string, corridorTokens: string[]): { relevant: boolean; score: number } {
  const low = text.toLowerCase();
  let customsHits = 0;
  for (const term of CUSTOMS_RELEVANCE_TERMS) {
    if (low.includes(term)) customsHits += 1;
  }
  if (customsHits === 0) return { relevant: false, score: 0 };

  let corridorHits = 0;
  for (const ct of corridorTokens) {
    if (ct && low.includes(ct)) corridorHits += 1;
  }
  const hasDecisionRef = Boolean(extractDecisionReference(text));
  const score = customsHits * 2 + corridorHits * 3 + (hasDecisionRef ? 2 : 0);
  return { relevant: score >= 3, score };
}

function stableShortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).toUpperCase().slice(0, 6);
}

export function crossAuditKeylessItems(
  items: ParsedFeedItem[],
  context: {
    originCountry: string;
    destinationCountry: string;
    hsCode: string;
    tradeRegime: string;
    isServiceInvoice: boolean;
    auditedAt: string;
  }
): {
  verifiedRules: KeylessAuditCandidateRule[];
  filteredOutCount: number;
  totalSearched: number;
} {
  const corridorTokens = [
    context.originCountry,
    context.destinationCountry,
    context.originCountry === 'South Korea' ? 'korea' : '',
    context.destinationCountry === 'Egypt' ? 'مصر' : '',
    context.destinationCountry === 'Saudi Arabia' ? 'السعودية' : '',
    context.destinationCountry === 'UAE' ? 'الإمارات' : '',
    context.destinationCountry === 'Germany' ? 'eu' : '',
  ]
    .map((s) => s.toLowerCase().trim())
    .filter((s) => s.length >= 2);

  // Deduplicate exact URLs first
  const byUrl = new Map<string, ParsedFeedItem>();
  for (const it of items) {
    if (!it || !/^https?:\/\//i.test(it.link)) continue;
    const key = it.link.trim().toLowerCase().replace(/\/+$/, '');
    if (!byUrl.has(key)) byUrl.set(key, it);
  }
  const deduped = Array.from(byUrl.values());

  type ScoredItem = {
    item: ParsedFeedItem;
    tokens: Set<string>;
    decisionRef: string | null;
    score: number;
  };

  const candidates: ScoredItem[] = [];
  let filteredOutCount = 0;

  for (const item of deduped) {
    const fullText = `${item.title} ${item.description}`;
    const rel = isRelevantToCustoms(fullText, corridorTokens);
    if (!rel.relevant) {
      filteredOutCount += 1;
      continue;
    }
    candidates.push({
      item,
      tokens: tokenize(item.title),
      decisionRef: extractDecisionReference(fullText),
      score: rel.score + (item.isOfficialFeed ? 4 : 0),
    });
  }

  // Cluster similar news/circular items across independent sources
  const clusters: ScoredItem[][] = [];
  for (const cand of candidates.sort((a, b) => b.score - a.score)) {
    let placed = false;
    for (const cluster of clusters) {
      const lead = cluster[0];
      const sameRef =
        cand.decisionRef &&
        lead.decisionRef &&
        cand.decisionRef.toLowerCase() === lead.decisionRef.toLowerCase();
      const sim = jaccardSimilarity(cand.tokens, lead.tokens);
      if (sameRef || sim >= 0.34) {
        cluster.push(cand);
        placed = true;
        break;
      }
    }
    if (!placed) {
      clusters.push([cand]);
    }
  }

  const verifiedRules: KeylessAuditCandidateRule[] = [];
  for (const cluster of clusters) {
    const lead = cluster[0].item;
    const citationsMap = new Map<
      string,
      { url: string; title: string; domain: string; isOfficialDomain: boolean }
    >();
    const domains = new Set<string>();
    const officialDomains = new Set<string>();

    for (const member of cluster) {
      const dom = member.item.sourceDomain.toLowerCase();
      const isOff = member.item.isOfficialFeed || isOfficialAuthorityDomain(dom);
      if (dom) {
        domains.add(dom);
        if (isOff) officialDomains.add(dom);
      }
      if (!citationsMap.has(member.item.link)) {
        citationsMap.set(member.item.link, {
          url: member.item.link,
          title: member.item.sourceName || dom,
          domain: dom,
          isOfficialDomain: isOff,
        });
      }
    }

    // Strict keyless verification gate:
    // Accept ONLY if corroborated by >=2 independent domains OR coming directly from an official authority feed/domain
    const isMultiSource = domains.size >= 2;
    const isOfficial = officialDomains.size >= 1 || lead.isOfficialFeed;
    if (!isMultiSource && !isOfficial) {
      filteredOutCount += cluster.length;
      continue;
    }

    const combinedText = `${lead.title} ${lead.description}`;
    const decisionRef = cluster[0].decisionRef || `LIVE-${lead.pubDate.replace(/-/g, '')}`;
    const hsPrefix = context.hsCode.replace(/[^0-9]/g, '').slice(0, 4);
    const hasArabic = /[\u0600-\u06FF]/.test(lead.title);
    const roleHint: 'export' | 'import' | 'cross_border' =
      context.originCountry &&
      combinedText.toLowerCase().includes(context.originCountry.toLowerCase()) &&
      !combinedText.toLowerCase().includes(context.destinationCountry.toLowerCase())
        ? 'export'
        : combinedText.toLowerCase().includes('wto') ||
          combinedText.toLowerCase().includes('wco') ||
          combinedText.toLowerCase().includes('global')
        ? 'cross_border'
        : 'import';

    const severity: 'critical' | 'warning' | 'info' =
      /ban|suspend|mandatory|emergency|penalty|حظر|إلزامي|غرامة|وقف|طارئ/i.test(combinedText)
        ? 'critical'
        : /decree|circular|tariff|duty|law|قرار|قانون|منشور|تعريفة|تعديل/i.test(combinedText)
        ? 'warning'
        : 'info';

    const preferredOfficial =
      Array.from(citationsMap.values()).find((c) => c.isOfficialDomain) ||
      Array.from(citationsMap.values())[0];

    const summarySnippet = lead.description || lead.title;
    const inferredDocs = inferRequiredDocs(combinedText);
    const localizedAr = !hasArabic
      ? localizeExternalNoticeToArabic({
          title: lead.title,
          description: lead.description,
          sourceName: lead.sourceName || preferredOfficial.domain,
          requiredDocs: inferredDocs,
          role: roleHint,
          pubDate: lead.pubDate,
          decisionRef,
          sourceCount: domains.size,
          isOfficial,
          originCountry: context.originCountry,
          destinationCountry: context.destinationCountry,
        })
      : null;

    verifiedRules.push({
      ruleId: `LIVE-${stableShortHash(`${lead.title}|${lead.pubDate}`)}`,
      jurisdiction:
        officialDomains.size > 0
          ? `${lead.sourceName} (Verified Official Feed)`
          : `${context.destinationCountry || 'International'} Trade Corridor`,
      jurisdictionRole: roleHint,
      decisionRef,
      titleEn: hasArabic ? `[Verified Circular] ${lead.title}` : lead.title,
      titleAr: hasArabic ? lead.title : localizedAr!.titleAr,
      hsPrefixes: hsPrefix ? [hsPrefix, '*'] : ['*'],
      originCountries: context.originCountry ? [context.originCountry, '*'] : ['*'],
      destinationCountries: context.destinationCountry ? [context.destinationCountry, '*'] : ['*'],
      cargoScope: context.isServiceInvoice ? 'service' : 'physical',
      effectiveDate: lead.pubDate,
      lastUpdated: lead.pubDate,
      isRecentUpdate: true,
      updateSummaryEn: hasArabic
        ? `Cross-checked live notice (${domains.size} source(s)): ${summarySnippet}`
        : summarySnippet,
      updateSummaryAr: hasArabic ? summarySnippet : localizedAr!.summaryAr,
      requiredDocs: inferredDocs,
      actionGuidanceEn:
        'Open the verified source link(s) below to confirm applicability to your exact HS code/regime before activating this rule.',
      actionGuidanceAr:
        'افتح روابط المصادر الموثقة بالأسفل للتأكد من انطباق القرار على رمز HS ونظام الشحنة قبل الاعتماد والتفعيل.',
      severity,
      officialUrl: preferredOfficial.url,
      verificationStatus: isMultiSource ? 'verified_multi_source' : 'verified_official',
      verifiedCitations: Array.from(citationsMap.values()).slice(0, 5),
      sourceCount: domains.size,
      officialDomainCount: officialDomains.size,
      verificationNoteEn: isMultiSource
        ? `Cross-matched across ${domains.size} independent live sources without API key limits.`
        : `Retrieved directly from official authority feed (${preferredOfficial.domain}) with live HTTP verification.`,
      verificationNoteAr: isMultiSource
        ? `متطابق عبر ${domains.size} مصادر حية مستقلة دون أي قيود أو مفتاح API.`
        : `مستجلب مباشرةً من مصدر رسمي معتمد (${preferredOfficial.domain}) مع فحص مباشر عبر HTTP.`,
      auditedAt: context.auditedAt,
      syncSource: 'keyless_official_feeds',
    });

    if (verifiedRules.length >= 6) break;
  }

  return {
    verifiedRules,
    filteredOutCount,
    totalSearched: deduped.length,
  };
}
