import type { Worker as TesseractWorkerInstance, PSM as TesseractPsm } from 'tesseract.js';
import { DOCUMENT_CATALOG } from '../data/demoShipments';
import {
  DocumentCategory,
  DocumentSegment,
  FieldProvenanceEntry,
  ShipmentFields,
  UploadedFileRecord,
} from '../types/tradeflow';
import {
  computeContentHash,
  cropRotateAndEnhanceImage,
  deduplicateSegmentsAndPages,
  detectTradeRegime,
  extractEmbeddedImagesFromPdfBuffer,
  extractEntityDocsFromText,
  fuzzyMatchEntities,
  groupSegmentsByBlAndVessel,
  hasFontStreamNoise,
  hasPosReceiptNoise,
  normalizeGateStatusFromSanitizer,
  prepareOcrImageSession,
  redactPiiText,
  redactShipmentFieldsForDemo,
  renderTextPagePreviewDataUrl,
  RoiCropSpec,
  sanitizeShipmentExtraction,
  ShipmentExtractionCandidate,
  stripFontLicenseNoiseLines,
} from './maritimeSanitizer';
import {
  reviewAndSanitizeExtractedFields,
  stripBankNamesForCountryLookup,
} from './bilingualMatcher';
import {
  computeTsvMeanConfidence,
  readPdfPagesOfflineWithPdfJs,
  reconstructTextFromTesseractTsv,
} from './pdfOfflineReader';

export {
  sanitizeShipmentExtraction,
  fuzzyMatchEntities,
  computeContentHash,
  deduplicateSegmentsAndPages,
  groupSegmentsByBlAndVessel,
  cropRotateAndEnhanceImage,
  detectTradeRegime,
  redactPiiText,
  redactShipmentFieldsForDemo,
  renderTextPagePreviewDataUrl,
  type RoiCropSpec,
  type ShipmentExtractionCandidate,
};

export interface OcrProgressOptions {
  language?: 'eng' | 'ara+eng';
  onProgress?: (progressPct: number, statusText: string) => void;
  roi?: RoiCropSpec;
}

export function getOfflineTesseractWorkerOptions() {
  return {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr/tessdata',
    workerBlobURL: false,
    gzip: true,
  };
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
  '٫': '.',
  '٬': ',',
};

