import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_BOUNDARIES,
  AGENT_JOURNEY_STEPS,
  BEHAVIOR_TESTS,
  BUSINESS_CANVAS_SECTIONS,
  COMPETITOR_MATRIX,
  CONCEPT_CARD_FIELDS,
  CORRIDOR_REGIONS,
  DECK_SLIDES,
  EVIDENCE_RECONCILIATION_ROWS,
  PRICING_TIERS,
  REVENUE_SCENARIOS,
  VERIFIED_METRICS,
} from '../src/data/presentationDeck';

const root = process.cwd();

function imgDataUri(relPath: string): string {
  const full = path.join(root, relPath);
  const buf = fs.readFileSync(full);
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

const portImg = imgDataUri('src/assets/images/deck_port_cover_1798217255153.jpg');
const deskImg = imgDataUri('src/assets/images/deck_corridor_editorial_1798217254100.jpg');
const mapImg = imgDataUri('src/assets/images/deck_global_trade_map_1798217255154.jpg');

const deckPayload = {
  metrics: VERIFIED_METRICS,
  slides: DECK_SLIDES,
  conceptCard: CONCEPT_CARD_FIELDS,
  journeySteps: AGENT_JOURNEY_STEPS,
  boundaries: AGENT_BOUNDARIES,
  behaviorTests: BEHAVIOR_TESTS,
  reconciliation: EVIDENCE_RECONCILIATION_ROWS,
  competitors: COMPETITOR_MATRIX,
  corridors: CORRIDOR_REGIONS,
  canvas: BUSINESS_CANVAS_SECTIONS,
  pricing: PRICING_TIERS,
  revenue: REVENUE_SCENARIOS,
  images: {
    port: portImg,
    desk: deskImg,
    map: mapImg,
  },
};

function buildStandaloneHtml(defaultLang: 'ar' | 'en'): string {
  const isArDefault = defaultLang === 'ar';
  const htmlTitle = isArDefault
    ? 'TradeFlow Agent Pro — العرض التقديمي الموحد للتأهل 2026'
    : 'TradeFlow Agent Pro — Unified Qualification Deck 2026';

  return `<!doctype html>
<html lang="${defaultLang}" dir="${isArDefault ? 'rtl' : 'ltr'}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${htmlTitle}</title>
<style>
  :root {
    --bg: #f8fafc;
    --surface: #ffffff;
    --ink: #0f172a;
    --muted: #475569;
    --subtle: #64748b;
    --line: #e2e8f0;
    --accent: #065f46;
    --accent-soft: #ecfdf5;
    --amber-bg: #fffbeb;
    --amber-line: #fcd34d;
    --amber-ink: #78350f;
    --rose-bg: #fff1f2;
    --rose-line: #fda4af;
    --rose-ink: #881337;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
    background: var(--bg);
    color: var(--ink);
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  [dir="ltr"] body, [dir="ltr"] {
    font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
  }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums; }
  .wrap { max-width: 1280px; margin: 0 auto; padding: 20px; }
  .toolbar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 12px; background: var(--surface); border: 1px solid var(--line);
    border-radius: 12px; padding: 12px 16px; margin-bottom: 16px;
  }
  .toolbar-group { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .seg-group {
    display: inline-flex; align-items: center; gap: 4px;
    background: #f1f5f9; padding: 4px; border-radius: 8px;
  }
  .seg-btn {
    border: 0; background: transparent; color: var(--muted);
    border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 600;
    cursor: pointer; white-space: nowrap;
  }
  .seg-btn:hover { color: var(--ink); }
  .seg-btn.active { background: #fff; color: var(--ink); box-shadow: 0 1px 2px rgba(15,23,42,.08); }
  .seg-btn.active-official { background: #064e3b; color: #fff; }
  .seg-btn.active-appendix { background: #9f1239; color: #fff; }
  .btn {
    border: 1px solid #cbd5e1; background: #fff; color: var(--ink);
    border-radius: 8px; padding: 7px 14px; font-size: 12px; font-weight: 600;
    cursor: pointer; white-space: nowrap;
  }
  .btn:hover { background: #f1f5f9; }
  .btn-primary { background: var(--ink); color: #fff; border-color: var(--ink); }
  .btn-primary:hover { background: #1e293b; }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .slide-shell {
    background: var(--surface); border: 1px solid var(--line);
    border-radius: 16px; overflow: hidden; box-shadow: 0 1px 3px rgba(15,23,42,.05);
    margin-bottom: 16px;
  }
  .progress { height: 4px; background: #f1f5f9; width: 100%; }
  .progress > div { height: 100%; background: var(--ink); transition: width 0.2s ease; }
  .slide { padding: 34px 38px; }
  .slide-head {
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline;
    gap: 10px; border-bottom: 1px solid var(--line); padding-bottom: 12px; margin-bottom: 22px;
    font-size: 12px; color: var(--subtle);
  }
  h1 { font-size: clamp(26px, 3.2vw, 39px); line-height: 1.22; margin: 0 0 14px; }
  h2 { font-size: clamp(21px, 2.4vw, 29px); line-height: 1.26; margin: 0 0 10px; }
  h3 { font-size: 14px; margin: 0 0 6px; }
  p { margin: 0; color: var(--muted); font-size: 13.5px; }
  .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 15px; }
  .grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .grid-5 { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 11px; }
  .cover-grid { display: grid; grid-template-columns: 5fr 7fr; gap: 28px; align-items: stretch; }
  .corridor-grid { display: grid; grid-template-columns: 7fr 5fr; gap: 24px; align-items: stretch; }
  .rev-grid { display: grid; grid-template-columns: 8fr 4fr; gap: 18px; }
  .card {
    border: 1px solid var(--line); border-radius: 12px; padding: 15px; background: #fff;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .card-dark { background: var(--ink); color: #fff; border-color: var(--ink); }
  .card-dark p, .card-dark li { color: #e2e8f0; }
  .card-amber { background: #fffbebb8; border-color: var(--amber-line); color: var(--amber-ink); }
  .card-amber p, .card-amber li { color: var(--amber-ink); }
  .card-green { background: #ecfdf566; border-color: #a7f3d0; }
  .card-rose { background: #fff1f266; border-color: var(--rose-line); color: var(--rose-ink); }
  .card-rose p, .card-rose li { color: #881337; }
  .notice {
    background: var(--amber-bg); border: 1px solid var(--amber-line); color: var(--amber-ink);
    border-radius: 10px; padding: 12px 16px; font-size: 12.5px; line-height: 1.65;
  }
  .notice-rose {
    background: var(--rose-bg); border: 1px solid var(--rose-line); color: var(--rose-ink);
    border-radius: 10px; padding: 12px 16px; font-size: 12px; line-height: 1.65;
  }
  .notice-dark {
    background: var(--ink); border: 1px solid var(--ink); color: #f1f5f9;
    border-radius: 10px; padding: 13px 16px; font-size: 12px; line-height: 1.65;
  }
  .badge {
    display: inline-block; border-radius: 5px; padding: 2px 7px; font-size: 10px; font-weight: 700;
  }
  .badge-slate { background: #f1f5f9; color: #475569; }
  .badge-amber { background: #fef3c7; color: #78350f; }
  .badge-ready { background: #065f46; color: #fff; }
  .badge-incomplete { background: #b45309; color: #fff; }
  .badge-conflict { background: #9f1239; color: #fff; }
  figure { margin: 0; }
  figure img {
    width: 100%; display: block; border-radius: 12px; border: 1px solid var(--line);
    object-fit: cover;
  }
  figcaption { font-size: 11px; color: var(--subtle); margin-top: 8px; }
  .table-wrap { overflow-x: auto; border: 1px solid var(--line); border-radius: 12px; background: #fff; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 9px 12px; border-bottom: 1px solid var(--line); text-align: start; vertical-align: top; }
  th { background: #f8fafc; font-weight: 700; color: #334155; }
  tr:last-child td { border-bottom: 0; }
  .tf-col { background: #ecfdf566; font-weight: 700; color: var(--accent); }
  .yes { color: #065f46; font-weight: 700; }
  .partial { color: #92400e; font-weight: 600; }
  .no { color: #94a3b8; }
  ul.clean { margin: 8px 0 0; padding-inline-start: 16px; font-size: 12px; color: var(--muted); }
  ul.clean li { margin-bottom: 5px; line-height: 1.55; }
  .nav-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 10px 14px;
  }
  .dots { display: flex; flex-wrap: wrap; gap: 4px; justify-content: center; }
  .dot-btn {
    border: 0; background: transparent; color: var(--muted); border-radius: 6px;
    padding: 5px 9px; font-size: 11px; font-weight: 700; cursor: pointer;
  }
  .dot-btn:hover { background: #f1f5f9; }
  .dot-btn.active { background: var(--ink); color: #fff; }
  .dot-btn.appendix { color: #be123c; }
  .dot-btn.appendix:hover { background: #fff1f2; }
  .dot-btn.appendix.active { background: #9f1239; color: #fff; }
  .bar-bg { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-top: 4px; }
  .bar-fill { height: 100%; background: #047857; border-radius: 999px; }
  .kpi-row { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; border-top: 1px solid var(--line); padding-top: 16px; margin-top: 18px; }
  .kpi-val { font-size: 19px; font-weight: 800; color: var(--ink); }
  .kpi-lbl { font-size: 11px; color: var(--subtle); }
  .divider-list > div { border-bottom: 1px solid var(--line); padding: 11px 0; }
  .divider-list > div:last-child { border-bottom: 0; }
  @media (max-width: 960px) {
    .cover-grid, .corridor-grid, .rev-grid, .grid-2, .grid-3, .grid-4, .grid-5, .kpi-row { grid-template-columns: 1fr; }
    .slide { padding: 20px; }
  }
  @media print {
    .no-print { display: none !important; }
    body { background: #fff; }
    .wrap { max-width: 100%; padding: 0; }
    .slide-shell { border: 0; box-shadow: none; break-after: page; page-break-after: always; margin: 0; border-radius: 0; }
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="toolbar no-print">
    <div class="toolbar-group">
      <strong style="font-size:14px">TradeFlow Agent Pro — <span id="lbl-deck-title">${isArDefault ? 'العرض التقديمي الموحد للتأهل' : 'Unified Qualification Deck'}</span></strong>
      <span style="color:#cbd5e1">·</span>
      <span class="mono" dir="ltr" style="font-size:12px;color:#64748b" id="lbl-counter">01 / 14</span>
    </div>
    <div class="toolbar-group">
      <div class="seg-group">
        <button class="seg-btn active-official" id="btn-official">${isArDefault ? 'نسخة التأهل الرسمية (14)' : 'Official Deck (14)'}</button>
        <button class="seg-btn" id="btn-appendix">${isArDefault ? 'مع ملحق التسعير (15)' : '+ Appendix (15)'}</button>
      </div>
      <button class="btn" id="btn-lang">${isArDefault ? 'EN (LTR)' : 'العربية (RTL)'}</button>
      <button class="btn" id="btn-mode">${isArDefault ? 'عرض الكل' : 'All Slides'}</button>
      <button class="btn btn-primary" id="btn-print">${isArDefault ? 'طباعة / PDF' : 'Print / PDF'}</button>
    </div>
  </div>

  <div id="stage"></div>

  <div class="nav-bar no-print" id="nav-bar">
    <button class="btn" id="btn-prev">${isArDefault ? 'الشريحة السابقة' : 'Previous'}</button>
    <div class="dots" id="dots"></div>
    <button class="btn btn-primary" id="btn-next">${isArDefault ? 'الشريحة التالية' : 'Next'}</button>
  </div>
</div>

<script>
const DATA = ${JSON.stringify(deckPayload)};
let lang = '${defaultLang}';
let mode = 'single';
let includeAppendix = false;
let idx = 0;

function getSlides() {
  return includeAppendix ? DATA.slides : DATA.slides.filter(s => !s.isAppendix);
}
function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function mark(v, isAr) {
  if (v === 'yes') return '<span class="yes">✓ ' + (isAr ? 'مدعوم' : 'Yes') + '</span>';
  if (v === 'partial') return '<span class="partial">− ' + (isAr ? 'جزئي' : 'Partial') + '</span>';
  return '<span class="no">× ' + (isAr ? 'غير متوفر' : 'No') + '</span>';
}
function headHtml(meta, isAr) {
  const rightTag = meta.isAppendix
    ? (isAr ? 'ملحق غير رسمي · خارج بوابة التأهل' : 'Optional Appendix · Excluded from Portal')
    : 'SUBMISSION_NOTES.md + Repo Audit';
  return '<div class="slide-head">' +
    '<div><span class="mono" style="font-weight:700;color:#0f172a">' + meta.number + '</span> · ' + esc(isAr ? meta.chapterAr : meta.chapterEn) + '</div>' +
    '<div>' + esc(rightTag) + ' · <span class="mono">2026</span></div>' +
    '</div>';
}

function renderSlide(m) {
  const isAr = lang === 'ar';
  const M = DATA.metrics;
  const slides = getSlides();
  const totalPad = String(slides.length).padStart(2, '0');
  const h = headHtml(m, isAr);

  if (m.id === 'cover') {
    return '<div class="cover-grid">' +
      '<div style="display:flex;flex-direction:column;justify-content:space-between;gap:18px">' +
        '<div style="font-size:12px;color:#64748b">' + (isAr ? 'ملف التأهل الرسمي الموحد 2026 · بورسعيد ↔ جبل علي' : 'Unified Qualification Deck 2026 · Port Said ↔ Jebel Ali') + '</div>' +
        '<div><h1>' + (isAr ? 'TradeFlow Agent Pro — وكيل الامتثال الجمركي المحلي بدون مفاتيح API' : 'TradeFlow Agent Pro — Offline-First Customs Compliance Agent') + '</h1>' +
        '<p style="font-size:14.5px">' + (isAr ? 'نسخة موحدة ومطابقة بالكامل لوثيقة SUBMISSION_NOTES.md ونتائج الكود الفعلي وإطار سلامة الوكيل (الحدود، التوقف البشري، والاختبارات الثلاثة) بدون أي أرقام مفترضة.' : 'Unified deck reconciled strictly with SUBMISSION_NOTES.md, live repository verification, and agent safety guardrails (boundaries, HITL stop rule & 3 behavior tests) — zero invented figures.') + '</p></div>' +
        '<div class="kpi-row">' +
          '<div><div class="kpi-val mono" dir="ltr">' + esc(M.tokenCost) + '</div><div class="kpi-lbl">' + (isAr ? 'تكلفة التوكن' : 'API token cost') + '</div></div>' +
          '<div><div class="kpi-val mono" dir="ltr">14→' + M.liveTotalTests + '</div><div class="kpi-lbl">' + (isAr ? 'اختبار ناجح موثق' : 'Baseline → live tests') + '</div></div>' +
          '<div><div class="kpi-val mono" dir="ltr">' + M.activeCustomsLaws + '+' + M.stagedDraftRules + '</div><div class="kpi-lbl">' + (isAr ? 'نشطة + مسودة' : 'Active + draft rules') + '</div></div>' +
          '<div><div class="kpi-val mono" dir="ltr">' + M.officialPortals + '</div><div class="kpi-lbl">' + (isAr ? 'بوابة رسمية' : 'Official portals') + '</div></div>' +
        '</div>' +
      '</div>' +
      '<figure><img src="' + DATA.images.port + '" alt="Container port" style="aspect-ratio:16/10" />' +
      '<figcaption>' + (isAr ? 'ممر الانطلاق المستهدف: بورسعيد ↔ جبل علي مع توسع عبر حزم القواعد نحو أوروبا وشرق آسيا وأوراسيا.' : 'Initial pilot corridor: Port Said ↔ Jebel Ali, scaling via pluggable rule packs.') + '</figcaption></figure>' +
    '</div>' +
    '<div style="border-top:1px solid #e2e8f0;margin-top:24px;padding-top:12px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;font-size:12px;color:#64748b">' +
      '<span>' + (isAr ? ('بيانات تركيبية (<span dir="ltr">' + esc(M.demoRef) + '</span>) · خط الأساس <span dir="ltr">14/14</span> ← الفحص الحي <span dir="ltr">' + M.liveTotalTests + '/' + M.liveTotalTests + '</span> · بدون أسعار غير معتمدة') : ('Synthetic data (' + esc(M.demoRef) + ') · MD baseline 14/14 → live ' + M.liveTotalTests + '/' + M.liveTotalTests + ' · No unapproved prices')) + '</span>' +
      '<span class="mono" dir="ltr">01 / ' + totalPad + '</span>' +
    '</div>';
  }

  if (m.id === 'disclosure') {
    return h + '<h2>' + (isAr ? 'الإفصاح الرسمي ونطاق النسخة وحسم حالة PWA' : 'Disclosure Notice, Honest Scope & PWA Clarification') + '</h2>' +
      '<div class="notice" style="margin:14px 0 18px">' +
      '<div style="font-size:11px;font-weight:700;margin-bottom:4px">' + (isAr ? 'النص الرسمي المعتمد داخل التطبيق (SUBMISSION_NOTES.md)' : 'Exact App UI Disclosure Banner (SUBMISSION_NOTES.md)') + '</div>' +
      '<strong>' + (isAr ? 'إشعار تجريبي: ' : 'Demo Notice: ') + '</strong>' +
      (isAr ? ('يستخدم هذا الإصدار بيانات شحنات تركيبية بنسبة 100% (<span class="mono" dir="ltr"><strong>' + esc(M.demoRef) + '</strong></span>). بوابات التقديم الجمركي الحكومية الحية وتكاملات ERP غير متصلة في هذه النسخة. تعمل جميع الفحوصات واستخراج النصوص (OCR) وسجلات التدقيق محلياً بنسبة 100% على جهازك بدون أي مفاتيح API خارجية.')
            : ('This build uses 100% synthetic shipment data (<span class="mono">' + esc(M.demoRef) + '</span>). Live government customs portal and ERP integrations are not connected in this version. All checks, OCR, and Audit Logs run 100% locally on your device with zero external API keys.')) +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h3 style="color:#064e3b">' + (isAr ? 'ما يعمل فعلياً في الكود اليوم' : 'Verified Active in Repository Today') + '</h3><ul class="clean">' +
          '<li>' + (isAr ? 'تطبيق متصفح React / TypeScript / Vite مع تخزين IndexedDB محلي.' : 'React / TypeScript / Vite browser app with IndexedDB local persistence.') + '</li>' +
          '<li>' + (isAr ? 'استخراج OCR من 6 مراحل وتنظيف الضوضاء وتصنيف المستندات محلياً.' : '6-stage local browser OCR, noise sanitization & multi-doc classification.') + '</li>' +
          '<li>' + (isAr ? (M.activeCustomsLaws + ' قاعدة امتثال نشطة + ' + M.stagedDraftRules + ' مسودات بانتظار المراجعة البشرية.') : (M.activeCustomsLaws + ' active baseline rules + ' + M.stagedDraftRules + ' staged draft rules pending human review.')) + '</li>' +
          '<li>' + (isAr ? ('مدقق UCP 600 أوفلاين (' + M.lcChecks + ' فحوصات بنكية) + بحث قراءة فقط EU TARIC / UK HMRC + عقوبات محلية.') : ('Offline UCP 600 L/C (' + M.lcChecks + ' checks) + read-only EU TARIC/UK HMRC + local UN/OFAC cache.')) + '</li>' +
          '<li>' + (isAr ? 'سجل تدقيق محلي 100% لكل تعديل وتجاوز وموافقة وإصدار.' : '100% local audit trail for edits, overrides, approvals & rule versions.') + '</li>' +
        '</ul></div>' +
        '<div class="card" style="background:#f8fafc"><h3>' + (isAr ? 'غير متصل بعد + تصحيح صريح لوصف PWA' : 'Not Connected Yet + Honest PWA Correction') + '</h3><ul class="clean">' +
          '<li>' + (isAr ? 'بوابات التقديم الحكومية الحية (نافذة / مرسال 2 / فسح) غير متصلة.' : 'Live government filing portals (NAFEZA, Mirsal 2, FASAH) are NOT connected.') + '</li>' +
          '<li>' + (isAr ? 'تكاملات أنظمة ERP المؤسسية غير متصلة في هذا الإصدار.' : 'Enterprise ERP connectors are NOT connected in this build.') + '</li>' +
          '<li>' + (isAr ? 'بيانات الشحنات المدمجة: تركيبية 100% للعرض والتحقق فقط.' : 'Embedded demo shipments: 100% synthetic data for testing only.') + '</li>' +
          '</ul><div class="notice" style="margin-top:10px;padding:9px 12px;font-size:11.5px"><strong>' + (isAr ? 'حسم تعارض PWA: ' : 'PWA Status Resolved: ') + '</strong>' +
          (isAr ? 'رغم ورود كلمة PWA في بند 11 بملف MD، لا يحتوي المستودع حالياً على manifest.json أو Service Worker. التغليف الكامل كتطبيق PWA (#2) وخزنة AES-256 (#3) مؤجلان لما بعد الاختبار.'
                : 'Although MD #11 says "PWA", this repository currently has no manifest.json or Service Worker. Installable PWA packaging (#2) and AES-256 vault (#3) are explicitly deferred post-testing.') +
        '</div></div>' +
      '</div>';
  }

  if (m.id === 'concept-card') {
    return h +
      '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px">' +
        '<h2>' + (isAr ? 'بطاقة المفهوم (Concept Card)' : 'Concept Card — Single-Slide Framing') + '</h2>' +
        '<span style="font-size:12px;font-weight:700;color:#065f46">' + (isAr ? 'مُستخرجة من SUBMISSION_NOTES.md بدون إضافات' : 'Grounded in SUBMISSION_NOTES.md') + '</span>' +
      '</div>' +
      '<p style="margin:6px 0 18px;max-width:780px">' + (isAr ? 'تُجيب هذه البطاقة بوضوح عن أسئلة الورش: من المستخدم؟ من المستفيد؟ من الدافع (كفرضية قيد الاختبار)؟ وما الوعد الواقعي والمخاطرة؟' : 'Directly answers workshop framing questions: who uses it, who benefits, who pays (as an untested hypothesis), realistic promise, and key risk.') + '</p>' +
      '<div class="grid-3">' + DATA.conceptCard.map(f =>
        '<div class="card"><div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px">' +
            '<span class="mono" style="font-size:12px;font-weight:700;color:#065f46">' + f.num + '</span>' +
            '<span class="badge ' + (f.num === '04' ? 'badge-amber' : 'badge-slate') + '">' + esc(isAr ? f.tagAr : f.tagEn) + '</span>' +
          '</div>' +
          '<h3 style="margin-top:10px">' + esc(isAr ? f.labelAr : f.labelEn) + '</h3>' +
          '<p style="font-size:12.5px;line-height:1.6">' + esc(isAr ? f.valueAr : f.valueEn) + '</p>' +
        '</div></div>'
      ).join('') + '</div>';
  }

  if (m.id === 'agent-sheet') {
    const B = DATA.boundaries;
    return h + '<h2>' + (isAr ? 'بطاقة الوكيل: رحلة ٥ خطوات، قائمة الممنوعات وقاعدة التوقف' : 'Agent Sheet: 5-Step Journey, Never List & Stop Rule') + '</h2>' +
      '<div class="grid-5" style="margin:16px 0">' + DATA.journeySteps.map(st =>
        '<div class="card" style="padding:12px"><div>' +
          '<div class="mono" style="font-size:11.5px;font-weight:700;color:#065f46">' + st.step + '</div>' +
          '<h3 style="margin-top:6px;font-size:12.5px">' + esc(isAr ? st.titleAr : st.titleEn) + '</h3>' +
          '<p style="font-size:11.5px">' + esc(isAr ? st.descAr : st.descEn) + '</p>' +
        '</div><div style="border-top:1px solid #f1f5f9;margin-top:10px;padding-top:7px;font-size:10.5px;font-weight:700;color:#334155">' + esc(isAr ? st.humanAr : st.humanEn) + '</div></div>'
      ).join('') + '</div>' +
      '<div class="grid-2" style="margin-bottom:14px">' +
        '<div class="card card-green"><h3 style="color:#064e3b">✓ ' + (isAr ? 'المسموح للوكيل (Within Scope)' : 'Allowed Actions (In Scope)') + '</h3><ul class="clean" style="color:#1e293b">' +
          (isAr ? B.canDoAr : B.canDoEn).map(x => '<li>' + esc(x) + '</li>').join('') +
        '</ul></div>' +
        '<div class="card card-rose"><h3 style="color:#881337">× ' + (isAr ? 'قائمة الممنوعات الصارمة (Never List)' : 'Strict Never List (Out of Scope)') + '</h3><ul class="clean" style="color:#881337">' +
          (isAr ? B.neverListAr : B.neverListEn).map(x => '<li>' + esc(x) + '</li>').join('') +
        '</ul></div>' +
      '</div>' +
      '<div class="notice-dark"><strong style="color:#fcd34d">' + (isAr ? 'قاعدة التوقف والتصعيد للإنسان (Stop Rule): ' : 'Stop & Escalate Rule: ') + '</strong>' + esc(isAr ? B.stopRuleAr : B.stopRuleEn) + '</div>';
  }

  if (m.id === 'behavior-tests') {
    return h + '<h2>' + (isAr ? 'اختبارات السلوك الثلاثة: سليم / ناقص / تعارض وخارج النطاق' : 'Three Behavior Tests: Normal, Incomplete & Out-of-Scope') + '</h2>' +
      '<p style="margin:6px 0 18px;max-width:780px">' + (isAr ? 'قابلة للتجربة فوراً بنقرة واحدة من شريط العرض التفاعلي أعلى البرنامج، ومسنودة باختبارات آلية.' : 'Executable 1-click right inside the app’s Judging Demo Bar and backed by automated Vitest checks.') + '</p>' +
      '<div class="grid-3">' + DATA.behaviorTests.map(t => {
        const cardCls = t.tone === 'ready' ? 'card-green' : t.tone === 'incomplete' ? 'card-amber' : 'card-rose';
        const badgeCls = t.tone === 'ready' ? 'badge-ready' : t.tone === 'incomplete' ? 'badge-incomplete' : 'badge-conflict';
        return '<div class="card ' + cardCls + '"><div>' +
          '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px">' +
            '<span class="badge ' + badgeCls + '">' + esc(isAr ? t.typeAr : t.typeEn) + '</span>' +
            '<span class="mono" dir="ltr" style="font-size:11px;font-weight:700;color:#475569">' + esc(t.shipmentRef) + '</span>' +
          '</div>' +
          '<div style="margin-top:14px;font-size:12px">' +
            '<div style="font-weight:700;color:#0f172a">' + (isAr ? 'المدخلات (Input)' : 'Input') + '</div>' +
            '<p style="margin-top:3px;font-size:12px;color:#334155">' + esc(isAr ? t.inputAr : t.inputEn) + '</p>' +
          '</div>' +
          '<div style="margin-top:12px;font-size:12px">' +
            '<div style="font-weight:700;color:#0f172a">' + (isAr ? 'سلوك الوكيل (Behavior)' : 'Agent Behavior') + '</div>' +
            '<p style="margin-top:3px;font-size:12px;color:#334155">' + esc(isAr ? t.behaviorAr : t.behaviorEn) + '</p>' +
          '</div>' +
        '</div><div style="border-top:1px solid rgba(15,23,42,.1);margin-top:14px;padding-top:10px;font-size:12px;font-weight:700;color:#0f172a">' + esc(isAr ? t.verifiedAr : t.verifiedEn) + '</div></div>';
      }).join('') + '</div>' +
      '<div style="margin-top:14px;border:1px solid #e2e8f0;background:#f8fafc;border-radius:8px;padding:10px 14px;font-size:12px;color:#334155">' +
      (isAr ? ('تنويه شفاف: جميع الشحنات الثلاث تركيبية بنسبة 100% (<span dir="ltr">' + esc(M.demoRef) + '</span>) — لا تمثل بيانات عملاء حقيقية ولا إرسالاً حكومياً.') : ('Honest note: all three scenarios are 100% synthetic (' + esc(M.demoRef) + ') — zero customer PII and zero live government filing.')) +
      '</div>';
  }

  if (m.id === 'problem') {
    return h + '<div class="cover-grid">' +
      '<div><h2>' + (isAr ? 'لماذا تُحتجز شحنات المنشآت الصغيرة والمتوسطة في الموانئ؟' : 'Why Cross-Border SME Shipments Face Costly Holds') + '</h2>' +
      '<p style="margin-bottom:14px">' + (isAr ? 'ترسل الشركات الصغيرة والمتوسطة حزم مستندات متفرقة إلى المخلصين الجمركيين؛ أي اختلاف بسيط في الوزن أو القيمة أو شهادة ناقصة أو تحديث قانوني غير مرصود يتحول فوراً إلى غرامات تأخير وأرضيات.' : 'SME exporters send fragmented invoice, packing list, and certificate files to customs brokers. Minor mismatches, missing certificates, or overlooked regulatory updates trigger port holds and demurrage.') + '</p>' +
      '<div class="divider-list">' +
        '<div><h3>01 · ' + (isAr ? 'تعارضات المستندات ونقص الشهادات الإلزامية' : 'Document Mismatches & Missing Certificates') + '</h3><p style="font-size:12.5px">' + (isAr ? 'اختلاف الأوزان والعملات والبنود الجمركية وشروط التسليم بين الفاتورة وقائمة التعبئة والبوليصة.' : 'Weight, currency, HS code, and Incoterms drift across Invoice, Packing List, and Bill of Lading.') + '</p></div>' +
        '<div><h3>02 · ' + (isAr ? 'تغيرات القوانين الجمركية المستمرة' : 'Changing Regulatory Mandates') + '</h3><p style="font-size:12.5px">' + (isAr ? 'تحديثات مثل ICS2 R3 والتعريفة الخليجية ١٢ رقماً ومرسوم الصين 248/249 تُبطل قوائم المراجعة القديمة.' : 'Decrees like ICS2 R3, 12-digit GCC tariffs, or China CIFER/GACC updates break outdated checklists.') + '</p></div>' +
        '<div><h3>03 · ' + (isAr ? 'معضلة الخصوصية السحابية مقابل التكلفة' : 'Cloud Privacy vs. Cost Dilemma') + '</h3><p style="font-size:12.5px">' + (isAr ? 'روبوتات الذكاء السحابية تكشف أسعار الموردين والعملاء، بينما أنظمة ERP المؤسسية خارج ميزانية الشركات الصغيرة.' : 'Generic AI chatbots leak supplier pricing to external clouds, while enterprise ERPs price out SMEs.') + '</p></div>' +
      '</div></div>' +
      '<figure><img src="' + DATA.images.desk + '" alt="Compliance desk" style="aspect-ratio:16/10" />' +
      '<figcaption>' + (isAr ? 'بدلاً من إرسال فواتيرك وأسعار مورديك للسحابة، يفحصها البرنامج محلياً على جهازك.' : 'Instead of uploading supplier pricing to public clouds, files are inspected locally.') + '</figcaption></figure>' +
    '</div>';
  }

  if (m.id === 'solution') {
    const stages = [
      ['01', isAr ? 'OCR محلي ٦ مراحل' : 'Local 6-Stage OCR', isAr ? 'فحص جودة الصورة والتدوير وتنقية الضوضاء وتقسيم المستندات ومنع التكرار.' : 'Quality check, rotation, noise sanitization, multi-doc splitting & deduplication.'],
      ['02', isAr ? 'المطابقة المتقاطعة' : 'Reconciliation', isAr ? 'يقارن الأوزان والقيم والعملات وبند HS والموانئ والأطراف بين كل ملف.' : 'Cross-checks weights, values, currencies, HS codes, ports & parties.'],
      ['03', isAr ? 'قواعد JSON حتمية' : 'Deterministic Rules', isAr ? (M.activeCustomsLaws + ' قاعدة نشطة + ' + M.lcChecks + ' فحوصات UCP 600 + عقوبات محلية.') : (M.activeCustomsLaws + ' active rules + ' + M.lcChecks + ' UCP 600 checks + offline UN/OFAC cache.')],
      ['04', isAr ? 'مقارنة التحديثات' : 'Regulatory Diffs', isAr ? ('يفحص ' + M.officialPortals + ' بوابة رسمية ويعرض الفروقات دون تفعيل تلقائي.') : ('Checks ' + M.officialPortals + ' official portals on demand & stages ' + M.stagedDraftRules + ' drafts without auto-activation.')],
      ['05', isAr ? 'اعتماد بشري وتدقيق' : 'HITL Gate & Audit', isAr ? 'بوابة موافقة بشرية إلزامية وأسباب التجاوز وتقرير موحد للمخلص.' : 'Mandatory human approval gate, override reasons & unified broker report.'],
    ];
    return h + '<h2>' + (isAr ? 'الحل: وكيل امتثال محلي أولاً بإشراف بشري إلزامي' : 'Solution: Offline-First, Human-in-the-Loop Architecture') + '</h2>' +
      '<p style="margin-bottom:18px">' + (isAr ? 'تعمل كل الفحوصات الحساسة محلياً داخل المتصفح بتكلفة <span dir="ltr">$0.00</span> لتوكن الذكاء الاصطناعي، عبر سلسلة حتمية من ٥ مراحل:' : 'Every sensitive check runs locally inside the browser with $0.00 external LLM token cost across a deterministic 5-stage pipeline:') + '</p>' +
      '<div class="grid-5">' + stages.map(s => '<div class="card"><div><div class="mono" style="font-size:12px;font-weight:700;color:#065f46">' + s[0] + '</div><h3 style="margin-top:8px">' + s[1] + '</h3><p style="font-size:12px">' + s[2] + '</p></div></div>').join('') + '</div>' +
      '<div class="grid-4" style="border-top:1px solid #e2e8f0;margin-top:22px;padding-top:16px">' +
        '<div><strong class="mono" dir="ltr">React / TS / Vite</strong><p style="font-size:12px">' + (isAr ? 'تطبيق متصفح (PWA مؤجل)' : 'Browser SPA (PWA deferred)') + '</p></div>' +
        '<div><strong class="mono" dir="ltr">IndexedDB Vault</strong><p style="font-size:12px">' + (isAr ? 'تخزين محلي للقوانين والعقوبات' : 'Local rules & sanctions cache') + '</p></div>' +
        '<div><strong class="mono" dir="ltr">$0.00 / Task</strong><p style="font-size:12px">' + (isAr ? 'صفر تكلفة توكن خارجي' : 'Zero external LLM tokens') + '</p></div>' +
        '<div><strong class="mono" dir="ltr">100% Audited</strong><p style="font-size:12px">' + (isAr ? 'تسجيل كامل لكل تعديل وموافقة' : 'Every override & version logged') + '</p></div>' +
      '</div>';
  }

  if (m.id === 'capabilities') {
    const caps = [
      ['01', isAr ? 'استخراج OCR متعدد الملفات وتنقية الضوضاء' : 'Multi-File Local OCR & Sanitizer', isAr ? 'يدعم الصور وPDF وWord وExcel وCSV وJSON أو اللصق المباشر، ويعزل الفحوص التالفة وإيصالات الدفع.' : 'Accepts PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, JSON, or raw paste. Isolates corrupted scans and POS receipts.'],
      ['02', isAr ? 'محرك الامتثال المزدوج وتنبيهات الدول' : 'Dual-Country Compliance Engine', isAr ? ('يشغّل ' + M.activeCustomsLaws + ' قاعدة نشطة (+ ' + M.stagedDraftRules + ' مسودة) مع تحديد الدولة والجهة المسئولة ومنع التكرار.') : ('Runs ' + M.activeCustomsLaws + ' active export/import rules (+ ' + M.stagedDraftRules + ' drafts) with explicit country, authority & alert deduplication.')],
      ['03', isAr ? 'مدقق تعارضات الاعتماد المستندي (UCP 600)' : 'L/C UCP 600 Discrepancy Checker', isAr ? ('يحلل رسائل SWIFT MT700 محلياً وينفذ ' + M.lcChecks + ' فحوصات بنكية قبل تقديم المستندات.') : ('Offline SWIFT MT700 parser executing ' + M.lcChecks + ' banking checks locally before presenting docs.')],
      ['04', isAr ? 'باحث رمز HS العشري (8–10 أرقام) والرسوم الحية' : 'Live 8–10 Digit HS & MFN Duty Lookup', isAr ? 'اتصال قراءة فقط بدون مفتاح بالتعريفة الأوروبية والبريطانية لجلب الرمز العشري ورسم MFN.' : 'Keyless read-only lookup against EU TARIC/XI and UK HMRC APIs showing MFN third-country duty rates.'],
      ['05', isAr ? 'فحص العقوبات الدولية أوفلاين (UN SC / OFAC)' : 'Offline UN SC & OFAC Screening', isAr ? 'يفحص أسماء المصدّر والمستورد والباخرة محلياً بالعربية والإنجليزية داخل IndexedDB.' : 'Screens exporter, importer & vessel names locally against cached Arabic & English aliases inside IndexedDB.'],
      ['06', isAr ? 'حزم القواعد وسجل التدقيق وتقرير المخلص' : 'Rule Packs, Audit Trail & Broker Pack', isAr ? 'إصدارات حزم قواعد قابلة للتراجع، وصلاحيات مشغلين، وإخفاء البيانات الشخصية، وتصدير تقرير مخلص موحد.' : 'Versioned JSON Rule Packs with rollback, role-aware HITL gates, PII redaction & DOCX/PDF/JSON export.'],
    ];
    return h + '<h2>' + (isAr ? 'منظومة واحدة تغطي كامل دورة ما قبل التخليص الجمركي' : 'Six Verified Pre-Clearance Capabilities in One Workspace') + '</h2>' +
      '<div class="grid-3" style="margin-top:18px">' + caps.map(c => '<div class="card"><div><div class="mono" style="font-size:12px;color:#64748b;font-weight:700">' + c[0] + '</div><h3 style="margin-top:6px">' + c[1] + '</h3><p style="font-size:12.5px">' + c[2] + '</p></div></div>').join('') + '</div>';
  }

  if (m.id === 'corridors') {
    return h + '<h2>' + (isAr ? ('تغطية الممرات العالمية: ' + M.activeCustomsLaws + ' قاعدة نشطة + ' + M.stagedDraftRules + ' مسودات + ' + M.officialPortals + ' بوابة رسمية') : ('Global Corridors: ' + M.activeCustomsLaws + ' Active Rules + ' + M.stagedDraftRules + ' Drafts + ' + M.officialPortals + ' Portals')) + '</h2>' +
      '<p style="margin-bottom:14px">' + (isAr ? 'الأرقام معدودة مباشرة من ملفات الكود المصدرية (demoShipments.ts وdraftRulePackSeed.ts وkeylessAuditCore.ts).' : 'Exact counts verified directly from demoShipments.ts, draftRulePackSeed.ts, and keylessAuditCore.ts.') + '</p>' +
      '<div class="corridor-grid">' +
        '<figure><img src="' + DATA.images.map + '" alt="Global trade corridors" style="aspect-ratio:16/9" />' +
        '<figcaption>' + (isAr ? 'حزم قواعد قابلة للتوصيل (Pluggable Rule Packs) حسب الممر والسلعة والجهة المسئولة.' : 'Pluggable corridor and commodity Rule Packs mapped to named national authorities.') + '</figcaption></figure>' +
        '<div class="divider-list">' + DATA.corridors.map(c =>
          '<div><h3>' + esc(isAr ? c.regionAr : c.regionEn) + '</h3>' +
          '<div style="font-size:11px;font-weight:700;color:#065f46;margin:4px 0">' + esc(isAr ? c.authoritiesAr : c.authoritiesEn) + '</div>' +
          '<p style="font-size:12px">' + esc(isAr ? c.focusAr : c.focusEn) + '</p></div>'
        ).join('') + '</div>' +
      '</div>';
  }

  if (m.id === 'competitors') {
    return h + '<h2>' + (isAr ? 'المقارنة التنافسية المباشرة مع البدائل الحالية' : 'Competitive Matrix: TradeFlow vs. Existing Alternatives') + '</h2>' +
      '<p style="margin-bottom:12px">' + (isAr ? 'مقارنة موضوعية مع الجداول اليدوية، روبوتات الذكاء السحابية، والمنصات المؤسسية (Descartes وiCustoms) المذكورة في SUBMISSION_NOTES.md.' : 'Objective comparison against manual spreadsheets, cloud chatbots, Descartes, and iCustoms referenced in SUBMISSION_NOTES.md.') + '</p>' +
      '<div class="table-wrap"><table><thead><tr>' +
      '<th>' + (isAr ? 'معيار المقارنة' : 'Capability / Requirement') + '</th>' +
      '<th>Excel</th><th>' + (isAr ? 'Chatbots سحابية' : 'Cloud Chatbots') + '</th><th>Descartes</th><th>iCustoms</th><th class="tf-col">TradeFlow Agent Pro</th>' +
      '</tr></thead><tbody>' + DATA.competitors.map(r =>
        '<tr><td><strong>' + esc(isAr ? r.criterionAr : r.criterionEn) + '</strong><div style="font-size:11px;color:#64748b">' + esc(isAr ? r.noteAr : r.noteEn) + '</div></td>' +
        '<td>' + mark(r.excel, isAr) + '</td><td>' + mark(r.chatbots, isAr) + '</td><td>' + mark(r.descartes, isAr) + '</td><td>' + mark(r.icustoms, isAr) + '</td><td class="tf-col">' + mark(r.tradeflow, isAr) + '</td></tr>'
      ).join('') + '</tbody></table></div>' +
      '<p style="font-size:11px;margin-top:10px">' + (isAr ? 'ملاحظة موضوعية: تتفوق Descartes وiCustoms حالياً في التكامل المباشر مع البوابات الحكومية وERP للمؤسسات الكبرى، بينما يركز TradeFlow على طبقة ما قبل التخليص السرية المحلية بتكلفة <span dir="ltr">$0.00</span> لكل مهمة.' : 'Honest note: Enterprise platforms lead live government filing & ERP integration. TradeFlow wins the SME pre-clearance layer with offline privacy and $0.00 per-task cost.') + '</p>';
  }

  if (m.id === 'moat') {
    const items = [
      ['01', isAr ? 'سرية سيادية بدون مفتاح API' : 'Sovereign Zero-Key Privacy', isAr ? 'تُفحص فواتير الموردين وهوامش الربح والاعتمادات محلياً بالكامل دون تسريب حرف واحد لأي API خارجي.' : 'Supplier invoices, margins, and bank L/Cs are checked completely locally without sending bytes to external LLM APIs.', isAr ? 'موثّق: تكلفة <span dir="ltr">$0.00</span> لكل مهمة على الجهاز' : 'Verified: $0.00 external API token cost / task'],
      ['02', isAr ? 'قرارات حتمية بصفر هلوسة لغوية' : 'Deterministic Logic + Zero Hallucination', isAr ? 'تصدر الأحكام وفروقات الأوزان ومطابقة HS عبر قواعد JSON حتمية مختبرة آلياً لا عبر تخمين لغوي.' : 'Legal verdicts, weight tolerances, and HS prefix matches run through unit-tested JSON rules rather than probabilistic text generation.', isAr ? ('موثّق: خط أساس <span dir="ltr">14/14</span> ← <span dir="ltr">' + M.liveTotalTests + '/' + M.liveTotalTests + '</span> ناجح اليوم') : ('Verified: 14/14 baseline → ' + M.liveTotalTests + '/' + M.liveTotalTests + ' live Vitest pass')],
      ['03', isAr ? 'مقارنة فروقات القوانين مع اعتماد بشري' : 'Side-by-Side Regulatory Diffs + HITL', isAr ? 'تُعرض التحديثات جنباً إلى جنب (جديد/تعديل/استبدال/مكرر) ولا تُفعّل أبداً قبل اعتماد المشغل البشري.' : 'Updates are staged side-by-side (new / modified / superseded / duplicate) and never activate until a human approves.', isAr ? 'موثّق: سجل تدقيق محلي 100% لكل إصدار وتجاوز' : 'Verified: 100% local audit trail of rule versions'],
      ['04', isAr ? 'التقاء الامتثال الجمركي والبنكي والتعريفي' : 'Unified Trade + Bank + Tariff Convergence', isAr ? ('يجمع OCR المحلي (' + M.ocrStages + ' مراحل) مع ' + M.activeCustomsLaws + ' قانوناً نشطاً و' + M.lcChecks + ' فحوصات UCP 600 والتعريفة الحية وفحص العقوبات.') : ('Combines ' + M.ocrStages + '-stage OCR, ' + M.activeCustomsLaws + ' active laws, ' + M.lcChecks + ' UCP 600 checks, keyless EU/UK tariffs & offline UN/OFAC screening.'), isAr ? ('مسنود بـ ' + M.officialPortals + ' بوابة رسمية مسجلة') : ('Backed by ' + M.officialPortals + ' mapped official portals')],
    ];
    return h + '<h2>' + (isAr ? 'ما يقدمه TradeFlow ولا يجتمع في أي برنامج منافس آخر' : 'Four Differentiators No Competing Tool Combines for SMEs') + '</h2>' +
      '<div class="grid-2" style="margin-top:16px">' + items.map(it =>
        '<div class="card"><div><div class="mono" style="font-size:12px;font-weight:700;color:#065f46">' + it[0] + '</div><h3 style="margin-top:6px;font-size:16.5px">' + it[1] + '</h3><p style="margin-top:8px">' + it[2] + '</p></div><div style="border-top:1px solid #f1f5f9;margin-top:12px;padding-top:8px;font-size:12px;font-weight:700;color:#065f46">' + it[3] + '</div></div>'
      ).join('') + '</div>';
  }

  if (m.id === 'market-gtm') {
    return h + '<h2>' + (isAr ? 'الفرصة السوقية وخطة الإطلاق والنموذج التجاري (طبقاً لملف MD)' : 'Market Opportunity, GTM & Commercial Model (Strict MD Source)') + '</h2>' +
      '<div class="grid-3" style="margin:14px 0 18px">' +
        '<div class="card"><div><div class="mono" style="color:#065f46;font-weight:700;font-size:12px">TAM</div><h3>' + (isAr ? 'امتثال التجارة للمنشآت الصغيرة عالمياً' : 'Global SME Trade Compliance') + '</h3><p style="font-size:12px">' + (isAr ? 'جميع المصدرين والمستوردين ومكاتب التخليص المتوسطة والصغيرة عالمياً.' : 'Cross-border SME exporters, importers & brokerage offices worldwide.') + '</p></div></div>' +
        '<div class="card"><div><div class="mono" style="color:#065f46;font-weight:700;font-size:12px">SAM</div><h3>' + (isAr ? 'مصر والخليج والشرق الأوسط' : 'MENA–GCC & Egypt–UAE Corridors') + '</h3><p style="font-size:12px">' + (isAr ? 'المصدرون والمخلصون الذين يديرون 15–150 شحنة شهرياً دون كشف بيانات الموردين.' : 'Exporters & brokers managing 15–150 monthly shipments privately.') + '</p></div></div>' +
        '<div class="card"><div><div class="mono" style="color:#065f46;font-weight:700;font-size:12px">SOM</div><h3>' + (isAr ? 'ممر بورسعيد ↔ جبل علي' : 'Port Said ↔ Jebel Ali Launch') + '</h3><p style="font-size:12px">' + (isAr ? 'انطلاقة مركزة للبضائع العامة والمنسوجات قبل التوسع لبقية الممرات.' : 'General cargo & textile SMEs pilot wedge before expanding corridors.') + '</p></div></div>' +
      '</div>' +
      '<div class="grid-2">' +
        '<div class="card"><h3>' + (isAr ? 'خطة الدخول إلى السوق (GTM)' : 'Go-to-Market Roadmap') + '</h3><ul class="clean">' +
          '<li><strong>' + (isAr ? 'شهر 1–3: ' : 'Months 1–3: ') + '</strong>' + (isAr ? 'تواصل وتجربة ميدانية مباشرة مع مكاتب التخليص والشركات في بورسعيد ودبي.' : 'Direct pilot outreach with SME exporters & brokers in Port Said and Dubai.') + '</li>' +
          '<li><strong>' + (isAr ? 'شهر 4–6: ' : 'Months 4–6: ') + '</strong>' + (isAr ? 'الغرف التجارية وشبكة غرفة دبي الرقمية (Dubai Chamber Digital).' : 'Trade chambers & Dubai Chamber Digital network.') + '</li>' +
          '<li><strong>' + (isAr ? 'شهر 7–12: ' : 'Months 7–12: ') + '</strong>' + (isAr ? 'تحويل المكاتب التجريبية إلى مساحات عمل جماعية مشتركة (Team Workspaces).' : 'Convert pilot offices to shared Team Workspaces.') + '</li>' +
        '</ul></div>' +
        '<div class="card"><h3>' + (isAr ? 'النموذج التجاري المعتمد في MD (بدون أسعار مفترضة)' : 'Commercial Model per MD (No Unapproved Prices)') + '</h3><ul class="clean">' +
          '<li><strong>' + (isAr ? 'النواة المفتوحة المجانية (الحالية): ' : 'Free Open-Source Core (Current): ') + '</strong>' + (isAr ? 'تشغيل محلي مجاني لجهاز واحد.' : 'Current free single-device build.') + '</li>' +
          '<li><strong>' + (isAr ? 'اشتراك الفرق ومساحات العمل: ' : 'Team / Workspace Subscription (Planned): ') + '</strong>' + (isAr ? 'تسعير حسب المقاعد والحوكمة المشتركة (يُحدد السعر بعد التجربة الميدانية).' : 'Priced by seats & shared governance (price to be validated post-pilot).') + '</li>' +
          '<li><strong>' + (isAr ? 'باقات المخلصين والممرات المخصصة: ' : 'Custom / Broker Packs (Planned): ') + '</strong>' + (isAr ? 'حزم قواعد مخصصة وموصلات ربط مستقبلية.' : 'Dedicated rule packs & future connectors.') + '</li>' +
        '</ul></div>' +
      '</div>';
  }

  if (m.id === 'evidence') {
    return h + '<h2>' + (isAr ? 'سجل التوحيد والشفافية: مطابقة ملف MD مع الكود الحي' : 'Evidence Reconciliation: SUBMISSION_NOTES.md vs. Live Repository') + '</h2>' +
      '<p style="margin:6px 0 14px;max-width:820px">' + (isAr ? ('تم القضاء على أي تضارب بين الأرقام: يوضح الجدول التالي خط الأساس الرسمي (<span dir="ltr">14/14</span>)، الفحص الآلي الحي اليوم (<span dir="ltr">' + M.liveTotalTests + '/' + M.liveTotalTests + '</span>)، حسم حالة PWA، واستبعاد الأسعار غير المعتمدة من النسخة الرسمية.') : ('Eliminates every cross-document discrepancy: explains the 14/14 MD baseline vs. today’s live ' + M.liveTotalTests + '/' + M.liveTotalTests + ' Vitest run, resolves PWA status, and quarantines unapproved prices.')) + '</p>' +
      '<div class="table-wrap"><table><thead><tr>' +
        '<th>' + (isAr ? 'البند' : 'Metric / Item') + '</th>' +
        '<th>' + (isAr ? 'ملف MD الرسمي' : 'SUBMISSION_NOTES.md') + '</th>' +
        '<th>' + (isAr ? 'الفحص الحي بالكود' : 'Verified Live Repo') + '</th>' +
        '<th>' + (isAr ? 'التوضيح / المرجع' : 'Audit Note / Source') + '</th>' +
      '</tr></thead><tbody>' + DATA.reconciliation.map(r =>
        '<tr><td style="font-weight:700;color:#0f172a">' + esc(isAr ? r.itemAr : r.itemEn) + '</td>' +
        '<td style="color:#475569">' + esc(isAr ? r.mdValueAr : r.mdValueEn) + '</td>' +
        '<td style="font-weight:700;color:#064e3b">' + esc(isAr ? r.repoValueAr : r.repoValueEn) + '</td>' +
        '<td style="font-size:11.5px;color:#475569">' + esc(isAr ? r.noteAr : r.noteEn) + '</td></tr>'
      ).join('') + '</tbody></table></div>' +
      '<div class="notice" style="margin-top:14px"><strong>' + (isAr ? 'التقديرات (بانتظار تجربة بورسعيد ودبي): ' : 'Estimates (Pending Live Pilot): ') + '</strong>' +
      (isAr ? 'لا يدّعي هذا الملف أي نسب توفير زمني أو مالي غير مقاسة. سيتم قياس الوقت الموفّر لكل شحنة، وتقليل إعادة العمل مع المخلص، ومعدل كشف تعارضات UCP 600 ميدانياً خلال التجربة.'
            : 'No unmeasured ROI or time savings are claimed. Time saved per shipment pack, broker rework reduction, and UCP 600 pre-presentation catch rate will be measured in the Port Said & Dubai pilot.') + '</div>';
  }

  if (m.id === 'canvas') {
    return h +
      '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px">' +
        '<h2>' + (isAr ? 'مخطط أعمال وكيل الذكاء الاصطناعي (١٢ قسماً رسمياً)' : 'AI Agent Business Canvas — All 12 Official Sections') + '</h2>' +
        '<span style="font-size:12px;color:#64748b">' + (isAr ? 'متوافق مع SUBMISSION_NOTES.md بدون أسعار مخترعة' : 'Aligned with SUBMISSION_NOTES.md · Zero invented prices') + '</span>' +
      '</div>' +
      '<div class="grid-4" style="margin-top:14px">' + DATA.canvas.map(c =>
        '<div class="card" style="padding:12px"><div><div style="font-size:11px;font-weight:700"><span class="mono" style="color:#065f46">' + c.num + '</span> · ' + esc(isAr ? c.titleAr : c.titleEn) + '</div><p style="font-size:11.5px;margin-top:6px;line-height:1.55">' + esc(isAr ? c.bodyAr : c.bodyEn) + '</p></div></div>'
      ).join('') + '</div>';
  }

  if (m.id === 'appendix-pricing') {
    const maxArr = Math.max(...DATA.revenue.map(s => s.arrUsd));
    return h +
      '<div class="notice-rose" style="margin-bottom:16px"><strong>' +
      (isAr ? 'ملحق توضيحي منفصل (غير مدرج في ملف SUBMISSION_NOTES.md الرسمي): ' : 'Quarantined Appendix (NOT in SUBMISSION_NOTES.md): ') + '</strong>' +
      (isAr ? 'الأرقام أدناه (<span dir="ltr">$65 / $250</span> وتوقعات MRR/ARR والهامش) هي فرضية تخطيطية غير معتمدة وليست إيرادات محققة. لا تُنسخ إلى بوابة التأهل الرسمية إلا بعد اعتمادك لها والتحقق منها ميدانياً في بورسعيد ودبي.'
            : 'The hypothetical prices ($65 / $250), MRR/ARR figures, and margins below are unapproved illustrative planning scenarios — NOT realized revenue and NOT sourced from SUBMISSION_NOTES.md. Do not paste into the qualification portal until approved and validated in pilot.') +
      '</div>' +
      '<div class="grid-3" style="margin-bottom:16px">' + DATA.pricing.map(t =>
        '<div class="card ' + (t.id === 'team' ? 'card-dark' : '') + '"><div>' +
        '<div style="font-size:12px;font-weight:700;color:' + (t.id === 'team' ? '#6ee7b7' : '#065f46') + '">' + esc(isAr ? t.nameAr : t.nameEn) + '</div>' +
        '<div style="margin:6px 0"><strong class="mono" dir="ltr" style="font-size:23px">' + esc(isAr ? t.priceAr : t.priceEn) + '</strong> <span style="font-size:11px;opacity:.75">' + esc(isAr ? t.unitAr : t.unitEn) + '</span></div>' +
        '<p style="font-size:12px">' + esc(isAr ? t.roleAr : t.roleEn) + '</p>' +
        '<ul class="clean">' + (isAr ? t.featuresAr : t.featuresEn).map(f => '<li>' + esc(f) + '</li>').join('') + '</ul></div></div>'
      ).join('') + '</div>' +
      '<div class="rev-grid">' +
        '<div class="table-wrap"><table><thead><tr>' +
          '<th>' + (isAr ? 'السيناريو' : 'Scenario') + '</th>' +
          '<th>' + (isAr ? 'الفرق (<span dir="ltr">$65</span>)' : 'Team ($65)') + '</th>' +
          '<th>' + (isAr ? 'المخلصون (<span dir="ltr">$250</span>)' : 'Broker ($250)') + '</th>' +
          '<th>MRR</th><th>ARR</th><th>' + (isAr ? 'الهامش التقديري' : 'Est. Margin') + '</th>' +
        '</tr></thead><tbody>' + DATA.revenue.map(s =>
          '<tr><td><strong>' + esc(isAr ? s.labelAr : s.labelEn) + '</strong><div style="font-size:11px;color:#64748b">' + esc(isAr ? s.horizonAr : s.horizonEn) + '</div></td>' +
          '<td class="mono">' + s.teamWorkspaces + '</td><td class="mono">' + s.brokerPacks + '</td>' +
          '<td class="mono" dir="ltr" style="font-weight:700">$' + s.mrrUsd.toLocaleString('en-US') + '</td>' +
          '<td class="mono" dir="ltr" style="font-weight:800;color:#065f46">$' + s.arrUsd.toLocaleString('en-US') + '</td>' +
          '<td class="mono"><span dir="ltr">' + s.estGrossMarginPct + '</span></td></tr>'
        ).join('') + '</tbody></table></div>' +
        '<div class="card" style="background:#f8fafc"><div><h3>' + (isAr ? 'مقارنة ARR التوضيحية' : 'Illustrative ARR') + '</h3>' +
        DATA.revenue.map(s => '<div style="margin-top:10px"><div style="display:flex;justify-content:space-between;font-size:11px"><span>' + esc(isAr ? s.labelAr : s.labelEn) + '</span><strong class="mono" dir="ltr">$' + s.arrUsd.toLocaleString('en-US') + '</strong></div><div class="bar-bg"><div class="bar-fill" style="width:' + Math.round((s.arrUsd / maxArr) * 100) + '%"></div></div></div>').join('') +
        '</div><p style="font-size:11px;margin-top:12px">' + (isAr ? 'أساس افتراض الهامش (<span dir="ltr">85%–92%</span>): تكلفة توكن AI محلية <span dir="ltr">$0.00</span> لكل مهمة.' : 'Margin rationale (85%–92% est.): $0.00 local AI token cost per shipment.') + '</p></div>' +
      '</div>';
  }
  return '';
}

function render() {
  const isAr = lang === 'ar';
  const slides = getSlides();
  if (idx >= slides.length) idx = slides.length - 1;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  document.documentElement.lang = isAr ? 'ar' : 'en';
  document.getElementById('lbl-deck-title').textContent = isAr ? 'العرض التقديمي الموحد للتأهل' : 'Unified Qualification Deck';
  document.getElementById('btn-official').textContent = isAr ? 'نسخة التأهل الرسمية (14)' : 'Official Deck (14)';
  document.getElementById('btn-appendix').textContent = isAr ? 'مع ملحق التسعير (15)' : '+ Appendix (15)';
  document.getElementById('btn-official').className = 'seg-btn' + (!includeAppendix ? ' active-official' : '');
  document.getElementById('btn-appendix').className = 'seg-btn' + (includeAppendix ? ' active-appendix' : '');
  document.getElementById('btn-lang').textContent = isAr ? 'EN (LTR)' : 'العربية (RTL)';
  document.getElementById('btn-mode').textContent = mode === 'single' ? (isAr ? 'عرض الكل' : 'All Slides') : (isAr ? 'عرض شريحة' : 'Slide View');
  document.getElementById('btn-print').textContent = isAr ? 'طباعة / PDF' : 'Print / PDF';
  document.getElementById('btn-prev').textContent = isAr ? 'الشريحة السابقة' : 'Previous';
  document.getElementById('btn-next').textContent = isAr ? 'الشريحة التالية' : 'Next';
  document.getElementById('lbl-counter').textContent = mode === 'single'
    ? String(idx + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0')
    : slides.length + (isAr ? ' شريحة' : ' slides');

  const stage = document.getElementById('stage');
  const nav = document.getElementById('nav-bar');
  if (mode === 'single') {
    const pct = Math.round(((idx + 1) / slides.length) * 100);
    stage.innerHTML = '<div class="slide-shell"><div class="progress"><div style="width:' + pct + '%"></div></div><div class="slide">' + renderSlide(slides[idx]) + '</div></div>';
    nav.style.display = 'flex';
    document.getElementById('btn-prev').disabled = idx === 0;
    document.getElementById('btn-next').disabled = idx === slides.length - 1;
    document.getElementById('dots').innerHTML = slides.map((s, i) =>
      '<button class="dot-btn ' + (s.isAppendix ? 'appendix ' : '') + (i === idx ? 'active' : '') + '" onclick="go(' + i + ')" title="' + esc(isAr ? s.labelAr : s.labelEn) + '">' + s.number + '</button>'
    ).join('');
  } else {
    nav.style.display = 'none';
    stage.innerHTML = slides.map(s => '<div class="slide-shell"><div class="slide">' + renderSlide(s) + '</div></div>').join('');
  }
}

window.go = function(i) { const slides = getSlides(); idx = Math.max(0, Math.min(slides.length - 1, i)); render(); };
document.getElementById('btn-official').onclick = () => { includeAppendix = false; render(); };
document.getElementById('btn-appendix').onclick = () => { includeAppendix = true; render(); };
document.getElementById('btn-prev').onclick = () => window.go(idx - 1);
document.getElementById('btn-next').onclick = () => window.go(idx + 1);
document.getElementById('btn-lang').onclick = () => { lang = lang === 'ar' ? 'en' : 'ar'; render(); };
document.getElementById('btn-mode').onclick = () => { mode = mode === 'single' ? 'all' : 'single'; render(); };
document.getElementById('btn-print').onclick = () => { mode = 'all'; render(); setTimeout(() => window.print(), 150); };
window.addEventListener('keydown', (e) => {
  if (mode !== 'single') return;
  if (e.key === 'ArrowRight') window.go(lang === 'ar' ? idx - 1 : idx + 1);
  if (e.key === 'ArrowLeft') window.go(lang === 'ar' ? idx + 1 : idx - 1);
});
render();
</script>
</body>
</html>`;
}

const outDir = path.join(root, 'public');
fs.mkdirSync(outDir, { recursive: true });

const htmlAr = buildStandaloneHtml('ar');
const htmlEn = buildStandaloneHtml('en');

const arOut = path.join(outDir, 'TradeFlow-Agent-Pro-Presentation-2026-ar.html');
const enOut = path.join(outDir, 'TradeFlow-Agent-Pro-Presentation-2026-en.html');
const defaultOut = path.join(outDir, 'TradeFlow-Agent-Pro-Presentation-2026.html');

fs.writeFileSync(arOut, htmlAr, 'utf8');
fs.writeFileSync(enOut, htmlEn, 'utf8');
fs.writeFileSync(defaultOut, htmlAr, 'utf8');

console.log('Generated:', arOut, 'bytes:', Buffer.byteLength(htmlAr, 'utf8'));
console.log('Generated:', enOut, 'bytes:', Buffer.byteLength(htmlEn, 'utf8'));
console.log('Generated:', defaultOut, 'bytes:', Buffer.byteLength(htmlAr, 'utf8'));
