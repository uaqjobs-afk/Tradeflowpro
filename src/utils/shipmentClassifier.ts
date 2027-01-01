import {
  DocumentCategory,
  ShipmentFields,
  ShipmentLegalProfile,
  TradeDirection,
  CargoClass,
  TransportMode,
  TradeRegime,
} from '../types/tradeflow';

interface PortEntry {
  countryCode: string;
  countryEn: string;
  countryAr: string;
  mode: TransportMode;
  tokens: RegExp;
}

const PORT_PATTERNS: PortEntry[] = [
  // Egypt
  {
    countryCode: 'EG',
    countryEn: 'Egypt',
    countryAr: 'مصر',
    mode: 'AIR',
    tokens: /\b(egcai|eghbe|egssh|eghrg|egaly\s*air|cairo\s*(?:int|airport)|مطار\s*القاهرة|برج\s*العرب\s*الجوي)\b/i,
  },
  {
    countryCode: 'EG',
    countryEn: 'Egypt',
    countryAr: 'مصر',
    mode: 'SEA',
    tokens: /\b(egaly|egpsd|egpse|egsok|egdam|egsuz|egdek|alexandria|port\s*said|ain\s*sokhna|sokhna|damietta|dekheila|adabiya|suez\s*port|الإسكندرية|الاسكندرية|بورسعيد|السخنة|دمياط|الدخيلة|الأدبية|ميناء\s*السويس)\b/i,
  },
  // UAE
  {
    countryCode: 'AE',
    countryEn: 'United Arab Emirates',
    countryAr: 'الإمارات العربية المتحدة',
    mode: 'AIR',
    tokens: /\b(aedxb|aeauh|aeshj|aedwc|dubai\s*airport|dxb|auh|مطار\s*دبي|مطار\s*أبوظبي|مطار\s*الشارقة)\b/i,
  },
  {
    countryCode: 'AE',
    countryEn: 'United Arab Emirates',
    countryAr: 'الإمارات العربية المتحدة',
    mode: 'SEA',
    tokens: /\b(aejea|aeauh|aeshj|aeklf|aefjr|jebel\s*ali|khalifa\s*port|mina\s*rashid|khor\s*fakkan|fujairah|sharjah\s*port|hamriyah|جبل\s*علي|ميناء\s*خليفة|ميناء\s*راشد|الفجيرة|خورفكان|الحمرية)\b/i,
  },
  // Saudi Arabia
  {
    countryCode: 'SA',
    countryEn: 'Saudi Arabia',
    countryAr: 'المملكة العربية السعودية',
    mode: 'AIR',
    tokens: /\b(saruh|sajed\s*air|sadmm|king\s*khalid\s*airport|king\s*abdulaziz\s*airport|مطار\s*الرياض|مطار\s*جدة|مطار\s*الدمام)\b/i,
  },
  {
    countryCode: 'SA',
    countryEn: 'Saudi Arabia',
    countryAr: 'المملكة العربية السعودية',
    mode: 'SEA',
    tokens: /\b(sajed|sadam|sakac|sayan|sajub|jeddah|dammam|king\s*abdullah\s*port|king\s*abdulaziz\s*port|yanbu|jubail|جدة|الدمام|ميناء\s*الملك\s*عبد\s*الله|ينبع|الجبيل)\b/i,
  },
  // Germany / EU
  {
    countryCode: 'DE',
    countryEn: 'Germany',
    countryAr: 'ألمانيا',
    mode: 'AIR',
    tokens: /\b(defra|demuc|deber|frankfurt\s*airport|munich\s*airport|مطار\s*فرانكفورت)\b/i,
  },
  {
    countryCode: 'DE',
    countryEn: 'Germany',
    countryAr: 'ألمانيا',
    mode: 'SEA',
    tokens: /\b(deham|debrv|debre|hamburg|bremerhaven|bremen|هامبورغ|هامبورج|بريمرهافن)\b/i,
  },
  {
    countryCode: 'NL',
    countryEn: 'Netherlands',
    countryAr: 'هولندا',
    mode: 'SEA',
    tokens: /\b(nlrtm|nlams|rotterdam|روتردام)\b/i,
  },
  {
    countryCode: 'FR',
    countryEn: 'France',
    countryAr: 'فرنسا',
    mode: 'SEA',
    tokens: /\b(frleh|frmrs|le\s*havre|marseille|لو\s*هافر|مارسيليا)\b/i,
  },
  {
    countryCode: 'IT',
    countryEn: 'Italy',
    countryAr: 'إيطاليا',
    mode: 'SEA',
    tokens: /\b(itgoa|ittrs|itnap|genoa|trieste|naples|جنوة|ترييستي)\b/i,
  },
  {
    countryCode: 'ES',
    countryEn: 'Spain',
    countryAr: 'إسبانيا',
    mode: 'SEA',
    tokens: /\b(esalg|esvlc|esbcn|algeciras|valencia|barcelona|فالنسيا|برشلونة|الجزيرة\s*الخضراء)\b/i,
  },
  {
    countryCode: 'BE',
    countryEn: 'Belgium',
    countryAr: 'بلجيكا',
    mode: 'SEA',
    tokens: /\b(beanr|antwerp|أنتويرب)\b/i,
  },
  // China
  {
    countryCode: 'CN',
    countryEn: 'China',
    countryAr: 'الصين',
    mode: 'AIR',
    tokens: /\b(cnpvg|cnpek|cncan|cnszx\s*air|pudong|مطار\s*شنغهاي|مطار\s*بكين)\b/i,
  },
  {
    countryCode: 'CN',
    countryEn: 'China',
    countryAr: 'الصين',
    mode: 'SEA',
    tokens: /\b(cnsha|cnngb|cnszx|cntao|cnxing|cntsn|cnxmn|shanghai|ningbo|shenzhen|qingdao|yantian|tianjin|xiamen|guangzhou|شنغهاي|نينغبو|شنتشن|تشينغداو|تيانجين|شيامن|قوانغتشو)\b/i,
  },
  // India
  {
    countryCode: 'IN',
    countryEn: 'India',
    countryAr: 'الهند',
    mode: 'AIR',
    tokens: /\b(inblr|indel|inbom|bengaluru|bangalore|delhi\s*airport|بنغالور|دلهي)\b/i,
  },
  {
    countryCode: 'IN',
    countryEn: 'India',
    countryAr: 'الهند',
    mode: 'SEA',
    tokens: /\b(innsa|inmaa|inmun|inccu|nhava\s*sheva|jnpt|mundra|chennai|mumbai\s*port|نافا\s*شيفا|موندرا|تشيناي|مومباي)\b/i,
  },
  // South Korea
  {
    countryCode: 'KR',
    countryEn: 'South Korea',
    countryAr: 'كوريا الجنوبية',
    mode: 'SEA',
    tokens: /\b(krpus|kricn|kruls|krgwa|busan|incheon|ulsan|بوسان|إنشيون|أولسان)\b/i,
  },
  // Russia
  {
    countryCode: 'RU',
    countryEn: 'Russia',
    countryAr: 'روسيا',
    mode: 'SEA',
    tokens: /\b(ruled|runvs|ruvvo|st\.?\s*petersburg|novorossiysk|vladivostok|نوفوروسيسك|فلاديفوستوك|سانت\s*بطرسبرغ)\b/i,
  },
  // UK
  {
    countryCode: 'GB',
    countryEn: 'United Kingdom',
    countryAr: 'المملكة المتحدة',
    mode: 'SEA',
    tokens: /\b(gbfxt|gbsou|gblgp|felixstowe|southampton|london\s*gateway|فيليكستو|ساوثهامبتون)\b/i,
  },
  // USA
  {
    countryCode: 'US',
    countryEn: 'United States',
    countryAr: 'الولايات المتحدة',
    mode: 'SEA',
    tokens: /\b(usnyc|uslax|uslgb|ussav|ushou|new\s*york|los\s*angeles|long\s*beach|savannah|houston)\b/i,
  },
];