export function normalizeArabicNumerals(input: string): string {
  return input.replace(/[٠-٩۰-۹٫٬]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function parseDecimalAmount(raw: string | number | null | undefined): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (!raw) return null;
  const rawStr = normalizeArabicNumerals(String(raw));
  // Reject strings that are clearly phone numbers with leading '+' or multiple dash groups (e.g. +20-100-555-1234)
  if (/^\s*\+?\d{2,4}[\s\-]+\d{3,4}[\s\-]+\d{3,4}/.test(rawStr)) return null;

  const normalized = rawStr
    .replace(/(USD|EUR|SAR|AED|EGP|GBP|INR|KGS?|MT|TONS?|كجم|كيلو|طن)/gi, '')
    .replace(/[$€£¥₹]/g, '')
    .trim();

  // Remove thousands separators while preserving decimal point
  let cleaned = normalized.replace(/\s+/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (/^\d+,\d{1,2}$/.test(cleaned) && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }

  const match = cleaned.match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

export function parseWeightAmountKg(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const norm = normalizeArabicNumerals(raw).trim();
  const baseVal = parseDecimalAmount(norm);
  if (baseVal === null || baseVal <= 0 || baseVal > 50_000_000) return null;
  const hasExplicitUnit = /\b(?:kg|kgs|mt|m\/t|tons?|metric\s*tons?)\b|كجم|كيلو|طن/i.test(norm);
  // Reject bare 4-digit calendar years (e.g. 2024..2035) if no weight unit was captured
  if (!hasExplicitUnit && Number.isInteger(baseVal) && baseVal >= 1995 && baseVal <= 2040) {
    return null;
  }
  const isTons = /(?:^|[\d\s])(?:mt|m\/t|metric\s*tons?|tons?)(?:\b|$)|طن/i.test(norm) && !/carton/i.test(norm);
  const kg = isTons ? Math.round(baseVal * 1000 * 100) / 100 : baseVal;
  if (kg <= 0 || kg > 50_000_000) return null;
  return kg;
}

const ARABIC_GREGORIAN_MONTHS: Record<string, string> = {
  يناير: '01',
  'كانون الثاني': '01',
  فبراير: '02',
  شباط: '02',
  مارس: '03',
  آذار: '03',
  اذار: '03',
  أبريل: '04',
  ابريل: '04',
  إبريل: '04',
  نيسان: '04',
  مايو: '05',
  أيار: '05',
  ايار: '05',
  يونيو: '06',
  حزيران: '06',
  يوليو: '07',
  تموز: '07',
  أغسطس: '08',
  اغسطس: '08',
  آب: '08',
  سبتمبر: '09',
  أيلول: '09',
  ايلول: '09',
  أكتوبر: '10',
  اكتوبر: '10',
  'تشرين الأول': '10',
  'تشرين الاول': '10',
  نوفمبر: '11',
  'تشرين الثاني': '11',
  ديسمبر: '12',
  'كانون الأول': '12',
  'كانون الاول': '12',
};

function isValidGregorianDateParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1995 || year > 2040) return false;
  if (month < 1 || month > 12) return false;
  const maxDays = new Date(year, month, 0).getDate();
  return day >= 1 && day <= maxDays;
}

export function normalizeDateToIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = normalizeArabicNumerals(raw)
    .replace(/\u0640/g, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm|utc|gmt)?\b/gi, '')
    .replace(/\b(?:م|ص|هجري|ميلادي)\b/g, '')
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, '$1')
    // Fix common OCR confusion O->0 inside numeric date fragments
    .replace(/(?<=\d)[Oo](?=[\d\/.\-])|(?<=[\d\/.\-])[Oo](?=\d)/g, '0')
    .replace(/\s*([\/.\-])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = cleaned.match(/^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    if (isValidGregorianDateParts(Number(y), Number(m), Number(d))) {
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    return null;
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (and 2-digit year DD/MM/YY)
  const dmyMatch = cleaned.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  if (dmyMatch) {
    const [, p1, p2, rawY] = dmyMatch;
    const y = rawY.length === 2 ? `20${rawY}` : rawY;
    const n1 = Number(p1);
    const n2 = Number(p2);
    // If second token > 12, treat as MM/DD/YYYY; otherwise DD/MM/YYYY
    const day = n2 > 12 ? p2 : p1;
    const month = n2 > 12 ? p1 : p2;
    if (isValidGregorianDateParts(Number(y), Number(month), Number(day))) {
      return `${y}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }
    if (n1 >= 1 && n1 <= 12 && isValidGregorianDateParts(Number(y), n1, n2)) {
      return `${y}-${p1.padStart(2, '0')}-${p2.padStart(2, '0')}`;
    }
    return null;
  }

  // Arabic month names e.g. "١٥ أغسطس ٢٠٢٥" or "15 أغسطس 2025" or "10 كانون الثاني 2026"
  for (const [arMon, monthNum] of Object.entries(ARABIC_GREGORIAN_MONTHS)) {
    const escaped = arMon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(`^(\\d{1,2})[\\s,\\-\\/]+${escaped}[\\s,\\-\\/]+(\\d{4})$`);
    const mAr = cleaned.match(rx);
    if (mAr && isValidGregorianDateParts(Number(mAr[2]), Number(monthNum), Number(mAr[1]))) {
      return `${mAr[2]}-${monthNum}-${mAr[1].padStart(2, '0')}`;
    }
  }

  // Named English months e.g. "10 Aug 2025", "10-Aug-2025", "10 August 2025", "August 10, 2025", or "Aug. 10,2025"
  const months: Record<string, string> = {
    jan: '01', january: '01',
    feb: '02', february: '02',
    mar: '03', march: '03',
    apr: '04', april: '04',
    may: '05',
    jun: '06', june: '06',
    jul: '07', july: '07',
    aug: '08', august: '08',
    sep: '09', sept: '09', september: '09',
    oct: '10', october: '10',
    nov: '11', november: '11',
    dec: '12', december: '12',
  };
  const dMonY = cleaned.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]+)\.?[\s,\-\/]+(\d{4})$/);
  if (dMonY) {
    const m = months[dMonY[2].toLowerCase()];
    if (m && isValidGregorianDateParts(Number(dMonY[3]), Number(m), Number(dMonY[1]))) {
      return `${dMonY[3]}-${m}-${dMonY[1].padStart(2, '0')}`;
    }
  }
  const monDY = cleaned.match(/^([A-Za-z]+)\.?\s+(\d{1,2})[\s,]+(\d{4})$/);
  if (monDY) {
    const m = months[monDY[1].toLowerCase()];
    if (m && isValidGregorianDateParts(Number(monDY[3]), Number(m), Number(monDY[2]))) {
      return `${monDY[3]}-${m}-${monDY[2].padStart(2, '0')}`;
    }
  }

  return null;
}

const arBound = (pattern: string) => `(?<![\\u0600-\\u06FF])(?:${pattern})(?![\\u0600-\\u06FF])`;

const KNOWN_COUNTRY_PATTERNS: Array<{ canonical: string; regex: RegExp }> = [
  { canonical: 'India', regex: new RegExp(`\\b(?:India|Bengaluru|Bangalore|Mumbai|New Delhi|Delhi|Hyderabad|Chennai|Pune|Nhava Sheva)\\b|${arBound('الهند|مومباي|نيودلهي|دلهي|بنغالور')}`, 'i') },
  { canonical: 'Germany', regex: new RegExp(`\\b(?:Germany|Deutschland|Berlin|Munich|München|Hamburg|Frankfurt|Stuttgart|Cologne|Bremerhaven)\\b|${arBound('ألمانيا|المانيا|هامبورغ|برلين|ميونخ|فرانكفورت')}`, 'i') },
  { canonical: 'UAE', regex: new RegExp(`\\b(?:United Arab Emirates|UAE|Dubai|Abu Dhabi|Sharjah|Jebel Ali)\\b|${arBound('الإمارات|الامارات|دبي|أبو\\s*ظبي|ابوظبي|الشارقة|جبل\\s*علي')}`, 'i') },
  { canonical: 'KSA', regex: new RegExp(`\\b(?:Saudi Arabia|KSA|Riyadh|Jeddah|Dammam|Jubail|Yanbu)\\b|${arBound('السعودية|المملكة العربية السعودية|الرياض|جدة|الدمام|الجبيل|ينبع')}`, 'i') },
  { canonical: 'Egypt', regex: new RegExp(`\\b(?:Egypt|Cairo|Alexandria|Port Said|Ain Sokhna|Sokhna|Damietta|Adabiya|Safaga|Nuweiba)\\b|${arBound('مصر|جمهورية مصر العربية|جمهورية مصر|القاهرة|الإسكندرية|الاسكندرية|بورسعيد|بور\\s*سعيد|العين السخنة|السخنة|دمياط|الأدبية|الادبية')}`, 'i') },
  { canonical: 'Turkey', regex: new RegExp(`\\b(?:Turkey|Türkiye|Istanbul|Mersin|Izmir|Ankara)\\b|${arBound('تركيا|إسطنبول|اسطنبول|مرسين|إزمير')}`, 'i') },
  { canonical: 'Jordan', regex: new RegExp(`\\b(?:Jordan|Aqaba|Amman)\\b|${arBound('الأردن|الاردن|العقبة')}`, 'i') },
  { canonical: 'Kuwait', regex: new RegExp(`\\b(?:Kuwait|Shuwaikh|Shuaiba)\\b|${arBound('الكويت|الشويخ')}`, 'i') },
  { canonical: 'Qatar', regex: new RegExp(`\\b(?:Qatar|Doha|Hamad Port)\\b|${arBound('قطر|الدوحة|ميناء حمد')}`, 'i') },
  { canonical: 'Bahrain', regex: new RegExp(`\\b(?:Bahrain|Manama|Khalifa Bin Salman)\\b|${arBound('البحرين|المنامة')}`, 'i') },
  { canonical: 'Oman', regex: new RegExp(`\\b(?:Oman|Sohar|Salalah|Muscat)\\b|${arBound('سلطنة عمان|صحار|صلالة|مسقط')}`, 'i') },
  { canonical: 'USA', regex: new RegExp(`\\b(?:United States|USA|U\\.S\\.A\\.|New York|San Francisco|Chicago|Austin|Seattle|Houston|Los Angeles)\\b|${arBound('الولايات المتحدة|أمريكا|امريكا')}`, 'i') },
  { canonical: 'UK', regex: new RegExp(`\\b(?:United Kingdom|U\\.K\\.|England|London|Manchester|Felixstowe|Southampton)\\b|${arBound('المملكة المتحدة|بريطانيا|لندن')}`, 'i') },
  { canonical: 'France', regex: new RegExp(`\\b(?:France|Paris|Lyon|Marseille|Le Havre)\\b|${arBound('فرنسا|باريس|مارسيليا')}`, 'i') },
  { canonical: 'Netherlands', regex: new RegExp(`\\b(?:Netherlands|Holland|Amsterdam|Rotterdam)\\b|${arBound('هولندا|روتردام|أمستردام')}`, 'i') },
  { canonical: 'Singapore', regex: new RegExp(`\\bSingapore\\b|${arBound('سنغافورة')}`, 'i') },
  { canonical: 'China', regex: new RegExp(`\\b(?:China|Shanghai|Shenzhen|Beijing|Guangzhou|Ningbo|Qingdao|Tianjin|Xiamen)\\b|${arBound('الصين|شنغهاي|شينزين|قوانغتشو|نينغبو')}`, 'i') },
  { canonical: 'South Korea', regex: new RegExp(`\\b(?:South Korea|Republic of Korea|Korea|Busan|Pusan|Incheon|Seoul|Ulsan)\\b|${arBound('كوريا\\s*الجنوبية|كوريا\\s*الجنوبيه|كوريا|بوسان|اولسان|أولسان')}`, 'i') },
  { canonical: 'Taiwan', regex: new RegExp(`\\b(?:Taiwan|Taipei|Kaohsiung)\\b|${arBound('تايوان')}`, 'i') },
  { canonical: 'Italy', regex: new RegExp(`\\b(?:Italy|Milan|Rome|Genoa|Naples|Trieste)\\b|${arBound('إيطاليا|ايطاليا|جنوة|ميلانو')}`, 'i') },
  { canonical: 'Spain', regex: new RegExp(`\\b(?:Spain|Madrid|Barcelona|Valencia|Algeciras)\\b|${arBound('إسبانيا|اسبانيا|برشلونة|فالنسيا')}`, 'i') },
  { canonical: 'Belgium', regex: new RegExp(`\\b(?:Belgium|Brussels|Antwerp)\\b|${arBound('بلجيكا|أنتويرب')}`, 'i') },
  { canonical: 'Switzerland', regex: new RegExp(`\\b(?:Switzerland|Zurich|Geneva)\\b|${arBound('سويسرا|زيورخ|جنيف')}`, 'i') },
  { canonical: 'Canada', regex: new RegExp(`\\b(?:Canada|Toronto|Vancouver|Montreal)\\b|${arBound('كندا')}`, 'i') },
  { canonical: 'Australia', regex: new RegExp(`\\b(?:Australia|Sydney|Melbourne)\\b|${arBound('أستراليا|استراليا')}`, 'i') },
  { canonical: 'Japan', regex: new RegExp(`\\b(?:Japan|Tokyo|Osaka|Yokohama)\\b|${arBound('اليابان|طوكيو')}`, 'i') },
  { canonical: 'Malaysia', regex: new RegExp(`\\b(?:Malaysia|Port Klang|Kuala Lumpur)\\b|${arBound('ماليزيا')}`, 'i') },
  { canonical: 'Indonesia', regex: new RegExp(`\\b(?:Indonesia|Jakarta|Surabaya)\\b|${arBound('إندونيسيا|اندونيسيا')}`, 'i') },
  { canonical: 'Brazil', regex: new RegExp(`\\b(?:Brazil|Santos|Sao Paulo)\\b|${arBound('البرازيل')}`, 'i') },
];

function findAllCountriesInText(block: string): string[] {
  if (!block) return [];
  // Strip bank names (e.g. "TO THE ORDER OF ABU DHABI ISLAMIC BANK - EGYPT", "National Bank of Egypt")
  // so a bank's brand never creates a false country match (such as UAE from Abu Dhabi Islamic Bank).
  const safeBlock = stripBankNamesForCountryLookup(block);
  if (!safeBlock.trim()) return [];

  const results: string[] = [];
  const addCanonical = (canonical: string) => {
    if (!results.some((r) => r.toLowerCase() === canonical.toLowerCase())) {
      results.push(canonical);
    }
  };

  // Pass 1: explicit country names (English + Arabic with strict Arabic word boundaries, preserve order)
  const explicitRegex = new RegExp(
    `(?:\\b(India|Germany|Deutschland|United Arab Emirates|UAE|Saudi Arabia|KSA|Egypt|Turkey|Türkiye|Jordan|Kuwait|Qatar|Bahrain|Oman|South Korea|Republic of Korea|Korea|Taiwan|Malaysia|Indonesia|Brazil|United States|USA|United Kingdom|UK|France|Netherlands|Singapore|China|Italy|Spain|Belgium|Switzerland|Canada|Australia|Japan)\\b|(?<![\\u0600-\\u06FF])(مصر|السعودية|المملكة العربية السعودية|الإمارات|الامارات|ألمانيا|المانيا|الصين|الهند|تركيا|الأردن|الاردن|الكويت|قطر|البحرين|سلطنة عمان|فرنسا|إيطاليا|ايطاليا|إسبانيا|اسبانيا|هولندا|بريطانيا|أمريكا|امريكا|اليابان|كوريا\\s*الجنوبية|كوريا\\s*الجنوبيه|كوريا)(?![\\u0600-\\u06FF]))`,
    'gi'
  );
  for (const m of safeBlock.matchAll(explicitRegex)) {
    const token = m[1] || m[2] || '';
    if (/^(?:united arab emirates|الإمارات|الامارات)$/i.test(token)) addCanonical('UAE');
    else if (/^(?:saudi arabia|السعودية|المملكة العربية السعودية)$/i.test(token)) addCanonical('KSA');
    else if (/^(?:united states|أمريكا|امريكا)$/i.test(token)) addCanonical('USA');
    else if (/^(?:united kingdom|بريطانيا)$/i.test(token)) addCanonical('UK');
    else if (/^(?:deutschland|ألمانيا|المانيا)$/i.test(token)) addCanonical('Germany');
    else if (/^(?:south korea|republic of korea|korea|كوريا\s*الجنوبية|كوريا\s*الجنوبيه|كوريا)$/i.test(token)) addCanonical('South Korea');
    else if (/^مصر$/i.test(token)) addCanonical('Egypt');
    else if (/^الصين$/i.test(token)) addCanonical('China');
    else if (/^الهند$/i.test(token)) addCanonical('India');
    else if (/^(?:تركيا|türkiye)$/i.test(token)) addCanonical('Turkey');
    else if (/^(?:الأردن|الاردن)$/i.test(token)) addCanonical('Jordan');
    else if (/^الكويت$/i.test(token)) addCanonical('Kuwait');
    else if (/^قطر$/i.test(token)) addCanonical('Qatar');
    else if (/^البحرين$/i.test(token)) addCanonical('Bahrain');
    else if (/^سلطنة عمان$/i.test(token)) addCanonical('Oman');
    else if (/^فرنسا$/i.test(token)) addCanonical('France');
    else if (/^(?:إيطاليا|ايطاليا)$/i.test(token)) addCanonical('Italy');
    else if (/^(?:إسبانيا|اسبانيا)$/i.test(token)) addCanonical('Spain');
    else if (/^هولندا$/i.test(token)) addCanonical('Netherlands');
    else if (/^اليابان$/i.test(token)) addCanonical('Japan');
    else if (/^(?:uae|ksa|usa|uk)$/i.test(token)) addCanonical(token.toUpperCase());
    else addCanonical(token.charAt(0).toUpperCase() + token.slice(1).toLowerCase());
  }

  // Pass 2: city/port hints
  for (const entry of KNOWN_COUNTRY_PATTERNS) {
    if (entry.regex.test(safeBlock)) addCanonical(entry.canonical);
  }
  return results;
}

function findCountryInText(block: string): string | null {
  return findAllCountriesInText(block)[0] ?? null;
}

function findDestinationCountryFromBlock(
  block: string,
  originCountry?: string
): string | null {
  if (!block) return null;
  const originLower = originCountry?.trim().toLowerCase() || '';
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Scan from bottom address line upwards (postal addresses place city/country at bottom)
  // and ignore lines carrying "Country of Origin" labels or stray right-column bleed.
  const bottomUpMatches: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (/\b(?:country\s*of\s*origin|origin\s*country)\b|بلد\s*المنشأ|دولة\s*المنشأ/i.test(line)) continue;
    const found = findAllCountriesInText(line);
    for (const c of found) {
      if (!bottomUpMatches.some((x) => x.toLowerCase() === c.toLowerCase())) {
        bottomUpMatches.push(c);
      }
    }
  }

  if (originLower) {
    const distinct = bottomUpMatches.find((c) => c.toLowerCase() !== originLower);
    if (distinct) return distinct;
  }
  return bottomUpMatches[0] ?? null;
}

function stripBorderArtifacts(line: string): string {
  return line
    .replace(/^\s*[|│┃┆┇\[\](){}•·_~—–\-:;.,]+\s*/, '')
    .replace(/\s*[|│┃┆┇\[\]{}~_]+\s*$/, '')
    .trim();
}

const PLACEHOLDER_VALUE_REGEX =
  /^(?:n\/?a|nil|none|null|unknown|tba|tbd|same\s+as\s+above|as\s+per\s+invoice|signature|authorized\s+signatory|stamp|seal|test|sample|غير\s*محدد|لا\s*يوجد|بدون|توقيع|ختم|نفسه|كما\s*هو\s*مذكور)$/i;

function isMetadataOrNoiseLine(line: string): boolean {
  const t = stripBorderArtifacts(line);
  if (!t || t.length < 3) return true;
  if (PLACEHOLDER_VALUE_REGEX.test(t)) return true;
  // Reject tiny lowercase OCR fragments like "le", "ee", "ii", "to", "no", "id"
  const letterMatches = t.match(/[A-Za-z\u0600-\u06FF]/g) || [];
  if (letterMatches.length < 3) return true;
  if (!t.includes(' ') && t.length <= 4 && /^[a-z]+$/.test(t)) return true;
  // Reject emails, URLs, and phone/fax lines
  if (/@/.test(t) || /^(?:https?:\/\/|www\.)/i.test(t)) return true;
  if (/^(?:\+?\d[\d\s\-().]{6,})$/.test(t)) return true;

  if (
    /^(?:invoice\s*(?:no|num|number|#|date)?|inv\.?\s*(?:no|num|#)|date\b|dated\b|country\s*of\s*origin|origin\s*(?:country|port)?\b|destination(?:\s*(?:country|port))?\b|port\s*of\s*(?:loading|discharge)|purpose\s*code|rbi\s*purpose|hs\s*code|hsn|sac|incoterms|currency|grand\s*total|sub\s*total|subtotal|total\b|amount\b|description\b|particulars\b|shipper\b|exporter\b|consignee\b|importer\b|bill(?:ed)?\s*to\b|gross\s*weight|net\s*weight|packages?|cartons?|container(?:\s*no)?|vessel(?:\s*name)?|b[\/\|il1]l\.?\s*(?:no|num|number|#)?\b|b\/l\b|bl\s*(?:no|num|#)\b|bill\s*of\s*lading|reference\s*(?:no|num|#)?\b|etd\b|eta\b|cutoff\b|acid\b|free\s*zone|form\s*(?:no|1)\b|page\s*\d|tel\b|phone\b|fax\b|mobile\b|email\b|gstin\b|vat\b|pan\b|commercial\s*invoice\b|tax\s*invoice\b|service\s*invoice\b|توقيع|ختم|هاتف|فاكس|رقم\s*(?:الفاتورة|البوليصة|الحاوية)|تاريخ\s*(?:الفاتورة|الشحن|الوصول)|الوزن\s*(?:القائم|الصافي|الإجمالي)|ميناء\s*(?:الشحن|الوصول|التفريغ)|الباخرة|السفينة|عدد\s*الطرود|بلد\s*(?:المنشأ|الوصول)|اسم\s*(?:شركة\s*الطيران|السفينة|الباخرة|المشروع))/i.test(
      t
    )
  ) {
    return true;
  }
  // Reject lines that still carry invoice/country/weight/port/B/L labels inside (including OCR "BIL No." for "B/L No.")
  if (/\b(?:invoice\s*(?:no|num|number)|b[\/\|il1]l\.?\s*(?:no|num|number|#)|bill\s+of\s+lading|country\s*of\s*origin|purpose\s*code|gross[\s\-]*weight|net[\s\-]*weight|origin\s*port|destination\s*port)\b/i.test(t)) {
    return true;
  }
  // Pure date or pure currency number
  if (/^[\d\/\-.]+$/.test(t) || /^(?:USD|EUR|GBP|INR|AED|SAR|EGP|\$|€|£|₹)?\s*[\d,.]+$/i.test(t)) {
    return true;
  }
  return false;
}

function isValidCompanyName(name: string): boolean {
  const cleaned = stripBorderArtifacts(name);
  if (!cleaned || cleaned.length < 3) return false;
  if (PLACEHOLDER_VALUE_REGEX.test(cleaned)) return false;
  if (isMetadataOrNoiseLine(cleaned)) return false;
  // Reject phone/fax leaked as entity name
  if (/\b(?:tel|fax|mob|phone|هاتف|تليفون)\b/i.test(cleaned)) return false;
  // Reject B/L or reference numbers misread as company name (e.g. "BIL No. AEULPO2603")
  if (/\b(?:b[\/\|il1]l|bl)\s*(?:no\.?|num|number|#)\b/i.test(cleaned) || /^(?:aeu|maeu|mscu|bl-)[a-z0-9\-]{4,}$/i.test(cleaned)) {
    return false;
  }
  // Reject single short lowercase token (e.g. "le", "co", "na")
  if (!/\s/.test(cleaned) && cleaned.length < 5 && !/[A-Z\u0600-\u06FF]/.test(cleaned)) {
    return false;
  }
  // Reject placeholders
  if (/^(?:india\s*\/\s*egypt|uae\s*\/\s*ksa)/i.test(cleaned)) return false;
  return true;
}

function stripRightColumnMetadata(line: string): string {
  // Remove leading vertical table borders before splitting columns
  const noBorder = stripBorderArtifacts(line);
  if (!noBorder) return '';
  const segments = noBorder
    .split(/\s{2,}|\t|\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const firstMeaningful = segments.find((s) => s.length >= 2) ?? '';
  return firstMeaningful
    .replace(
      /\s*(?:invoice\s*(?:no|num|number|#|date)\b|inv\.?\s*(?:no|num|#)|(?:invoice\s*)?dated?\b\s*(?:[:\-=;|]|(?=\d{1,2}[\/.\-]))|bill\s+of\s+lading\b|b[\/\|il1]l\.?\s*(?:no|num|number|#)\b|reference\s*no\.?\b|country\s*of\s*origin\b|origin\s*country\b|purpose\s*code\b|hs\s*code\b|gstin\b|vat\s*no\b|tax\s*id\b|incoterms\b).*$/i,
      ''
    )
    .trim();
}

function stripTrailingOcrNoise(value: string): string {
  let s = value.trim();
  // Strip stray unmatched-parenthesis OCR tails like "din) of HLL India"
  const closeParenIdx = s.search(/\s+[A-Za-z0-9]{1,6}\)(?:\s|$)/);
  if (closeParenIdx > 0) {
    const prefix = s.slice(0, closeParenIdx);
    if (!prefix.includes('(')) {
      s = prefix.trim();
    }
  }
  // Strip trailing connector/OCR gibberish or leaked origin country after an entity suffix
  s = s.replace(
    /(\b(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|Corporation|Corp\.?|Company|Co\.?|GmbH|S\.A\.E\.?|Consulting|Consultants|Solutions|Technologies|Systems|Logistics|Industries|Enterprises|Services|Exports|Trading)\b\.?)\s+(?!(?:Pvt|Ltd|Limited|LLC|Inc|Corp|Corporation|GmbH|Co|Company|Group|Holdings|International|Services|Solutions|Systems|Pte)\b)(?:[a-z]{1,5}[)\]]?\s+.*|(?:of|for|in)\s+[A-Z0-9]{2,}\b.*|(?:India|Germany|Egypt|UAE|KSA)\b.*)$/i,
    '$1'
  );
  // Strip trailing standalone building/street numbers after legal suffix (e.g. "GLOWIDE CO., LTD. 85" or "HYOSUNG TNC CORPORATION 235")
  s = s.replace(
    /(\b(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Limited|LLC|L\.L\.C\.|Inc\.?|Corporation|Corp\.?|Company|GmbH|S\.A\.E\.?|CO\.?,?\s*LTD\.?|Co\.?))\s+\d{1,5}(?:\s*[,/\-].*)?$/i,
    '$1'
  );
  return s.trim();
}

function cleanCompanyName(raw: string): string {
  const noBidi = raw.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  const left = stripTrailingOcrNoise(stripRightColumnMetadata(noBidi));
  // Keep legal suffix after comma if present, otherwise drop trailing street/city/country after comma
  let cleaned = left
    .split(/,(?!\s*(?:Inc\.?|LLC|Ltd\.?|Pvt\.?\s*Ltd\.?|GmbH|Co\.?|Corp\.?|S\.A\.E\.?)\b)/i)[0]
    .replace(/\s{2,}/g, ' ')
    .trim();
  // Drop trailing street address or OCR garbage when OCR merges line 1 + noise (e.g. "TRICON ENERGY LTD. 1500 POST OAK BOULEVARD" or "TRICON ENERGY LTD. ا 2 اا res")
  cleaned = cleaned.replace(
    /(\b(?:LTD\.?|LIMITED|LLC|L\.L\.C\.?|INC\.?|CORP\.?|CORPORATION|GMBH|S\.A\.E\.?|PVT\.?\s*LTD\.?))(?:\s+(?:[\u0600-\u06FF\d]{1,3}|[a-z]{1,4}\b).*|\s+\d{1,5}\s+[A-Z].*)$/i,
    '$1'
  );
  return stripTrailingOcrNoise(stripBorderArtifacts(cleaned));
}

function extractPartyBlock(
  text: string,
  labelRegex: RegExp,
  stopLabelRegex: RegExp
): { name: string | null; blockText: string } {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = stripBorderArtifacts(lines[i]);
    const match = rawLine.match(labelRegex);
    if (!match) continue;

    // Extract remainder on the label line after the matched label + optional punctuation
    const afterMatch = rawLine
      .slice((match.index ?? 0) + match[0].length)
      .replace(/^[\s:\-=|.;]+/, '');
    const sameLineLeft = stripRightColumnMetadata(afterMatch);
    let candidateName: string | null = null;
    const blockLines: string[] = [];

    if (
      sameLineLeft &&
      (PLACEHOLDER_VALUE_REGEX.test(sameLineLeft) ||
        /^(?:\+?\d[\d\s\-().]{6,})$/.test(sameLineLeft) ||
        /^(?:tel|fax|phone|هاتف)\b/i.test(sameLineLeft))
    ) {
      continue;
    }

    if (sameLineLeft && isValidCompanyName(sameLineLeft)) {
      const cleanedSameLine = cleanCompanyName(sameLineLeft);
      if (isValidCompanyName(cleanedSameLine)) {
        candidateName = cleanedSameLine;
        blockLines.push(afterMatch);
      }
    }

    // Look ahead up to 14 lines belonging to this address/party block
    let consecutiveBlankLines = 0;
    for (let j = i + 1; j < Math.min(lines.length, i + 15); j++) {
      const nextRaw = stripBorderArtifacts(lines[j]);
      if (!nextRaw) {
        consecutiveBlankLines += 1;
        if (candidateName && blockLines.length > 0 && consecutiveBlankLines >= 2) break;
        if (consecutiveBlankLines >= 4) break;
        continue;
      }
      consecutiveBlankLines = 0;
      if (stopLabelRegex.test(nextRaw)) break;

      const nextLeft = stripRightColumnMetadata(nextRaw);
      if (!nextLeft) continue;
      if (isMetadataOrNoiseLine(nextLeft)) {
        // Stop if this starts another major section or shipment metadata line
        if (
          /^(?:consignee|importer|bill(?:ed)?\s*to|shipper|exporter|description|purpose\s*code|hs\s*code|total|grand\s*total|subtotal|gross\s*weight|net\s*weight|origin\s*port|destination\s*port|port\s*of|vessel|b\/l|bill\s*of\s*lading|packages?|container|etd|eta)/i.test(
            nextLeft
          )
        ) {
          break;
        }
        continue;
      }

      blockLines.push(nextLeft);
      if (!candidateName) {
        const cleanedNext = cleanCompanyName(nextLeft);
        if (isValidCompanyName(cleanedNext)) {
          candidateName = cleanedNext;
        }
      }
      if (candidateName && blockLines.length >= 6) break;
    }

    if (candidateName && isValidCompanyName(candidateName)) {
      return { name: candidateName, blockText: blockLines.join('\n') };
    }
  }

  return { name: null, blockText: '' };
}

const normArSearch = (input: string): string =>
  normalizeArabicNumerals(input || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase();

export function detectHeaderCategory(line: string): DocumentCategory | null {
  const t = stripBorderArtifacts(line);
  if (!t || t.length < 3 || t.length > 110) return null;
  const tn = normArSearch(t);
  if (/^(?:\d+[.)]\s*)?(?:saber\s+(?:shipment\s+)?conformity\s+certificate|saso\s+saber\s+certificate|scoc\b|pcoc\b|شهاده\s*(?:المطابقه\s*)?سابر)/i.test(tn)) {
    return 'saber_conformity';
  }
  if (/^(?:\d+[.)]\s*)?(?:eur\.?\s*1\s+(?:movement\s+)?certificate|rex\s+(?:origin\s+)?declaration|اقرار\s*منشا\s*يورو)/i.test(tn)) {
    return 'eur1_rex_declaration';
  }
  if (/^(?:\d+[.)]\s*)?(?:phytosanitary\s+certificate|quarantine\s+health\s+certificate|شهاده\s*(?:الصحه\s*النباتيه|الحجر\s*الزراعي))/i.test(tn)) {
    return 'phytosanitary_cert';
  }
  if (
    /^(?:\d+[.)]\s*)?(?:pre-?arrival\s+customs\s+declaration|customs\s+declaration|import\s+customs\s+declaration|export\s+customs\s+declaration|acid\s*\/?\s*nafeza(?:\s+declaration)?|mirsal\s*2?\s+declaration|fasah\s+declaration|single\s+administrative\s+document|(?:بيان|اقرار)\s*(?:جمركي|واردات\s*(?:ل)?(?:ال)?منطقه\s*(?:ال)?حره)|نموذج\s*رقم\s*(?:1|i)\s*\(?\s*م\.?\s*ح\s*\)?|الهي[يئ]ه\s*العامه\s*للاستثمار)/i.test(tn) ||
    /\bf[\s\-]*fzs[\s\/\-]*i?[\s\-]*0?2\b/i.test(tn)
  ) {
    return 'customs_declaration';
  }
  if (/^(?:\d+[.)]\s*)?(?:certificate\s+of\s+origin|arab\s+league\s+certificate\s+of\s+origin|non-preferential\s+origin\s+certificate|chamber\s+of\s+commerce\s+origin|شهاده\s*(?:ال)?منشا)/i.test(tn)) {
    return 'certificate_of_origin';
  }
  if (/^(?:\d+[.)]\s*)?(?:(?:ocean|master|house)?\s*bill\s+of\s+lading|air\s+waybill|sea\s+waybill|بوليصه\s*(?:ال)?شحن)/i.test(tn) || /\bbill\s+of\s+lading\b\s*(?:b[\/\|il1]l\s*no|to\s+be\s+used\s+with\s+charter)/i.test(tn) || /\bcode\s*name\s*:\s*["“]?congenbill/i.test(tn)) {
    return 'bill_of_lading';
  }
  if (/^(?:\d+[.)]\s*)?(?:packing\s+list|weight\s*(?:&|and)\s*packing\s+list|packing\s*&\s*weight\s+specification|(?:قا[يئ]مه|كشف|بيان)\s*(?:ال)?تعب[يئ]ه)/i.test(tn)) {
    return 'packing_list';
  }
  if (/^(?:\d+[.)]\s*)?(?:commercial\s+invoice|tax\s+invoice|proforma\s+invoice|service\s+invoice|فاتوره\s*(?:تجاريه|ضريبيه|بيع))/i.test(tn)) {
    return 'commercial_invoice';
  }
  return null;
}

/**
 * Identifies non-transactional pages inside combined PDFs (B/L reverse-side Terms &
 * Conditions boilerplate, Egyptian National ID, Tax Card, Power of Attorney & its
 * continuation pages, Commercial Registry) so they are NEVER misclassified as
 * Commercial Invoices or compared inside the Cross-Document Consistency Matrix.
 */
export function detectNonTransactionalPageReason(
  text: string
): DocumentSegment['nonTransactionalReason'] | null {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  const lower = raw.toLowerCase();

  // 1. B/L Reverse Side / Legal Terms & Conditions (e.g. CONGENBILL Edition 1994 reverse page)
  const blTermsHits = [
    /general\s+paramount\s+clause/,
    /hague[\s\-]*visby\s+rules|hague\s+rules/,
    /new\s+jason\s+clause/,
    /both[\s\-]*to[\s\-]*blame\s+collision\s+clause/,
    /york[\s\-]*antwerp\s+rules/,
    /belgian\s+commercial\s+code/,
    /for\s+particulars\s+of\s+cargo[\s\S]{0,60}see\s+overleaf/,
    /prior\s+to\s+loading\s+into\s+and\s+after\s+discharge\s+from\s+the\s+vessel/,
  ].filter((re) => re.test(lower)).length;
  const hasFrontBlValues =
    /\b(?:gross[\s\-]*weight|net[\s\-]*weight)\s*[:\-]?\s*[\d,]{4,}/i.test(raw) ||
    /\bport\s+of\s+loading\s*[:\-]?\s*[A-Za-z]{3,}/i.test(raw);
  if (blTermsHits >= 2 && !hasFrontBlValues) {
    return 'bl_terms_reverse';
  }

  const hasTransactionalCargoMarkers =
    /\b(?:commercial\s+invoice|bill\s+of\s+lading|packing\s+list|gross\s*weight|net\s*weight|port\s+of\s+loading|port\s+of\s+discharge|free\s*zone\s*(?:form|entry)|form\s*(?:no\.?\s*)?1|law\s*(?:no\.?\s*)?72)\b|نموذج\s*(?:رقم\s*)?(?:1|١)|إقرار\s*واردات\s*للمنطقة\s*الحرة|اقرار\s*واردات\s*للمنطقة\s*الحرة/i.test(
      raw
    );

  // 2. Power of Attorney (POA) & notarized continuation page (page 2 of 2)
  if (
    /توكيل\s*(?:رسمي|عام|جمركي)|مصلح[ةه]\s*الشهر\s*العقاري|موثق\s*بالعقود|بتخليص\s*و?\s*صرف\s*وسائل|التوقيع\s*و?\s*استلام\s*الشحنات|سددت\s*رسوم\s*هذه\s*الوثيق[ةه]|هذا\s*المحرر\s*يحتوي\s*على|مجتمعين\s*او\s*منفردين|power\s+of\s+attorney/i.test(
      raw
    ) &&
    !hasTransactionalCargoMarkers
  ) {
    return 'power_of_attorney';
  }

  // 3. Tax Card (البطاقة الضريبية)
  if (
    /البطاق[ةه]\s*الضريبي[ةه]|بطاق[ةه]\s*ضريبي[ةه]|مصلح[ةه]\s*الضرائب\s*المصري[ةه]|مأموري[ةه]\s*ضريبي[ةه]|ماموري[ةه]\s*ضريبي[ةه]|كود\s*النشاط|بدء\s*النشاط|يحظر\s*استخدام\s*هذه\s*البطاق[ةه]|this\s+card\s+should\s+be\s+used\s+by\s+the\s+tax\s*payer|tax\s*payer\s+or\s+his\s+legal\s+agent|nearest\s+tax\s+office|\b16395\b|\btax\s*card\b/i.test(
      raw
    ) &&
    !hasTransactionalCargoMarkers
  ) {
    return 'tax_card';
  }

  // 4. National ID card (بطاقة تحقيق الشخصية / الرقم القومي)
  if (
    /بطاق[ةه]\s*تحقيق\s*الشخصي[ةه]|بطاق[ةه]\s*(?:ال)?رقم\s*(?:ال)?قومي|البطاق[ةه]\s*ساري[ةه]\s*حتى|\bnational\s*id\b/i.test(
      raw
    ) &&
    !hasTransactionalCargoMarkers
  ) {
    return 'national_id';
  }

  // 5. Commercial Registry standalone & continuation pages (normalize ى/ي, ه/ة, أ/ا so OCR "تجارى" matches!)
  const normRaw = normArSearch(raw);
  const isEgyptianCommercialRegistry =
    /مستخرج\s*سجل\s*تجاري|الرقم\s*الموحد\s*للسجل\s*التجاري|الاداره\s*المركزيه\s*للسجل\s*التجاري|جهاز\s*تنميه\s*التجاره\s*الداخليه|وزاره\s*التموين\s*والتجاره\s*الداخليه|مكتب\s*سجل\s*تجاري|اسم\s*طالب\s*المستخرج|itda\.gov\.eg|اي\s*كشط\s*او\s*شطب\s*او\s*تعديل|عضو\s*مجلس\s*اداره.*ممثل\s*عن/i.test(
      normRaw
    ) ||
    (/سجل\s*تجاري\s*رقم|السجل\s*التجاري|\bcommercial\s+registr(?:y|ation)\b/i.test(normRaw) &&
      !hasTransactionalCargoMarkers);
  const hasRealShippingPayload =
    /\b(?:bill\s+of\s+lading|port\s+of\s+loading|port\s+of\s+discharge|gross[\s\-]*weight|net[\s\-]*weight)\b|إقرار\s*واردات\s*للمنطقة\s*الحرة|اقرار\s*واردات\s*للمنطقه\s*الحره/i.test(
      normRaw
    );
  if (isEgyptianCommercialRegistry && !hasRealShippingPayload) {
    return 'commercial_registry';
  }

  return null;
}

export function detectDocumentCategoryFromText(
  text: string,
  fileName: string = ''
): DocumentCategory | null {
  // Never misclassify entity/KYC/POA/tax-card pages as Commercial Invoices
  const nonTx = detectNonTransactionalPageReason(text);
  if (nonTx && nonTx !== 'bl_terms_reverse') {
    return null;
  }

  // 1. Prioritize explicit document headers in the first 5 non-empty lines so cross-references
  // like "Ref: Commercial Invoice INV-101" inside a Packing List or B/L do not misclassify it.
  const topLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 5);
  for (const line of topLines) {
    const headerCat = detectHeaderCategory(line);
    if (headerCat) return headerCat;
  }

  const combined = normArSearch(`${fileName} ${text}`);
  if (/saber|scoc|pcoc|saso|سابر|المطابقه/.test(combined)) {
    return 'saber_conformity';
  }
  if (/eur\.?1|rex|preferential origin|يورو/.test(combined)) {
    return 'eur1_rex_declaration';
  }
  if (/phytosanitary|health cert|حجر زراعي|صحه نباتيه/.test(combined)) {
    return 'phytosanitary_cert';
  }
  const hasGafiFreeZoneForm1 =
    /f[\s\-]*fzsn?[\s\/\-]*i?[\s\-]*0?2/.test(combined) ||
    /واردات\s*(?:ل)?(?:ال)?منطقه\s*(?:ال)?حره/.test(combined) ||
    /الحره\s*للمنطقه\s*واردات/.test(combined) ||
    /نموذج\s*(?:رقم\s*)?(?:1|i)\s*\(?\s*م\.?\s*ح/.test(combined) ||
    /الهي[يئ]ه\s*العامه\s*للاستثمار|و\s*المناطق\s*الحره|والمناطق\s*الحره|لمنطقه\s*حره|للمنطقه\s*الحره/.test(combined) ||
    /ترخيص\s*مزاول/.test(combined) ||
    /مقابل\s*ضمان\s*الهي/.test(combined) ||
    /بوليصه\s*التامين/.test(combined) ||
    /قانون\s*(?:رقم\s*)?72\s*(?:لسنه|\/|of)\s*2017|2310\s*(?:لسنه|\/)\s*2017/.test(combined) ||
    /اجمالي\s*الاوزان|الاوزان\s*اجمالي|القيمه\s*بالعمله\s*الاجنبيه|عدد\s*الطرود\s*و\s*انواعها/.test(combined) ||
    (/اسم\s*المشروع/.test(combined) && /بلد\s*المنشا/.test(combined));
  if (
    hasGafiFreeZoneForm1 ||
    /(?:customs\s+declaration|pre-?arrival\s+customs|nafeza|mirsal|fasah|acid\s*\/\s*nafeza|اقرار\s*جمركي|بيان\s*جمركي|نافذه)/.test(combined)
  ) {
    return 'customs_declaration';
  }
  if (/bill of lading|air waybill|sea waybill|congenbill|\bb[\/\|il1]l\s*no\.?|port of loading|port of discharge|بوليصه|ميناء الشحن|الباخره/.test(combined)) {
    return 'bill_of_lading';
  }
  if (/(?<!terephthalic\s)\bacid\b/.test(combined)) {
    return 'customs_declaration';
  }
  if (/certificate of origin|origin cert|شهاده منشا|شهاده المنشا|\bcoo\b/.test(combined)) {
    return 'certificate_of_origin';
  }
  if (/packing list|قا[يئ]مه تعب[يئ]ه|كشف تعب[يئ]ه|بيان تعب[يئ]ه|\bpkl\b/.test(combined)) {
    return 'packing_list';
  }
  if (/commercial invoice|tax invoice|service invoice|فاتوره تجاريه|فاتوره ضريبيه|\binv-?/.test(combined)) {
    return 'commercial_invoice';
  }
  if (/\binvoice\b|فاتوره/.test(combined)) {
    return 'commercial_invoice';
  }
  if (/msku|cmau|hlxu/.test(combined)) {
    return 'bill_of_lading';
  }
  return null;
}

export function extractFieldsFromText(rawText: string): Partial<ShipmentFields> {
  const sanitizedRaw = stripFontLicenseNoiseLines(rawText);
  if (!sanitizedRaw.trim()) {
    return {};
  }
  const text = normalizeArabicNumerals(sanitizedRaw);
  const extracted: Partial<ShipmentFields> = {};

  // Attempt JSON parse first if text looks like JSON
  const trimmed = text.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const obj = Array.isArray(parsed) ? parsed[0] : parsed;
      if (obj && typeof obj === 'object') {
        const keyMap: Record<string, keyof ShipmentFields> = {
          shipmentref: 'shipmentRef',
          ref: 'shipmentRef',
          blnumber: 'blNumber',
          bl_number: 'blNumber',
          vesselname: 'vesselName',
          vessel_name: 'vesselName',
          exportername: 'exporterName',
          exporter: 'exporterName',
          importername: 'importerName',
          importer: 'importerName',
          origincountry: 'originCountry',
          origin_country: 'originCountry',
          originport: 'originPort',
          port_of_loading: 'originPort',
          destinationcountry: 'destinationCountry',
          destination_country: 'destinationCountry',
          destination: 'destinationCountry',
          destinationport: 'destinationPort',
          port_of_discharge: 'destinationPort',
          incoterms: 'incoterms',
          hscode: 'hsCode',
          hs_code: 'hsCode',
          hs_codes: 'hsCode',
          purposecode: 'purposeCode',
          purpose_code: 'purposeCode',
          isserviceinvoice: 'isServiceInvoice',
          goodsdescriptionen: 'goodsDescriptionEn',
          commoditydescriptionen: 'goodsDescriptionEn',
          commoditydescription: 'goodsDescriptionEn',
          commodity_description: 'goodsDescriptionEn',
          servicedescription: 'goodsDescriptionEn',
          description: 'goodsDescriptionEn',
          goodsdescriptionar: 'goodsDescriptionAr',
          commoditydescriptionar: 'goodsDescriptionAr',
          invoicenumber: 'invoiceNumber',
          invoice_number: 'invoiceNumber',
          invoicedate: 'invoiceDate',
          invoicecurrency: 'invoiceCurrency',
          currency: 'invoiceCurrency',
          invoicetotal: 'invoiceTotal',
          total: 'invoiceTotal',
          packinglistvalue: 'packingListValue',
          grossweightkg: 'grossWeightKg',
          gross_weight_kg: 'grossWeightKg',
          grossweight: 'grossWeightKg',
          netweightkg: 'netWeightKg',
          net_weight_kg: 'netWeightKg',
          netweight: 'netWeightKg',
          packagescount: 'packagesCount',
          package_count: 'packagesCount',
          packages: 'packagesCount',
          containernumber: 'containerNumber',
          container: 'containerNumber',
          etddate: 'etdDate',
          etd: 'etdDate',
          etadate: 'etaDate',
          eta: 'etaDate',
          doccutoffdate: 'docCutoffDate',
          cutoff: 'docCutoffDate',
          acidorlc: 'acidOrLc',
          acid_or_lc: 'acidOrLc',
          acid: 'acidOrLc',
          freezoneformref: 'freeZoneFormRef',
          free_zone_form_ref: 'freeZoneFormRef',
        };
        for (const [k, v] of Object.entries(obj)) {
          const normKey = keyMap[k.toLowerCase().replace(/[^a-z0-9_]/g, '')];
          if (!normKey || v === undefined || v === null || v === '') continue;
          if (normKey === 'isServiceInvoice') {
            extracted.isServiceInvoice = Boolean(v);
          } else if (
            normKey === 'invoiceDate' ||
            normKey === 'etdDate' ||
            normKey === 'etaDate' ||
            normKey === 'docCutoffDate'
          ) {
            (extracted as Record<string, unknown>)[normKey] =
              normalizeDateToIso(String(v)) || String(v).trim();
          } else if (
            normKey === 'invoiceTotal' ||
            normKey === 'packingListValue' ||
            normKey === 'grossWeightKg' ||
            normKey === 'netWeightKg' ||
            normKey === 'packagesCount'
          ) {
            const num = parseDecimalAmount(v as string | number);
            if (num !== null) extracted[normKey] = num;
          } else if (normKey === 'hsCode' && Array.isArray(v)) {
            extracted.hsCode = v.map(String).join(', ');
          } else {
            (extracted as Record<string, unknown>)[normKey] = String(v).trim();
          }
        }
        if (Object.keys(extracted).length > 0) {
          return reviewAndSanitizeExtractedFields(extracted).cleaned;
        }
      }
    } catch {
      // Fall through to regex extraction
    }
  }

  const grab = (patterns: RegExp[]): string | null => {
    for (const pattern of patterns) {
      const m = text.match(pattern);
      if (m && m[1]) return m[1].trim();
    }
    return null;
  };

  const isValidRefToken = (val: string): boolean => {
    const cleaned = val.replace(/[.,;:\-]+$/, '').trim();
    if (!cleaned || cleaned.length < 3) return false;
    if (PLACEHOLDER_VALUE_REGEX.test(cleaned)) return false;
    if (/^(?:date|dated|no|num|number|lading|of|invoice|bill|ref|page|none|null|total|origin|port|shipper|consignee|رقم|تاريخ|فاتورة|بوليصة)$/i.test(cleaned)) {
      return false;
    }
    return /\d/.test(cleaned);
  };

  const blRaw = grab([
    /(?:(?:master|house|ocean)?\s*(?:b\/l|bl|bill\s+of\s+lading|waybill|awb)\s*(?:no\.?|num|number|#|ref)\s*[:\-=#.]*|\b(?:b\/l|bl)\s*[:=#]\s*|(?:رقم\s*(?:ال)?بوليصة(?:\s*الشحن)?|بوليصة\s*(?:شحن\s*)?رقم|رقم\s*السند)\s*[:\-=#.]*)\s*([A-Z]{2,6}[A-Z0-9\-/]{3,24}|[A-Z0-9][A-Z0-9\-/]{3,24})/i,
    /\b(AEU[A-Z0-9]{4,12}|MAEU[A-Z0-9\-]{4,14}|MSCU[A-Z0-9\-]{4,14}|BL-[A-Z0-9\-]{3,16})\b/i,
  ]);
  if (blRaw) {
    const cleanedBl = blRaw.replace(/[.,;]+$/, '').trim();
    if (isValidRefToken(cleanedBl)) {
      extracted.blNumber = cleanedBl;
    }
  }

  const isLegalVesselClause = (candidate: string): boolean =>
    /^(?:first|second|third|fourth|1st|2nd|3rd)?\s*(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)$/i.test(
      candidate.trim()
    ) ||
    /\b(?:while|cargo|charge|carrier|clause|liability|damage|loss|accordance|pursuant|thereof|hereinafter|contract|article|shall|may|renounce|paramount|collision|overleaf|freight|custody|another|prior\s+to|after\s+discharge|hague|jason|york-antwerp|behalf|master|owner|charter|has\s+signed|signed\s+the|signed|witness|whereof|tenor|said\s+vessel|bills?\s+of\s+lading|hereby|accomplished|void|number\s+of|indicated\s+below|date\s+any)\b/i.test(
      candidate
    );

  const sanitizeVesselCandidate = (rawVal: string): string =>
    rawVal
      .split(/\n|\||\bvoyage\b|\bvoy\.|\bpol\b|\bpod\b|\bport\s*of\b|\bseaport\b|\bulsan\b|\bbusan\b|\balexandria\b|\bsokhna\b|\bdamietta\b|\bjeddah\b|\bjebel\s+ali\b|\bcapt\.?\b|[~—–_]{2,}|\s{2,}|رحلة|ميناء/i)[0]
      .replace(/[.,;:\-]+$/, '')
      .trim();

  const vesselPatterns: RegExp[] = [
    // Explicit separator (e.g. "Vessel: MV ANATOLIAN EAGLE", "اسم شركة الطيران/السفينة: MV ANATOLIAN EAGLE")
    /(?:vessel(?:\s*name)?(?:\s*\/\s*voyage)?|ocean\s*vessel|carrying\s*vessel|اسم\s*(?:شركة\s*الطيران\s*\/\s*)?(?:الباخرة|السفينة|المركب))\s*[:\-=;|]+\s*([A-Za-z0-9\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF\s.\-/]{2,55})/gi,
    // Line-start label with optional newline (e.g. CONGENBILL "Vessel\nMV. ANATOLIAN EAGLE")
    /(?:^|\n)\s*(?:vessel(?:\s*name)?(?:\s*\/\s*voyage)?|ocean\s*vessel|carrying\s*vessel)\s*(?:\n\s*|\s+)([A-Za-z0-9\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF\s.\-/]{2,55})/gi,
    // Explicit M/V or MV. vessel prefix anywhere (e.g. "MV. ANATOLIAN EAGLE")
    /\b((?:M\/V|MV\.?)\s+[A-Z][A-Z0-9\s.\-]{2,40})/gi,
  ];
  for (const pat of vesselPatterns) {
    let foundVessel: string | null = null;
    for (const m of text.matchAll(pat)) {
      if (!m[1]) continue;
      const cleanVessel = sanitizeVesselCandidate(m[1]);
      if (
        cleanVessel.length >= 3 &&
        cleanVessel.split(/\s+/).length <= 6 &&
        !isLegalVesselClause(cleanVessel) &&
        !PLACEHOLDER_VALUE_REGEX.test(cleanVessel) &&
        !isMetadataOrNoiseLine(cleanVessel) &&
        !/^\d+$/.test(cleanVessel)
      ) {
        foundVessel = cleanVessel;
        break;
      }
    }
    if (foundVessel) {
      extracted.vesselName = foundVessel;
      break;
    }
  }

  const acidOrLcRaw = grab([
    /(?:acid\s*(?:no\.?|num|number|#)|nafeza\s*acid|l\/c\s*(?:no\.?|#)|letter\s+of\s+credit\s*(?:no\.?|#)?|رقم\s*(?:acid|الاعتماد|التسجيل\s*المسبق))\s*[:\-=#.]*\s*([A-Z0-9][A-Z0-9\-/]{5,28})/i,
  ]);
  if (acidOrLcRaw && isValidRefToken(acidOrLcRaw)) {
    extracted.acidOrLc = acidOrLcRaw.trim();
  }

  const normTextForGafi = normArSearch(text);
  const gafiFormMatch = text.match(/\b(F[\s\-]*FZS[\s\/\-]*I?[\s\-]*\d{2}[\s\-]*\d{2})\b/i);
  const gafiFormCode = gafiFormMatch
    ? gafiFormMatch[1].replace(/\s+/g, '').toUpperCase().replace(/^F-?FZS\/?I?-?(\d{2})-?(\d{2})$/, 'F-FZS/I-$1-$2')
    : undefined;
  const gafiSerial = normTextForGafi.match(/رقم\s*مسلسل(?:\s*عام)?\s*[:\-=#.]*\s*(\d{3,8})/i)?.[1];
  const fzRefRaw = grab([
    /(?:(?:free\s*zone\s*|gafi\s*)?form\s*(?:no\.?|ref|#)|رقم\s*نموذج(?:\s*المنطقة\s*الحرة)?)\s*[:\-=#.]+\s*([A-Z0-9][A-Z0-9\-/]{2,26})/i,
    /(?:free\s*zone\s*form\s*(?:no\.?|ref|#)?|form\s*(?:no\.?|#)?\s*1(?:\s*free\s*zone)?|gafi\s*form\s*(?:no\.?|ref)?|استمارة\s*(?:١|1)\s*منطقة\s*حرة|إخطار\s*استيراد\s*منطقة\s*حرة)\s*[:\-=#.]+\s*([A-Z0-9][A-Z0-9\-/]{2,26})/i,
  ]);
  const isGafiForm1Doc =
    Boolean(gafiFormCode) ||
    /\b(?:form\s*(?:no\.?\s*)?1\b.*\bfree\s*zone|law\s*(?:no\.?\s*)?72\s*(?:of\s*|\/)?\s*2017.*form\s*1)\b|استماره\s*1.*منطقه\s*حره|نموذج\s*(?:رقم\s*)?1\s*\(?\s*م\.?\s*ح|واردات\s*(?:ل)?(?:ال)?منطقه\s*(?:ال)?حره|الهي[يئ]ه\s*العامه\s*للاستثمار|ترخيص\s*مزاول|قانون\s*(?:رقم\s*)?72\s*(?:لسنه|\/)\s*2017|2310\s*(?:لسنه|\/)\s*2017/i.test(
      normTextForGafi
    );
  if (gafiFormCode) {
    extracted.freeZoneFormRef = gafiSerial ? `${gafiFormCode} #${gafiSerial}` : gafiFormCode;
  } else if (fzRefRaw && fzRefRaw.length >= 3 && !PLACEHOLDER_VALUE_REGEX.test(fzRefRaw)) {
    extracted.freeZoneFormRef = fzRefRaw.trim();
  } else if (isGafiForm1Doc) {
    extracted.freeZoneFormRef = gafiSerial ? `FORM-1-LAW-72-2017 #${gafiSerial}` : 'FORM-1-LAW-72-2017';
  }

  const ref = grab([/(?:shipment\s*ref|reference|المرجع)\s*[:\-=]\s*([A-Z0-9\-/]{4,})/i]);
  if (ref && isValidRefToken(ref)) extracted.shipmentRef = ref;

  const inv = grab([
    /(?:invoice\s*(?:no|num|number|#)|inv\.?\s*(?:no|num|#)|(?:رقم\s*(?:ال)?فاتورة|فاتورة\s*(?:تجارية\s*)?رقم))\s*[:\-=#.]*\s*([A-Z0-9][A-Z0-9\-/]{2,24})/i,
    /\b(INV[-/]?\d{2,6}[-/]\d{1,6})\b/i,
  ]);
  if (inv && isValidRefToken(inv)) {
    extracted.invoiceNumber = inv.replace(/[.,;]+$/, '').trim();
    if (!extracted.shipmentRef) {
      extracted.shipmentRef = extracted.invoiceNumber;
    }
  }

  // Hard reject POS receipt & unparsed font-license streams when zero core shipment keys exist
  const hasCoreKey = Boolean(
    extracted.blNumber ||
      extracted.freeZoneFormRef ||
      extracted.invoiceNumber ||
      extracted.vesselName
  );
  if ((hasPosReceiptNoise(rawText) || hasFontStreamNoise(rawText)) && !hasCoreKey) {
    return {};
  }

  const arabicMonthAlt = Object.keys(ARABIC_GREGORIAN_MONTHS)
    .sort((a, b) => b.length - a.length)
    .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
  const dateValueToken =
    `([0-9Oo]{1,4}\\s*[\\/\\.\\-]\\s*[0-9Oo]{1,2}\\s*[\\/\\.\\-]\\s*[0-9Oo]{2,4}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?[\\s,]+\\d{4}|\\d{1,2}(?:st|nd|rd|th)?[\\s\\-\\/]+[A-Za-z]{3,9}\\.?[\\s,\\-\\/]+\\d{4}|\\d{1,2}[\\s,\\-\\/]+(?:${arabicMonthAlt})[\\s,\\-\\/]+\\d{4})`;

  const isNonInvoiceDateLine = (line: string): boolean =>
    /\b(?:shipped\s+on\s+board|on\s+board(?:\s+date)?|laden\s+on\s+board|b\/l\s*date|bill\s+of\s+lading\s+date|payment\s*(?:date|time|due)|due\s*date|value\s*date|maturity\s*date|settlement\s*date|etd|eta|cutoff)\b|تاريخ\s*(?:الشحن\s+على\s+ظهر|السداد|الاستحقاق|الدفع|الوصول)/i.test(
      line
    );

  // Explicit invoice/issue date patterns first
  const explicitInvoiceDatePatterns: RegExp[] = [
    new RegExp(
      `(?:invoice\\s*date|inv\\.?\\s*date|date\\s*of\\s*issue|issue\\s*date|issued?\\s*(?:on|date)|تاريخ\\s*(?:ال)?فاتورة|تاريخ\\s*الإصدار|تاريخ\\s*التحرير|بتاريخ)\\s*[:\\-=;|.]*\\s*${dateValueToken}`,
      'gi'
    ),
  ];
  for (const pat of explicitInvoiceDatePatterns) {
    let matchedIso: string | null = null;
    for (const m of text.matchAll(pat)) {
      const candidateIso = normalizeDateToIso(m[1]);
      if (candidateIso) {
        matchedIso = candidateIso;
        break;
      }
    }
    if (matchedIso) {
      extracted.invoiceDate = matchedIso;
      break;
    }
  }

  // Fallback date patterns ONLY on lines that are NOT shipping/on-board/payment timestamps
  if (!extracted.invoiceDate) {
    const safeLinesText = text
      .split(/\r?\n/)
      .filter((line) => !isNonInvoiceDateLine(line))
      .join('\n');
    const fallbackDatePatterns: RegExp[] = [
      new RegExp(`\\b(?:Date|Dated|التاريخ|حرر\\s*في)\\b\\s*[:\\-=;|.]*\\s*${dateValueToken}`, 'gi'),
      /\b(\d{1,2}\s*[\/\.\-]\s*\d{1,2}\s*[\/\.\-]\s*20\d{2})\b/g,
      /\b(20\d{2}[\/\.\-]\d{1,2}[\/\.\-]\d{1,2})\b/g,
      /\b((?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?\s+\d{1,2}(?:st|nd|rd|th)?[\s,]+\d{4})\b/gi,
      /\b(\d{1,2}(?:st|nd|rd|th)?[\s\-\/]+(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.?[\s,\-\/]+\d{4})\b/gi,
      new RegExp(`(\\d{1,2}[\\s,\\-\\/]+(?:${arabicMonthAlt})[\\s,\\-\\/]+20\\d{2})`, 'g'),
    ];
    for (const pat of fallbackDatePatterns) {
      let matchedIso: string | null = null;
      for (const m of safeLinesText.matchAll(pat)) {
        const candidateIso = normalizeDateToIso(m[1]);
        if (candidateIso) {
          matchedIso = candidateIso;
          break;
        }
      }
      if (matchedIso) {
        extracted.invoiceDate = matchedIso;
        break;
      }
    }
  }

  const purposeRaw = grab([
    /(?:purpose\s*code|rbi\s*purpose\s*code|service\s*code|رمز\s*الغرض)\s*[:\-=#;|]*\s*([PS]\s*[0O\d]{4})/i,
    /\b([PS][01]\d{3})\b/,
  ]);
  if (purposeRaw) {
    const compactPurpose = purposeRaw.replace(/\s+/g, '').toUpperCase();
    // Fix common OCR confusion of letter O for digit 0 in codes like P0802
    const normPurpose = compactPurpose.charAt(0) + compactPurpose.slice(1).replace(/O/g, '0');
    if (/^[PS]\d{4}$/.test(normPurpose)) {
      extracted.purposeCode = normPurpose;
    }
  }

  const hs = grab([
    /(?:hs\s*code|hsn\s*code|tariff(?:\s*code)?|الرمز\s*المنسق|البند\s*الجمركي|التعريفة\s*الجمركية)\s*[:\-=;|]*\s*(\d{4}(?:[\s.]\d{2,4}){1,2}|\d{6,10})/i,
  ]);
  if (hs) {
    const normHs = hs.replace(/\s+/g, '.').replace(/\.+/g, '.').trim();
    const digitsOnly = normHs.replace(/\D/g, '');
    if (digitsOnly.length >= 6 && digitsOnly.length <= 12) {
      extracted.hsCode = normHs;
    }
  }

  // Party block extraction (handles two-column headers, box borders & multi-line addresses without Invoice no / OCR noise leakage)
  const importerBlock = extractPartyBlock(
    text,
    /(?:(?:consignee|importer(?:\s*name)?|bill(?:ed)?\s*to|client|customer|buyer|sold\s*to)\b|المستورد|اسم\s*المستورد|المرسل\s*(?:إليه|اليه)|المشتري)(?=\s|[:\-=;|]|$)/i,
    /^(?:shipper|exporter|description|particulars|service\s*details|purpose\s*code|hs\s*code|total|grand\s*total|subtotal|payment\s*terms|origin\s*port|destination\s*port|gross\s*weight|net\s*weight|الشاحن|المصدر|وصف\s*البضاعة|الإجمالي|ميناء|الوزن)/i
  );
  if (importerBlock.name && isValidCompanyName(importerBlock.name)) {
    extracted.importerName = importerBlock.name;
  }

  const exporterBlock = extractPartyBlock(
    text,
    /(?:(?:shipper\s*[\/\\|\-&]?\s*exporter|exporter\s*[\/\\|\-&]?\s*shipper|exporter(?:\s*name)?|shipper|supplier|vendor|seller|billed\s*by|issued\s*by)\b|المصدر|اسم\s*المصدر|الشاحن|المورد|البائع)(?=\s|[:\-=;|]|$)/i,
    /^(?:consignee|importer|bill(?:ed)?\s*to|client|customer|buyer|sold\s*to|description|particulars|purpose\s*code|hs\s*code|total|grand\s*total|origin\s*port|destination\s*port|gross\s*weight|net\s*weight|المستورد|المرسل\s*(?:إليه|اليه)|وصف\s*البضاعة|الإجمالي|ميناء|الوزن)/i
  );
  if (exporterBlock.name && isValidCompanyName(exporterBlock.name)) {
    extracted.exporterName = exporterBlock.name;
  } else {
    // Heuristic for header company name on standard/two-column invoice layouts
    const lines = text
      .split(/\r?\n/)
      .map((l) => stripRightColumnMetadata(l))
      .filter((l) => l.length >= 4 && l.length <= 90 && !isMetadataOrNoiseLine(l));
    const companyLine = lines
      .slice(0, 15)
      .find(
        (l) =>
          l !== extracted.importerName &&
          (/\b(?:Pvt\.?\s*Ltd\.?|Private\s+Limited|Ltd\.?|Limited|LLC|Inc\.?|Corp\.?|GmbH|Solutions|Technologies|Systems|Industries|Consultants|Consulting|Services|Exports|Group|S\.A\.E\.)\b/i.test(l) || /(?:شركة|مؤسسة|مصنع)\s+\S+/.test(l))
      );
    if (companyLine) {
      const cleanedCompany = cleanCompanyName(companyLine);
      if (isValidCompanyName(cleanedCompany) && cleanedCompany !== extracted.importerName) {
        extracted.exporterName = cleanedCompany;
      }
    }
  }

  const cleanPortCandidate = (rawPort: string): string => {
    const noBidi = rawPort.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
    let p = stripBorderArtifacts(noBidi)
      // If two-column CONGENBILL row leaked vessel name before port ("MV. ANATOLIAN EAGLE ~~ ULSAN SEAPORT IN SOUTH KOREA")
      .replace(/^(?:M\/V|MV\.?)\s+[A-Z0-9.\- ]{3,35}[\s~—–_]+(?=[A-Z]{3,}\s+(?:SEA)?PORT\b|\bULSAN\b|\bBUSAN\b|\bPORT\s+SAID\b|\bSOKHNA\b|\bALEXANDRIA\b|\bDAMIETTA\b|\bJEDDAH\b|\bJEBEL\b)/i, '')
      .replace(/^(?:M\/V|MV\.?)\s+[A-Z0-9.\- ]{3,35}(?:[~—–_]{2,}|\s{2,})/i, '')
      // Trim trailing column headers / watermarks / trailing garbage markers
      .split(/\s*(?:\||port\s*of\s*(?:discharge|loading)|fort\s*of\s*discharge|second\s+original|first\s+original|third\s+original|shipper'?s?\s+description|\bvessel\b|بلد\s*المنشأ|بلد\s*المنشا|ميناء\s*(?:الوصول|الشحن|التفريغ))/i)[0]
      .replace(/[~—–_]{2,}/g, ' ')
      .replace(/[.,;:\-]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    // Strip trailing stray lowercase Latin OCR garbage attached to Arabic port names (e.g. "ميناء بورسعيد epee ge")
    if (/^[\u0600-\u06FF\s]+(?:\s+[a-z]{1,6})+$/i.test(p) && !/\b[A-Z]{5}\b/.test(p)) {
      p = p.replace(/(?:\s+[a-z]{1,6})+$/, '').trim();
    }
    // Strip trailing Arabic/digit/short-noise OCR fragments stuck after Latin port names (e.g. "ULSAN يلد TTC", "ULSAN ااا ا 0-0")
    if (/^[A-Za-z][A-Za-z\s,.\-]*\s+[\u0600-\u06FF]/.test(p)) {
      p = p.replace(/\s+[\u0600-\u06FF].*$/, '').trim();
    }
    // Trim common OCR bleed after country name on CONGENBILL (e.g. "PORT SAID EGYPTET" -> "PORT SAID EGYPT", "ULSAN, SOUTH KOREA ST 0 NSESE..." -> "ULSAN, SOUTH KOREA")
    p = p
      .replace(/\b(EGYPT)[A-Z]{1,3}$/i, '$1')
      .replace(/\b(SOUTH\s+KOREA|KOREA|EGYPT)\s+[A-Z0-9\s]{2,}$/i, '$1')
      .trim();
    return p;
  };

  const isBoilerplatePortClause = (port: string): boolean => {
    const p = port.trim();
    if (
      /\b(?:apparent\s+good|good\s+order|order\s+and\s+condition|in\s+apparent|on\s+board|for\s+carriage|or\s+so\s+near|so\s+near\s+there|safely\s+get|goods\s+specified|specified\s+above|weight,?\s*measure|condition,?\s*contents|value\s+unknown|witness\s+whereof|has\s+signed|see\s+overleaf|carrier|vessel\s+for|clause|shall\s+apply)\b/i.test(
        p
      )
    ) {
      return true;
    }
    // No real port name begins with an English preposition/conjunction from a sentence fragment
    if (/^(?:in|on|at|or|to|for|from|and|the|as|by|of|with|shall|may|she|which|where)\s+/i.test(p)) {
      return true;
    }
    return false;
  };

  const isValidPortCandidate = (port: string): boolean => {
    if (!port || port.length < 3) return false;
    if (PLACEHOLDER_VALUE_REGEX.test(port) || isMetadataOrNoiseLine(port)) return false;
    if (isBoilerplatePortClause(port)) return false;
    // Reject bare generic label words like "ميناء" or "port" and clipped B/L watermark stamps ("FIRST ORIG", "THIRD ORIGINAL", "FIR G")
    const pNorm = normArSearch(port);
    if (
      /^(?:ميناء|الميناء|مرفا|مطار|وصول|شحن|تفريغ|port|seaport|airport|harbor|harbour|loading|discharge)$/i.test(pNorm) ||
      /^(?:first|second|third|fourth|1st|2nd|3rd|fir)\s*(?:orig(?:inal|\.)?|g|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)?$/i.test(port.trim()) ||
      /^(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)$/i.test(port.trim())
    ) {
      return false;
    }
    // Never accept company legal suffixes as a port (e.g. "YESTER COMPANY S.A.E." from "POLYESTER")
    if (/\b(?:s\.?a\.?e\.?|l\.?l\.?c\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|company|gmbh|pvt\.?)\b/i.test(port)) {
      return false;
    }
    if (/^(?:m\/?v\.?|ss\.?)\s+[a-z0-9\s.\-]+$/i.test(port) && !/\b(?:port|seaport|ulsan|busan|said|sokhna|alexandria|damietta|jeddah|jebel|shanghai|singapore|rotterdam|antwerp)\b/i.test(port)) {
      return false;
    }
    return /[A-Za-z\u0600-\u06FF]{3,}/.test(port);
  };

  const grabFirstValidPort = (patterns: RegExp[]): string | null => {
    for (const pat of patterns) {
      const globalPat = new RegExp(pat.source, pat.flags.includes('g') ? pat.flags : `${pat.flags}g`);
      for (const m of text.matchAll(globalPat)) {
        if (!m[1]) continue;
        // Skip mid-sentence boilerplate matches like "SHIPPED at the Port of loading" or "for carriage to the Port of Discharge"
        const before = text.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
        if (/\b(?:at\s+the|to\s+the|from\s+the|into\s+the|carriage\s+to\s+the)\s*$/i.test(before)) {
          continue;
        }
        const cleanPort = cleanPortCandidate(m[1]);
        if (isValidPortCandidate(cleanPort)) {
          return cleanPort;
        }
      }
    }
    return null;
  };

  // Ports first so Port of Loading / Port of Discharge inform origin/destination BEFORE noisy header/bank blocks
  const foundDestPort = grabFirstValidPort([
    /(?:destination\s*port|[pf]ort\s*of\s*discharge|discharge\s*port|ميناء\s*(?:الوصول|التفريغ)|جهة\s*الوصول)\s*[:\-=;|]+\s*([^\n;]{3,65})/i,
    /(?:destination\s*port|[pf]ort\s*of\s*discharge|discharge\s*port|ميناء\s*(?:الوصول|التفريغ)|جهة\s*الوصول)[ \t]*(?:\n[ \t]*|[ \t]+)([^\n;]{3,65})/i,
    // Look onto next line when header line carries OCR stamp/border noise (e.g. "Fort of discharge FIR G\nPORT SAID EGYPT")
    /(?:destination\s*port|[pf]ort\s*of\s*discharge|discharge\s*port)[^\n]*\n[ \t]*([^\n;]{3,65})/i,
    // RTL visual-order fallback: "بور سعيد ميناء الوصول"
    /(?:^|\n|\|)\s*(?:شركة\s*)?([A-Za-z\u0600-\u06FF ]{3,35}?)\s+ميناء\s*(?:الوصول|التفريغ)\s*[:\-=;|]?/i,
  ]);
  if (foundDestPort) {
    extracted.destinationPort = foundDestPort;
  }

  const foundOriginPort = grabFirstValidPort([
    /(?:origin\s*port|[pf]ort\s*of\s*loading|loading\s*port|ميناء\s*(?:الشحن|التحميل|التصدير)|جهة\s*الشحن)\s*[:\-=;|]+\s*([^\n;]{3,65})/i,
    /(?:origin\s*port|[pf]ort\s*of\s*loading|loading\s*port|ميناء\s*(?:الشحن|التحميل|التصدير)|جهة\s*الشحن)[ \t]*(?:\n[ \t]*|[ \t]+)([^\n;]{3,65})/i,
    // Look onto next line when header line carries OCR noise (e.g. "Vessel Port of loading 8 أ AL\nMV. ANATOLIAN EAGLE ~~ ULSAN, SOUTH KOREA")
    /(?:origin\s*port|[pf]ort\s*of\s*loading|loading\s*port)[^\n]*\n[ \t]*([^\n;]{3,85})/i,
    // RTL visual-order fallback: "ULSAN ميناء الشحن:"
    /(?:^|\n|\|)\s*([A-Z][A-Za-z ]{2,28})\s+(?:الشحن|التحميل)\s*[:\-=;|]*\s*ميناء/i,
    /(?:^|\n|\|)\s*([A-Z][A-Za-z ]{2,28})\s+ميناء\s*(?:الشحن|التحميل)/i,
  ]);
  if (foundOriginPort) {
    extracted.originPort = foundOriginPort;
  }

  // Country of Origin (explicit label first, then Port of Loading, then Shipper/Exporter block, then top header lines)
  const originCountryRaw = grab([
    /(?:country\s*of\s*origin|origin\s*country|بلد\s*المنشأ|بلد\s*المنشا|دولة\s*المنشأ|دولة\s*المنشا)\s*[:\-=;|]*\s*([^\n|;]{2,45})/i,
    /\borigin\s*[:\-=;|]+\s*([^\n|;]{2,45})/i,
    // RTL visual-order fallback: "كوريا الجنوبية المنشا: بلد"
    /([\u0600-\u06FF]{3,}(?:\s+[\u0600-\u06FF]{3,})?)\s+(?:المنش[أا]|المنشا)\s*[:\-=;|]*\s*(?:بلد|دول[ةه])/i,
  ]);
  if (originCountryRaw) {
    const candidate = stripRightColumnMetadata(originCountryRaw).split(/[,\n|]/)[0].trim();
    const detected = findCountryInText(candidate);
    if (detected) {
      extracted.originCountry = detected;
    } else if (!isMetadataOrNoiseLine(candidate) && !PLACEHOLDER_VALUE_REGEX.test(candidate) && candidate.length >= 3 && !/\d{3,}/.test(candidate)) {
      extracted.originCountry = candidate;
    }
  }
  if (!extracted.originCountry && extracted.originPort) {
    const countryFromPort = findCountryInText(extracted.originPort);
    if (countryFromPort) extracted.originCountry = countryFromPort;
  }
  if (!extracted.originCountry && exporterBlock.blockText) {
    const originFromBlock = findCountryInText(exporterBlock.blockText);
    if (originFromBlock) extracted.originCountry = originFromBlock;
  }
  if (!extracted.originCountry) {
    const headerLines = text.split(/\r?\n/).slice(0, 12);
    const consigneeIdx = headerLines.findIndex((l) =>
      /\b(?:consi[gq]n|importer|bill(?:ed)?\s*to|client|customer|buyer|sold\s*to|notify|to\s+the\s+order|port\s*of\s*discharge|tax\s*id|vat\s*no)\b|المستورد|المرسل\s*(?:إليه|اليه)|ميناء\s*الوصول/i.test(
        stripBorderArtifacts(l)
      )
    );
    const rawSlice = consigneeIdx > 0 ? headerLines.slice(0, consigneeIdx) : consigneeIdx === 0 ? [] : headerLines.slice(0, 6);
    const safeOriginLines = rawSlice
      .map((l) => stripRightColumnMetadata(l))
      .filter(
        (l) =>
          !/\b(?:consi[gq]n|importer|notify|to\s+the\s+order|port\s*of\s*discharge|port\s*said|sokhna|alexandria|suez|tax\s*id|vat\s*no|private\s+free\s+zone)\b|ميناء\s*الوصول|بور\s*سعيد|بورسعيد|السويس/i.test(
            l
          )
      );
    const originFromHeader = findCountryInText(safeOriginLines.join('\n'));
    if (originFromHeader) extracted.originCountry = originFromHeader;
  }

  // Destination Country (explicit label first, then Port of Discharge, then bank-stripped Consignee/Notify block)
  const destCountryRaw = grab([
    /(?:destination\s*country|country\s*of\s*destination|بلد\s*الوصول|دولة\s*الوصول|الوجهة)\s*[:\-=;|]*\s*([^\n|;]{2,45})/i,
    /\b(?:destination|ship\s*to|deliver\s*to)\s*[:\-=;|]+\s*([^\n|;]{2,45})/i,
  ]);
  if (destCountryRaw) {
    const candidate = stripRightColumnMetadata(destCountryRaw).split(/[,\n|]/)[0].trim();
    const isLegalDestClause = /\b(?:shall|apply|overleaf|etc|see|clause|article|contract|code)\b/i.test(candidate);
    if (!isLegalDestClause && !isMetadataOrNoiseLine(candidate) && !PLACEHOLDER_VALUE_REGEX.test(candidate)) {
      const detected = findCountryInText(candidate);
      if (detected) {
        extracted.destinationCountry = detected;
      } else if (candidate.length >= 3 && !/\//.test(candidate) && !/\d{3,}/.test(candidate)) {
        extracted.destinationCountry = candidate;
      }
    }
  }
  if (!extracted.destinationCountry && extracted.destinationPort) {
    const countryFromPort = findCountryInText(extracted.destinationPort);
    if (countryFromPort) extracted.destinationCountry = countryFromPort;
  }
  if (!extracted.destinationCountry && importerBlock.blockText) {
    const destFromConsignee = findDestinationCountryFromBlock(
      importerBlock.blockText,
      extracted.originCountry
    );
    if (destFromConsignee) extracted.destinationCountry = destFromConsignee;
  }
  if (!extracted.destinationCountry) {
    const allLines = text.split(/\r?\n/);
    const cIdx = allLines.findIndex((l) =>
      /\b(?:consignee|importer|bill(?:ed)?\s*to|notify\s*(?:party|address))\b|المستورد|المرسل\s*(?:إليه|اليه)/i.test(stripBorderArtifacts(l))
    );
    if (cIdx >= 0) {
      const sliceLines: string[] = [];
      for (let k = cIdx + 1; k < Math.min(allLines.length, cIdx + 10); k++) {
        const left = stripRightColumnMetadata(allLines[k]);
        if (!left) continue;
        if (/^(?:description|purpose\s*code|hs\s*code|total|grand\s*total|subtotal|وصف\s*البضاعة|الإجمالي)/i.test(left)) {
          break;
        }
        sliceLines.push(left);
      }
      const destFromSlice = findDestinationCountryFromBlock(
        sliceLines.join('\n'),
        extracted.originCountry
      );
      if (destFromSlice) extracted.destinationCountry = destFromSlice;
    }
  }
  // Never blindly mirror originCountry into destinationCountry when Consignee specifies a distinct destination country
  if (
    extracted.destinationCountry &&
    extracted.originCountry &&
    extracted.destinationCountry.toLowerCase() === extracted.originCountry.toLowerCase()
  ) {
    const distinctDest =
      findDestinationCountryFromBlock(importerBlock.blockText, extracted.originCountry) ||
      (() => {
        const allLines = text.split(/\r?\n/);
        const cIdx = allLines.findIndex((l) =>
          /\b(?:consignee|importer|bill(?:ed)?\s*to|notify\s*(?:party|address))\b|المستورد|المرسل\s*(?:إليه|اليه)/i.test(stripBorderArtifacts(l))
        );
        if (cIdx < 0) return null;
        return findDestinationCountryFromBlock(
          allLines.slice(cIdx + 1, cIdx + 10).join('\n'),
          extracted.originCountry
        );
      })();
    if (distinctDest && distinctDest.toLowerCase() !== extracted.originCountry.toLowerCase()) {
      extracted.destinationCountry = distinctDest;
    }
  }

  const incoterm = grab([
    /(?:incoterms?|شروط\s*التسليم|شرط\s*التسليم)\s*[:\-=]?\s*\b(FOB|CIF|CFR|EXW|DDP|DAP|FCA|CIP)\b/i,
  ]);
  if (incoterm) extracted.incoterms = incoterm.toUpperCase();

  const currency = grab([
    /(?:currency|العملة)\s*[:\-=]?\s*\b(USD|EUR|SAR|AED|EGP|GBP|INR)\b/i,
    /\b(USD|EUR|SAR|AED|EGP|GBP|INR)\s*[\d,.]+/i,
    /[\d,.]+\s*\b(USD|EUR|SAR|AED|EGP|GBP|INR)\b/i,
  ]);
  const normArCurrency = normArSearch(text);
  if (currency) {
    extracted.invoiceCurrency = currency.toUpperCase();
  } else if (/(?:دولار|اولار)(?:\s*(?:امريكي|امريقي))?|(?:امريكي|امريقي)\s*(?:دولار|اولار)|\$/.test(normArCurrency)) {
    extracted.invoiceCurrency = 'USD';
  } else if (/يورو|€/.test(normArCurrency)) {
    extracted.invoiceCurrency = 'EUR';
  } else if (/جنيه\s*استرليني|£/.test(normArCurrency)) {
    extracted.invoiceCurrency = 'GBP';
  } else if (/جنيه(?:\s*مصري)?/i.test(normArCurrency)) {
    extracted.invoiceCurrency = 'EGP';
  } else if (/ريال(?:\s*سعودي)?/i.test(normArCurrency)) {
    extracted.invoiceCurrency = 'SAR';
  } else if (/درهم(?:\s*اماراتي)?/i.test(normArCurrency)) {
    extracted.invoiceCurrency = 'AED';
  } else if (/₹/.test(text)) {
    extracted.invoiceCurrency = 'INR';
  }

  // Extract Gross & Net Weights FIRST so invoiceTotal / GAFI Form 1 fallback NEVER confuses weights with currency value
  const grossRaw = grab([
    /(?:gross[\s\-]*weight|g\.?\s*w\.?|الوزن\s*القائم|الوزن\s*الإجمالي|الوزن\s*الاجمالي|إجمالي\s*الوزن|(?<!ال)\bقائم\b)\s*[:\-=;|]*\s*([^\n;]{1,30})/i,
  ]);
  if (grossRaw) {
    const val = parseWeightAmountKg(grossRaw);
    if (val !== null) extracted.grossWeightKg = val;
  }

  const netRaw = grab([
    /(?:net[\s\-]*weight|n\.?\s*w\.?|الوزن\s*الصافي|صافي\s*الوزن|(?<!ال)\bصافي\b(?!\s*القيمة))\s*[:\-=;|]*\s*([^\n;]{1,30})/i,
  ]);
  if (netRaw) {
    const val = parseWeightAmountKg(netRaw);
    if (val !== null) extracted.netWeightKg = val;
  }

  // GAFI Form 1 Arabic table fallback: "صافي  قائم" row followed by two decimal weights, or row with "إجمالي الأوزان"
  if (extracted.netWeightKg === undefined || extracted.grossWeightKg === undefined) {
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const hasTotalsLabel = /إجمالي\s*الأوزان|اجمالي\s*الاوزان/.test(line);
      const hasPairHeader = /صافي/.test(line) && /قائم/.test(line);
      const candidateLine = hasTotalsLabel
        ? line
        : hasPairHeader
        ? lines.slice(i + 1, i + 4).find((l) => /\d[\d,]*\.\d{2}/.test(l)) || ''
        : '';
      if (!candidateLine) continue;
      const nums = Array.from(candidateLine.matchAll(/(\d{1,3}(?:,\d{3})*\.\d{2,3}|\d{4,}\.\d{2,3})/g))
        .map((m) => parseWeightAmountKg(m[1]))
        .filter((n): n is number => n !== null && n >= 100 && n <= 50_000_000);
      if (nums.length >= 2) {
        const wNet = Math.min(nums[0], nums[1]);
        const wGross = Math.max(nums[0], nums[1]);
        if (extracted.netWeightKg === undefined) extracted.netWeightKg = wNet;
        if (extracted.grossWeightKg === undefined) extracted.grossWeightKg = wGross;
        break;
      }
    }
  }

  const validateCurrencyTotal = (rawMatch: string): number | null => {
    const val = parseDecimalAmount(rawMatch);
    if (val === null || val <= 0 || val >= 500_000_000) return null;
    const hasCurrencyMarker = /(?:USD|EUR|GBP|INR|AED|SAR|EGP|دولار|يورو|جنيه|ريال|درهم|[$€£₹]|[\.,]\d{2}\b)/i.test(rawMatch);
    // Reject bare 4-digit year (e.g. 2025, 2026) if captured without decimals or currency marker
    if (!hasCurrencyMarker && Number.isInteger(val) && val >= 1995 && val <= 2040) {
      return null;
    }
    return val;
  };

  const isWeightNumber = (val: number): boolean =>
    (typeof extracted.grossWeightKg === 'number' && Math.abs(val - extracted.grossWeightKg) < 0.01) ||
    (typeof extracted.netWeightKg === 'number' && Math.abs(val - extracted.netWeightKg) < 0.01);

  const invTotalRaw = grab([
    /(?:grand\s*total|invoice\s*total|total\s*(?:amount|value|due|payable|declared\s*value)|declared\s*value|amount\s*due|net\s*amount|total(?!\s*(?:packages?|cartons?|boxes?|pallets?|gross|net|weight|pcs|units))|إجمالي\s*الفاتورة|اجمالي\s*الفاتورة|الإجمالي(?!\s*(?:الأوزان|الاوزان|أوزان|اوزان|الوزن))|الاجمالي(?!\s*(?:الأوزان|الاوزان|أوزان|اوزان|الوزن))|القيمة\s*الإجمالية|المبلغ\s*الإجمالي|القيمة\s*بالعملة\s*(?:الأجنبية|الاجنبية)|صافي\s*القيمة)\s*[:\-=;|]*\s*([^\n;]{1,35})/i,
    /(?:USD|EUR|GBP|INR|AED|SAR|EGP|\$|€|£|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
  ]);
  if (invTotalRaw) {
    const val = validateCurrencyTotal(invTotalRaw);
    const hasExplicitMarker = /(?:USD|EUR|GBP|INR|AED|SAR|EGP|دولار|اولار|يورو|جنيه|ريال|درهم|[$€£₹]|[\.,]\d{2}\b)/i.test(invTotalRaw);
    if (val !== null && !(isGafiForm1Doc && (isWeightNumber(val) || !hasExplicitMarker))) {
      extracted.invoiceTotal = val;
    }
  }
  // GAFI Free Zone Form 1 fallback: goods value paired with Arabic currency name, excluding 0.1% insurance/fee rows & weight rows
  if (extracted.invoiceTotal === undefined) {
    const valueLines = text
      .split(/\r?\n/)
      .filter((line) => !/(?:تأمين|تامين|مقابل\s*ضمان|0\.1%|بوليصة\s*التأمين|بوليصه\s*التامين|رسوم|حدود\s*مبلغ|صادرة\s*من|صادره\s*من|إجمالي\s*الأوزان|اجمالي\s*الاوزان)/i.test(line))
      .join('\n');
    const gafiValMatch =
      valueLines.match(/([\d,]{3,}[.,]\d{2})\s*(?:دولار(?:\s*(?:أمريكي|امريكي|امريكى))?|يورو|جنيه\s*(?:إسترليني|مصري)?|ريال(?:\s*سعودي)?|درهم(?:\s*إماراتي)?|USD|EUR|GBP|SAR|AED|EGP)/i)?.[1] ||
      valueLines.match(/(?:دولار(?:\s*(?:أمريكي|امريكي|امريكى))?|يورو|جنيه\s*(?:إسترليني|مصري)?|ريال(?:\s*سعودي)?|درهم(?:\s*إماراتي)?)\s*[:\-=|]*\s*([\d,]{3,}[.,]\d{2})/i)?.[1];
    if (gafiValMatch) {
      const val = validateCurrencyTotal(`${gafiValMatch} USD`);
      if (val !== null && !isWeightNumber(val)) extracted.invoiceTotal = val;
    }
    // Table-row fallback when Arabic currency label wraps to a separate column/line on GAFI Form 1
    if (extracted.invoiceTotal === undefined && isGafiForm1Doc) {
      const rowCandidates = Array.from(valueLines.matchAll(/\b(\d{1,3}(?:,\d{3})+[.,]\d{2}|\d{5,9}[.,]\d{2})\b/g))
        .map((m) => parseDecimalAmount(m[1]))
        .filter(
          (n): n is number =>
            n !== null &&
            n >= 1000 &&
            n < 500_000_000 &&
            !isWeightNumber(n) &&
            n !== 200_000_000
        );
      if (rowCandidates.length > 0) {
        extracted.invoiceTotal = rowCandidates[0];
      }
    }
  }

  const pklValRaw = grab([
    /(?:packing\s*list\s*value|declared\s*value|قيمة\s*التعبئة)\s*[:\-=]?\s*([^\n;]{1,30})/i,
  ]);
  if (pklValRaw) {
    const val = validateCurrencyTotal(pklValRaw);
    if (val !== null) extracted.packingListValue = val;
  }

  // Physical sanity guard: reject obvious OCR weight glitches (e.g. grossWeight=17 vs netWeight=3,000,000)
  if (
    typeof extracted.grossWeightKg === 'number' &&
    typeof extracted.netWeightKg === 'number' &&
    extracted.grossWeightKg < extracted.netWeightKg &&
    extracted.grossWeightKg < 100
  ) {
    delete extracted.grossWeightKg;
  }

  const pkgRaw = grab([
    /(?:(?:total\s*)?(?:packages?|pkgs?|cartons?|ctns?|boxes|pallets?|bags?|drums?|rolls?|bales?|crates?)|عدد\s*(?:الطرود|الكراتين|العبوات|البالتات|الأكياس|الشكاير)|إجمالي\s*الطرود)\s*[:\-=;|]*\s*(?<!\d)(\d{1,3}(?:,\d{3})+|\d{1,6})\b/i,
    /(?<!\d)(\d{1,3}(?:,\d{3})+|\d{1,6})\s*(?:bags?|packages?|pkgs?|cartons?|ctns?|boxes|pallets?|drums?|rolls?|bales?|crates?|باج|طرد|طرود|كرتون[ةه]?|كراتين|عبو[ةه]|عبوات|شكار[ةه]|شكاير|أكياس|اكياس|بالت[ةه]?|بالتات)(?=\s|[,.;|)\]]|$)/i,
  ]);
  if (pkgRaw) {
    const val = parseDecimalAmount(pkgRaw);
    const refWeight = extracted.grossWeightKg ?? extracted.netWeightKg;
    const isImplausibleBulkPkg = typeof refWeight === 'number' && refWeight > 500_000 && val !== null && val < 10;
    if (val !== null && Number.isInteger(val) && val >= 1 && val <= 500_000 && !isImplausibleBulkPkg) {
      extracted.packagesCount = val;
    }
  }

  const container = grab([
    /(?:container(?:\s*no)?|رقم\s*الحاوية)\s*[:\-=]?\s*([A-Z]{4}\d{7})/i,
    /\b([A-Z]{4}\d{7})\b/,
  ]);
  if (container) extracted.containerNumber = container.toUpperCase();

  const etdRaw = grab([
    new RegExp(`(?:etd|departure\\s*date|sailing\\s*date|shipped\\s+on\\s+board|on\\s+board\\s+date|تاريخ\\s*(?:الشحن|الإبحار|المغادرة))\\s*[:\\-=]?\\s*${dateValueToken}`, 'i'),
  ]);
  if (etdRaw) {
    const iso = normalizeDateToIso(etdRaw);
    if (iso) extracted.etdDate = iso;
  }

  const etaRaw = grab([
    new RegExp(`(?:eta|arrival\\s*date|تاريخ\\s*الوصول)\\s*[:\\-=]?\\s*${dateValueToken}`, 'i'),
  ]);
  if (etaRaw) {
    const iso = normalizeDateToIso(etaRaw);
    if (iso) extracted.etaDate = iso;
  }

  const cutoffRaw = grab([
    new RegExp(`(?:doc\\s*cutoff|cutoff\\s*date|موعد\\s*إغلاق\\s*المستندات)\\s*[:\\-=]?\\s*${dateValueToken}`, 'i'),
  ]);
  if (cutoffRaw) {
    const iso = normalizeDateToIso(cutoffRaw);
    if (iso) extracted.docCutoffDate = iso;
  }

  const cleanDescriptionLine = (rawLine: string): string => {
    let s = stripBorderArtifacts(rawLine)
      .replace(/^\s*(?:\d{1,2}[.)]\s*|[•\-*]\s*)/, '')
      .replace(/\s*\|\s*(?:[PS]\d{4}|USD|EUR|GBP|INR|AED|SAR|EGP|₹|€|£|\$|\d[\d,.]*).*$/i, '')
      .replace(/\s{2,}(?:[PS]\d{4}|USD|EUR|GBP|INR|AED|SAR|EGP|₹|€|£|\$).*$/i, '')
      .replace(/\s+(?:[PS]\d{4})\b(?:\s+.*)?$/i, '')
      .replace(
        /\s+(?:(?:USD|EUR|GBP|INR|AED|SAR|EGP|₹|€|£|\$)\s*[\d,]+(?:\.\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+\.\d{2})\s*$/i,
        ''
      )
      .trim();
    // Drop leading item index like "1 Software..."
    s = s.replace(/^\d{1,2}\s+(?=[A-Za-z])/, '').trim();
    return stripBorderArtifacts(s);
  };

  const isShippingMarkNoise = (val: string): boolean =>
    /^(?:manufacturer'?s?\s*)?(?:standard\s*)?(?:export\s+marking|shipping\s+marks?|marks?\s*(?:&|and)\s*numbers?|standard|export|marking|n\/?m|no\s*marks?)$/i.test(
      val.trim()
    );

  let extractedGoods: string | null = null;
  const inlineGoods = grab([
    /(?:goods\s*description|service\s*description|commodity\s*description|description\s*of\s*(?:goods|services)|services?\s*(?:rendered|provided)|nature\s*of\s*services|scope\s*of\s*work|commodity|particulars|description|وصف\s*البضاعة|بيان\s*البضاعة|نوع\s*البضاعة|الصنف)\s*[:\-=]\s*([^\n]{4,160})/i,
  ]);
  if (inlineGoods) {
    const cleaned = cleanDescriptionLine(inlineGoods);
    if (
      cleaned.length >= 4 &&
      !PLACEHOLDER_VALUE_REGEX.test(cleaned) &&
      !isMetadataOrNoiseLine(cleaned) &&
      !isShippingMarkNoise(cleaned)
    ) {
      extractedGoods = cleaned;
    }
  }

  if (!extractedGoods) {
    // Capture ONLY the clean chemical phrase (never left-column "EXPORT MARKING" prefix)
    const ptaQtaMatch = text.match(
      /\b(Purified\s+Terephthalic\s+Acid(?:\s*\(\s*PTA\s*\))?|Qualified\s+Terephthalic\s+Acid(?:\s*\(\s*QTA\s*\))?)\b/i
    );
    if (ptaQtaMatch) {
      extractedGoods = ptaQtaMatch[1].replace(/\s+/g, ' ').trim();
    }
  }

  if (!extractedGoods) {
    const allLines = text.split(/\r?\n/);
    const headerIdx = allLines.findIndex((l) =>
      /(?:description\s*of\s*(?:services|goods)|commodity\s*description|service\s*details|nature\s*of\s*services|particulars|description|بيان\s*البضاعة|وصف\s*البضاعة)\b/i.test(
        stripBorderArtifacts(l)
      )
    );
    if (headerIdx >= 0) {
      const collected: string[] = [];
      for (let k = headerIdx + 1; k < Math.min(allLines.length, headerIdx + 7); k++) {
        const rawLine = stripBorderArtifacts(allLines[k]);
        if (!rawLine || /^[\-=_|│\s]+$/.test(rawLine)) continue;
        if (
          /^(?:sub\s*total|subtotal|grand\s*total|total\b|amount\s*in\s*words|bank\s*details|authorized|tax\b|gst\b|vat\b|notes?\b|الإجمالي|الملاحظات|التوقيع)/i.test(
            rawLine
          )
        ) {
          break;
        }
        const cleaned = cleanDescriptionLine(rawLine);
        if (!cleaned || cleaned.length < 4 || isMetadataOrNoiseLine(cleaned) || isShippingMarkNoise(cleaned)) continue;
        if (
          /^(?:(?:qty|quantity|rate|unit\s*price|hs\s*code|purpose\s*code|currency|amount|total|sl\.?\s*no|s\.?\s*no|item)\s*)+$/i.test(
            cleaned
          )
        ) {
          continue;
        }
        collected.push(cleaned);
        if (collected.length >= 2) break;
      }
      if (collected.length > 0) {
        extractedGoods = collected.join(' — ');
      }
    }
  }

  if (!extractedGoods) {
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const t = stripBorderArtifacts(line);
      if (
        (/\b[PS]\d{4}\b/.test(t) || /\b(?:USD|EUR|GBP|INR|AED|SAR|EGP)\s*[\d,]+/i.test(t)) &&
        !/\b(?:total|subtotal|grand\s*total|invoice\s*no|purpose\s*code|declared\s*value|packing\s*list\s*value|invoice\s*value|customs\s*value|amount|freight|insurance)\b/i.test(t)
      ) {
        const candidate = cleanDescriptionLine(t);
        if (
          candidate.length >= 6 &&
          !/[:=]$/.test(candidate) &&
          /[A-Za-z\u0600-\u06FF]{3,}/.test(candidate) &&
          !isMetadataOrNoiseLine(candidate)
        ) {
          extractedGoods = candidate;
          break;
        }
      }
    }
  }

  if (extractedGoods) {
    if (/[\u0600-\u06FF]/.test(extractedGoods) && !/[A-Za-z]{3,}/.test(extractedGoods)) {
      extracted.goodsDescriptionAr = extractedGoods;
      extracted.goodsDescriptionEn = extractedGoods;
    } else {
      extracted.goodsDescriptionEn = extractedGoods;
    }
  }

  const entityDocs = extractEntityDocsFromText(text);
  if (
    entityDocs.poa ||
    entityDocs.commercial_registry ||
    entityDocs.tax_card ||
    entityDocs.national_id
  ) {
    extracted.entityDocs = entityDocs;
  }

  const hasServiceKeywords =
    /\b(software|development|consulting|consultancy|services?|saas|retainer|advisory|برمجيات|استشارات|خدمات)\b/i.test(
      text
    );
  const hasPhysicalWeights =
    extracted.grossWeightKg !== undefined ||
    extracted.netWeightKg !== undefined ||
    extracted.packagesCount !== undefined ||
    Boolean(extracted.containerNumber) ||
    Boolean(extracted.blNumber);

  if ((extracted.purposeCode && /^P/i.test(extracted.purposeCode)) || (hasServiceKeywords && !hasPhysicalWeights)) {
    extracted.isServiceInvoice = true;
  }

  const detectedRegime = detectTradeRegime(text, extracted);
  if (detectedRegime === 'FREE_ZONE_IMPORT') {
    extracted.regime = 'FREE_ZONE_IMPORT';
  }

  return reviewAndSanitizeExtractedFields(extracted).cleaned;
}

function decodePdfLiteralString(raw: string): string {
  // Handle PDF escape sequences and octal codes
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) break;
    if (next === 'n') {
      out += '\n';
      i++;
    } else if (next === 'r') {
      out += '\r';
      i++;
    } else if (next === 't') {
      out += '\t';
      i++;
    } else if (next === 'b' || next === 'f') {
      i++;
    } else if (next === '(' || next === ')' || next === '\\') {
      out += next;
      i++;
    } else if (next === '\r' || next === '\n') {
      if (next === '\r' && raw[i + 2] === '\n') i += 2;
      else i++;
    } else if (/[0-7]/.test(next)) {
      const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || next;
      out += String.fromCharCode(parseInt(oct, 8));
      i += oct.length;
    } else {
      out += next;
      i++;
    }
  }
  // Decode UTF-16BE BOM if present
  if (out.length >= 2 && out.charCodeAt(0) === 0xfe && out.charCodeAt(1) === 0xff) {
    let utf16 = '';
    for (let j = 2; j + 1 < out.length; j += 2) {
      utf16 += String.fromCharCode((out.charCodeAt(j) << 8) | out.charCodeAt(j + 1));
    }
    return utf16;
  }
  return out;
}

function extractTextLinesFromPdfContentStream(streamText: string): string {
  // Scan PDF content operators while respecting nested parens inside literal strings
  const lines: string[] = [];
  let currentLine = '';
  const flushLine = () => {
    const t = currentLine.replace(/[ \t]{2,}/g, ' ').trim();
    if (t) lines.push(t);
    currentLine = '';
  };

  let i = 0;
  const len = streamText.length;
  let lastY: number | null = null;
  const readLiteral = (): string => {
    // Assumes streamText[i] === '('
    i++;
    let depth = 1;
    let buf = '';
    while (i < len && depth > 0) {
      const c = streamText[i];
      if (c === '\\') {
        buf += c + (streamText[i + 1] ?? '');
        i += 2;
        continue;
      }
      if (c === '(') {
        depth++;
        buf += c;
      } else if (c === ')') {
        depth--;
        if (depth > 0) buf += c;
      } else {
        buf += c;
      }
      i++;
    }
    return decodePdfLiteralString(buf);
  };

  while (i < len) {
    const c = streamText[i];
    if (c === '(') {
      const text = readLiteral();
      // Skip whitespace before operator
      while (i < len && /\s/.test(streamText[i])) i++;
      const op = streamText.slice(i, i + 2);
      if (op.startsWith('Tj') || op.startsWith("'") || op.startsWith('"')) {
        if (op.startsWith("'") || op.startsWith('"')) flushLine();
        if (text) {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !text.startsWith(' ') ? ' ' : '') + text;
        }
        i += op.startsWith('Tj') ? 2 : 1;
      } else {
        currentLine += text;
      }
      continue;
    }

    if (c === '[') {
      // Check for [...] TJ array
      let j = i + 1;
      const parts: string[] = [];
      let validArray = true;
      while (j < len && streamText[j] !== ']') {
        if (streamText[j] === '(') {
          i = j;
          parts.push(readLiteral());
          j = i;
        } else if (/[-+\d.\s]/.test(streamText[j])) {
          const numStart = j;
          while (j < len && /[-+\d.]/.test(streamText[j])) j++;
          const numStr = streamText.slice(numStart, j).trim();
          if (numStr && Number(numStr) <= -120 && parts.length > 0 && !parts[parts.length - 1].endsWith(' ')) {
            parts.push(' ');
          }
          if (numStart === j) j++;
        } else {
          validArray = false;
          break;
        }
      }
      if (validArray && streamText[j] === ']') {
        let k = j + 1;
        while (k < len && /\s/.test(streamText[k])) k++;
        if (streamText.slice(k, k + 2) === 'TJ') {
          const joined = parts.join('');
          if (joined) {
            currentLine +=
              (currentLine && !currentLine.endsWith(' ') && !joined.startsWith(' ') ? ' ' : '') +
              joined;
          }
          i = k + 2;
          continue;
        }
      }
    }

    // Line-break operators: T*, Td, TD, Tm, ET
    if (streamText.startsWith('T*', i) && (i === 0 || /\s/.test(streamText[i - 1]))) {
      flushLine();
      i += 2;
      continue;
    }
    if (streamText.startsWith('ET', i) && (i === 0 || /\s/.test(streamText[i - 1])) && (i + 2 >= len || /\s/.test(streamText[i + 2]))) {
      flushLine();
      lastY = null;
      i += 2;
      continue;
    }
    if ((streamText.startsWith('Td', i) || streamText.startsWith('TD', i)) && (i === 0 || /\s/.test(streamText[i - 1])) && (i + 2 >= len || /\s/.test(streamText[i + 2]))) {
      // Check preceding two numbers; if ty != 0 flush line, else add space
      const lookback = streamText.slice(Math.max(0, i - 40), i).trim();
      const nums = lookback.match(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
      if (nums && Math.abs(Number(nums[2])) > 1) {
        flushLine();
      } else if (currentLine && !currentLine.endsWith(' ')) {
        currentLine += ' ';
      }
      i += 2;
      continue;
    }
    if (streamText.startsWith('Tm', i) && (i === 0 || /\s/.test(streamText[i - 1])) && (i + 2 >= len || /\s/.test(streamText[i + 2]))) {
      const lookback = streamText.slice(Math.max(0, i - 60), i).trim();
      const nums = lookback.match(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)$/);
      if (nums) {
        const y = Number(nums[2]);
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          flushLine();
        } else if (currentLine && !currentLine.endsWith(' ')) {
          currentLine += ' ';
        }
        lastY = y;
      }
      i += 2;
      continue;
    }

    i++;
  }
  flushLine();
  return lines.join('\n').trim();
}

async function decompressPdfFlateBytes(rawBytes: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === 'undefined') return '';
  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const copy = new Uint8Array(rawBytes.length);
      copy.set(rawBytes);
      const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream(format));
      const ab = await new Response(stream).arrayBuffer();
      return new TextDecoder('latin1').decode(new Uint8Array(ab));
    } catch {
      // Try fallback format
    }
  }
  return '';
}

