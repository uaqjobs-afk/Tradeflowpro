import { ShipmentFields } from '../types/tradeflow';

/**
 * 100% Offline Bilingual Arabic↔English Normalization, Semantic Equivalence &
 * Pre-Insertion Extraction Reviewer for TradeFlow Agent Pro.
 *
 * Ensures:
 * 1. Identical values written in Arabic in one document and English in another
 *    (countries, ports, incoterms, currencies, company/vessel names, goods)
 *    are recognized as MATCHED rather than flagged as false compliance errors.
 * 2. Extracted OCR/PDF candidate values are smartly reviewed before display or
 *    insertion to strip label echoes and reject cross-column contamination.
 */

const ARABIC_INDIC_DIGITS: Record<string, string> = {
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

export function normalizeArabicScript(raw: string): string {
  return String(raw || '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠-٩۰-۹٫٬]/g, (ch) => ARABIC_INDIC_DIGITS[ch] ?? ch)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip harakat & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasArabicText(raw: string): boolean {
  return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(raw || '');
}

export function hasLatinText(raw: string): boolean {
  return /[A-Za-z]/.test(raw || '');
}

// ---------------------------------------------------------------------------
// Bilingual Canonical Dictionaries (Offline)
// ---------------------------------------------------------------------------

const COUNTRY_SYNONYMS: Array<{ canonical: string; terms: string[] }> = [
  { canonical: 'egypt', terms: ['egypt', 'eg', 'egy', 'arab republic of egypt', 'مصر', 'جمهوريه مصر العربيه', 'جمهوريه مصر', 'المصريه'] },
  { canonical: 'uae', terms: ['uae', 'u a e', 'ae', 'are', 'united arab emirates', 'emirates', 'dubai', 'abu dhabi', 'sharjah', 'الامارات', 'دوله الامارات', 'الامارات العربيه المتحده', 'دبي', 'ابوظبي', 'ابو ظبي', 'الشارقه'] },
  { canonical: 'ksa', terms: ['ksa', 'sa', 'sau', 'saudi arabia', 'saudi', 'kingdom of saudi arabia', 'السعوديه', 'المملكه العربيه السعوديه', 'سعودي'] },
  { canonical: 'china', terms: ['china', 'cn', 'chn', 'prc', 'peoples republic of china', 'الصين', 'جمهوريه الصين الشعبيه', 'صيني', 'صينيه'] },
  { canonical: 'germany', terms: ['germany', 'de', 'deu', 'deutschland', 'federal republic of germany', 'المانيا', 'جمهوريه المانيا', 'الماني', 'المانيه'] },
  { canonical: 'india', terms: ['india', 'in', 'ind', 'republic of india', 'الهند', 'جمهوريه الهند', 'هندي'] },
  { canonical: 'turkey', terms: ['turkey', 'turkiye', 'tr', 'tur', 'republic of turkey', 'تركيا', 'الجمهوريه التركيه', 'تركي'] },
  { canonical: 'italy', terms: ['italy', 'it', 'ita', 'italia', 'ايطاليا', 'ايطالي'] },
  { canonical: 'france', terms: ['france', 'fr', 'fra', 'فرنسا', 'فرنسي'] },
  { canonical: 'spain', terms: ['spain', 'es', 'esp', 'espana', 'اسبانيا', 'اسباني'] },
  { canonical: 'netherlands', terms: ['netherlands', 'holland', 'nl', 'nld', 'هولندا', 'هولندي'] },
  { canonical: 'belgium', terms: ['belgium', 'be', 'bel', 'بلجيكا', 'بلجيكي'] },
  { canonical: 'usa', terms: ['usa', 'us', 'u s a', 'united states', 'united states of america', 'america', 'امريكا', 'الولايات المتحده', 'الولايات المتحده الامريكيه'] },
  { canonical: 'uk', terms: ['uk', 'gb', 'gbr', 'united kingdom', 'great britain', 'england', 'بريطانيا', 'المملكه المتحده', 'انجلترا'] },
  { canonical: 'japan', terms: ['japan', 'jp', 'jpn', 'اليابان', 'ياباني'] },
  { canonical: 'south korea', terms: ['south korea', 'korea', 'kr', 'kor', 'republic of korea', 'كوريا الجنوبيه', 'كوريا'] },
  { canonical: 'jordan', terms: ['jordan', 'jo', 'jor', 'الاردن', 'المملكه الاردنيه'] },
  { canonical: 'kuwait', terms: ['kuwait', 'kw', 'kwt', 'الكويت', 'دوله الكويت'] },
  { canonical: 'qatar', terms: ['qatar', 'qa', 'qat', 'قطر', 'دوله قطر'] },
  { canonical: 'bahrain', terms: ['bahrain', 'bh', 'bhr', 'البحرين', 'مملكه البحرين'] },
  { canonical: 'oman', terms: ['oman', 'om', 'omn', 'سلطنه عمان', 'عمان'] },
  { canonical: 'morocco', terms: ['morocco', 'ma', 'mar', 'المغرب', 'المملكه المغربيه'] },
  { canonical: 'tunisia', terms: ['tunisia', 'tn', 'tun', 'تونس'] },
  { canonical: 'algeria', terms: ['algeria', 'dz', 'dza', 'الجزائر'] },
  { canonical: 'lebanon', terms: ['lebanon', 'lb', 'lbn', 'لبنان'] },
  { canonical: 'iraq', terms: ['iraq', 'iq', 'irq', 'العراق'] },
  { canonical: 'sudan', terms: ['sudan', 'sd', 'sdn', 'السودان'] },
  { canonical: 'libya', terms: ['libya', 'ly', 'lby', 'ليبيا'] },
  { canonical: 'brazil', terms: ['brazil', 'br', 'bra', 'البرازيل'] },
  { canonical: 'russia', terms: ['russia', 'ru', 'rus', 'russian federation', 'روسيا'] },
  { canonical: 'vietnam', terms: ['vietnam', 'viet nam', 'vn', 'vnm', 'فيتنام'] },
  { canonical: 'malaysia', terms: ['malaysia', 'my', 'mys', 'ماليزيا'] },
  { canonical: 'indonesia', terms: ['indonesia', 'id', 'idn', 'اندونيسيا'] },
  { canonical: 'thailand', terms: ['thailand', 'th', 'tha', 'تايلاند'] },
  { canonical: 'singapore', terms: ['singapore', 'sg', 'sgp', 'سنغافوره'] },
  { canonical: 'taiwan', terms: ['taiwan', 'tw', 'twn', 'تايوان'] },
  { canonical: 'pakistan', terms: ['pakistan', 'pk', 'pak', 'باكستان'] },
  { canonical: 'bangladesh', terms: ['bangladesh', 'bd', 'bgd', 'بنجلاديش', 'بنغلاديش'] },
  { canonical: 'switzerland', terms: ['switzerland', 'ch', 'che', 'سويسرا'] },
  { canonical: 'poland', terms: ['poland', 'pl', 'pol', 'بولندا'] },
  { canonical: 'greece', terms: ['greece', 'gr', 'grc', 'اليونان'] },
  { canonical: 'romania', terms: ['romania', 'ro', 'rou', 'رومانيا'] },
  { canonical: 'portugal', terms: ['portugal', 'pt', 'prt', 'البرتغال'] },
  { canonical: 'austria', terms: ['austria', 'at', 'aut', 'النمسا'] },
  { canonical: 'sweden', terms: ['sweden', 'se', 'swe', 'السويد'] },
  { canonical: 'denmark', terms: ['denmark', 'dk', 'dnk', 'الدنمارك'] },
  { canonical: 'norway', terms: ['norway', 'no', 'nor', 'النرويج'] },
  { canonical: 'finland', terms: ['finland', 'fi', 'fin', 'فنلندا'] },
  { canonical: 'canada', terms: ['canada', 'ca', 'can', 'كندا'] },
  { canonical: 'australia', terms: ['australia', 'au', 'aus', 'استراليا'] },
  { canonical: 'mexico', terms: ['mexico', 'mx', 'mex', 'المكسيك'] },
  { canonical: 'south africa', terms: ['south africa', 'za', 'zaf', 'جنوب افريقيا'] },
  { canonical: 'kenya', terms: ['kenya', 'ke', 'ken', 'كينيا'] },
  { canonical: 'nigeria', terms: ['nigeria', 'ng', 'nga', 'نيجيريا'] },
  { canonical: 'ethiopia', terms: ['ethiopia', 'et', 'eth', 'اثيوبيا'] },
  { canonical: 'eu', terms: ['eu', 'european union', 'الاتحاد الاوروبي'] },
];

const PORT_SYNONYMS: Array<{ canonical: string; terms: string[] }> = [
  { canonical: 'alexandria', terms: ['alexandria', 'egaly', 'alex', 'الاسكندريه', 'اسكندريه'] },
  { canonical: 'dekheila', terms: ['dekheila', 'el dekheila', 'egdek', 'الدخيله'] },
  { canonical: 'ain sokhna', terms: ['ain sokhna', 'sokhna', 'egsok', 'العين السخنه', 'السخنه'] },
  { canonical: 'port said', terms: ['port said', 'port said east', 'port said west', 'egpsd', 'egpse', 'بورسعيد', 'بور سعيد', 'ميناء بورسعيد', 'ميناء بور سعيد', 'شرق بورسعيد', 'غرب بورسعيد'] },
  { canonical: 'damietta', terms: ['damietta', 'egdam', 'دمياط'] },
  { canonical: 'suez', terms: ['suez', 'egsuz', 'السويس', 'بورتوفيق'] },
  { canonical: 'safaga', terms: ['safaga', 'egsfg', 'سفاجا'] },
  { canonical: 'adabiya', terms: ['adabiya', 'egadb', 'الادبيه'] },
  { canonical: 'cairo', terms: ['cairo', 'egcai', 'القاهره'] },
  { canonical: 'jebel ali', terms: ['jebel ali', 'aejea', 'جبل علي'] },
  { canonical: 'dubai', terms: ['dubai', 'aedxb', 'port rashid', 'دبي', 'راشد'] },
  { canonical: 'abu dhabi', terms: ['abu dhabi', 'khalifa', 'khalifa port', 'aeauh', 'ابوظبي', 'ابو ظبي', 'خليفه'] },
  { canonical: 'sharjah', terms: ['sharjah', 'khor fakkan', 'aeshj', 'الشارقه', 'خورفكان'] },
  { canonical: 'jeddah', terms: ['jeddah', 'jeddah islamic port', 'sajed', 'جده', 'جده الاسلامي'] },
  { canonical: 'dammam', terms: ['dammam', 'king abdulaziz port', 'sadmm', 'الدمام', 'الملك عبدالعزيز'] },
  { canonical: 'yanbu', terms: ['yanbu', 'saynb', 'ينبع'] },
  { canonical: 'riyadh', terms: ['riyadh', 'saruh', 'الرياض'] },
  { canonical: 'hamburg', terms: ['hamburg', 'deham', 'هامبورغ', 'هامبورج'] },
  { canonical: 'bremen', terms: ['bremen', 'bremerhaven', 'debre', 'debrv', 'بريمن'] },
  { canonical: 'rotterdam', terms: ['rotterdam', 'nlrtm', 'روتردام'] },
  { canonical: 'antwerp', terms: ['antwerp', 'beanr', 'انتويرب'] },
  { canonical: 'shanghai', terms: ['shanghai', 'cnsha', 'شنغهاي'] },
  { canonical: 'ningbo', terms: ['ningbo', 'cnnbo', 'نينغبو', 'نينجبو'] },
  { canonical: 'shenzhen', terms: ['shenzhen', 'yantian', 'shekou', 'cnszx', 'شنتشن'] },
  { canonical: 'qingdao', terms: ['qingdao', 'cntao', 'تشينغداو', 'تشينجداو'] },
  { canonical: 'guangzhou', terms: ['guangzhou', 'nansha', 'cncan', 'قوانغتشو', 'جوانزو'] },
  { canonical: 'tianjin', terms: ['tianjin', 'xingang', 'cntsn', 'تيانجين'] },
  { canonical: 'xiamen', terms: ['xiamen', 'cnxmn', 'شيامن'] },
  { canonical: 'hong kong', terms: ['hong kong', 'hkhkg', 'هونج كونج', 'هونغ كونغ'] },
  { canonical: 'mumbai', terms: ['mumbai', 'nhava sheva', 'jnpt', 'innsa', 'inbom', 'مومباي', 'نافا شيفا'] },
  { canonical: 'chennai', terms: ['chennai', 'inmaa', 'تشيناي'] },
  { canonical: 'mundra', terms: ['mundra', 'inmun', 'موندرا'] },
  { canonical: 'istanbul', terms: ['istanbul', 'ambarli', 'trist', 'اسطنبول', 'امبارلي'] },
  { canonical: 'mersin', terms: ['mersin', 'trmer', 'مرسين'] },
  { canonical: 'izmir', terms: ['izmir', 'trizm', 'ازمير'] },
  { canonical: 'genoa', terms: ['genoa', 'itgoa', 'جنوه', 'جنوى'] },
  { canonical: 'naples', terms: ['naples', 'itnap', 'نابولي'] },
  { canonical: 'marseille', terms: ['marseille', 'frmrs', 'مارسيليا', 'مرسيليا'] },
  { canonical: 'le havre', terms: ['le havre', 'frleh', 'لوهافر'] },
  { canonical: 'valencia', terms: ['valencia', 'esvlc', 'فالنسيا'] },
  { canonical: 'barcelona', terms: ['barcelona', 'esbcn', 'برشلونه'] },
  { canonical: 'aqaba', terms: ['aqaba', 'joaqj', 'العقبه'] },
  { canonical: 'salalah', terms: ['salalah', 'omsll', 'صلاله'] },
  { canonical: 'sohar', terms: ['sohar', 'omsoh', 'صحار'] },
  { canonical: 'hamad', terms: ['hamad', 'doha', 'qahmd', 'حمد', 'الدوحه'] },
  { canonical: 'shuwaikh', terms: ['shuwaikh', 'kwswk', 'الشويخ', 'الكويت'] },
  { canonical: 'casablanca', terms: ['casablanca', 'macas', 'الدار البيضاء'] },
  { canonical: 'tanger', terms: ['tanger', 'tangier', 'tangier med', 'matng', 'طنجه', 'طنجه المتوسط'] },
  { canonical: 'beirut', terms: ['beirut', 'lbbey', 'بيروت'] },
  { canonical: 'singapore', terms: ['singapore', 'sgsin', 'سنغافوره'] },
  { canonical: 'busan', terms: ['busan', 'pusan', 'krpus', 'بوسان'] },
  { canonical: 'ulsan', terms: ['ulsan', 'ulsan seaport', 'kruls', 'krusn', 'اولسان'] },
];

const INCOTERMS_SYNONYMS: Record<string, string> = {
  fob: 'FOB', 'فوب': 'FOB', 'تسليم علي ظهر السفينه': 'FOB', 'تسليم ظهر السفينه': 'FOB',
  cif: 'CIF', 'سيف': 'CIF', 'التكلفه والتامين والشحن': 'CIF', 'شامل الشحن والتامين': 'CIF',
  cfr: 'CFR', 'سي اف ار': 'CFR', 'cnf': 'CFR', 'c&f': 'CFR', 'التكلفه والشحن': 'CFR',
  exw: 'EXW', 'اكس ووركس': 'EXW', 'تسليم المصنع': 'EXW', 'تسليم ارض المصنع': 'EXW',
  ddp: 'DDP', 'دي دي بي': 'DDP', 'تسليم خالص الجمارك': 'DDP', 'تسليم مدفوع الرسوم': 'DDP',
  dap: 'DAP', 'دي ايه بي': 'DAP', 'تسليم في المكان': 'DAP',
  dpu: 'DPU', 'دي بي يو': 'DPU',
  fca: 'FCA', 'اف سي ايه': 'FCA', 'ناقل حر': 'FCA',
  cip: 'CIP', 'سي اي بي': 'CIP',
  cpt: 'CPT', 'سي بي تي': 'CPT',
  fas: 'FAS', 'اف ايه اس': 'FAS',
};

const CURRENCY_SYNONYMS: Record<string, string> = {
  usd: 'USD', '$': 'USD', 'us$': 'USD', 'دولار': 'USD', 'دولار امريكي': 'USD', 'دولارات': 'USD',
  eur: 'EUR', '€': 'EUR', 'يورو': 'EUR',
  sar: 'SAR', 'ريال': 'SAR', 'ريال سعودي': 'SAR', 'ر س': 'SAR',
  aed: 'AED', 'درهم': 'AED', 'درهم اماراتي': 'AED', 'د ا': 'AED',
  egp: 'EGP', 'جنيه مصري': 'EGP', 'ج م': 'EGP', 'le': 'EGP', 'l e': 'EGP',
  gbp: 'GBP', '£': 'GBP', 'جنيه استرليني': 'GBP', 'استرليني': 'GBP',
  inr: 'INR', '₹': 'INR', 'روبيه': 'INR', 'روبيه هنديه': 'INR',
  cny: 'CNY', 'rmb': 'CNY', 'يوان': 'CNY', 'يوان صيني': 'CNY',
  jpy: 'JPY', '¥': 'JPY', 'ين': 'JPY',
  try: 'TRY', 'ليره': 'TRY', 'ليره تركيه': 'TRY',
  kwd: 'KWD', 'دينار كويتي': 'KWD',
  qar: 'QAR', 'ريال قطري': 'QAR',
  jod: 'JOD', 'دينار اردني': 'JOD',
};

// Trade & company Arabic→English word dictionary for semantic equivalence
const TRADE_TOKEN_MAP: Record<string, string> = {
  // Corporate / entity forms (mapped to stopword '' when legal suffix, or canonical EN)
  'شركه': '', 'مؤسسه': '', 'مجموعه': 'group', 'القابضه': 'holding', 'المحدوده': '', 'ذمم': '', 'شذمم': '',
  'شمع': '', 'مساهمه': '', 'مصريه': 'egyptian', 'المصريه': 'egyptian', 'للتجاره': 'trading', 'تجاره': 'trading',
  'التجاريه': 'trading', 'تجاري': 'trading', 'للتصدير': 'export', 'تصدير': 'export', 'للاستيراد': 'import',
  'استيراد': 'import', 'والاستيراد': 'import', 'والتصدير': 'export', 'والصناعه': 'industrial', 'للصناعه': 'industrial',
  'للصناعات': 'industries', 'صناعات': 'industries', 'صناعيه': 'industrial', 'الصناعيه': 'industrial',
  'العالميه': 'international', 'الدوليه': 'international', 'دوليه': 'international', 'المتحده': 'united',
  'الخليج': 'gulf', 'النيل': 'nile', 'الدلتا': 'delta', 'القاهره': 'cairo', 'الاسكندريه': 'alexandria',
  'الشرق': 'east', 'الغرب': 'west', 'الشمال': 'north', 'الجنوب': 'south', 'مصر': 'egypt', 'العربيه': 'arab',
  'الوطنيه': 'national', 'الاهلي': 'national', 'الهندسيه': 'engineering', 'للهندسه': 'engineering',
  'المقاولات': 'contracting', 'للمقاولات': 'contracting', 'التوريدات': 'supply', 'للتوريدات': 'supply',
  'التوزيع': 'distribution', 'الشحن': 'shipping', 'البحريه': 'marine', 'بحريه': 'marine', 'الملاحه': 'navigation',
  'الخطوط': 'lines', 'البنك': 'bank', 'مصرف': 'bank', 'بنك': 'bank',
  // Common company names in trade corridors
  'الفطيم': 'futtaim', 'السويدي': 'elsewedy', 'العربي': 'elaraby', 'الرياض': 'riyadh', 'جلف': 'gulf',
  'جريد': 'grid', 'الشبكه': 'grid', 'ميناء': '', 'الميناء': '', 'مرفا': '', 'مطار': 'airport',
  // Vessel prefixes & words
  'باخره': '', 'الباخره': '', 'سفينه': '', 'السفينه': '', 'مركب': '', 'ام': '', 'في': '',
  'باسيفيك': 'pacific', 'تريدر': 'trader', 'ميرسك': 'maersk', 'هاباج': 'hapag', 'لويد': 'lloyd',
  'كوسكو': 'cosco', 'ايفرغرين': 'evergreen', 'ايفرجرين': 'evergreen', 'اووشن': 'ocean', 'ستار': 'star',
  'اكسبريس': 'express', 'كارير': 'carrier', 'لاين': 'line', 'نافيجيشن': 'navigation',
  // Commodities & descriptions
  'كابلات': 'cables', 'كابل': 'cable', 'اسلاك': 'wires', 'سلك': 'wire', 'نحاس': 'copper', 'نحاسيه': 'copper',
  'الومنيوم': 'aluminum', 'المونيوم': 'aluminum', 'حديد': 'iron', 'صلب': 'steel', 'فولاذ': 'steel',
  'فولاذيه': 'steel', 'صمامات': 'valves', 'صمام': 'valve', 'لوحات': 'panels', 'لوحه': 'panel',
  'كهربائيه': 'electrical', 'كهربائي': 'electrical', 'طاقه': 'power', 'معزوله': 'insulated',
  'منخفض': 'low', 'الجهد': 'voltage', 'عالي': 'high', 'الضغط': 'pressure', 'مضخات': 'pumps',
  'محولات': 'transformers', 'محركات': 'motors', 'قطع': 'parts', 'غيار': 'spare', 'بلاستيك': 'plastic',
  'اقمشه': 'fabrics', 'ملابس': 'garments', 'قطن': 'cotton', 'غذائيه': 'food', 'زراعيه': 'agricultural',
  'كيماويات': 'chemicals', 'ادويه': 'pharma', 'معدات': 'equipment', 'الات': 'machinery', 'اجهزه': 'devices',
  'حمض': 'acid', 'تيريفتاليك': 'terephthalic', 'منقي': 'purified', 'خام': 'crude',
  'حراري': 'thermal', 'متوسط': 'medium', 'ثقيل': 'heavy', 'خفيف': 'light', 'درجه': 'grade',
  // English legal stopwords
  'llc': '', 'ltd': '', 'limited': '', 'co': '', 'company': '', 'inc': '', 'corp': '', 'corporation': '',
  'gmbh': '', 'pvt': '', 'plc': '', 'fzco': '', 'fze': '', 'sae': '', 'sa': '', 'port': '',
  'of': '', 'the': '', 'and': '', 'for': '', 'mv': '', 'ms': '', 'ss': '', 'mt': '', 'vessel': '', 'ship': '',
  'terminal': '', 'free': '', 'zone': '', 'air': '', 'sea': '', 'islamic': '', 'international': 'international',
  'industries': 'industries', 'industrial': 'industrial', 'exports': 'export', 'imports': 'import',
  'cables': 'cables', 'cable': 'cable', 'power': 'power', 'copper': 'copper', 'valves': 'valves',
  'steel': 'steel', 'panels': 'panels', 'supply': 'supply', 'grid': 'grid', 'contracting': 'contracting',
  'group': 'group', 'trading': 'trading',
  // Country/port words mapped to canonical forms when appearing in entity/port strings
  'مصره': 'egypt', 'السعوديه': 'ksa', 'الامارات': 'uae', 'دبي': 'dubai', 'جده': 'jeddah', 'جبل': 'jebel', 'علي': 'ali',
};

const AR_TO_LATIN_CHAR: Record<string, string> = {
  ا: 'a', ب: 'b', ت: 't', ث: 's', ج: 'j', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'z', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's',
  ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'g', ف: 'f', ق: 'k',
  ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y',
  پ: 'p', چ: 'ch', ڤ: 'v', گ: 'g',
};

export function transliterateArabicToLatin(raw: string): string {
  const norm = normalizeArabicScript(raw);
  let out = '';
  for (const ch of norm) {
    if (AR_TO_LATIN_CHAR[ch] !== undefined) {
      out += AR_TO_LATIN_CHAR[ch];
    } else if (/[a-zA-Z0-9\s]/.test(ch)) {
      out += ch.toLowerCase();
    } else {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Consonant skeleton for cross-script Arabic↔Latin transliteration matching (e.g., "الفطيم" ↔ "Futtaim") */
function phoneticSkeleton(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/\b(al|el)\s*/g, '')
    .replace(/[aeiouyw]+/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/q/g, 'k')
    .replace(/c/g, 'k')
    .replace(/p/g, 'b')
    .replace(/v/g, 'f')
    .replace(/z/g, 's')
    .replace(/(.)\1+/g, '$1')
    .replace(/[^a-z0-9]/g, '');
}

function cleanLookupKey(raw: string): string {
  return normalizeArabicScript(raw)
    .toLowerCase()
    .replace(/[.,;:\-_()\[\]\/\\|"'`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function canonicalizeCountryBilingual(value: string): string {
  const key = cleanLookupKey(value);
  if (!key) return '';
  for (const entry of COUNTRY_SYNONYMS) {
    for (const term of entry.terms) {
      if (key === term) return entry.canonical;
    }
  }
  // Phrase containment fallback for longer headers like "made in egypt" or "منشا جمهوريه مصر العربيه"
  for (const entry of COUNTRY_SYNONYMS) {
    for (const term of entry.terms) {
      if (term.length >= 3 && (key.includes(` ${term} `) || key.startsWith(`${term} `) || key.endsWith(` ${term}`))) {
        return entry.canonical;
      }
    }
  }
  return key;
}

export function canonicalizePortBilingual(value: string): string {
  const rawKey = cleanLookupKey(value);
  if (!rawKey) return '';
  // Pass 1: match BEFORE stripping generic "port"/"ميناء" so names containing "port" (e.g. "Port Said", "Port Rashid") stay intact
  for (const entry of PORT_SYNONYMS) {
    for (const term of entry.terms) {
      if (rawKey === term) return entry.canonical;
    }
  }
  for (const entry of PORT_SYNONYMS) {
    for (const term of entry.terms) {
      if (term.length >= 4 && rawKey.includes(term)) return entry.canonical;
    }
  }
  // Pass 2: strip generic port qualifiers with Arabic-safe boundaries and retry
  const key = rawKey
    .replace(/(?:^|\s)(?:seaport|port|sea|air|terminal|harbor|harbour|ميناء|الميناء|مرفا|مطار|بحري|جوي)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!key) return rawKey;
  for (const entry of PORT_SYNONYMS) {
    for (const term of entry.terms) {
      if (key === term) return entry.canonical;
    }
  }
  for (const entry of PORT_SYNONYMS) {
    for (const term of entry.terms) {
      if (term.length >= 4 && key.includes(term)) return entry.canonical;
    }
  }
  return key;
}

export function canonicalizeIncotermsBilingual(value: string): string {
  const key = cleanLookupKey(value);
  if (!key) return '';
  if (INCOTERMS_SYNONYMS[key]) return INCOTERMS_SYNONYMS[key];
  const firstToken = key.split(' ')[0];
  if (INCOTERMS_SYNONYMS[firstToken]) return INCOTERMS_SYNONYMS[firstToken];
  return key.toUpperCase();
}

export function canonicalizeCurrencyBilingual(value: string): string {
  const key = cleanLookupKey(value);
  if (!key) return '';
  if (CURRENCY_SYNONYMS[key]) return CURRENCY_SYNONYMS[key];
  for (const [alias, iso] of Object.entries(CURRENCY_SYNONYMS)) {
    if (alias.length >= 3 && key.includes(alias)) return iso;
  }
  return key.toUpperCase();
}

function tokenizeBilingualTradeText(raw: string): string[] {
  const key = cleanLookupKey(raw)
    .replace(/\b(s\s+a\s+e|l\s+l\s+c|ذ\s+م\s+م|ش\s+م\s+م|ش\s+ذ\s+م\s+م)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!key) return [];

  const tokens: string[] = [];
  for (const tok of key.split(' ')) {
    if (!tok) continue;
    // Direct lookup
    if (Object.prototype.hasOwnProperty.call(TRADE_TOKEN_MAP, tok)) {
      const mapped = TRADE_TOKEN_MAP[tok];
      if (mapped) tokens.push(mapped);
      continue;
    }
    // Strip leading Arabic definite article "ال" or prefix "ل/و/ب" + lookup
    const withoutAl = tok.startsWith('ال') && tok.length > 3 ? tok.slice(2) : tok;
    if (Object.prototype.hasOwnProperty.call(TRADE_TOKEN_MAP, withoutAl)) {
      const mapped = TRADE_TOKEN_MAP[withoutAl];
      if (mapped) tokens.push(mapped);
      continue;
    }
    if (tok.startsWith('لل') && tok.length > 4) {
      const stem = tok.slice(2);
      if (Object.prototype.hasOwnProperty.call(TRADE_TOKEN_MAP, stem)) {
        const mapped = TRADE_TOKEN_MAP[stem];
        if (mapped) tokens.push(mapped);
        continue;
      }
      const stemWithAl = 'ال' + stem;
      if (Object.prototype.hasOwnProperty.call(TRADE_TOKEN_MAP, stemWithAl)) {
        const mapped = TRADE_TOKEN_MAP[stemWithAl];
        if (mapped) tokens.push(mapped);
        continue;
      }
    }
    // Transliterate remaining Arabic token into Latin for cross-script matching
    if (hasArabicText(tok)) {
      const lat = transliterateArabicToLatin(withoutAl);
      if (lat.length >= 2) tokens.push(lat);
    } else if (tok.length >= 2 || /\d/.test(tok)) {
      tokens.push(tok);
    }
  }
  return tokens;
}

function charLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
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

export type BilingualFieldKind =
  | 'country'
  | 'port'
  | 'company'
  | 'vessel'
  | 'incoterms'
  | 'currency'
  | 'commodity'
  | 'generic';

export interface BilingualMatchResult {
  matched: boolean;
  bilingualTranslated: boolean;
  score: number;
  canonicalA: string;
  canonicalB: string;
}

export function areBilingualValuesEquivalent(
  a: string,
  b: string,
  kind: BilingualFieldKind = 'generic'
): BilingualMatchResult {
  const rawA = String(a || '').trim();
  const rawB = String(b || '').trim();
  if (!rawA || !rawB) {
    return { matched: false, bilingualTranslated: false, score: 0, canonicalA: '', canonicalB: '' };
  }

  const mixedScripts =
    (hasArabicText(rawA) && hasLatinText(rawB)) ||
    (hasLatinText(rawA) && hasArabicText(rawB));

  if (kind === 'country') {
    const cA = canonicalizeCountryBilingual(rawA);
    const cB = canonicalizeCountryBilingual(rawB);
    return {
      matched: Boolean(cA && cA === cB),
      bilingualTranslated: mixedScripts && cA === cB,
      score: cA === cB ? 1 : 0,
      canonicalA: cA,
      canonicalB: cB,
    };
  }

  if (kind === 'port') {
    const pA = canonicalizePortBilingual(rawA);
    const pB = canonicalizePortBilingual(rawB);
    if (pA && pA === pB) {
      return { matched: true, bilingualTranslated: mixedScripts, score: 1, canonicalA: pA, canonicalB: pB };
    }
    // Check cross-script phonetic similarity if dictionary missed a regional port
    if (pA && pB) {
      const skA = phoneticSkeleton(transliterateArabicToLatin(pA));
      const skB = phoneticSkeleton(transliterateArabicToLatin(pB));
      if (skA.length >= 3 && skB.length >= 3) {
        const dist = charLevenshtein(skA, skB);
        const sim = 1 - dist / Math.max(skA.length, skB.length);
        if (sim >= 0.72) {
          return { matched: true, bilingualTranslated: mixedScripts, score: Number(sim.toFixed(3)), canonicalA: pA, canonicalB: pB };
        }
      }
    }
    return { matched: false, bilingualTranslated: false, score: 0, canonicalA: pA, canonicalB: pB };
  }

  if (kind === 'incoterms') {
    const iA = canonicalizeIncotermsBilingual(rawA);
    const iB = canonicalizeIncotermsBilingual(rawB);
    return { matched: Boolean(iA && iA === iB), bilingualTranslated: mixedScripts && iA === iB, score: iA === iB ? 1 : 0, canonicalA: iA, canonicalB: iB };
  }

  if (kind === 'currency') {
    const cA = canonicalizeCurrencyBilingual(rawA);
    const cB = canonicalizeCurrencyBilingual(rawB);
    return { matched: Boolean(cA && cA === cB), bilingualTranslated: mixedScripts && cA === cB, score: cA === cB ? 1 : 0, canonicalA: cA, canonicalB: cB };
  }

  // Company / Vessel / Commodity / Generic bilingual token + phonetic matching
  const toksA = tokenizeBilingualTradeText(rawA);
  const toksB = tokenizeBilingualTradeText(rawB);
  const normA = toksA.join(' ');
  const normB = toksB.join(' ');

  if (!normA || !normB) {
    return { matched: false, bilingualTranslated: false, score: 0, canonicalA: normA, canonicalB: normB };
  }
  if (normA === normB) {
    return { matched: true, bilingualTranslated: mixedScripts, score: 1, canonicalA: normA, canonicalB: normB };
  }

  // Match tokens directly, by edit distance, or by cross-script consonant skeleton
  const usedB = new Set<number>();
  let matchedScore = 0;

  for (const ta of toksA) {
    const skA = phoneticSkeleton(ta);
    let best = 0;
    let bestIdx = -1;
    for (let j = 0; j < toksB.length; j++) {
      if (usedB.has(j)) continue;
      const tb = toksB[j];
      if (ta === tb) {
        best = 1;
        bestIdx = j;
        break;
      }
      const skB = phoneticSkeleton(tb);
      if (skA.length >= 2 && skB.length >= 2 && skA === skB) {
        best = Math.max(best, 0.94);
        bestIdx = j;
        continue;
      }
      if (mixedScripts && skA.length >= 3 && skB.length >= 3) {
        const d = charLevenshtein(skA, skB);
        const s = 1 - d / Math.max(skA.length, skB.length);
        if (s >= 0.72 && s > best) {
          best = s * 0.92;
          bestIdx = j;
          continue;
        }
      }
      if (ta.length >= 4 && tb.length >= 4 && charLevenshtein(ta, tb) <= 1 && 0.88 > best) {
        best = 0.88;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0 && best > 0) {
      usedB.add(bestIdx);
      matchedScore += best;
    }
  }

  const minLen = Math.max(1, Math.min(toksA.length, toksB.length));
  const unionLen = Math.max(1, toksA.length + toksB.length - matchedScore);
  const overlap = matchedScore / minLen;
  const jaccard = matchedScore / unionLen;
  const score = Number(Math.max(jaccard, overlap * (minLen >= 2 ? 0.9 : 0.78)).toFixed(3));

  const threshold = mixedScripts ? 0.62 : 0.68;
  const matched = jaccard >= threshold || (overlap >= 0.8 && minLen >= 2) || (mixedScripts && overlap >= 0.75);

  return {
    matched,
    bilingualTranslated: mixedScripts && matched,
    score,
    canonicalA: normA,
    canonicalB: normB,
  };
}

// ---------------------------------------------------------------------------
// Smart Pre-Display / Pre-Insertion Candidate Field Reviewer
// ---------------------------------------------------------------------------

const BARE_HEADER_ECHO_RE =
  /^(?:shipper|exporter|consignee|importer|buyer|seller|notify(?:\s*party)?|vessel(?:\s*name)?|ocean\s*vessel|port\s*of\s*loading|port\s*of\s*discharge|pol|pod|origin(?:\s*country)?|destination(?:\s*country)?|country\s*of\s*origin|invoice\s*(?:no|num|number|date|total)?|bill\s*of\s*lading|b\/l(?:\s*no)?|packing\s*list|gross\s*weight|net\s*weight|packages?|qty|quantity|description|goods\s*description|commodity|hs\s*code|incoterms?|currency|total|grand\s*total|date|dated|page|ref|reference|signature|stamp|authorized|المصدر|الشاحن|المستورد|المرسل\s*اليه|اسم\s*الباخره|الباخره|السفينه|ميناء\s*الشحن|ميناء\s*الوصول|بلد\s*المنشا|بلد\s*الوصول|رقم\s*الفاتوره|تاريخ\s*الفاتوره|رقم\s*البوليصه|التاريخ|الوصف|وصف\s*البضاعه|الوزن\s*القائم|الوزن\s*الصافي|عدد\s*الطرود|الاجمالي|العمله|شروط\s*التسليم|البند\s*الجمركي|توقيع|ختم)$/i;

const BARE_DATE_RE = /^(?:\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4})$/;
const BARE_PHONE_OR_EMAIL_RE = /(?:^[^\s@]+@[^\s@]+\.[^\s@]+$|^https?:\/\/|^\+?\d{2,4}[\s\-]+\d{3,4}[\s\-]+\d{3,4}$)/i;
const BARE_CURRENCY_OR_INCOTERM_RE = /^(?:USD|EUR|SAR|AED|EGP|GBP|INR|CNY|FOB|CIF|CFR|EXW|DDP|DAP|FCA|CIP|CPT|FAS)$/i;

function trimNeighborLabelLeak(val: string): string {
  // Strip invisible bidi control marks and trim trailing leaked next-column label prefixes like " | Date:" or "  Invoice No:"
  return val
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+\|\s+.*$/, '')
    .replace(
      /\s{2,}(?:invoice\s*(?:no|date|total)|date|b\/l|bl\s*no|vessel|pol|pod|port\s*of|hs\s*code|incoterms?|origin|destination|consignee|importer|shipper|exporter|gross\s*weight|net\s*weight|packages?|رقم\s*الفاتوره|تاريخ|ميناء|الباخره|بلد|المستورد|المصدر)\b.*$/i,
      ''
    )
    .replace(/[:;,.\-|]+$/g, '')
    .replace(/^[:;,.\-|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface FieldReviewResult {
  cleaned: Partial<ShipmentFields>;
  rejected: Array<{ field: keyof ShipmentFields; rawValue: string; reason: string }>;
}

/**
 * Reviews every extracted candidate field BEFORE display or insertion to catch:
 * - field headers echoed as values,
 * - cross-column neighbor contamination (dates/invoices/phones inside party/vessel names),
 * - implausible numeric/code/country strings.
 */
export function reviewAndSanitizeExtractedFields(
  rawFields: Partial<ShipmentFields>
): FieldReviewResult {
  const cleaned: Partial<ShipmentFields> = { ...rawFields };
  const rejected: FieldReviewResult['rejected'] = [];

  const reject = (field: keyof ShipmentFields, val: unknown, reason: string) => {
    rejected.push({ field, rawValue: String(val), reason });
    delete cleaned[field];
  };

  // Review string party / vessel / description / location fields
  const partyFields: Array<keyof ShipmentFields> = ['exporterName', 'importerName', 'vesselName'];
  for (const field of partyFields) {
    const val = cleaned[field];
    if (typeof val !== 'string') continue;
    const norm = trimNeighborLabelLeak(val);
    const normAr = normalizeArabicScript(norm);
    if (!norm || norm.length < 2) {
      reject(field, val, 'too_short');
      continue;
    }
    if (BARE_HEADER_ECHO_RE.test(norm) || BARE_HEADER_ECHO_RE.test(normAr)) {
      reject(field, val, 'header_label_echo');
      continue;
    }
    if (BARE_DATE_RE.test(norm) || BARE_CURRENCY_OR_INCOTERM_RE.test(norm) || BARE_PHONE_OR_EMAIL_RE.test(norm)) {
      reject(field, val, 'wrong_type_leak');
      continue;
    }
    if (/^\d[\d\s.,\-\/]*$/.test(norm)) {
      reject(field, val, 'numeric_only');
      continue;
    }
    // Reject invoice/PO/BL reference number accidentally copied into party/vessel field (including OCR "BIL No. AEULPO2603")
    if (
      field !== 'vesselName' &&
      (/\b(?:b[\/\|il1]l|bl)\s*(?:no\.?|num|number|#)\b/i.test(norm) ||
        /\bbill\s+of\s+lading\b/i.test(norm) ||
        (/^(?:inv|po|so|bl|pkl|ref|acid|awb|aeu|maeu|mscu)[-\/#\s]*[A-Z0-9\-\/#]*$/i.test(norm) &&
          (norm.match(/\d/g) || []).length >= 3 &&
          !norm.includes(' ')))
    ) {
      reject(field, val, 'reference_code_leak');
      continue;
    }
    // Reject B/L legal boilerplate or watermark stamps misread as vesselName (e.g. "FIRST ORIGINAL", "has signed the")
    if (
      field === 'vesselName' &&
      (/^(?:first|second|third|fourth|1st|2nd|3rd)?\s*(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)$/i.test(norm) ||
        /\b(?:while|cargo|charge|carrier|clause|liability|damage|loss|accordance|pursuant|thereof|hereinafter|contract|article|shall|may|renounce|paramount|collision|overleaf|freight|custody|another|prior\s+to|after\s+discharge|hague|jason|york-antwerp|behalf|master|owner|charter|has\s+signed|signed\s+the|signed|witness|whereof|tenor|said\s+vessel|bills?\s+of\s+lading|hereby|accomplished|void|number\s+of|indicated\s+below|date\s+any)\b/i.test(norm) ||
        norm.split(/\s+/).length > 6)
    ) {
      reject(field, val, 'legal_boilerplate_clause');
      continue;
    }
    // Reject Arabic POA / legal continuation prose or vessel/airline form labels misread as exporterName / importerName
    if (
      (field === 'exporterName' || field === 'importerName') &&
      /(?:بتخليص|وصرف\s+وسائل|و\s*صرف\s+وسائل|التوقيع\s*و?\s*استلام|لتوصيلها|نيابه\s+عنا|كافه\s+الاجراءات|توكيل\s+رسمي|الشهر\s+العقاري|بموجب\s+ايصال|مجتمعين\s+او\s*منفردين|بعد\s+تلاوته|سددت\s+رسوم|هذا\s+المحرر|تخليص\s+الشحنات|سحب\s+اذون|استلام\s+الشحنات|و\s*كذلك\s*التوقيع|اسم\s*شركه\s*الطيران|شركه\s*الطيران\s*\/\s*السفينه|اسم\s*السفينه|اسم\s*الباخره)/i.test(
        normAr
      )
    ) {
      reject(field, val, 'poa_legal_prose');
      continue;
    }
    // Reject if it consists solely of label words (e.g. "Tel: Fax:")
    if (/^(?:tel|fax|email|web|url|phone|mobile|address|attn|هاتف|فاكس|عنوان|بريد)\b/i.test(norm)) {
      reject(field, val, 'contact_label_leak');
      continue;
    }
    // Trim trailing OCR garbage or street addresses stuck after corporate suffixes (e.g. "TRICON ENERGY LTD. ا 2 اا res")
    const cleanedParty =
      field === 'exporterName' || field === 'importerName'
        ? norm
            .replace(
              /(\b(?:LTD\.?|LIMITED|LLC|L\.L\.C\.?|INC\.?|CORP\.?|CORPORATION|GMBH|S\.A\.E\.?|PVT\.?\s*LTD\.?))(?:\s+(?:[\u0600-\u06FF\d]{1,3}|[a-z]{1,4}\b).*|\s+\d{1,5}\s+[A-Z].*)$/i,
              '$1'
            )
            .replace(/[:;,.\-|]+$/g, '')
            .trim()
        : norm;
    (cleaned as Record<string, unknown>)[field] = cleanedParty;
  }

  const locationFields: Array<keyof ShipmentFields> = [
    'originCountry',
    'destinationCountry',
    'originPort',
    'destinationPort',
  ];
  for (const field of locationFields) {
    const val = cleaned[field];
    if (typeof val !== 'string') continue;
    let norm = trimNeighborLabelLeak(val);
    const normAr = normalizeArabicScript(norm);
    if (!norm || norm.length < 2) {
      reject(field, val, 'too_short');
      continue;
    }
    if (BARE_HEADER_ECHO_RE.test(norm) || BARE_HEADER_ECHO_RE.test(normAr)) {
      reject(field, val, 'header_label_echo');
      continue;
    }
    if (BARE_DATE_RE.test(norm) || BARE_PHONE_OR_EMAIL_RE.test(norm) || BARE_CURRENCY_OR_INCOTERM_RE.test(norm)) {
      reject(field, val, 'wrong_type_leak');
      continue;
    }
    if (/^\d+$/.test(norm)) {
      reject(field, val, 'numeric_only');
      continue;
    }
    if (field === 'originPort' || field === 'destinationPort') {
      // Strip leading vessel name + OCR separators (e.g. "MV. ANATOLIAN EAGLE ~~ ULSAN SEAPORT IN SOUTH KOREA")
      norm = norm
        .replace(/^(?:M\/?V\.?|SS\.?)\s+[A-Z0-9.\- ]{3,35}[\s~—–_]+(?=[A-Z]{3,}\s+(?:SEA)?PORT\b|\bULSAN\b|\bBUSAN\b|\bPORT\s+SAID\b|\bSOKHNA\b|\bALEXANDRIA\b)/i, '')
        .replace(/[~—–_]{2,}/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      // Strip trailing stray lowercase Latin OCR garbage attached after Arabic port names (e.g. "ميناء بورسعيد epee ge")
      if (/^[\u0600-\u06FF\s]+(?:\s+[a-z]{1,6})+$/i.test(norm) && !/\b(?:[A-Z]{5})\b/.test(norm)) {
        norm = norm.replace(/(?:\s+[a-z]{1,6})+$/, '').trim();
      }
      // Strip trailing Arabic/digit/short-noise OCR fragments stuck after Latin port names (e.g. "ULSAN يلد TTC", "ULSAN ااا ا 0-0")
      if (/^[A-Za-z][A-Za-z\s,.\-]*\s+[\u0600-\u06FF]/.test(norm)) {
        norm = norm.replace(/\s+[\u0600-\u06FF].*$/, '').trim();
      }
      const normPortAr = normalizeArabicScript(norm);
      if (
        !norm ||
        norm.length < 3 ||
        !/[A-Za-z\u0600-\u06FF]{3,}/.test(norm) ||
        /^(?:first|second|third|fourth|1st|2nd|3rd|fir)\s*(?:orig(?:inal|\.)?|g|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)?$/i.test(norm) ||
        /^(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|surrendered|telex\s+release|draft)$/i.test(norm) ||
        /^(?:ميناء|الميناء|مرفا|مطار|وصول|شحن|تفريغ|port|seaport|airport|harbor|harbour|loading|discharge)$/i.test(normPortAr) ||
        /\b(?:s\.?a\.?e\.?|l\.?l\.?c\.?|ltd\.?|limited|inc\.?|corp\.?|corporation|company|gmbh|pvt\.?)\b/i.test(norm) ||
        /\b(?:apparent\s+good|good\s+order|order\s+and\s+condition|in\s+apparent|on\s+board|for\s+carriage|or\s+so\s+near|so\s+near\s+there|safely\s+get|goods\s+specified|specified\s+above|value\s+unknown|witness\s+whereof|has\s+signed|see\s+overleaf)\b/i.test(norm) ||
        /^(?:in|on|at|or|to|for|from|and|the|as|by|of|with|shall|may)\s+/i.test(norm)
      ) {
        reject(field, val, 'port_boilerplate_or_company_leak');
        continue;
      }
    }
    // For country fields: reject legal clause fragments (e.g. "shall apply", "see overleaf") and strip noisy OCR prefix like "ET. كوريا الجنوبيه"
    if (field === 'originCountry' || field === 'destinationCountry') {
      if (
        /\b(?:shall|apply|overleaf|clause|article|code|freight|particulars|carrier|vessel|contract|law|rules|hague|renounce|belgian\s+commercial|etc\.?|none|null)\b/i.test(
          norm
        )
      ) {
        reject(field, val, 'invalid_country_clause');
        continue;
      }
      const canon = canonicalizeCountryBilingual(norm);
      const isRecognizedCountry = COUNTRY_SYNONYMS.some((c) => c.canonical === canon);
      if (isRecognizedCountry) {
        // Strip leading stray OCR noise stuck to recognized country (e.g. "ET. كوريا الجنوبيه" -> "South Korea")
        const pretty: Record<string, string> = {
          uae: 'UAE',
          ksa: 'KSA',
          usa: 'USA',
          uk: 'UK',
          eu: 'EU',
          'south korea': 'South Korea',
          'south africa': 'South Africa',
        };
        if (/^[A-Za-z]{1,4}[.,;:\s]+[\u0600-\u06FF]/.test(norm) || /[\u0600-\u06FF].*[A-Za-z]{1,4}$/.test(norm)) {
          norm =
            pretty[canon] ||
            canon.replace(/\b\w/g, (ch) => ch.toUpperCase());
        }
      } else if (norm.split(/\s+/).length >= 2 && /^[a-z\s]+$/.test(norm)) {
        // Reject lowercase multi-word prose fragments like "shall apply", "in the"
        reject(field, val, 'unrecognized_country_prose');
        continue;
      }
    }
    (cleaned as Record<string, unknown>)[field] = norm;
  }

  const goodsFields: Array<keyof ShipmentFields> = ['goodsDescriptionEn', 'goodsDescriptionAr'];
  for (const field of goodsFields) {
    const val = cleaned[field];
    if (typeof val !== 'string') continue;
    const norm = trimNeighborLabelLeak(val);
    const normAr = normalizeArabicScript(norm);
    if (!norm || norm.length < 3) {
      reject(field, val, 'too_short');
      continue;
    }
    if (BARE_HEADER_ECHO_RE.test(norm) || BARE_HEADER_ECHO_RE.test(normAr)) {
      reject(field, val, 'header_label_echo');
      continue;
    }
    if (BARE_DATE_RE.test(norm) || BARE_CURRENCY_OR_INCOTERM_RE.test(norm) || BARE_PHONE_OR_EMAIL_RE.test(norm) || /^\d[\d\s.,\-\/]*$/.test(norm)) {
      reject(field, val, 'wrong_type_leak');
      continue;
    }
    if (
      /^(?:manufacturer'?s?\s*)?(?:standard\s*)?(?:export\s+marking|shipping\s+marks?|marks?\s*(?:&|and)\s*numbers?|standard|export|marking)$/i.test(
        norm
      )
    ) {
      reject(field, val, 'shipping_mark_noise');
      continue;
    }
    (cleaned as Record<string, unknown>)[field] = norm;
  }

  // Review code / reference fields
  const refFields: Array<keyof ShipmentFields> = [
    'invoiceNumber',
    'blNumber',
    'acidOrLc',
    'freeZoneFormRef',
    'containerNumber',
  ];
  for (const field of refFields) {
    const val = cleaned[field];
    if (typeof val !== 'string') continue;
    const norm = trimNeighborLabelLeak(val);
    if (!norm || norm.length < 3 || BARE_HEADER_ECHO_RE.test(norm) || !/\d/.test(norm)) {
      reject(field, val, 'invalid_reference_token');
      continue;
    }
    (cleaned as Record<string, unknown>)[field] = norm;
  }

  // Review HS code (must contain 4-10 digits, not a bare 4-digit calendar year like 2025/2026)
  if (typeof cleaned.hsCode === 'string') {
    const norm = trimNeighborLabelLeak(cleaned.hsCode);
    const digits = norm.replace(/\D/g, '');
    if (
      digits.length < 4 ||
      digits.length > 10 ||
      (/^(?:19\d\d|20\d\d)$/.test(norm) && digits.length === 4)
    ) {
      reject('hsCode', cleaned.hsCode, 'invalid_hs_code');
    } else {
      cleaned.hsCode = norm;
    }
  }

  // Review Incoterms & currency canonical forms
  if (typeof cleaned.incoterms === 'string') {
    const canon = canonicalizeIncotermsBilingual(cleaned.incoterms);
    if (/^(?:FOB|CIF|CFR|EXW|DDP|DAP|DPU|FCA|CIP|CPT|FAS)$/.test(canon)) {
      cleaned.incoterms = canon;
    } else if (BARE_HEADER_ECHO_RE.test(cleaned.incoterms.trim())) {
      reject('incoterms', cleaned.incoterms, 'header_label_echo');
    }
  }

  if (typeof cleaned.invoiceCurrency === 'string') {
    const canon = canonicalizeCurrencyBilingual(cleaned.invoiceCurrency);
    if (/^[A-Z]{3}$/.test(canon)) {
      cleaned.invoiceCurrency = canon;
    }
  }

  // Physical weight & bulk package sanity guards (reject obvious OCR glitches like grossWeight=17 vs netWeight=3,000,000 or packages=6 for 4,014 MT cargo)
  if (
    typeof cleaned.grossWeightKg === 'number' &&
    typeof cleaned.netWeightKg === 'number' &&
    cleaned.grossWeightKg < cleaned.netWeightKg &&
    cleaned.grossWeightKg < 100
  ) {
    reject('grossWeightKg', cleaned.grossWeightKg, 'implausible_ocr_weight');
  }
  const refWeightKg =
    (typeof cleaned.grossWeightKg === 'number' ? cleaned.grossWeightKg : undefined) ??
    (typeof cleaned.netWeightKg === 'number' ? cleaned.netWeightKg : undefined);
  if (
    typeof cleaned.packagesCount === 'number' &&
    refWeightKg !== undefined &&
    refWeightKg > 500_000 &&
    cleaned.packagesCount < 10
  ) {
    reject('packagesCount', cleaned.packagesCount, 'implausible_bulk_packages');
  }

  return { cleaned, rejected };
}

// ---------------------------------------------------------------------------
// Logical Entity Extraction & Position-Independent Bilingual Fact Search
// ---------------------------------------------------------------------------

const BANK_KEYWORD_RE =
  /(?:\b(?:bank|banc|banque|islamic\s+bank|nbe|cib|adib|hsbc|qnb|adcb|fab|nbd|mashreq|barclays|citibank|citi|deutsche\s+bank|commerzbank|jpmorgan|al\s+rajhi|samba|riyad\s+bank|snb|alahli|banque\s+misr|bank\s+misr|alex\s*bank|emirates\s+nbd)\b|(?:البنك|بنك|مصرف|ابوظبي\s+الاسلامي|ابو\s+ظبي\s+الاسلامي|الاهلي\s+المصري|بنك\s+مصر|التجاري\s+الدولي|بنك\s+القاهره|بنك\s+الاسكندريه|بنك\s+الامارات|مصرف\s+الراجحي|البنك\s+الاهلي|بنك\s+ابوظبي))/i;

const BANK_ALIAS_MAP: Record<string, string> = {
  nbe: 'national bank of egypt',
  'national bank of egypt': 'national bank of egypt',
  'البنك الاهلي المصري': 'national bank of egypt',
  'البنك الاهلي': 'national bank of egypt',
  cib: 'commercial international bank',
  'commercial international bank': 'commercial international bank',
  'البنك التجاري الدولي': 'commercial international bank',
  adib: 'abu dhabi islamic bank',
  'abu dhabi islamic bank': 'abu dhabi islamic bank',
  'abu dhabi islamic bank egypt': 'abu dhabi islamic bank',
  'مصرف ابوظبي الاسلامي': 'abu dhabi islamic bank',
  'مصرف ابو ظبي الاسلامي': 'abu dhabi islamic bank',
  'بنك مصر': 'banque misr',
  'bank misr': 'banque misr',
  'banque misr': 'banque misr',
  'بنك القاهره': 'banque du caire',
  'banque du caire': 'banque du caire',
  'cairo bank': 'banque du caire',
  qnb: 'qatar national bank',
  'qatar national bank': 'qatar national bank',
  'بنك قطر الوطني': 'qatar national bank',
  adcb: 'abu dhabi commercial bank',
  'abu dhabi commercial bank': 'abu dhabi commercial bank',
  'بنك ابوظبي التجاري': 'abu dhabi commercial bank',
  fab: 'first abu dhabi bank',
  'first abu dhabi bank': 'first abu dhabi bank',
  'بنك ابوظبي الاول': 'first abu dhabi bank',
  'emirates nbd': 'emirates nbd',
  'بنك الامارات دبي الوطني': 'emirates nbd',
  'bank of china': 'bank of china',
  'saudi national bank': 'saudi national bank',
  hsbc: 'hsbc',
  'اتش اس بي سي': 'hsbc',
};

export function isLikelyBankName(value: string): boolean {
  const norm = normalizeArabicScript(value || '');
  if (!norm || norm.length < 3) return false;
  return BANK_KEYWORD_RE.test(norm);
}

/**
 * Strips bank names (e.g. "TO THE ORDER OF ABU DHABI ISLAMIC BANK - EGYPT",
 * "National Bank of Egypt", "Qatar National Bank") from free text so country
 * extractors never confuse a bank's home brand with origin/destination country.
 */
export function stripBankNamesForCountryLookup(raw: string): string {
  if (!raw) return '';
  let out = raw
    .split(/\r?\n|\s*\|\s*/)
    .filter((line) => {
      const norm = normalizeArabicScript(line);
      // Drop pure bank/order lines even when "BANK" wraps onto the next line (e.g. "TO THE ORDER OF ABU DHABI ISLAMIC")
      const isWrappedBankLine =
        /\b(?:to\s+the\s+order\s+of|abu\s+dhabi\s+islamic|emirates\s+nbd|qatar\s+national|national\s+bank\s+of|commercial\s+international)\b|ابوظبي\s*الاسلامي|ابو\s*ظبي\s*الاسلامي|الامارات\s*دبي/i.test(
          norm
        );
      if (
        (isLikelyBankName(norm) || isWrappedBankLine) &&
        !/\b(?:port\s+of\s+(?:loading|discharge)|country\s+of\s+origin|shipper|exporter|notify|ميناء|بلد\s*المنشا)\b/i.test(norm)
      ) {
        return false;
      }
      return true;
    })
    .join('\n');

  for (const [alias, canonical] of Object.entries(BANK_ALIAS_MAP)) {
    if (alias.length >= 4) {
      out = out.replace(new RegExp(escapeRegExpSafe(alias), 'gi'), ' ');
    }
    if (canonical.length >= 4) {
      out = out.replace(new RegExp(escapeRegExpSafe(canonical), 'gi'), ' ');
    }
  }
  // Also strip generic "X Islamic Bank" / "Bank of X" / "National Bank of X" phrases
  out = out.replace(/\b(?:to\s+the\s+order\s+of\s+)?(?:[A-Za-z]+\s+){0,3}(?:islamic\s+bank|national\s+bank|commercial\s+bank|bank\s+of\s+[A-Za-z]+)(?:\s*[-–]\s*[A-Za-z]+)?\b/gi, ' ');
  return out;
}

export function canonicalizeBankBilingual(value: string): string {
  const key = cleanLookupKey(value);
  if (!key) return '';
  if (BANK_ALIAS_MAP[key]) return BANK_ALIAS_MAP[key];
  for (const [alias, canonical] of Object.entries(BANK_ALIAS_MAP)) {
    if (alias.length >= 3 && key.includes(alias)) return canonical;
  }
  return tokenizeBilingualTradeText(value).join(' ');
}

export interface LogicalDocumentEntities {
  companies: string[];
  banks: string[];
  countries: Array<{ canonical: string; raw: string }>;
  ports: Array<{ canonical: string; raw: string }>;
  incoterms: string[];
  currencies: string[];
  references: string[];
}

function escapeRegExpSafe(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholeTerm(haystackNorm: string, termNorm: string): boolean {
  if (!termNorm) return false;
  // Avoid matching Arabic substring inside longer words (e.g. "الهند" inside "الهندسي")
  const pattern = new RegExp(
    `(?:^|[\\s,;:|/()\\[\\]\\-.])${escapeRegExpSafe(termNorm)}(?:$|[\\s,;:|/()\\[\\]\\-.])`,
    'i'
  );
  return pattern.test(haystackNorm);
}

/**
 * Extracts logical trade entities (companies, banks, countries, ports, incoterms,
 * currencies, and alphanumeric references) from ANY document text regardless of
 * field order, column position, or Arabic/English script.
 */
export function extractLogicalEntitiesFromText(rawText: string): LogicalDocumentEntities {
  const rawLines = String(rawText || '')
    .split(/\r?\n|\s*\|\s*/)
    .map((l) => l.trim())
    .filter(Boolean);
  const text = normalizeArabicScript(rawText || '');
  const lower = text.toLowerCase();

  const companies = new Set<string>();
  const banks = new Set<string>();
  const countriesMap = new Map<string, string>();
  const portsMap = new Map<string, string>();
  const incotermsSet = new Set<string>();
  const currenciesSet = new Set<string>();
  const referencesSet = new Set<string>();

  const textWithoutBanks = normalizeArabicScript(stripBankNamesForCountryLookup(rawText || '')).toLowerCase();

  // 1. Countries (strict word boundaries, AR & EN — exclude bank names like "ABU DHABI ISLAMIC BANK" / "EMIRATES NBD")
  for (const entry of COUNTRY_SYNONYMS) {
    for (const term of entry.terms) {
      if (term.length < 3) continue; // skip 2-letter ISO codes in free prose to avoid "in"/"de"/"us" false hits
      if (containsWholeTerm(textWithoutBanks, term)) {
        if (!countriesMap.has(entry.canonical)) {
          countriesMap.set(entry.canonical, term);
        }
        break;
      }
    }
  }

  // 2. Ports (strict word boundaries, AR & EN + UNLOCODE — exclude bank brand cities like "ABU DHABI")
  for (const entry of PORT_SYNONYMS) {
    for (const term of entry.terms) {
      if (term.length < 4) continue;
      if (containsWholeTerm(textWithoutBanks, term)) {
        if (!portsMap.has(entry.canonical)) {
          portsMap.set(entry.canonical, term);
        }
        break;
      }
    }
  }

  // 3. Incoterms & Currencies
  for (const [alias, canon] of Object.entries(INCOTERMS_SYNONYMS)) {
    if (alias.length >= 3 && containsWholeTerm(lower, alias)) {
      incotermsSet.add(canon);
    }
  }
  for (const [alias, canon] of Object.entries(CURRENCY_SYNONYMS)) {
    if (alias.length >= 3 && containsWholeTerm(lower, alias)) {
      currenciesSet.add(canon);
    }
  }

  // 4. Companies & Banks from lines (regardless of label or document order)
  const companySuffixRe =
    /\b(?:llc|l\.l\.c|ltd|limited|inc|corp|corporation|gmbh|s\.a\.e|sae|fzco|fze|pvt|plc|co\.|company|trading|industries|industrial|exports?|imports?|supply|group|contracting|engineering)\b|(?:شركه|مؤسسه|مجموعه|للتجاره|للتصدير|للاستيراد|للصناعات|للمقاولات|للتوريدات|القابضه)/i;
  for (let idx = 0; idx < rawLines.length; idx++) {
    const rawLine = rawLines[idx];
    const cleanOrig = rawLine
      .replace(/^[^:]{2,32}:\s*/, '')
      .replace(/[,.;:]+$/, '')
      .trim();
    const cleanNorm = normalizeArabicScript(cleanOrig);
    if (cleanNorm.length < 4 || cleanNorm.length > 110) continue;
    if (isLikelyBankName(cleanNorm)) {
      // If a wrapped line is just a generic tail like "BANK - EGYPT", stitch the previous line
      const isGenericBankTail = /^(?:bank|islamic\s+bank|بنك|مصرف)(?:\s*[-–]\s*[A-Za-z\u0600-\u06FF]+)?$/i.test(cleanNorm);
      if (isGenericBankTail && idx > 0) {
        const prevClean = rawLines[idx - 1].replace(/^[^:]{2,32}:\s*/, '').replace(/[,.;:]+$/, '').trim();
        if (prevClean.length >= 4 && prevClean.length <= 70) {
          banks.add(`${prevClean} ${cleanOrig}`);
          continue;
        }
      }
      if (!isGenericBankTail) {
        banks.add(cleanOrig);
      }
    } else if (companySuffixRe.test(cleanNorm) && !/^\d[\d\s\-./]*$/.test(cleanNorm)) {
      companies.add(cleanOrig);
    }
  }

  // 4b. Direct known-bank alias scan across the whole text (covers long paragraphs/single-line OCR)
  if (banks.size === 0) {
    for (const [alias, canonical] of Object.entries(BANK_ALIAS_MAP)) {
      if (alias.length >= 3 && containsWholeTerm(lower, alias)) {
        banks.add(canonical);
      } else if (containsWholeTerm(lower, canonical)) {
        banks.add(canonical);
      }
    }
  }

  // 5. Alphanumeric references (Invoice, B/L, Container, HS, ACID, Form 1)
  const refMatches = text.match(/\b[A-Z]{2,5}[-\/]?[A-Z0-9]{2,}[-\/]?[A-Z0-9]{2,}\b|\b\d{4}\.\d{2}(?:\.\d{2})?\b/gi) || [];
  for (const m of refMatches) {
    if (/\d/.test(m) && m.length >= 5) {
      referencesSet.add(m.toUpperCase());
    }
  }

  return {
    companies: Array.from(companies),
    banks: Array.from(banks),
    countries: Array.from(countriesMap.entries()).map(([canonical, raw]) => ({ canonical, raw })),
    ports: Array.from(portsMap.entries()).map(([canonical, raw]) => ({ canonical, raw })),
    incoterms: Array.from(incotermsSet),
    currencies: Array.from(currenciesSet),
    references: Array.from(referencesSet),
  };
}

export interface DocumentFactSearchResult {
  found: boolean;
  bilingualMatch: boolean;
  evidence?: string;
}

/**
 * Searches an ENTIRE document (full text + all extracted field values, ignoring slot
 * order and document layout!) for a value equivalent to `targetValue` across Arabic
 * and English. Used before declaring any cross-document MISMATCH so rearranged
 * customs documents never trigger false conflict errors.
 */
export function findEquivalentValueInDocumentText(
  targetValue: string,
  docFullText: string,
  docExtractedValues: string[],
  kind: BilingualFieldKind | 'code' | 'bank' = 'generic'
): DocumentFactSearchResult {
  const target = String(targetValue || '').trim();
  if (!target) return { found: false, bilingualMatch: false };

  const combinedRawText = [docFullText || '', ...docExtractedValues].filter(Boolean).join('\n');
  const combinedText = normalizeArabicScript(combinedRawText);
  if (!combinedText) return { found: false, bilingualMatch: false };

  const mixedWithTarget = (candidate: string) =>
    (hasArabicText(target) && hasLatinText(candidate)) ||
    (hasLatinText(target) && hasArabicText(candidate));

  // 1. Direct exact / code / alphanumeric check (position-independent)
  if (kind === 'code') {
    const targetCode = target.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (targetCode.length >= 4) {
      const hayCodes = combinedText.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (hayCodes.includes(targetCode)) {
        return { found: true, bilingualMatch: false, evidence: target };
      }
    }
    return { found: false, bilingualMatch: false };
  }

  // 2. Country (check all bilingual countries anywhere in document, excluding bank names like "National Bank of Egypt")
  if (kind === 'country') {
    const targetCanon = canonicalizeCountryBilingual(target);
    if (!targetCanon) return { found: false, bilingualMatch: false };
    // First check extracted values directly (allows 2-letter ISO codes like EG / AE / DE),
    // skipping bank fields so a bank name never satisfies a country contradiction.
    for (const val of docExtractedValues) {
      if (isLikelyBankName(val)) continue;
      if (canonicalizeCountryBilingual(val) === targetCanon) {
        return { found: true, bilingualMatch: mixedWithTarget(val), evidence: val };
      }
    }
    // Strip lines that are bank-name references and known bank canonical names from prose before country lookup
    const nonBankLines = combinedRawText
      .split(/\r?\n|\s*\|\s*/)
      .filter((line) => !isLikelyBankName(line))
      .join('\n');
    let countrySearchText = normalizeArabicScript(nonBankLines).toLowerCase();
    for (const [alias, canonical] of Object.entries(BANK_ALIAS_MAP)) {
      if (alias.length >= 4) {
        countrySearchText = countrySearchText.replace(new RegExp(escapeRegExpSafe(alias), 'gi'), ' ');
      }
      if (canonical.length >= 4) {
        countrySearchText = countrySearchText.replace(new RegExp(escapeRegExpSafe(canonical), 'gi'), ' ');
      }
    }
    // Check full non-bank document text via word-bounded synonym table
    const entry = COUNTRY_SYNONYMS.find((c) => c.canonical === targetCanon);
    if (entry) {
      for (const term of entry.terms) {
        if (term.length < 3) continue;
        if (containsWholeTerm(countrySearchText, term)) {
          return { found: true, bilingualMatch: mixedWithTarget(term), evidence: term };
        }
      }
    } else if (containsWholeTerm(countrySearchText, targetCanon)) {
      return { found: true, bilingualMatch: false, evidence: target };
    }
    return { found: false, bilingualMatch: false };
  }

  // 3. Port (check all bilingual ports anywhere in document)
  if (kind === 'port') {
    const targetCanon = canonicalizePortBilingual(target);
    if (!targetCanon) return { found: false, bilingualMatch: false };
    for (const val of docExtractedValues) {
      if (areBilingualValuesEquivalent(target, val, 'port').matched) {
        return { found: true, bilingualMatch: mixedWithTarget(val), evidence: val };
      }
    }
    const entry = PORT_SYNONYMS.find((p) => p.canonical === targetCanon);
    const lowerText = combinedText.toLowerCase();
    if (entry) {
      for (const term of entry.terms) {
        if (term.length < 4) continue;
        if (containsWholeTerm(lowerText, term)) {
          return { found: true, bilingualMatch: mixedWithTarget(term), evidence: term };
        }
      }
    }
    return { found: false, bilingualMatch: false };
  }

  // 4. Incoterms / Currency
  if (kind === 'incoterms') {
    const targetCanon = canonicalizeIncotermsBilingual(target);
    for (const [alias, canon] of Object.entries(INCOTERMS_SYNONYMS)) {
      if (canon === targetCanon && alias.length >= 3 && containsWholeTerm(combinedText.toLowerCase(), alias)) {
        return { found: true, bilingualMatch: mixedWithTarget(alias), evidence: alias };
      }
    }
    return { found: false, bilingualMatch: false };
  }

  if (kind === 'currency') {
    const targetCanon = canonicalizeCurrencyBilingual(target);
    for (const [alias, canon] of Object.entries(CURRENCY_SYNONYMS)) {
      if (canon === targetCanon && alias.length >= 3 && containsWholeTerm(combinedText.toLowerCase(), alias)) {
        return { found: true, bilingualMatch: mixedWithTarget(alias), evidence: alias };
      }
    }
    return { found: false, bilingualMatch: false };
  }

  // 5. Bank matching (position-independent, AR↔EN)
  if (kind === 'bank') {
    const targetBank = canonicalizeBankBilingual(target);
    const entities = extractLogicalEntitiesFromText(combinedRawText);
    for (const b of [...entities.banks, ...docExtractedValues]) {
      if (canonicalizeBankBilingual(b) === targetBank || areBilingualValuesEquivalent(target, b, 'company').matched) {
        return { found: true, bilingualMatch: mixedWithTarget(b), evidence: b };
      }
    }
    const lowerText = combinedText.toLowerCase();
    if (targetBank && containsWholeTerm(lowerText, targetBank)) {
      return { found: true, bilingualMatch: mixedWithTarget(targetBank), evidence: targetBank };
    }
    for (const [alias, canonical] of Object.entries(BANK_ALIAS_MAP)) {
      if (canonical === targetBank && alias.length >= 3 && containsWholeTerm(lowerText, alias)) {
        return { found: true, bilingualMatch: mixedWithTarget(alias), evidence: alias };
      }
    }
    return { found: false, bilingualMatch: false };
  }

  // 6. Company / Vessel / Commodity / Generic (direct values + extracted entities + token-bag presence across full doc)
  for (const val of docExtractedValues) {
    if (val && areBilingualValuesEquivalent(target, val, kind).matched) {
      return { found: true, bilingualMatch: mixedWithTarget(val), evidence: val };
    }
  }

  const entities = extractLogicalEntitiesFromText(combinedRawText);
  for (const c of [...entities.companies, ...entities.banks]) {
    if (areBilingualValuesEquivalent(target, c, kind).matched) {
      return { found: true, bilingualMatch: mixedWithTarget(c), evidence: c };
    }
  }

  // Token-bag presence across the full document text (handles names split across OCR lines or without legal suffixes)
  const targetTokens = Array.from(new Set(tokenizeBilingualTradeText(target))).filter((t) => t.length >= 3);
  if (targetTokens.length === 0) return { found: false, bilingualMatch: false };

  const docTokens = tokenizeBilingualTradeText(combinedText);
  const docSkeletons = new Set(docTokens.map((t) => phoneticSkeleton(t)).filter((s) => s.length >= 2));
  const docTokenSet = new Set(docTokens);

  let hits = 0;
  for (const tt of targetTokens) {
    const sk = phoneticSkeleton(tt);
    if (docTokenSet.has(tt) || (sk.length >= 3 && docSkeletons.has(sk))) {
      hits += 1;
    } else if (tt.length >= 5) {
      for (const dt of docTokenSet) {
        if (dt.length >= 5 && charLevenshtein(tt, dt) <= 1) {
          hits += 1;
          break;
        }
      }
    }
  }

  const requiredHits = targetTokens.length === 1 ? 1 : Math.ceil(targetTokens.length * 0.75);
  if (hits >= requiredHits && (targetTokens.length >= 2 || targetTokens[0].length >= 5)) {
    return {
      found: true,
      bilingualMatch: (hasArabicText(target) && hasLatinText(combinedText)) || (hasLatinText(target) && hasArabicText(combinedText)),
      evidence: target,
    };
  }

  return { found: false, bilingualMatch: false };
}