const EU_COUNTRY_CODES = new Set([
  'DE', 'NL', 'FR', 'IT', 'ES', 'BE', 'PL', 'GR', 'PT', 'RO', 'BG', 'HR', 'SI', 'SE', 'DK', 'FI', 'IE', 'AT', 'CZ', 'HU', 'SK', 'EE', 'LV', 'LT', 'CY', 'MT', 'LU', 'EU',
]);

const COUNTRY_MATCHERS: Array<{ code: string; nameEn: string; nameAr: string; re: RegExp }> = [
  { code: 'EG', nameEn: 'Egypt', nameAr: 'مصر', re: /\b(egypt|eg|egy)\b|مصر|المصري/i },
  { code: 'AE', nameEn: 'United Arab Emirates', nameAr: 'الإمارات العربية المتحدة', re: /\b(uae|ae|dubai|abu\s*dhabi|sharjah|united\s*arab\s*emirates)\b|الإمارات|الامارات|دبي|أبوظبي|الشارقة/i },
  { code: 'SA', nameEn: 'Saudi Arabia', nameAr: 'المملكة العربية السعودية', re: /\b(ksa|sa|saudi|saudi\s*arabia|riyadh|jeddah|dammam)\b|السعودية|المملكة\s*العربية\s*السعودية|الرياض|جدة|الدمام/i },
  { code: 'DE', nameEn: 'Germany', nameAr: 'ألمانيا', re: /\b(germany|de|deutschland|hamburg|berlin|frankfurt)\b|ألمانيا|المانيا|هامبورغ|هامبورج|برلين/i },
  { code: 'NL', nameEn: 'Netherlands', nameAr: 'هولندا', re: /\b(netherlands|nl|holland|rotterdam)\b|هولندا|روتردام/i },
  { code: 'FR', nameEn: 'France', nameAr: 'فرنسا', re: /\b(france|fr)\b|فرنسا/i },
  { code: 'IT', nameEn: 'Italy', nameAr: 'إيطاليا', re: /\b(italy|it)\b|إيطاليا|ايطاليا/i },
  { code: 'ES', nameEn: 'Spain', nameAr: 'إسبانيا', re: /\b(spain|es)\b|إسبانيا|اسبانيا/i },
  { code: 'BE', nameEn: 'Belgium', nameAr: 'بلجيكا', re: /\b(belgium|be)\b|بلجيكا/i },
  { code: 'EU', nameEn: 'European Union', nameAr: 'الاتحاد الأوروبي', re: /\b(eu|european\s*union|europe)\b|الاتحاد\s*الأوروبي|أوروبا/i },
  { code: 'CN', nameEn: 'China', nameAr: 'الصين', re: /\b(china|cn|prc)\b|الصين/i },
  { code: 'IN', nameEn: 'India', nameAr: 'الهند', re: /\b(india|in)\b|(?<![\u0600-\u06FF])الهند(?![\u0600-\u06FF])/i },
  { code: 'KR', nameEn: 'South Korea', nameAr: 'كوريا الجنوبية', re: /\b(south\s*korea|korea|kr|republic\s*of\s*korea)\b|كوريا\s*الجنوبية|كوريا/i },
  { code: 'RU', nameEn: 'Russia', nameAr: 'روسيا', re: /\b(russia|russian\s*federation|ru|eaeu)\b|روسيا|الاتحاد\s*الأوراسي/i },
  { code: 'GB', nameEn: 'United Kingdom', nameAr: 'المملكة المتحدة', re: /\b(uk|gb|united\s*kingdom|britain|england)\b|بريطانيا|المملكة\s*المتحدة/i },
  { code: 'US', nameEn: 'United States', nameAr: 'الولايات المتحدة', re: /\b(usa|us|united\s*states)\b|الولايات\s*المتحدة|أمريكا|امريكا/i },
  { code: 'TR', nameEn: 'Turkey', nameAr: 'تركيا', re: /\b(turkey|turkiye|tr)\b|تركيا/i },
  { code: 'JO', nameEn: 'Jordan', nameAr: 'الأردن', re: /\b(jordan|jo)\b|الأردن|الاردن/i },
  { code: 'MA', nameEn: 'Morocco', nameAr: 'المغرب', re: /\b(morocco|ma)\b|المغرب/i },
  { code: 'QA', nameEn: 'Qatar', nameAr: 'قطر', re: /\b(qatar|qa)\b|قطر/i },
  { code: 'KW', nameEn: 'Kuwait', nameAr: 'الكويت', re: /\b(kuwait|kw)\b|الكويت/i },
  { code: 'OM', nameEn: 'Oman', nameAr: 'عُمان', re: /\b(oman|om)\b|عمان|عُمان/i },
  { code: 'BH', nameEn: 'Bahrain', nameAr: 'البحرين', re: /\b(bahrain|bh)\b|البحرين/i },
];