export async function extractPdfPagesText(buffer: ArrayBuffer): Promise<string[]> {
  const bytes = new Uint8Array(buffer);
  const raw = new TextDecoder('latin1').decode(bytes);

  const objectStreams = new Map<number, string>();
  const pageContentIds: number[][] = [];
  const orderedTextStreams: string[] = [];

  // Parse indirect PDF objects so we preserve per-page stream mapping & FlateDecode streams
  const objRegex = /(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g;
  for (const match of raw.matchAll(objRegex)) {
    const objId = Number(match[1]);
    const body = match[2];
    const bodyOffset = (match.index ?? 0) + match[0].indexOf(body);

    if (/\/Type\s*\/Page\b(?!s)/i.test(body)) {
      const refIds: number[] = [];
      const arrMatch = body.match(/\/Contents\s*\[([\s\S]*?)\]/);
      if (arrMatch) {
        for (const r of arrMatch[1].matchAll(/(\d+)\s+\d+\s+R/g)) {
          refIds.push(Number(r[1]));
        }
      } else {
        const singleMatch = body.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
        if (singleMatch) refIds.push(Number(singleMatch[1]));
      }
      if (refIds.length > 0) {
        pageContentIds.push(refIds);
      }
      continue;
    }

    const streamTagIdx = body.indexOf('stream');
    if (streamTagIdx >= 0) {
      const endStreamIdx = body.lastIndexOf('endstream');
      if (endStreamIdx > streamTagIdx) {
        const dictPart = body.slice(0, streamTagIdx);
        // Ignore image XObjects, PDF metadata streams, & embedded font/CMap streams so OpenType/Adobe metadata never leaks into OCR text
        if (
          /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType|XML)\b/i.test(dictPart) ||
          /\/(?:Length1|Length2|Length3)\b/i.test(dictPart) ||
          /\/Type\s*\/(?:Font|Metadata)\b/i.test(dictPart) ||
          /\/(?:Producer|Creator|ModDate|CreationDate)\b/i.test(dictPart)
        ) {
          continue;
        }
        let dataStart = bodyOffset + streamTagIdx + 'stream'.length;
        if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) dataStart += 2;
        else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) dataStart += 1;
        let dataEnd = bodyOffset + endStreamIdx;
        if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0a) dataEnd--;
        if (dataEnd > dataStart && bytes[dataEnd - 1] === 0x0d) dataEnd--;

        const slice = bytes.subarray(dataStart, dataEnd);
        const decoded = /\/FlateDecode\b/i.test(dictPart)
          ? await decompressPdfFlateBytes(slice)
          : new TextDecoder('latin1').decode(slice);
        if (decoded && !hasFontStreamNoise(decoded) && !/begincmap|beginbfchar/i.test(decoded)) {
          const text = stripFontLicenseNoiseLines(extractTextLinesFromPdfContentStream(decoded));
          if (text) {
            objectStreams.set(objId, text);
            orderedTextStreams.push(text);
          }
        }
      }
    }
  }

  if (pageContentIds.length > 0) {
    const pages = pageContentIds
      .map((ids) =>
        ids
          .map((id) => objectStreams.get(id) || '')
          .filter(Boolean)
          .join('\n')
          .trim()
      )
      .filter(Boolean);
    if (pages.length > 0) return pages;
  }

  if (orderedTextStreams.length > 0) {
    return orderedTextStreams;
  }

  const fallback = extractTextFromPdfBuffer(buffer);
  return fallback ? [fallback] : [];
}

export function extractTextFromPdfBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(bytes);
  // Strip raw PDF Info / Metadata dictionaries before scanning fallback Tj/TJ literals
  const rawWithoutMetadata = raw.replace(
    /<<[^<>]*\/(?:Producer|Creator|ModDate|CreationDate|Metadata|FontName)[^<>]*>>/gis,
    ' '
  );
  const parsed = stripFontLicenseNoiseLines(extractTextLinesFromPdfContentStream(rawWithoutMetadata));
  if (parsed && !hasFontStreamNoise(parsed)) return parsed;
  const chunks: string[] = [];
  const tjMatches = rawWithoutMetadata.matchAll(/\(([^()]{2,200})\)\s*Tj/g);
  for (const m of tjMatches) {
    const lit = decodePdfLiteralString(m[1]);
    if (!hasFontStreamNoise(lit)) {
      chunks.push(lit);
    }
  }
  const tjArrayMatches = rawWithoutMetadata.matchAll(/\[(.*?)\]\s*TJ/gs);
  for (const m of tjArrayMatches) {
    const inner = m[1].matchAll(/\(([^()]+)\)/g);
    for (const part of inner) {
      const lit = decodePdfLiteralString(part[1]);
      if (!hasFontStreamNoise(lit)) {
        chunks.push(lit);
      }
    }
  }
  return stripFontLicenseNoiseLines(chunks.join(' ').replace(/\s+/g, ' ').trim());
}