export const KSA_SABER_HS_PREFIXES = ['84', '85', '73', '39', '94'];
export const EU_PREFERENTIAL_HS_PREFIXES = ['84', '85', '61', '62', '07', '08', '76'];

export function resolveCountryAndPort(
  countryText: string,
  portText: string
): { code: string; nameEn: string; nameAr: string; portMode?: TransportMode } | null {
  const portClean = (portText || '').trim();
  const countryClean = (countryText || '').trim();

  if (portClean) {
    for (const p of PORT_PATTERNS) {
      if (p.tokens.test(portClean)) {
        return {
          code: p.countryCode,
          nameEn: p.countryEn,
          nameAr: p.countryAr,
          portMode: p.mode,
        };
      }
    }
  }

  if (countryClean) {
    for (const c of COUNTRY_MATCHERS) {
      if (c.re.test(countryClean)) {
        return { code: c.code, nameEn: c.nameEn, nameAr: c.nameAr };
      }
    }
  }

  // Fallback check if country name was embedded in port text
  if (portClean) {
    for (const c of COUNTRY_MATCHERS) {
      if (c.re.test(portClean)) {
        return { code: c.code, nameEn: c.nameEn, nameAr: c.nameAr };
      }
    }
  }

  return null;
}

export function classifyCargoFromHsAndRegime(
  fields: ShipmentFields,
  isService: boolean,
  isFreeZone: boolean
): CargoClass {
  if (isService) return 'SERVICE';
  if (isFreeZone) return 'FREE_ZONE';
  const digits = (fields.hsCode || '').replace(/[^0-9]/g, '');
  if (digits.length < 2) return 'GENERAL_CARGO';
  const ch = Number(digits.slice(0, 2));
  if (!Number.isFinite(ch)) return 'GENERAL_CARGO';
  if (ch >= 1 && ch <= 24) return 'AGRICULTURAL_FOOD';
  if (ch >= 28 && ch <= 40) return 'CHEMICALS_PLASTICS';
  if (ch >= 50 && ch <= 63) return 'TEXTILES_APPAREL';
  if (ch >= 72 && ch <= 83) return 'METALS_MINERALS';
  if (ch === 84 || ch === 85 || ch === 90 || ch === 94) return 'INDUSTRIAL_ELECTRICAL';
  return 'GENERAL_CARGO';
}