export async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const docXml = await zip.file('word/document.xml')?.async('text');
  if (!docXml) return '';
  return docXml
    .replace(/<w:br[^>]*w:type="page"[^>]*\/?>/gi, '\f')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<w:p[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractTextFromSpreadsheetBuffer(buffer: ArrayBuffer): Promise<string> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(buffer, { type: 'array' });
  const lines: string[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet);
    if (csv.trim()) {
      lines.push(`--- ${sheetName} ---\n${csv}`);
    }
  }
  return lines.join('\n');
}

export async function analyzeImageQualityOffline(
  dataUrl: string
): Promise<UploadedFileRecord['qualityReport']> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return {
      luminance: 140,
      contrast: 55,
      status: 'GOOD',
      messageEn: 'Image loaded in offline environment.',
      messageAr: 'تم تحميل الصورة في البيئة المحلية.',
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const w = Math.min(160, img.width || 160);
        const h = Math.min(160, img.height || 160);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            luminance: 140,
            contrast: 50,
            status: 'GOOD',
            messageEn: 'Image preview ready for verification.',
            messageAr: 'معاينة الصورة جاهزة للمراجعة.',
          });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        let sum = 0;
        let min = 255;
        let max = 0;
        const count = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          sum += lum;
          if (lum < min) min = lum;
          if (lum > max) max = lum;
        }
        const avgLum = Math.round(sum / Math.max(1, count));
        const contrast = Math.round(max - min);

        if (avgLum < 55) {
          resolve({
            luminance: avgLum,
            contrast,
            status: 'DARK_SCAN',
            messageEn: `Dark scan detected (luminance ${avgLum}/255). Verify numbers manually or upload a brighter scan.`,
            messageAr: `تم رصد مسح ضوئي داكن (السطوع ${avgLum}/255). يرجى التحقق من الأرقام يدوياً أو رفع نسخة أوضح.`,
          });
        } else if (contrast < 40) {
          resolve({
            luminance: avgLum,
            contrast,
            status: 'LOW_CONTRAST',
            messageEn: `Low contrast scan (${contrast}). Verify extracted figures manually if needed.`,
            messageAr: `تباين منخفض (${contrast}). راجع الأرقام المستخرجة يدوياً عند الحاجة.`,
          });
        } else {
          resolve({
            luminance: avgLum,
            contrast,
            status: 'GOOD',
            messageEn: `Clear scan quality (luminance ${avgLum}/255, contrast ${contrast}).`,
            messageAr: `جودة مسح ضوئي واضحة (السطوع ${avgLum}/255، التباين ${contrast}).`,
          });
        }
      } catch {
        resolve({
          luminance: 140,
          contrast: 50,
          status: 'GOOD',
          messageEn: 'Image loaded; ready for review.',
          messageAr: 'تم تحميل الصورة وجاهزة للمراجعة.',
        });
      }
    };
    img.onerror = () => {
      resolve({
        luminance: 0,
        contrast: 0,
        status: 'LOW_CONTRAST',
        messageEn: 'Could not inspect image pixels; preview unavailable.',
        messageAr: 'تعذر فحص الصورة؛ يرجى التحقق من الملف.',
      });
    };
    img.src = dataUrl;
  });
}

// ---------------------------------------------------------------------------
// Pooled Offline Tesseract Worker (reuses WASM + tessdata across images/pages)
// ---------------------------------------------------------------------------
// Pooled worker instance typed via import type at top of file

let pooledWorker: TesseractWorkerInstance | null = null;
let pooledWorkerLang: string | null = null;
let pooledWorkerParamsKey: string | null = null;
let pooledWorkerInitPromise: Promise<TesseractWorkerInstance> | null = null;
let pooledWorkerIdleTimer: ReturnType<typeof setTimeout> | null = null;
let activeOcrProgressCallback: ((progressPct: number, statusText: string) => void) | null = null;
let ocrJobQueue: Promise<void> = Promise.resolve();

function schedulePooledWorkerIdleCleanup() {
  if (pooledWorkerIdleTimer) {
    clearTimeout(pooledWorkerIdleTimer);
  }
  pooledWorkerIdleTimer = setTimeout(() => {
    void disposePooledOcrWorker();
  }, 90_000);
}

export async function disposePooledOcrWorker(): Promise<void> {
  if (pooledWorkerIdleTimer) {
    clearTimeout(pooledWorkerIdleTimer);
    pooledWorkerIdleTimer = null;
  }
  const toClose = pooledWorker;
  pooledWorker = null;
  pooledWorkerLang = null;
  pooledWorkerParamsKey = null;
  pooledWorkerInitPromise = null;
  if (toClose) {
    try {
      await toClose.terminate();
    } catch {
      // Ignore cleanup error
    }
  }
}

async function acquireOfflineOcrWorker(preferredLang: string): Promise<TesseractWorkerInstance> {
  if (pooledWorker && pooledWorkerLang === preferredLang) {
    return pooledWorker;
  }
  if (pooledWorker && pooledWorkerLang !== preferredLang) {
    await disposePooledOcrWorker();
  }
  if (pooledWorkerInitPromise && pooledWorkerLang === preferredLang) {
    return pooledWorkerInitPromise;
  }

  const workerOpts = getOfflineTesseractWorkerOptions();
  const { createWorker, OEM } = await import('tesseract.js');
  const buildWorker = async (langCode: string) =>
    createWorker(langCode, OEM.LSTM_ONLY, {
      ...workerOpts,
      logger: (m) => {
        const cb = activeOcrProgressCallback;
        if (!cb) return;
        if (m.status === 'recognizing text') {
          const pct = Math.min(98, Math.max(20, Math.round((m.progress ?? 0) * 100)));
          cb(pct, `Recognizing document text... ${pct}%`);
        } else if (m.status) {
          const initPct = Math.min(20, Math.max(5, Math.round((m.progress ?? 0) * 20)));
          cb(initPct, m.status);
        }
      },
      errorHandler: () => {
        // Handled cleanly in caller catch
      },
    });

  pooledWorkerLang = preferredLang;
  pooledWorkerInitPromise = (async () => {
    try {
      const w = await buildWorker(preferredLang);
      pooledWorker = w;
      return w;
    } catch {
      if (preferredLang !== 'eng') {
        pooledWorkerLang = 'eng';
        const fallbackW = await buildWorker('eng');
        pooledWorker = fallbackW;
        return fallbackW;
      }
      pooledWorkerLang = null;
      pooledWorkerInitPromise = null;
      throw new Error('Offline OCR worker initialization failed');
    }
  })();

  return pooledWorkerInitPromise;
}

// Bounded in-memory OCR cache keyed by sampled image fingerprint + ROI + language
const OCR_CACHE_MAX_ENTRIES = 40;
const ocrResultCache = new Map<string, string>();

export function clearOcrResultCache(): void {
  ocrResultCache.clear();
}