export function detectTransportMode(
  fields: ShipmentFields,
  isService: boolean,
  originPortMode?: TransportMode,
  destPortMode?: TransportMode
): TransportMode {
  if (isService) return 'DIGITAL_SERVICE';
  const combined = `${fields.originPort || ''} ${fields.destinationPort || ''} ${fields.blNumber || ''} ${fields.containerNumber || ''}`.toLowerCase();
  if (originPortMode === 'AIR' || destPortMode === 'AIR' || /\b(awb|mawb|hawb|air\s*waybill|airport|air\s*freight|مطار|شحن\s*جوي)\b/i.test(combined)) {
    return 'AIR';
  }
  if (/\b(cmr|road|truck|overland|land\s*border|شحن\s*بري|منفذ\s*بري)\b/i.test(combined)) {
    return 'LAND';
  }
  return 'SEA';
}

export function isEuCountryCode(code: string | null | undefined): boolean {
  if (!code) return false;
  return EU_COUNTRY_CODES.has(code.toUpperCase());
}

export function buildShipmentLegalProfile(fields: ShipmentFields): ShipmentLegalProfile {
  const cleanHs = (fields.hsCode || '').replace(/[^0-9]/g, '');
  const hsChapter = cleanHs.length >= 2 ? cleanHs.slice(0, 2) : '';
  const hsChapterNum = hsChapter ? Number(hsChapter) : NaN;
  const cleanPurpose = (fields.purposeCode || '').trim();
  const hasValidPurpose = /^[A-Z0-9]{4,8}$/i.test(cleanPurpose);

  const rawRegime: TradeRegime = fields.regime || 'COMMERCIAL_IMPORT';
  const isFreeZone = rawRegime === 'FREE_ZONE_IMPORT' || Boolean(fields.freeZoneFormRef?.trim());
  const isTransit = !isFreeZone && rawRegime === 'TRANSIT';
  const isService =
    !isFreeZone &&
    !isTransit &&
    (rawRegime === 'SERVICE_EXPORT' ||
      Boolean(fields.isServiceInvoice) ||
      (hasValidPurpose && cleanHs.length === 0));

  const originInfo = resolveCountryAndPort(fields.originCountry, fields.originPort);
  const destInfo = resolveCountryAndPort(fields.destinationCountry, fields.destinationPort);

  const originCode = originInfo?.code || null;
  const destCode = destInfo?.code || null;
  const hasRoute = Boolean(originCode || destCode);
  const hasHs = cleanHs.length >= 2;
  const hasTransportHint =
    Boolean(originInfo?.portMode || destInfo?.portMode) ||
    Boolean((fields.blNumber || '').trim() || (fields.containerNumber || '').trim()) ||
    /\b(awb|mawb|hawb|air\s*waybill|airport|air\s*freight|cmr|road|truck|overland|land\s*border|مطار|شحن\s*جوي|شحن\s*بري|منفذ\s*بري|port|vessel|sea|ocean|ميناء|بحري)\b/i.test(
      `${fields.originPort || ''} ${fields.destinationPort || ''} ${fields.vesselName || ''}`
    );

  const cargoClass = classifyCargoFromHsAndRegime(fields, isService, isFreeZone);
  const transportMode = detectTransportMode(fields, isService, originInfo?.portMode, destInfo?.portMode);

  let tradeDirection: TradeDirection = 'CROSS_BORDER_TRADE';
  if (isService) {
    tradeDirection = 'SERVICE_CROSS_BORDER';
  } else if (isFreeZone) {
    tradeDirection = 'FREE_ZONE';
  } else if (isTransit) {
    tradeDirection = 'TRANSIT';
  } else if (destCode === 'EG' && originCode !== 'EG') {
    tradeDirection = 'IMPORT_TO_EGYPT';
  } else if (originCode === 'EG' && destCode && destCode !== 'EG') {
    tradeDirection = 'EXPORT_FROM_EGYPT';
  } else if (rawRegime === 'COMMERCIAL_EXPORT') {
    tradeDirection = originCode === 'EG' ? 'EXPORT_FROM_EGYPT' : 'CROSS_BORDER_TRADE';
  }

  const isAgriFood =
    !isService &&
    !isTransit &&
    Number.isFinite(hsChapterNum) &&
    hsChapterNum >= 1 &&
    hsChapterNum <= 24;

  const isAcidImportRequired =
    !isService &&
    !isFreeZone &&
    !isTransit &&
    tradeDirection === 'IMPORT_TO_EGYPT';

  const isSaberRequired =
    !isService &&
    !isTransit &&
    destCode === 'SA' &&
    Boolean(hsChapter) &&
    KSA_SABER_HS_PREFIXES.includes(hsChapter);

  const isEur1RexRequired =
    !isService &&
    !isTransit &&
    isEuCountryCode(destCode) &&
    Boolean(hsChapter) &&
    EU_PREFERENTIAL_HS_PREFIXES.includes(hsChapter);

  // Origin & destination filing labels (legally specific to ports & direction)
  const originFiling = (() => {
    if (isService) {
      return {
        en: originCode === 'IN' ? 'RBI / FEMA Purpose Code & LUT' : 'Export Service Tax / Remittance Declaration',
        ar: originCode === 'IN' ? 'رمز الغرض (RBI/FEMA) وإقرار LUT' : 'إقرار ضريبي / بنكي لتصدير الخدمات',
      };
    }
    if (isTransit) {
      return {
        en: 'Transit Manifest & Electronic Seal (ACID-Exempt)',
        ar: 'بيان ترانزيت وأختام إلكترونية (معفى من ACID)',
      };
    }
    if (!originCode) {
      return {
        en: 'Awaiting Origin / Loading Port',
        ar: 'بانتظار تحديد بلد/ميناء الشحن',
      };
    }
    if (originCode === 'EG') {
      return {
        en: 'Egypt Export Declaration (Form 13 / NAFEZA UCR — No Import ACID)',
        ar: 'بيان صادر جمركي مصري (نموذج 13 / نافذة UCR — لا يتطلب ACID استيراد)',
      };
    }
    if (originCode === 'CN') {
      return { en: 'China Single Window / GACC Export Declaration', ar: 'إقرار تصدير النافذة الصينية (GACC)' };
    }
    if (originCode === 'IN') {
      return { en: 'India ICEGATE Shipping Bill', ar: 'بوليصة شحن تصدير هندية (ICEGATE)' };
    }
    if (originCode === 'KR') {
      return { en: 'South Korea UNI-PASS Export Declaration', ar: 'إقرار تصدير كوري (UNI-PASS)' };
    }
    if (originCode === 'RU') {
      return { en: 'Russia FTS Electronic Export Declaration', ar: 'إقرار تصدير روسي إلكتروني (FTS)' };
    }
    return { en: 'Export Customs Declaration', ar: 'الإقرار الجمركي للتصدير' };
  })();

  const destinationFiling = (() => {
    if (isService) {
      return {
        en: isEuCountryCode(destCode) ? 'EU Reverse-Charge VAT (§ 13b UStG)' : 'Service Import Tax / Accounting Record',
        ar: isEuCountryCode(destCode) ? 'ضريبة الاحتساب العكسي الأوروبية (§ 13b UStG)' : 'إثبات ضريبي / محاسبي لاستيراد الخدمات',
      };
    }
    if (isFreeZone) {
      return {
        en: 'GAFI Free Zone Form 1 (Law 72/2017 — ACID Optional Until Local Release)',
        ar: 'نموذج 1 منطقة حرة (قانون 72/2017 — لا يُطلب ACID إلا عند الإفراج المحلي)',
      };
    }
    if (isTransit) {
      return {
        en: 'Transshipment / Indirect Transit Clearance (ECA Circular 19/2026)',
        ar: 'تخليص ترانزيت غير مباشر (منشور 19/2026)',
      };
    }
    if (destCode === 'EG') {
      return {
        en: transportMode === 'AIR'
          ? 'Egypt NAFEZA / ACID 19-digit (CargoX ≥ 8h pre-departure)'
          : 'Egypt NAFEZA / ACID 19-digit (CargoX ≥ 48h pre-departure)',
        ar: transportMode === 'AIR'
          ? 'نظام نافذة / رقم ACID (19 رقماً — شحن جوي قبل الإقلاع بـ 8 ساعات)'
          : 'نظام نافذة / رقم ACID (19 رقماً — شحن بحري قبل الشحن بـ 48 ساعة)',
      };
    }
    if (destCode === 'AE') {
      return {
        en: 'Dubai Customs Mirsal 2 / ICP Pre-Declaration + PAFTA C/O',
        ar: 'جمارك دبي (مرسال 2) / ICP + شهادة منشأ التيسير العربية (PAFTA)',
      };
    }
    if (destCode === 'SA') {
      return {
        en: isSaberRequired
          ? 'ZATCA / Fasah Import Declaration + SABER SCoC'
          : 'ZATCA / Fasah Import Declaration (Non-SABER HS)',
        ar: isSaberRequired
          ? 'الزكاة والجمارك (فسح) + شهادة مطابقة سابر (SCoC)'
          : 'الزكاة والجمارك (فسح) — البند غير خاضع لسابر',
      };
    }
    if (isEuCountryCode(destCode)) {
      return {
        en: isEur1RexRequired
          ? 'EU ICS2 Release 3 ENS + EUR.1 / REX Origin'
          : 'EU ICS2 Release 3 ENS',
        ar: isEur1RexRequired
          ? 'نظام الرقابة الأوروبي ICS2 + إقرار منشأ EUR.1 / REX'
          : 'نظام الرقابة الأوروبي ICS2',
      };
    }
    if (destCode === 'CN') return { en: 'China GACC Import Manifest & CCC (if listed)', ar: 'مانيفست الاستيراد الصيني GACC' };
    if (destCode === 'IN') return { en: 'India ICEGATE Bill of Entry', ar: 'بيان الاستيراد الهندي (ICEGATE)' };
    if (destCode === 'KR') return { en: 'South Korea UNI-PASS Import Declaration', ar: 'بيان الاستيراد الكوري (UNI-PASS)' };
    if (destCode === 'RU') return { en: 'Russia FTS / EAEU TN VED Declaration', ar: 'بيان الاستيراد الروسي/الأوراسي (FTS/EAEU)' };
    if (!destCode) {
      return { en: 'Awaiting Destination / Discharge Port', ar: 'بانتظار تحديد بلد/ميناء الوصول' };
    }
    return { en: 'Destination Import Customs Declaration', ar: 'الإقرار الجمركي للاستيراد' };
  })();

  // Explicitly list legally exempt document categories ONLY when the relevant dimension (HS or destination) is actually known
  const exemptDocs: Array<{ category: DocumentCategory; reasonEn: string; reasonAr: string }> = [];

  if (!isAgriFood && (isService || hasHs)) {
    exemptDocs.push({
      category: 'phytosanitary_cert',
      reasonEn: isService
        ? 'Digital service invoice — quarantine/health certificates do not apply.'
        : `Non-agricultural HS ${hsChapter} (quarantine/health applies only to HS 01–24).`,
      reasonAr: isService
        ? 'فاتورة خدمات — لا تنطبق شهادات الحجر الزراعي أو الصحة النباتية.'
        : `بند غير زراعي/غذائي (${hsChapter}) — الحجر الزراعي يخص الفصول 01–24 فقط.`,
    });
  }

  if (destCode && (destCode !== 'SA' || (hasHs && !isSaberRequired))) {
    exemptDocs.push({
      category: 'saber_conformity',
      reasonEn:
        destCode !== 'SA'
          ? 'SABER conformity applies only to regulated imports into Saudi Arabia.'
          : `HS ${hsChapter} is outside mandatory SABER chapters (${KSA_SABER_HS_PREFIXES.join(', ')}).`,
      reasonAr:
        destCode !== 'SA'
          ? 'شهادة سابر (SABER) خاصة بالواردات للسعودية فقط.'
          : `البند (${hsChapter}) خارج نطاق الفصول الملزمة بشهادة سابر.`,
    });
  }

  if (destCode && (!isEuCountryCode(destCode) || (hasHs && !isEur1RexRequired))) {
    exemptDocs.push({
      category: 'eur1_rex_declaration',
      reasonEn: !isEuCountryCode(destCode)
        ? 'EUR.1 / REX applies only to preferential imports into the EU.'
        : `HS ${hsChapter} does not trigger mandatory EUR.1/REX rule here.`,
      reasonAr: !isEuCountryCode(destCode)
        ? 'إقرار EUR.1 / REX خاص بالواردات التفضيلية للاتحاد الأوروبي فقط.'
        : `البند (${hsChapter}) لا يتطلب إقرار EUR.1 / REX وفق هذه القاعدة.`,
    });
  }

  if (isService) {
    exemptDocs.push(
      {
        category: 'packing_list',
        reasonEn: 'Digital/consulting services have no physical packages or weights.',
        reasonAr: 'الخدمات الرقمية والاستشارية ليس لها طرود أو أوزان مادية.',
      },
      {
        category: 'bill_of_lading',
        reasonEn: 'Digital/consulting services require no sea/air bill of lading.',
        reasonAr: 'الخدمات لا تتطلب بوليصة شحن بحري أو جوي.',
      }
    );
  }

  const labelsByCargo: Record<CargoClass, { en: string; ar: string }> = {
    SERVICE: { en: 'Cross-Border Services', ar: 'خدمات عابرة للحدود' },
    FREE_ZONE: { en: 'Free Zone Transfer (Law 72/2017)', ar: 'منطقة حرة (قانون 72/2017)' },
    AGRICULTURAL_FOOD: { en: 'Agricultural / Food (HS 01–24)', ar: 'زراعي / غذائي (الفصول 01–24)' },
    INDUSTRIAL_ELECTRICAL: {
      en: hsChapter ? `Industrial / Electrical (HS ${hsChapter})` : 'Industrial / Electrical',
      ar: hsChapter ? `صناعي / كهربائي (بند ${hsChapter})` : 'صناعي / كهربائي',
    },
    METALS_MINERALS: {
      en: hsChapter ? `Metals & Hardware (HS ${hsChapter})` : 'Metals & Hardware',
      ar: hsChapter ? `معادن ومنتجات معدنية (بند ${hsChapter})` : 'معادن ومنتجات معدنية',
    },
    CHEMICALS_PLASTICS: {
      en: hsChapter ? `Chemicals / Plastics (HS ${hsChapter})` : 'Chemicals / Plastics',
      ar: hsChapter ? `كيماويات / بلاستيك (بند ${hsChapter})` : 'كيماويات / بلاستيك',
    },
    TEXTILES_APPAREL: {
      en: hsChapter ? `Textiles / Apparel (HS ${hsChapter})` : 'Textiles / Apparel',
      ar: hsChapter ? `منسوجات / ملابس (بند ${hsChapter})` : 'منسوجات / ملابس',
    },
    GENERAL_CARGO: { en: 'General Physical Cargo', ar: 'بضائع مادية عامة' },
  };

  const labelsByDirection: Record<TradeDirection, { en: string; ar: string }> = {
    EXPORT_FROM_EGYPT: { en: 'Export from Egypt (Import ACID Not Required)', ar: 'تصدير من مصر (لا يتطلب ACID استيراد)' },
    IMPORT_TO_EGYPT: { en: 'Import into Egypt (ACID Mandatory)', ar: 'استيراد إلى مصر (رقم ACID إلزامي)' },
    FREE_ZONE: { en: 'Free Zone Regime (Form 1)', ar: 'نظام منطقة حرة (نموذج 1)' },
    TRANSIT: { en: 'Indirect Transit (ACID-Exempt)', ar: 'ترانزيت غير مباشر (معفى من ACID)' },
    SERVICE_CROSS_BORDER: { en: 'Service Export / Import', ar: 'تصدير / استيراد خدمات' },
    CROSS_BORDER_TRADE: { en: 'International Trade Corridor', ar: 'مسار تجاري دولي' },
  };

  const modeLabels: Record<TransportMode, { en: string; ar: string }> = {
    SEA: { en: 'Sea Freight', ar: 'شحن بحري' },
    AIR: { en: 'Air Freight', ar: 'شحن جوي' },
    LAND: { en: 'Land Freight', ar: 'شحن بري' },
    DIGITAL_SERVICE: { en: 'Digital / Remote', ar: 'خدمة رقمية' },
  };

  return {
    tradeDirection,
    cargoClass,
    transportMode,
    originCountryCode: originCode,
    destinationCountryCode: destCode,
    originCountryEn: originInfo?.nameEn || fields.originCountry || 'Origin',
    originCountryAr: originInfo?.nameAr || fields.originCountry || 'بلد المنشأ',
    destinationCountryEn: destInfo?.nameEn || fields.destinationCountry || 'Destination',
    destinationCountryAr: destInfo?.nameAr || fields.destinationCountry || 'بلد الوصول',
    hsChapter,
    isAgriFood,
    isAcidImportRequired,
    isSaberRequired,
    isEur1RexRequired,
    directionLabelEn:
      !hasRoute && !isService && !isFreeZone && !isTransit
        ? 'Awaiting Route & Regime'
        : labelsByDirection[tradeDirection].en,
    directionLabelAr:
      !hasRoute && !isService && !isFreeZone && !isTransit
        ? 'بانتظار تحديد المسار والنظام'
        : labelsByDirection[tradeDirection].ar,
    cargoLabelEn:
      !hasHs && !isService && !isFreeZone
        ? 'Awaiting HS Code / Commodity'
        : labelsByCargo[cargoClass].en,
    cargoLabelAr:
      !hasHs && !isService && !isFreeZone
        ? 'بانتظار تحديد البند الجمركي (HS)'
        : labelsByCargo[cargoClass].ar,
    transportLabelEn:
      !hasTransportHint && !isService
        ? 'Awaiting Port / Waybill'
        : modeLabels[transportMode].en,
    transportLabelAr:
      !hasTransportHint && !isService
        ? 'بانتظار تحديد الميناء / البوليصة'
        : modeLabels[transportMode].ar,
    originFilingEn: originFiling.en,
    originFilingAr: originFiling.ar,
    destinationFilingEn: destinationFiling.en,
    destinationFilingAr: destinationFiling.ar,
    exemptDocs,
  };
}