function buildOcrCacheKey(
  imageSource: string | File,
  options?: OcrProgressOptions
): string | null {
  if (typeof imageSource !== 'string' || imageSource.length < 64) return null;
  const len = imageSource.length;
  // Fast sampled FNV-1a fingerprint across the base64 payload (O(1), <0.1ms)
  let h = 2166136261;
  const step = Math.max(1, Math.floor(len / 96));
  for (let i = 0; i < len; i += step) {
    h ^= imageSource.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const roiKey = options?.roi
    ? `${options.roi.xPct},${options.roi.yPct},${options.roi.wPct},${options.roi.hPct},${options.roi.rotationDeg ?? 0}`
    : 'full';
  return `${options?.language ?? 'ara+eng'}|${roiKey}|${len}|${(h >>> 0).toString(36)}`;
}

function warmUpOfflineOcrWorker(preferredLang: string): void {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return;
  if (pooledWorker && pooledWorkerLang === preferredLang) return;
  void acquireOfflineOcrWorker(preferredLang).catch(() => {
    // Warm-up failure handled cleanly when OCR runs
  });
}

/**
 * Deterministic bilingual (Arabic + English) OCR post-correction layer.
 * Repairs common LSTM character substitutions, broken spacing inside trade codes,
 * invisible bidi control characters, and known customs form ligature errors.
 */
export function postProcessBilingualOcrText(raw: string): string {
  if (!raw) return '';
  return raw
    // 1. Remove invisible bidi control marks & zero-width artifacts
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    // 2. Normalize broken spacing inside common trade abbreviations & labels
    .replace(/\bB\s*[\/\|1il]\s*L\s*(?:No\.?|Num\.?|#)/gi, 'B/L No.')
    .replace(/\bL\s*\/\s*C\b/gi, 'L/C')
    .replace(/\bM\s*\.?\s*V\s*\.\s*/gi, 'MV. ')
    .replace(/\bS\s*\.\s*A\.?\s*E\b\.?/gi, 'S.A.E.')
    .replace(/\b1\s*\.\s*V\s*\.\s*L\b/gi, 'I.V.L')
    .replace(/\b([A-Z]{4,8})\s+(\d{4,6})\b(?=\s|$|[,.;|])/g, '$1$2')
    // 3. Fix high-frequency maritime EN LSTM confusions in headers/labels
    .replace(/\b[Ff]ort\s+of\s+discharge\b/g, 'Port of discharge')
    .replace(/\b[Pp]ort\s+of\s+diseharge\b/g, 'Port of discharge')
    .replace(/\b[Ff]ort\s+of\s+loading\b/g, 'Port of loading')
    .replace(/\b[Nn]olify\s+(?:address|party)\b/g, 'Notify address')
    .replace(/\bILCB2-(\d{4,})/g, 'ILC82-$1')
    .replace(/\bTOTAL\s+NET[-\s]+WEIGHT\b/gi, 'TOTAL NET WEIGHT')
    .replace(/\bTOTAL\s+GROSS[-\s]+WEIGHT\b/gi, 'TOTAL GROSS WEIGHT')
    .replace(/\bF-FZSN-02\b/gi, 'F-FZS/I-02')
    // 4. Fix high-frequency Egyptian customs Arabic OCR confusions
    .replace(/(ال|لل)أستثمار/g, '$1استثمار')
    .replace(/الفاثورة/g, 'الفاتورة')
    .replace(/الفاثوره/g, 'الفاتورة')
    .replace(/بوئيصة/g, 'بوليصة')
    .replace(/بوليصت/g, 'بوليصة')
    .replace(/اإسويس/g, 'السويس')
    .replace(/االقاهرة/g, 'القاهرة')
    .replace(/المسؤليه/g, 'المسئولية')
    .replace(/بتريخ/g, 'بتاريخ')
    .replace(/تأميم/g, 'تأمين')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const FUSION_PRIORITY_FIELDS: Array<{
  key: keyof ShipmentFields;
  label: string;
}> = [
  { key: 'blNumber', label: 'B/L No.' },
  { key: 'acidOrLc', label: 'ACID No.' },
  { key: 'invoiceNumber', label: 'Invoice No.' },
  { key: 'freeZoneFormRef', label: 'Free Zone Form' },
  { key: 'vesselName', label: 'Vessel' },
  { key: 'originPort', label: 'Port of loading' },
  { key: 'destinationPort', label: 'Port of discharge' },
  { key: 'originCountry', label: 'Country of origin' },
  { key: 'destinationCountry', label: 'Destination country' },
  { key: 'exporterName', label: 'Shipper' },
  { key: 'importerName', label: 'Consignee' },
  { key: 'netWeightKg', label: 'Net Weight (kg)' },
  { key: 'grossWeightKg', label: 'Gross Weight (kg)' },
  { key: 'packagesCount', label: 'Packages' },
  { key: 'invoiceTotal', label: 'Invoice Total' },
  { key: 'hsCode', label: 'HS Code' },
];

export interface OcrCandidateResult {
  text: string;
  fieldCount: number;
  charCount: number;
  hasAnomaly: boolean;
  meanConf: number;
}

/**
 * Ensemble fusion across OCR passes (e.g., Pass 1 table-cleaned grayscale, Pass 2 Otsu binary,
 * Pass 3 blue-pen Sauvola handwriting, optional 180° retry): keeps the strongest primary text
 * and appends clean structured fields recovered by secondary passes that were missed or anomalous.
 */
export function fuseOcrCandidateTexts(candidates: OcrCandidateResult[]): string {
  if (candidates.length === 0) return '';
  const ranked = [...candidates].sort((a, b) => {
    if (a.hasAnomaly !== b.hasAnomaly) return a.hasAnomaly ? 1 : -1;
    if (b.fieldCount !== a.fieldCount) return b.fieldCount - a.fieldCount;
    if (Math.abs(b.meanConf - a.meanConf) >= 6) return b.meanConf - a.meanConf;
    return b.charCount - a.charCount;
  });

  const primary = ranked[0];
  if (!primary?.text) return '';
  if (ranked.length === 1) return postProcessBilingualOcrText(primary.text);

  const primaryFields = reviewAndSanitizeExtractedFields(
    extractFieldsFromText(primary.text)
  ).cleaned;
  const recoveredLines: string[] = [];

  for (const cand of ranked.slice(1)) {
    if (!cand.text || cand.meanConf < 35) continue;
    const candFields = reviewAndSanitizeExtractedFields(
      extractFieldsFromText(cand.text)
    ).cleaned;
    for (const { key, label } of FUSION_PRIORITY_FIELDS) {
      if (primaryFields[key] !== undefined && primaryFields[key] !== '') continue;
      const val = candFields[key];
      if (val === undefined || val === null || val === '') continue;
      if (key === 'grossWeightKg' && typeof primaryFields.netWeightKg === 'number' && typeof val === 'number' && val < primaryFields.netWeightKg) {
        continue;
      }
      primaryFields[key] = val as never;
      recoveredLines.push(`${label}: ${String(val)}`);
    }
  }

  const combined =
    recoveredLines.length > 0
      ? `${primary.text}\n${recoveredLines.join('\n')}`
      : primary.text;
  return postProcessBilingualOcrText(combined);
}

function scoreOcrCandidate(
  text: string,
  meanConf: number = 0
): { fieldCount: number; charCount: number; hasAnomaly: boolean; meanConf: number } {
  if (!text.trim()) return { fieldCount: 0, charCount: 0, hasAnomaly: true, meanConf: 0 };
  const rawExtracted = extractFieldsFromText(text);
  const { cleaned } = reviewAndSanitizeExtractedFields(rawExtracted);
  const fieldCount = Object.keys(cleaned).length;
  const charCount = (text.match(/[A-Za-z0-9\u0600-\u06FF]/g) || []).length;
  const looksLikeBl = /\bbill\s+of\s+lading\b|congenbill|\bport\s+of\s+(?:loading|discharge)\b/i.test(text);
  const weightConflict =
    typeof rawExtracted.grossWeightKg === 'number' &&
    typeof rawExtracted.netWeightKg === 'number' &&
    rawExtracted.grossWeightKg < rawExtracted.netWeightKg;
  const hasAnomaly = weightConflict || (looksLikeBl && !cleaned.blNumber);
  return { fieldCount, charCount, hasAnomaly, meanConf };
}

function extractLayoutTextFromTesseractResult(result: unknown): {
  text: string;
  meanConf: number;
} {
  const data = (
    result as { data?: { text?: string; tsv?: string | null; confidence?: number } } | null
  )?.data;
  const rawFlat = postProcessBilingualOcrText(stripFontLicenseNoiseLines(data?.text?.trim() || ''));
  const tsv = typeof data?.tsv === 'string' ? data.tsv : '';
  const meanConf = tsv
    ? computeTsvMeanConfidence(tsv)
    : typeof data?.confidence === 'number'
      ? Math.round(data.confidence)
      : 0;
  if (tsv) {
    const layoutAware = postProcessBilingualOcrText(
      stripFontLicenseNoiseLines(reconstructTextFromTesseractTsv(tsv, rawFlat))
    );
    if (layoutAware.trim()) {
      const flatScore = scoreOcrCandidate(rawFlat, meanConf);
      const layoutScore = scoreOcrCandidate(layoutAware, meanConf);
      if (
        layoutScore.fieldCount >= flatScore.fieldCount &&
        (!layoutScore.hasAnomaly || flatScore.hasAnomaly)
      ) {
        return { text: layoutAware, meanConf };
      }
    }
  }
  return { text: rawFlat, meanConf };
}

export async function runTesseractOcr(
  imageSource: string | File,
  options?: OcrProgressOptions
): Promise<string> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return '';
  }
  const preferredLang = options?.language ?? 'ara+eng';
  const cacheKey = buildOcrCacheKey(imageSource, options);
  if (cacheKey && ocrResultCache.has(cacheKey)) {
    options?.onProgress?.(100, 'OCR loaded from local cache');
    return ocrResultCache.get(cacheKey)!;
  }

  // Serialize calls against the single pooled worker so batch uploads never collide
  const execute = async (): Promise<string> => {
    if (pooledWorkerIdleTimer) {
      clearTimeout(pooledWorkerIdleTimer);
      pooledWorkerIdleTimer = null;
    }
    activeOcrProgressCallback = options?.onProgress ?? null;

    try {
      options?.onProgress?.(5, 'Deskewing, removing shadows, borders & stamp glare...');
      // Decode, deskew, flatten shadows, erase table borders & sharpen ONCE while worker warms up in parallel
      const workerPromise = acquireOfflineOcrWorker(preferredLang);
      const session = await prepareOcrImageSession(imageSource, options?.roi, 1650);

      // Skip genuinely blank back pages immediately (saves 2-5s per blank page)
      if (session?.isNearlyBlank && !options?.roi) {
        options?.onProgress?.(100, 'Blank page skipped');
        return '';
      }

      const standardInput = session?.standardDataUrl || imageSource;
      const worker = await workerPromise;

      const { PSM } = await import('tesseract.js');
      const setWorkerParamsIfChanged = async (psm: TesseractPsm) => {
        const key = `${preferredLang}|${psm}|300|heavy_nr|no_invert`;
        if (pooledWorkerParamsKey === key) return;
        await worker.setParameters({
          preserve_interword_spaces: '1',
          user_defined_dpi: '300',
          tessedit_pageseg_mode: psm,
          tessedit_do_invert: '0',
          textord_heavy_nr: '1',
        });
        pooledWorkerParamsKey = key;
      };

      await setWorkerParamsIfChanged(PSM.AUTO);

      const candidates: OcrCandidateResult[] = [];

      // Pass 1: Deskewed, shadow-flattened, table-line-removed, stamp-suppressed & sharpened grayscale PNG
      const firstResult = await worker.recognize(standardInput, undefined, {
        text: true,
        tsv: true,
      });
      const first = extractLayoutTextFromTesseractResult(firstResult);
      const firstScore = scoreOcrCandidate(first.text, first.meanConf);
      candidates.push({ text: first.text, ...firstScore });

      // Fast early-exit when Pass 1 produced clean high-confidence fields with ZERO anomalies
      const pass1Sufficient =
        !firstScore.hasAnomaly &&
        (firstScore.meanConf === 0 || firstScore.meanConf >= 68) &&
        (firstScore.fieldCount >= 4 ||
          (firstScore.fieldCount >= 2 && firstScore.charCount >= 110));

      // Pass 2: Reuse in-memory canvas for table-cleaned Otsu binary PNG (zero re-decode!)
      if (!pass1Sufficient && session) {
        const hc = session.getHighContrastPng();
        const retryResult = await worker.recognize(hc.dataUrl, undefined, {
          text: true,
          tsv: true,
        });
        const retry = extractLayoutTextFromTesseractResult(retryResult);
        const retryScore = scoreOcrCandidate(retry.text, retry.meanConf);
        candidates.push({ text: retry.text, ...retryScore });
      }

      // Pass 2b: Upside-down 180° fallback ONLY when text looks unread (< 25 chars or very low conf < 40)
      const bestCharSoFar = Math.max(...candidates.map((c) => c.charCount));
      const bestConfBeforeFlip = Math.max(...candidates.map((c) => c.meanConf));
      if (session && (bestCharSoFar < 25 || (bestConfBeforeFlip > 0 && bestConfBeforeFlip < 40))) {
        const rot180Url = session.getRotated180Png();
        const flipResult = await worker.recognize(rot180Url, undefined, {
          text: true,
          tsv: true,
        });
        const flipped = extractLayoutTextFromTesseractResult(flipResult);
        const flipScore = scoreOcrCandidate(flipped.text, flipped.meanConf);
        candidates.push({ text: flipped.text, ...flipScore });
      }

      // Pass 3: Blue/black pen boosted TRUE Sauvola handwriting PNG + SPARSE_TEXT (zero re-decode!)
      const bestFieldsSoFar = Math.max(...candidates.map((c) => c.fieldCount));
      const bestConfSoFar = Math.max(...candidates.map((c) => c.meanConf));
      if (session && (bestFieldsSoFar < 2 || (bestConfSoFar > 0 && bestConfSoFar < 55))) {
        const hwUrl = session.getHandwritingPng();
        await setWorkerParamsIfChanged(PSM.SPARSE_TEXT);
        const hwResult = await worker.recognize(hwUrl, undefined, {
          text: true,
          tsv: true,
        });
        const hw = extractLayoutTextFromTesseractResult(hwResult);
        const hwScore = scoreOcrCandidate(hw.text, hw.meanConf);
        candidates.push({ text: hw.text, ...hwScore });
      }

      // Ensemble fusion keeps the best pass AND recovers missing clean fields from secondary passes
      const fusedText = fuseOcrCandidateTexts(candidates);
      if (cacheKey && fusedText) {
        if (ocrResultCache.size >= OCR_CACHE_MAX_ENTRIES) {
          const oldestKey = ocrResultCache.keys().next().value;
          if (oldestKey) ocrResultCache.delete(oldestKey);
        }
        ocrResultCache.set(cacheKey, fusedText);
      }

      options?.onProgress?.(100, 'OCR complete');
      return fusedText;
    } catch {
      await disposePooledOcrWorker();
      return '';
    } finally {
      activeOcrProgressCallback = null;
      schedulePooledWorkerIdleCleanup();
    }
  };

  let result = '';
  const job = ocrJobQueue.then(async () => {
    result = await execute();
  });
  ocrJobQueue = job.catch(() => {});
  await job;
  return result;
}

export const SAMPLE_COMMERCIAL_INVOICE_DATA: Partial<ShipmentFields> = {
  shipmentRef: 'INV-2026-SAMPLE-108',
  exporterName: 'Alexandria Marine Exports Ltd.',
  importerName: 'Al Futtaim Industrial Supply LLC',
  originCountry: 'Egypt',
  originPort: 'Alexandria Port (EGALY)',
  destinationCountry: 'UAE',
  destinationPort: 'Jebel Ali Port (AEJEA)',
  incoterms: 'CIF',
  hsCode: '8544.49',
  purposeCode: '',
  isServiceInvoice: false,
  goodsDescriptionEn: 'Insulated Copper Power Cables (1kV Industrial Grade)',
  goodsDescriptionAr: 'كابلات طاقة نحاسية معزولة (جهد ١ كيلوفولت صناعي)',
  invoiceNumber: 'INV-2026-SAMPLE-108',
  invoiceDate: '2026-12-01',
  invoiceCurrency: 'USD',
  invoiceTotal: 52800,
  packingListValue: 52800,
  grossWeightKg: 14200,
  netWeightKg: 13150,
  packagesCount: 28,
  containerNumber: 'MSKU6194022',
};

export function getImageDraftDefaults(fileName: string = ''): Partial<ShipmentFields> {
  const lower = fileName.toLowerCase();
  const base: Partial<ShipmentFields> = {
    originCountry: 'Egypt',
    incoterms: 'CIF',
    invoiceCurrency: 'USD',
  };
  if (lower.includes('ksa') || lower.includes('saudi') || lower.includes('jeddah')) {
    base.destinationCountry = 'KSA';
    base.destinationPort = 'Jeddah Islamic Port (SAJED)';
  } else if (lower.includes('eu') || lower.includes('germany') || lower.includes('hamburg')) {
    base.destinationCountry = 'Germany';
    base.destinationPort = 'Hamburg Port (DEHAM)';
    base.invoiceCurrency = 'EUR';
  }
  return base;
}

export function extractFieldsForSegment(
  segmentText: string,
  category: DocumentCategory
): Partial<ShipmentFields> & { referenceNumber?: string } {
  const base = extractFieldsFromText(segmentText);
  const normalized = normalizeArabicNumerals(segmentText);
  let referenceNumber: string | undefined = base.invoiceNumber || base.shipmentRef;

  if (category === 'packing_list') {
    const pklRef = normalized.match(
      /(?:packing[ \t]+list[ \t]*(?:no\.?|num|number|#|ref)[ \t]*[:\-=#.]*|pkl[ \t]*(?:no\.?|#|ref)?[ \t]*[:\-=#])[ \t]*([A-Z0-9][A-Z0-9\-/]{2,24})/i
    )?.[1];
    if (pklRef) referenceNumber = pklRef.trim();

    // On a Packing List segment, any declared/total value belongs to packingListValue (never overwrite Commercial Invoice's invoiceTotal)
    if (base.packingListValue === undefined && base.invoiceTotal !== undefined) {
      base.packingListValue = base.invoiceTotal;
    }
    delete base.invoiceTotal;
    // Only keep invoiceNumber if explicitly written as an Invoice cross-reference (not PKL ref)
    if (base.invoiceNumber && pklRef && base.invoiceNumber === pklRef) {
      delete base.invoiceNumber;
    }
  } else if (category === 'bill_of_lading') {
    const blRef = normalized.match(
      /(?:(?:b\/l|bl|bill[ \t]+of[ \t]+lading|waybill|awb)[ \t]*(?:no\.?|num|number|#|ref)[ \t]*[:\-=#.]*|(?:b\/l|bl|waybill|awb)[ \t]*[:\-=#])[ \t]*([A-Z0-9][A-Z0-9\-/]{2,24})/i
    )?.[1];
    if (blRef) {
      referenceNumber = blRef.trim();
      if (!base.blNumber) base.blNumber = blRef.trim().toUpperCase();
    }

    const findSafeSegPort = (rx: RegExp, trimSplit: RegExp): string | null => {
      for (const m of normalized.matchAll(rx)) {
        const before = normalized.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
        if (/\b(?:at\s+the|to\s+the|from\s+the|into\s+the|carriage\s+to\s+the)\s*$/i.test(before)) {
          continue;
        }
        const raw = m[1] || m[2];
        if (!raw) continue;
        let cleanP = raw
          .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
          .replace(/^(?:M\/V|MV\.?)\s+[A-Z0-9.\- ]{3,35}[\s~—–_]+(?=[A-Z]{3,}\s+(?:SEA)?PORT\b|\bULSAN\b|\bBUSAN\b|\bPORT\s+SAID\b|\bSOKHNA\b|\bALEXANDRIA\b)/i, '')
          .replace(/^(?:M\/V|MV\.?)\s+[A-Z0-9.\- ]{3,35}(?:[~—–_]{2,}|\s{2,})/i, '')
          .split(trimSplit)[0]
          .replace(/[~—–_]{2,}/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (/^[\u0600-\u06FF\s]+(?:\s+[a-z]{1,6})+$/i.test(cleanP) && !/\b[A-Z]{5}\b/.test(cleanP)) {
          cleanP = cleanP.replace(/(?:\s+[a-z]{1,6})+$/, '').trim();
        }
        if (/^[A-Za-z][A-Za-z\s,.\-]*\s+[\u0600-\u06FF]/.test(cleanP)) {
          cleanP = cleanP.replace(/\s+[\u0600-\u06FF].*$/, '').trim();
        }
        cleanP = cleanP
          .replace(/\b(EGYPT)[A-Z]{1,3}$/i, '$1')
          .replace(/\b(SOUTH\s+KOREA|KOREA|EGYPT)\s+[A-Z0-9\s]{2,}$/i, '$1')
          .trim();
        const cleanPNorm = normArSearch(cleanP);
        if (
          cleanP.length >= 3 &&
          /[A-Za-z\u0600-\u06FF]{3,}/.test(cleanP) &&
          !/^(?:first|second|third|fourth|1st|2nd|3rd|fir)\s*(?:orig(?:inal|\.)?|g|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)?$/i.test(cleanP) &&
          !/^(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)$/i.test(cleanP) &&
          !/^(?:ميناء|الميناء|مرفا|مطار|وصول|شحن|تفريغ|port|seaport|airport|harbor|harbour|loading|discharge)$/i.test(cleanPNorm) &&
          !isMetadataOrNoiseLine(cleanP) &&
          !/\b(?:apparent\s+good|good\s+order|order\s+and\s+condition|on\s+board|for\s+carriage|or\s+so\s+near|safely\s+get|goods\s+specified|specified\s+above|value\s+unknown|witness\s+whereof|has\s+signed|see\s+overleaf)\b/i.test(cleanP) &&
          !/^(?:in|on|at|or|to|for|from|and|the|as|by|of|with|shall|may)\s+/i.test(cleanP) &&
          !/\b(?:s\.?a\.?e\.?|l\.?l\.?c\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|company|gmbh|pvt\.?)\b/i.test(cleanP)
        ) {
          return cleanP;
        }
      }
      return null;
    };

    if (!base.originPort) {
      const safePol = findSafeSegPort(
        /(?:\b[pf]ort[ \t]*of[ \t]*loading\b|\borigin[ \t]*port\b|\bloading[ \t]*port\b)[^\n]*\n?[ \t]*([^\n;]{3,85})|\bpol\b[ \t]*[:\-=;|]+[ \t]*([^\n;]{3,65})/gi,
        /\s*(?:\||[pf]ort\s*of\s*discharge|second\s+original|first\s+original|third\s+original)/i
      );
      if (safePol) base.originPort = safePol;
    }

    if (!base.destinationPort) {
      const safePod = findSafeSegPort(
        /(?:\b[pf]ort[ \t]*of[ \t]*discharge\b|\bdestination[ \t]*port\b|\bdischarge[ \t]*port\b)[^\n]*\n?[ \t]*([^\n;]{3,65})|\bpod\b[ \t]*[:\-=;|]+[ \t]*([^\n;]{3,65})/gi,
        /\s*(?:\||[pf]ort\s*of\s*loading|second\s+original|first\s+original|third\s+original)/i
      );
      if (safePod) base.destinationPort = safePod;
    }

    // B/L is carrier transport document, not invoice valuation
    delete base.invoiceTotal;
    delete base.packingListValue;
  } else if (category === 'certificate_of_origin') {
    const cooRef = normalized.match(
      /(?:certificate[ \t]*(?:of[ \t]*origin)?[ \t]*(?:no\.?|num|number|#|ref)|coo[ \t]*(?:no\.?|#|ref)?[ \t]*[:\-=#]|cert\.?[ \t]*no\.?)[ \t]*[:\-=#.]*[ \t]*([A-Z0-9][A-Z0-9\-/]{2,24})/i
    )?.[1];
    if (cooRef) referenceNumber = cooRef.trim();
  } else if (category === 'customs_declaration') {
    const declRef = normalized.match(
      /(?:acid[ \t]*(?:no\.?|num|number|#|ref)|declaration[ \t]*(?:no\.?|num|number|#|ref)|nafeza[ \t]*(?:ref|no\.?)|mirsal[ \t]*(?:ref|no\.?)|fasah[ \t]*(?:ref|no\.?)|free[ \t]*zone[ \t]*(?:form|application)[ \t]*(?:no\.?|ref)?)[ \t]*[:\-=#.]*[ \t]*([A-Z0-9][A-Z0-9\-/]{3,28})/i
    )?.[1];
    if (declRef) referenceNumber = declRef.trim();
  } else if (category === 'commercial_invoice') {
    referenceNumber = base.invoiceNumber || base.shipmentRef;
  }

  // Only treat as service invoice if explicit purpose code exists and no physical cargo/maritime keys on this segment
  if (
    base.grossWeightKg !== undefined ||
    base.netWeightKg !== undefined ||
    base.packagesCount !== undefined ||
    Boolean(base.containerNumber) ||
    Boolean(base.blNumber) ||
    Boolean(base.vesselName)
  ) {
    base.isServiceInvoice = false;
  }

  return { ...base, referenceNumber };
}

export function splitAndClassifyDocumentSections(
  rawText: string,
  fileName: string = '',
  pageTexts?: string[]
): DocumentSegment[] {
  const initialChunks: Array<{ pageNumber: number; text: string }> = [];

  if (pageTexts && pageTexts.length > 0) {
    pageTexts.forEach((txt, idx) => {
      const cleaned = stripFontLicenseNoiseLines(txt).trim();
      if (cleaned) {
        initialChunks.push({ pageNumber: idx + 1, text: cleaned });
      }
    });
  } else if (/\f/.test(rawText)) {
    rawText.split(/\f+/).forEach((txt, idx) => {
      const cleaned = stripFontLicenseNoiseLines(txt).trim();
      if (cleaned) {
        initialChunks.push({ pageNumber: idx + 1, text: cleaned });
      }
    });
  } else {
    // Split on explicit page separators like "--- Page 2 ---" or "=== Packing List ===" or standalone "Page 2"
    const rawLines = rawText.split(/\r?\n/);
    let currentLines: string[] = [];
    let currentPage = 1;
    for (const line of rawLines) {
      const pageMarker = line.match(
        /^\s*(?:[-=]{2,}\s*)?Page\s+(\d+)(?:\s*(?:of|\/)\s*\d+)?(?:\s*[-=]{2,})?\s*$/i
      );
      if (pageMarker) {
        const joined = stripFontLicenseNoiseLines(currentLines.join('\n')).trim();
        if (joined) {
          initialChunks.push({ pageNumber: currentPage, text: joined });
        }
        currentLines = [];
        currentPage = Number(pageMarker[1]) || currentPage + 1;
        continue;
      }
      if (/^\s*(?:={5,}|-{8,})\s*$/.test(line)) {
        const joined = stripFontLicenseNoiseLines(currentLines.join('\n')).trim();
        if (joined) {
          initialChunks.push({ pageNumber: currentPage, text: joined });
          currentPage += 1;
        }
        currentLines = [];
        continue;
      }
      currentLines.push(line);
    }
    const trailing = stripFontLicenseNoiseLines(currentLines.join('\n')).trim();
    if (trailing) {
      initialChunks.push({ pageNumber: currentPage, text: trailing });
    }
  }

  // Further split any chunk that contains multiple distinct document headers on the same page
  const splitChunks: Array<{ pageNumber: number; text: string; explicitCategory: DocumentCategory | null }> = [];
  for (const chunk of initialChunks) {
    const lines = chunk.text.split(/\r?\n/);
    let sectionLines: string[] = [];
    let sectionCategory: DocumentCategory | null = null;

    for (const line of lines) {
      const hdrCat = detectHeaderCategory(line);
      if (
        hdrCat &&
        sectionCategory !== null &&
        sectionLines.filter((l) => l.trim().length > 0).length >= 3 &&
        hdrCat !== sectionCategory
      ) {
        splitChunks.push({
          pageNumber: chunk.pageNumber,
          text: sectionLines.join('\n').trim(),
          explicitCategory: sectionCategory,
        });
        sectionLines = [line];
        sectionCategory = hdrCat;
      } else {
        if (hdrCat && !sectionCategory) sectionCategory = hdrCat;
        sectionLines.push(line);
      }
    }
    if (sectionLines.join('\n').trim()) {
      splitChunks.push({
        pageNumber: chunk.pageNumber,
        text: sectionLines.join('\n').trim(),
        explicitCategory: sectionCategory,
      });
    }
  }

  if (splitChunks.length === 0 && rawText.trim()) {
    splitChunks.push({
      pageNumber: 1,
      text: rawText.trim(),
      explicitCategory: detectDocumentCategoryFromText(rawText, fileName),
    });
  }

  return splitChunks.map((chunk, idx) => {
    const nonTxReason = detectNonTransactionalPageReason(chunk.text);
    const detectedCat: DocumentCategory =
      nonTxReason === 'bl_terms_reverse'
        ? 'bill_of_lading'
        : nonTxReason
        ? 'customs_declaration'
        : chunk.explicitCategory ||
          detectDocumentCategoryFromText(chunk.text, splitChunks.length === 1 ? fileName : '') ||
          'commercial_invoice';

    const nonTxLabels: Record<NonNullable<DocumentSegment['nonTransactionalReason']>, { en: string; ar: string }> = {
      bl_terms_reverse: { en: 'B/L Reverse Terms & Conditions', ar: 'ظهر البوليصة (شروط وأحكام)' },
      power_of_attorney: { en: 'Power of Attorney (POA)', ar: 'توكيل رسمي عام / جمركي' },
      tax_card: { en: 'Tax Card (Supporting Entity Doc)', ar: 'البطاقة الضريبية (مستند كيان)' },
      national_id: { en: 'National ID (Supporting KYC Doc)', ar: 'بطاقة تحقيق الشخصية (KYC)' },
      commercial_registry: { en: 'Commercial Registry', ar: 'السجل التجاري' },
    };

    const rawSegExtracted = nonTxReason
      ? { entityDocs: extractEntityDocsFromText(chunk.text), referenceNumber: undefined }
      : extractFieldsForSegment(chunk.text, detectedCat);
    const { referenceNumber, ...extractedFields } = rawSegExtracted;
    const catMeta = DOCUMENT_CATALOG[detectedCat];
    const pageOrSectionLabel =
      pageTexts && pageTexts.length > 1
        ? `Page ${chunk.pageNumber}`
        : splitChunks.length > 1
        ? `Page ${chunk.pageNumber} / Sec ${idx + 1}`
        : fileName || `Page ${chunk.pageNumber}`;

    const contentHash = computeContentHash(chunk.text);
    const gate = nonTxReason
      ? { ocrGateStatus: 'READY_FOR_MATCH' as const, quarantinedAsPosReceipt: false }
      : normalizeGateStatusFromSanitizer(
          fileName || pageOrSectionLabel,
          chunk.pageNumber,
          chunk.text,
          extractedFields
        );

    return {
      id: `seg-${idx + 1}-${detectedCat}`,
      pageOrSectionLabel,
      pageNumber: chunk.pageNumber,
      category: detectedCat,
      titleEn: nonTxReason ? nonTxLabels[nonTxReason].en : catMeta.nameEn,
      titleAr: nonTxReason ? nonTxLabels[nonTxReason].ar : catMeta.nameAr,
      confidence: chunk.explicitCategory || nonTxReason ? 'high' : 'medium',
      textSnippet: chunk.text.slice(0, 6000),
      extractedFields,
      referenceNumber,
      sourceFileName: fileName || undefined,
      blNumber: extractedFields.blNumber,
      vesselName: extractedFields.vesselName,
      contentHash,
      ocrGateStatus: gate.ocrGateStatus,
      quarantinedAsPosReceipt: gate.quarantinedAsPosReceipt,
      isNonTransactional: Boolean(nonTxReason),
      nonTransactionalReason: nonTxReason || undefined,
    };
  });
}

export function mergeSegmentedPacketFields(segments: DocumentSegment[]): Partial<ShipmentFields> {
  if (segments.length === 0) return {};
  const txSegments = segments.filter((s) => !s.isNonTransactional);
  const mergePool = txSegments.length > 0 ? txSegments : segments;
  if (mergePool.length === 1 && segments.length === 1) {
    return { ...mergePool[0].extractedFields };
  }

  const pickByOrder = <K extends keyof ShipmentFields>(
    key: K,
    preferredCategories: DocumentCategory[]
  ): ShipmentFields[K] | undefined => {
    for (const cat of preferredCategories) {
      const seg = mergePool.find((s) => s.category === cat);
      const val = seg?.extractedFields[key];
      if (val !== undefined && val !== null && val !== '') {
        return val;
      }
    }
    for (const seg of mergePool) {
      const val = seg.extractedFields[key];
      if (val !== undefined && val !== null && val !== '') {
        return val;
      }
    }
    return undefined;
  };

  const merged: Partial<ShipmentFields> = {};
  const assign = <K extends keyof ShipmentFields>(key: K, order: DocumentCategory[]) => {
    const val = pickByOrder(key, order);
    if (val !== undefined) {
      merged[key] = val;
    }
  };

  assign('invoiceNumber', ['commercial_invoice', 'customs_declaration', 'packing_list', 'certificate_of_origin']);
  assign('invoiceDate', ['commercial_invoice', 'customs_declaration', 'packing_list']);
  assign('invoiceCurrency', ['commercial_invoice', 'customs_declaration', 'packing_list']);
  assign('invoiceTotal', ['commercial_invoice', 'customs_declaration']);
  assign('packingListValue', ['packing_list', 'customs_declaration']);
  assign('purposeCode', ['commercial_invoice', 'customs_declaration']);
  assign('incoterms', ['commercial_invoice', 'bill_of_lading', 'customs_declaration']);

  assign('blNumber', ['bill_of_lading', 'customs_declaration', 'commercial_invoice', 'packing_list']);
  assign('vesselName', ['bill_of_lading', 'customs_declaration', 'commercial_invoice']);
  assign('acidOrLc', ['customs_declaration', 'commercial_invoice', 'bill_of_lading']);
  assign('freeZoneFormRef', ['customs_declaration', 'commercial_invoice', 'bill_of_lading']);

  assign('grossWeightKg', ['packing_list', 'bill_of_lading', 'commercial_invoice', 'customs_declaration', 'certificate_of_origin']);
  assign('netWeightKg', ['packing_list', 'bill_of_lading', 'commercial_invoice', 'customs_declaration', 'certificate_of_origin']);
  assign('packagesCount', ['packing_list', 'bill_of_lading', 'commercial_invoice']);

  assign('containerNumber', ['bill_of_lading', 'packing_list', 'customs_declaration', 'commercial_invoice']);
  assign('originPort', ['bill_of_lading', 'commercial_invoice', 'customs_declaration']);
  assign('destinationPort', ['bill_of_lading', 'commercial_invoice', 'customs_declaration']);
  assign('etdDate', ['bill_of_lading', 'commercial_invoice']);
  assign('etaDate', ['bill_of_lading', 'commercial_invoice']);
  assign('docCutoffDate', ['bill_of_lading', 'commercial_invoice']);

  assign('originCountry', ['certificate_of_origin', 'commercial_invoice', 'customs_declaration', 'bill_of_lading', 'packing_list']);
  assign('destinationCountry', ['commercial_invoice', 'bill_of_lading', 'certificate_of_origin', 'packing_list', 'customs_declaration']);

  assign('exporterName', ['commercial_invoice', 'bill_of_lading', 'certificate_of_origin', 'packing_list', 'customs_declaration']);
  assign('importerName', ['commercial_invoice', 'bill_of_lading', 'certificate_of_origin', 'packing_list', 'customs_declaration']);
  assign('hsCode', ['commercial_invoice', 'customs_declaration', 'packing_list', 'bill_of_lading', 'certificate_of_origin']);
  assign('goodsDescriptionEn', ['commercial_invoice', 'bill_of_lading', 'packing_list', 'certificate_of_origin']);
  assign('goodsDescriptionAr', ['commercial_invoice', 'bill_of_lading', 'packing_list']);

  // Merge entity verification documents across all segments (logical OR)
  let hasEntityDoc = false;
  const mergedEntityDocs = {
    poa: false,
    commercial_registry: false,
    tax_card: false,
    national_id: false,
  };
  for (const seg of segments) {
    const ed = seg.extractedFields.entityDocs;
    if (!ed) continue;
    if (ed.poa) {
      mergedEntityDocs.poa = true;
      hasEntityDoc = true;
    }
    if (ed.commercial_registry) {
      mergedEntityDocs.commercial_registry = true;
      hasEntityDoc = true;
    }
    if (ed.tax_card) {
      mergedEntityDocs.tax_card = true;
      hasEntityDoc = true;
    }
    if (ed.national_id) {
      mergedEntityDocs.national_id = true;
      hasEntityDoc = true;
    }
  }
  if (hasEntityDoc) {
    merged.entityDocs = mergedEntityDocs;
  }

  // Merge trade regime (Free Zone Law 72/2017 takes priority when detected anywhere in packet)
  const hasFreeZone =
    segments.some((s) => s.extractedFields.regime === 'FREE_ZONE_IMPORT') ||
    Boolean(merged.freeZoneFormRef);
  if (hasFreeZone) {
    merged.regime = 'FREE_ZONE_IMPORT';
  } else {
    assign('regime', ['customs_declaration', 'commercial_invoice', 'bill_of_lading']);
  }

  const firstRef = segments.find((s) => s.referenceNumber)?.referenceNumber;
  merged.shipmentRef =
    pickByOrder('shipmentRef', ['commercial_invoice', 'customs_declaration', 'bill_of_lading']) ||
    merged.invoiceNumber ||
    merged.blNumber ||
    merged.freeZoneFormRef ||
    firstRef;

  const hasPhysicalCargo =
    merged.grossWeightKg !== undefined ||
    merged.netWeightKg !== undefined ||
    merged.packagesCount !== undefined ||
    Boolean(merged.containerNumber) ||
    Boolean(merged.blNumber) ||
    Boolean(merged.vesselName) ||
    segments.some((s) => s.category === 'packing_list' || s.category === 'bill_of_lading');

  if (hasPhysicalCargo) {
    merged.isServiceInvoice = false;
  } else if (merged.purposeCode && /^P/i.test(merged.purposeCode)) {
    merged.isServiceInvoice = true;
  }

  return merged;
}

export async function parseUploadedFileOffline(
  file: File,
  options?: OcrProgressOptions
): Promise<{
  record: UploadedFileRecord;
  detectedCategory: DocumentCategory | null;
}> {
  const name = file.name || 'document';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const isImage =
    file.type.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'tif', 'tiff', 'bmp'].includes(ext);

  let textSnippet = '';
  let pageTexts: string[] | undefined;
  let previewDataUrl: string | undefined;
  let ocrEngineUsed: UploadedFileRecord['ocrEngineUsed'] = 'structured';
  let qualityReport: UploadedFileRecord['qualityReport'] = {
    luminance: 255,
    contrast: 100,
    status: 'NON_IMAGE',
    messageEn: `Structured document (${ext.toUpperCase() || 'FILE'}) parsed offline.`,
    messageAr: `تم تحليل المستند (${ext.toUpperCase() || 'FILE'}) محلياً بدون اتصال.`,
  };

  if (isImage) {
    previewDataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (previewDataUrl) {
      qualityReport = await analyzeImageQualityOffline(previewDataUrl);
    }

    // 1. Real in-browser OCR via tesseract.js (with auto-rotation + Otsu binarization + optional manual ROI)
    const tesseractText = await runTesseractOcr(previewDataUrl || file, options);
    if (tesseractText) {
      textSnippet = tesseractText;
      ocrEngineUsed = 'tesseract';
    }

    // 2. Fallback to browser-native TextDetector if Tesseract failed (e.g. offline traineddata unavailable)
    if (!textSnippet) {
      const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null;
      if (win && typeof win.TextDetector === 'function' && previewDataUrl) {
        try {
          const imgEl = new Image();
          imgEl.src = previewDataUrl;
          await imgEl.decode();
          const DetectorCtor = win.TextDetector as new () => {
            detect: (src: HTMLImageElement) => Promise<Array<{ rawValue: string }>>;
          };
          const detector = new DetectorCtor();
          const blocks = await detector.detect(imgEl);
          textSnippet = blocks.map((b) => b.rawValue).join('\n').trim();
          if (textSnippet) {
            ocrEngineUsed = 'text_detector';
          }
        } catch {
          textSnippet = '';
        }
      }
    }

    if (!textSnippet) {
      ocrEngineUsed = 'fallback';
      textSnippet = `Image "${name}" inspected (OCR returned no readable text or offline traineddata cache was unavailable). Use pasted text, manual entry, or "Fill Sample Commercial Invoice Data" to populate fields.`;
    }
  } else if (['xlsx', 'xls'].includes(ext)) {
    const buf = await file.arrayBuffer();
    textSnippet = await extractTextFromSpreadsheetBuffer(buf);
  } else if (ext === 'docx') {
    const buf = await file.arrayBuffer();
    textSnippet = await extractTextFromDocxBuffer(buf);
  } else if (ext === 'pdf') {
    const buf = await file.arrayBuffer();
    // Warm up the offline Tesseract worker IN PARALLEL while PDF.js renders scanned pages
    warmUpOfflineOcrWorker(options?.language ?? 'ara+eng');
    // 1. Browser 100% offline PDF.js extraction + crisp 1650px lossless PNG render for scanned pages
    const pdfJsResult = await readPdfPagesOfflineWithPdfJs(buf, {
      maxPages: 20,
      targetWidthPx: 1650,
      onProgress: options?.onProgress,
    });

    if (pdfJsResult && pdfJsResult.pages.length > 0) {
      const resolvedPages: string[] = [];
      let scannedPagesOcrCount = 0;
      const MAX_SCANNED_PAGES_OCR = 16;
      const scannedPagesTotal = pdfJsResult.pages.filter((p) => p.needsOcr && p.imageDataUrl).length;

      for (const page of pdfJsResult.pages) {
        if (!previewDataUrl && page.imageDataUrl) {
          previewDataUrl = page.imageDataUrl;
        }
        if (!page.needsOcr && page.text) {
          resolvedPages.push(page.text);
        } else if (page.imageDataUrl && scannedPagesOcrCount < MAX_SCANNED_PAGES_OCR) {
          const ocrIndex = scannedPagesOcrCount;
          scannedPagesOcrCount += 1;
          if (page.pageNumber === 1) {
            qualityReport = await analyzeImageQualityOffline(page.imageDataUrl);
          }
          const ocrText = await runTesseractOcr(page.imageDataUrl, {
            ...options,
            language: options?.language ?? 'ara+eng',
            onProgress: options?.onProgress
              ? (pct, st) =>
                  options.onProgress?.(
                    35 +
                      Math.round(
                        ((ocrIndex + pct / 100) / Math.max(1, Math.min(MAX_SCANNED_PAGES_OCR, scannedPagesTotal))) *
                          65
                      ),
                    `PDF Page ${page.pageNumber}: ${st}`
                  )
              : undefined,
          });
          if (ocrText.trim()) {
            resolvedPages.push(ocrText.trim());
            ocrEngineUsed = 'tesseract';
          }
        }
      }

      if (resolvedPages.length > 0) {
        pageTexts = resolvedPages;
        textSnippet = resolvedPages
          .map((p, idx) => (resolvedPages.length > 1 ? `--- Page ${idx + 1} ---\n${p}` : p))
          .join('\n\n');
      }
    }

    // 2. Fallback to pure-JS PDF stream parser (also used in headless Node tests)
    if (!textSnippet) {
      const pages = await extractPdfPagesText(buf);
      if (pages.length > 0) {
        pageTexts = pages;
        textSnippet = pages
          .map((p, idx) => (pages.length > 1 ? `--- Page ${idx + 1} ---\n${p}` : p))
          .join('\n\n');
      } else {
        // Render/extract embedded JPEG scans from scanned PDFs and run preprocessed OCR before falling back
        const embeddedImages = extractEmbeddedImagesFromPdfBuffer(buf);
        if (embeddedImages.length > 0) {
          previewDataUrl = previewDataUrl || embeddedImages[0];
          qualityReport = await analyzeImageQualityOffline(embeddedImages[0]);
          const ocrPages: string[] = [];
          for (let i = 0; i < Math.min(6, embeddedImages.length); i++) {
            const ocrText = await runTesseractOcr(embeddedImages[i], {
              ...options,
              language: options?.language ?? 'ara+eng',
              onProgress: options?.onProgress
                ? (pct, st) =>
                    options.onProgress?.(
                      Math.round(((i + pct / 100) / Math.min(6, embeddedImages.length)) * 100),
                      `Page ${i + 1}: ${st}`
                    )
                : undefined,
            });
            if (ocrText.trim()) ocrPages.push(ocrText.trim());
          }
          if (ocrPages.length > 0) {
            pageTexts = ocrPages;
            textSnippet = ocrPages
              .map((p, idx) => (ocrPages.length > 1 ? `--- Page ${idx + 1} ---\n${p}` : p))
              .join('\n\n');
            ocrEngineUsed = 'tesseract';
          }
        }
        if (!textSnippet) {
          ocrEngineUsed = 'fallback';
          textSnippet = `PDF loaded (${name}). Compressed or scanned PDF stream detected — upload an image scan or use Re-run OCR / Manual ROI Crop, paste text, or fill fields directly.`;
        }
      }
    }

    if (!previewDataUrl) {
      previewDataUrl = renderTextPagePreviewDataUrl(name, textSnippet);
    }
  } else {
    textSnippet = await file.text();
  }

  const rawTextBeforeStrip = textSnippet;
  const preSanitize = sanitizeShipmentExtraction({
    fileName: name,
    pageNumber: 1,
    rawText: rawTextBeforeStrip,
  });

  // Strip PDF metadata, Adobe Acrobat producer tags, D:2026... timestamps, and font license noise before field extraction
  const cleanedText =
    ocrEngineUsed === 'fallback' ? rawTextBeforeStrip : stripFontLicenseNoiseLines(rawTextBeforeStrip);
  const preNoiseRatio = preSanitize.noiseRatio;
  const isHardCorruptedPayload =
    preSanitize.quarantinedAsCorrupted ||
    hasFontStreamNoise(rawTextBeforeStrip) ||
    preNoiseRatio > 0.25 ||
    (ocrEngineUsed !== 'fallback' && !cleanedText.trim() && rawTextBeforeStrip.trim().length > 0);

  if (!isImage && !previewDataUrl && ocrEngineUsed !== 'fallback') {
    previewDataUrl = renderTextPagePreviewDataUrl(name, cleanedText || rawTextBeforeStrip);
  }

  const fileId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const rawSegments =
    ocrEngineUsed === 'fallback' || isHardCorruptedPayload
      ? []
      : splitAndClassifyDocumentSections(cleanedText, name, pageTexts);
  const segments: DocumentSegment[] = rawSegments.map((seg) => ({
    ...seg,
    id: `${fileId}-${seg.id}`,
    sourceFileId: fileId,
    sourceFileName: name,
  }));
  const candidateExtracted =
    isHardCorruptedPayload || ocrEngineUsed === 'fallback'
      ? {}
      : segments.length > 0
      ? mergeSegmentedPacketFields(segments)
      : extractFieldsFromText(cleanedText);

  const gate = normalizeGateStatusFromSanitizer(name, 1, rawTextBeforeStrip, candidateExtracted);
  const isQuarantinedOrBlocked =
    isHardCorruptedPayload || gate.quarantinedAsPosReceipt;

  // Never let quarantined POS receipts or PDF/font-corrupted payloads leak fields into the packet
  const rawExtracted = isQuarantinedOrBlocked ? {} : candidateExtracted;
  const rawExtractedCount = Object.keys(rawExtracted).length;
  const isImageDraftFallback = isImage && rawExtractedCount === 0 && !isQuarantinedOrBlocked;
  const detectedFields = isImageDraftFallback
    ? { ...getImageDraftDefaults(name), ...rawExtracted }
    : rawExtracted;
  const detectedCategory = isQuarantinedOrBlocked
    ? null
    : segments[0]?.category || detectDocumentCategoryFromText(cleanedText || rawTextBeforeStrip, name);

  const effectiveGateStatus =
    ocrEngineUsed === 'fallback' || isImageDraftFallback || isQuarantinedOrBlocked
      ? 'OCR_CORRUPTED_REPROCESS_REQUIRED'
      : gate.ocrGateStatus;
  const contentHash = computeContentHash(rawTextBeforeStrip);

  const extractionStatus: UploadedFileRecord['extractionStatus'] =
    effectiveGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
      ? 'sparse'
      : isImageDraftFallback
      ? 'sparse'
      : rawExtractedCount > 0
      ? 'completed'
      : 'sparse';

  return {
    record: {
      id: fileId,
      name,
      mimeType: file.type || ext,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      previewDataUrl,
      qualityReport,
      extractedTextSnippet: (cleanedText || rawTextBeforeStrip).slice(0, 6000),
      detectedFields,
      detectedCategory,
      extractionStatus,
      rawExtractedCount,
      isImageDraftFallback,
      ocrEngineUsed,
      segments: !isQuarantinedOrBlocked && segments.length > 0 ? segments : undefined,
      contentHash,
      ocrGateStatus: effectiveGateStatus,
      quarantinedAsPosReceipt: gate.quarantinedAsPosReceipt,
      quarantinedAsCorrupted: isHardCorruptedPayload,
      noiseRatio: gate.noiseRatio,
      appliedRoi: options?.roi,
    },
    detectedCategory,
  };
}

export function consolidateUploadedFiles(files: UploadedFileRecord[]): {
  mergedFields: Partial<ShipmentFields>;
  segments: DocumentSegment[];
  fieldSources: Partial<Record<keyof ShipmentFields, string[]>>;
  fieldProvenance: Partial<Record<keyof ShipmentFields, FieldProvenanceEntry[]>>;
  deduplicatedCount: number;
} {
  const rawAllSegments: DocumentSegment[] = [];

  for (const file of files) {
    // Exclude quarantined POS receipts & OCR-corrupted/unreadable files so they never pollute merged fields
    if (
      file.quarantinedAsPosReceipt ||
      file.quarantinedAsCorrupted ||
      file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
    ) {
      continue;
    }

    if (file.segments && file.segments.length > 0) {
      for (const seg of file.segments) {
        if (
          seg.quarantinedAsPosReceipt ||
          seg.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
        ) {
          continue;
        }
        rawAllSegments.push({
          ...seg,
          sourceFileId: seg.sourceFileId || file.id,
          sourceFileName: seg.sourceFileName || file.name,
        });
      }
    } else if (!file.isImageDraftFallback && Object.keys(file.detectedFields).length > 0) {
      const cat = file.detectedCategory || 'commercial_invoice';
      const meta = DOCUMENT_CATALOG[cat];
      const gate = normalizeGateStatusFromSanitizer(
        file.name,
        1,
        file.extractedTextSnippet || '',
        file.detectedFields
      );
      if (gate.quarantinedAsPosReceipt || gate.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED') {
        continue;
      }
      rawAllSegments.push({
        id: `${file.id}-seg-1-${cat}`,
        pageOrSectionLabel: file.name,
        pageNumber: 1,
        category: cat,
        titleEn: meta.nameEn,
        titleAr: meta.nameAr,
        confidence: file.detectedCategory ? 'high' : 'medium',
        textSnippet: file.extractedTextSnippet.slice(0, 6000),
        extractedFields: file.detectedFields,
        referenceNumber:
          file.detectedFields.invoiceNumber ||
          file.detectedFields.blNumber ||
          file.detectedFields.shipmentRef ||
          undefined,
        sourceFileId: file.id,
        sourceFileName: file.name,
        blNumber: file.detectedFields.blNumber,
        vesselName: file.detectedFields.vesselName,
        contentHash: file.contentHash || computeContentHash(file.extractedTextSnippet || ''),
        ocrGateStatus: file.ocrGateStatus ?? gate.ocrGateStatus,
        quarantinedAsPosReceipt: file.quarantinedAsPosReceipt ?? gate.quarantinedAsPosReceipt,
      });
    }
  }

  // Deduplicate identical pages/packets by (contentHash + B/L or serial key) while keeping distinct B/Ls intact
  const { uniqueSegments: allSegments, skippedDuplicates } =
    deduplicateSegmentsAndPages(rawAllSegments);

  let mergedFields: Partial<ShipmentFields> = {};
  if (allSegments.length > 0) {
    mergedFields = mergeSegmentedPacketFields(allSegments);
  } else {
    for (const file of files) {
      if (
        file.isImageDraftFallback ||
        file.quarantinedAsPosReceipt ||
        file.quarantinedAsCorrupted ||
        file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
      ) {
        continue;
      }
      for (const key of Object.keys(file.detectedFields) as (keyof ShipmentFields)[]) {
        const val = file.detectedFields[key];
        if (val !== undefined && val !== null && val !== '') {
          (mergedFields as Record<string, unknown>)[key] = val;
        }
      }
    }
  }

  const fieldSources: Partial<Record<keyof ShipmentFields, string[]>> = {};
  const fieldProvenance: Partial<Record<keyof ShipmentFields, FieldProvenanceEntry[]>> = {};
  const addSource = (key: keyof ShipmentFields, src: string, pageNumber: number) => {
    const existing = fieldSources[key] ?? [];
    if (!existing.includes(src)) {
      fieldSources[key] = [...existing, src];
    }
    const existingProv = fieldProvenance[key] ?? [];
    if (!existingProv.some((p) => p.fileName === src && p.pageNumber === pageNumber)) {
      fieldProvenance[key] = [...existingProv, { fileName: src, pageNumber }];
    }
  };

  for (const seg of allSegments) {
    const srcLabel = seg.sourceFileName || seg.pageOrSectionLabel;
    const pageNo = seg.pageNumber || 1;
    for (const key of Object.keys(seg.extractedFields) as (keyof ShipmentFields)[]) {
      const val = seg.extractedFields[key];
      if (val !== undefined && val !== null && val !== '') {
        addSource(key, srcLabel, pageNo);
      }
    }
  }

  if (!fieldSources.shipmentRef && fieldSources.invoiceNumber) {
    fieldSources.shipmentRef = [...fieldSources.invoiceNumber];
  }
  if (!fieldProvenance.shipmentRef && fieldProvenance.invoiceNumber) {
    fieldProvenance.shipmentRef = [...fieldProvenance.invoiceNumber];
  }

  return {
    mergedFields,
    segments: allSegments,
    fieldSources,
    fieldProvenance,
    deduplicatedCount: skippedDuplicates.length,
  };
}
