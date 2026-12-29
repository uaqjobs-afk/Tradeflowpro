import fs from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import {
  AGENT_BOUNDARIES,
  AGENT_JOURNEY_STEPS,
  BEHAVIOR_TESTS,
  BUSINESS_CANVAS_SECTIONS,
  COMPETITOR_MATRIX,
  CONCEPT_CARD_FIELDS,
  CORRIDOR_REGIONS,
  EVIDENCE_RECONCILIATION_ROWS,
  VERIFIED_METRICS,
} from '../src/data/presentationDeck';

type DeckLang = 'ar' | 'en';

// Slide canvas: Widescreen 16:9 (13.333 x 7.5 in)
const W = 13.333;
const H = 7.5;
const MARGIN = 0.55;
const INNER_W = W - MARGIN * 2; // 12.233 in

// Maritime-Executive Editorial Palette (high-contrast, colorful, clear)
const C = {
  navy: '0B1B2B',
  navyLight: '162E46',
  emerald: '047857',
  emeraldDark: '065F46',
  emeraldSoft: 'ECFDF5',
  emeraldBorder: 'A7F3D0',
  teal: '0F766E',
  tealSoft: 'F0FDFA',
  indigo: '1E3A8A',
  indigoSoft: 'EFF6FF',
  amber: 'B45309',
  amberBright: 'D97706',
  amberSoft: 'FFFBEB',
  amberBorder: 'FCD34D',
  amberDark: '78350F',
  rose: '9F1239',
  roseSoft: 'FFF1F2',
  roseBorder: 'FDA4AF',
  canvas: 'F8FAFC',
  white: 'FFFFFF',
  ink: '0F172A',
  muted: '475569',
  subtle: '64748B',
  line: 'CBD5E1',
  lineSoft: 'E2E8F0',
  slateBg: 'F1F5F9',
};

const FONT = 'Arial'; // Broadest shaping compatibility across PowerPoint, Keynote, LibreOffice & Google Slides

const root = process.cwd();
const portImgPath = path.join(root, 'src/assets/images/deck_port_cover_1798217255153.jpg');
const deskImgPath = path.join(root, 'src/assets/images/deck_corridor_editorial_1798217254100.jpg');
const mapImgPath = path.join(root, 'src/assets/images/deck_global_trade_map_1798217255154.jpg');

function addImageSafe(slide: PptxGenJS.Slide, filePath: string, opts: PptxGenJS.ImageProps) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing slide image asset: ${filePath}`);
  }
  const b64 = fs.readFileSync(filePath).toString('base64');
  slide.addImage({
    data: `image/jpeg;base64,${b64}`,
    ...opts,
  });
}

function addLtrText(
  slide: PptxGenJS.Slide,
  text: string,
  opts: PptxGenJS.TextPropsOptions
) {
  slide.addText(text, {
    fontFace: FONT,
    rtlMode: false,
    lang: 'en-US',
    align: 'left',
    valign: 'middle',
    margin: 0,
    ...opts,
  });
}

async function buildPptx(lang: DeckLang): Promise<string> {
  const isAr = lang === 'ar';
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 in
  pres.rtlMode = isAr;
  pres.author = 'TradeFlow Agent Pro';
  pres.company = 'TradeFlow Agent Pro';
  pres.subject = 'Official Qualification Presentation 2026 (Grounded in SUBMISSION_NOTES.md)';
  pres.title = isAr
    ? 'TradeFlow Agent Pro — العرض التقديمي الرسمي للتأهل 2026'
    : 'TradeFlow Agent Pro — Official Qualification Deck 2026';

  const t = (ar: string, en: string) => (isAr ? ar : en);

  // Direction-aware helpers
  const dirText = (
    slide: PptxGenJS.Slide,
    text: string,
    opts: PptxGenJS.TextPropsOptions
  ) => {
    slide.addText(text, {
      fontFace: FONT,
      rtlMode: isAr,
      lang: isAr ? 'ar-EG' : 'en-US',
      align: isAr ? 'right' : 'left',
      valign: 'top',
      margin: 0,
      ...opts,
    });
  };

  // pptxgenjs emits <a:pPr rtl="1"> at runtime for table cells even though TableCellProps omits rtlMode in types
  const dirCell = (opts: PptxGenJS.TableCellProps): PptxGenJS.TableCellProps =>
    ({ ...opts, rtlMode: isAr } as PptxGenJS.TableCellProps);

  // Places index 0 on RIGHT in Arabic RTL, LEFT in English LTR
  const slotX = (index: number, itemW: number, gap: number, originLeft = MARGIN, totalW = INNER_W): number =>
    isAr ? originLeft + totalW - (index + 1) * itemW - index * gap : originLeft + index * (itemW + gap);

  const addCard = (
    slide: PptxGenJS.Slide,
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: {
      fill?: string;
      border?: string;
      borderPt?: number;
      accentTopColor?: string;
      accentTopH?: number;
      accentSideColor?: string;
      accentSideW?: number;
    }
  ) => {
    slide.addShape('roundRect', {
      x,
      y,
      w,
      h,
      rectRadius: 0.08,
      fill: { color: opts?.fill ?? C.white },
      line: { color: opts?.border ?? C.lineSoft, pt: opts?.borderPt ?? 0.9 },
    });
    if (opts?.accentTopColor) {
      slide.addShape('rect', {
        x: x + 0.04,
        y,
        w: w - 0.08,
        h: opts.accentTopH ?? 0.07,
        fill: { color: opts.accentTopColor },
        line: { type: 'none' },
      });
    }
    if (opts?.accentSideColor) {
      const sw = opts.accentSideW ?? 0.08;
      // Start reading edge: RIGHT in RTL, LEFT in LTR
      const sx = isAr ? x + w - sw : x;
      slide.addShape('rect', {
        x: sx,
        y: y + 0.05,
        w: sw,
        h: h - 0.1,
        fill: { color: opts.accentSideColor },
        line: { type: 'none' },
      });
    }
  };

  // Horizontal padding inside a card that respects accentSideColor edge
  const sidePad = (cardX: number, cardW: number, padStart = 0.24, padEnd = 0.24) => ({
    x: isAr ? cardX + padEnd : cardX + padStart,
    w: cardW - padStart - padEnd,
  });

  const applySlideChrome = (
    slide: PptxGenJS.Slide,
    slideNum: string,
    chapter: string,
    title: string,
    subtitle?: string,
    accentColor: string = C.emerald
  ) => {
    slide.background = { color: C.canvas };

    // Slim top brand ribbon
    slide.addShape('rect', {
      x: 0,
      y: 0,
      w: W,
      h: 0.1,
      fill: { color: C.navy },
      line: { type: 'none' },
    });
    slide.addShape('rect', {
      x: isAr ? W - 3.6 : 0,
      y: 0,
      w: 3.6,
      h: 0.1,
      fill: { color: accentColor },
      line: { type: 'none' },
    });

    // Top metadata row
    dirText(slide, `${slideNum}  ·  ${chapter}`, {
      x: isAr ? W - MARGIN - 6.8 : MARGIN,
      y: 0.24,
      w: 6.8,
      h: 0.28,
      fontSize: 10.5,
      bold: true,
      color: accentColor,
      valign: 'middle',
    });
    addLtrText(slide, 'TradeFlow Agent Pro  ·  SUBMISSION_NOTES.md + Repo Audit  ·  2026', {
      x: isAr ? MARGIN : W - MARGIN - 5.8,
      y: 0.24,
      w: 5.8,
      h: 0.28,
      fontSize: 8.5,
      color: C.subtle,
      align: isAr ? 'left' : 'right',
      valign: 'middle',
    });

    // Header divider line
    slide.addShape('line', {
      x: MARGIN,
      y: 0.56,
      w: INNER_W,
      h: 0,
      line: { color: C.lineSoft, pt: 0.9 },
    });

    // Main slide title
    dirText(slide, title, {
      x: MARGIN,
      y: 0.66,
      w: INNER_W,
      h: 0.52,
      fontSize: 22,
      bold: true,
      color: C.navy,
      valign: 'middle',
    });

    if (subtitle) {
      dirText(slide, subtitle, {
        x: MARGIN,
        y: 1.16,
        w: INNER_W,
        h: 0.34,
        fontSize: 11,
        color: C.muted,
        valign: 'middle',
      });
    }

    // Footer strip
    slide.addShape('line', {
      x: MARGIN,
      y: H - 0.44,
      w: INNER_W,
      h: 0,
      line: { color: C.lineSoft, pt: 0.75 },
    });
    dirText(
      slide,
      t(
        `بيانات تركيبية (${VERIFIED_METRICS.demoRef}) · فحص محلي بدون مفاتيح API · بدون أسعار غير معتمدة`,
        `Synthetic data (${VERIFIED_METRICS.demoRef}) · 100% local checks · Zero external API keys · No unapproved prices`
      ),
      {
        x: isAr ? MARGIN + 1.4 : MARGIN,
        y: H - 0.38,
        w: INNER_W - 1.4,
        h: 0.26,
        fontSize: 8.2,
        color: C.subtle,
        valign: 'middle',
      }
    );
    addLtrText(slide, `${slideNum} / 14`, {
      x: isAr ? MARGIN : W - MARGIN - 1.2,
      y: H - 0.38,
      w: 1.2,
      h: 0.26,
      fontSize: 9,
      bold: true,
      color: C.navy,
      align: isAr ? 'left' : 'right',
      valign: 'middle',
    });
  };

  // -------------------------------------------------------------------------
  // SLIDE 01 — COVER (Deep Navy Editorial Hero)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    s.background = { color: C.navy };

    // Top bar & start-edge accent
    s.addShape('rect', { x: 0, y: 0, w: W, h: 0.14, fill: { color: C.emerald }, line: { type: 'none' } });
    s.addShape('rect', { x: isAr ? 0 : W - 3.1, y: 0, w: 3.1, h: 0.14, fill: { color: C.amberBright }, line: { type: 'none' } });
    s.addShape('rect', { x: isAr ? W - 0.18 : 0, y: 0, w: 0.18, h: H, fill: { color: C.emerald }, line: { type: 'none' } });

    const imgBoxX = isAr ? 0.55 : W - 0.55 - 5.95;
    const copyX = isAr ? 6.75 : 0.63;
    const badgeX = isAr ? 8.65 : 0.63;

    // Framed hero image
    s.addShape('roundRect', {
      x: imgBoxX,
      y: 0.92,
      w: 5.95,
      h: 4.9,
      rectRadius: 0.12,
      fill: { color: C.navyLight },
      line: { color: C.emerald, pt: 1.5 },
    });
    addImageSafe(s, portImgPath, {
      x: imgBoxX + 0.12,
      y: 1.04,
      w: 5.71,
      h: 4.18,
      sizing: { type: 'cover', w: 5.71, h: 4.18 },
    });
    dirText(
      s,
      t(
        'ممر الانطلاق المستهدف: بورسعيد ↔ جبل علي · مع توسع عبر حزم القواعد نحو أوروبا وشرق آسيا وأوراسيا',
        'Target pilot corridor: Port Said ↔ Jebel Ali · scaling via pluggable rule packs across Europe, East Asia & Eurasia'
      ),
      {
        x: imgBoxX + 0.17,
        y: 5.3,
        w: 5.6,
        h: 0.42,
        fontSize: 9.0,
        color: 'CBD5E1',
        valign: 'middle',
      }
    );

    // Qualification badge
    s.addShape('roundRect', {
      x: badgeX,
      y: 0.98,
      w: 4.05,
      h: 0.42,
      rectRadius: 0.06,
      fill: { color: '064E3B' },
      line: { color: '10B981', pt: 0.8 },
    });
    dirText(
      s,
      t('ملف التأهل الرسمي الموحد 2026', 'Unified Qualification Deck 2026'),
      {
        x: badgeX + 0.1,
        y: 0.98,
        w: 3.85,
        h: 0.42,
        fontSize: 11,
        bold: true,
        color: 'A7F3D0',
        align: 'center',
        valign: 'middle',
      }
    );

    dirText(s, 'TradeFlow Agent Pro', {
      x: copyX,
      y: 1.65,
      w: 5.95,
      h: 0.72,
      fontSize: 34,
      bold: true,
      color: C.white,
    });
    dirText(
      s,
      t(
        'وكيل الامتثال الجمركي المحلي\nبدون مفاتيح API وبإشراف بشري إلزامي',
        'Offline-First Customs Compliance Agent\nZero API Keys · Mandatory Human Gate'
      ),
      {
        x: copyX,
        y: 2.38,
        w: 5.95,
        h: 1.05,
        fontSize: 21,
        bold: true,
        color: '6EE7B7',
        lineSpacingMultiple: 1.22,
      }
    );
    dirText(
      s,
      t(
        'عرض موحد ومطابق بالكامل لوثيقة SUBMISSION_NOTES.md ونتائج الكود الفعلي وإطار سلامة الوكيل (بطاقة المفهوم، قائمة الممنوعات، قاعدة التوقف، واختبارات السلوك الثلاثة) — دون أي أرقام أو أسعار غير معتمدة.',
        'Unified presentation reconciled strictly with SUBMISSION_NOTES.md, live repository verification, and agent safety guardrails (Concept Card, Never List, Stop Rule, and 3 Behavior Tests) — zero invented figures or unapproved prices.'
      ),
      {
        x: copyX,
        y: 3.6,
        w: 5.95,
        h: 1.05,
        fontSize: 11.8,
        color: 'E2E8F0',
        lineSpacingMultiple: 1.38,
      }
    );

    // 4 Colorful KPI Tiles
    const kpis = [
      { v: '$0.00', l: t('تكلفة توكن API', 'API token cost'), bg: '064E3B', accent: '34D399' },
      { v: '14 → 67', l: t('اختبار ناجح موثق', 'Baseline → live tests'), bg: '134E4A', accent: '5EEAD4' },
      { v: '18 + 9', l: t('قاعدة نشطة + مسودة', 'Active + draft rules'), bg: '1E3A8A', accent: '93C5FD' },
      { v: '30', l: t('بوابة رسمية مسجلة', 'Official portals'), bg: '78350F', accent: 'FCD34D' },
    ];
    const kw = 1.38;
    const kgap = 0.14;
    const kpiTotalW = kw * 4 + kgap * 3; // 5.94 in
    kpis.forEach((k, i) => {
      const x = slotX(i, kw, kgap, copyX, kpiTotalW);
      addCard(s, x, 4.92, kw, 0.9, {
        fill: k.bg,
        border: k.accent,
        borderPt: 1,
        accentTopColor: k.accent,
        accentTopH: 0.06,
      });
      addLtrText(s, k.v, {
        x: x + 0.06,
        y: 5.06,
        w: kw - 0.12,
        h: 0.4,
        fontSize: 16.5,
        bold: true,
        color: C.white,
        align: 'center',
      });
      dirText(s, k.l, {
        x: x + 0.05,
        y: 5.47,
        w: kw - 0.1,
        h: 0.28,
        fontSize: 8.2,
        color: 'E2E8F0',
        align: 'center',
        valign: 'middle',
      });
    });

    // Bottom cover disclosure bar
    s.addShape('rect', {
      x: 0.55,
      y: 6.26,
      w: 12.23,
      h: 0.72,
      fill: { color: '102438' },
      line: { color: '334155', pt: 0.8 },
    });
    dirText(
      s,
      t(
        `إشعار الشفافية: بيانات العرض تركيبية 100% (${VERIFIED_METRICS.demoRef}) · خط الأساس في MD: 14/14 ← الفحص الحي: 67/67 · أخطاء البناء: 0 · بدون أسعار مفترضة`,
        `Transparency Notice: 100% synthetic data (${VERIFIED_METRICS.demoRef}) · MD baseline: 14/14 → live repo: 67/67 · Build errors: 0 · No unapproved prices`
      ),
      {
        x: isAr ? 1.55 : 0.75,
        y: 6.32,
        w: 10.95,
        h: 0.6,
        fontSize: 10.2,
        color: 'E2E8F0',
        valign: 'middle',
      }
    );
    addLtrText(s, '01 / 14', {
      x: isAr ? 0.72 : 11.72,
      y: 6.32,
      w: 0.9,
      h: 0.6,
      fontSize: 11,
      bold: true,
      color: 'FCD34D',
      align: isAr ? 'left' : 'right',
      valign: 'middle',
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 02 — DISCLOSURE & HONEST SCOPE (+ PWA CLARIFICATION)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '02',
      t('الشفافية وحالة PWA', 'Transparency & PWA Status'),
      t('الإفصاح الرسمي ونطاق النسخة وحسم حالة PWA', 'Official Disclosure, Honest Scope & PWA Clarification'),
      t(
        'التزام حرفي بنص الإفصاح المعتمد في SUBMISSION_NOTES.md وتوضيح صريح لما يعمل اليوم وما لم يُوصل بعد.',
        'Verbatim compliance with the approved disclosure notice in SUBMISSION_NOTES.md plus an honest boundary of active vs. deferred features.'
      ),
      C.amberBright
    );

    // Amber Official Disclosure Banner
    addCard(s, MARGIN, 1.66, INNER_W, 1.24, {
      fill: C.amberSoft,
      border: C.amberBorder,
      borderPt: 1.2,
      accentSideColor: C.amberBright,
      accentSideW: 0.12,
    });
    const bannerPad = sidePad(MARGIN, INNER_W, 0.3, 0.25);
    dirText(
      s,
      t(
        'النص الرسمي المعتمد داخل واجهة التطبيق (SUBMISSION_NOTES.md — القسم 1)',
        'Official App UI Disclosure Banner (SUBMISSION_NOTES.md — Section 1)'
      ),
      {
        x: bannerPad.x,
        y: 1.78,
        w: bannerPad.w,
        h: 0.28,
        fontSize: 10.2,
        bold: true,
        color: C.amber,
      }
    );
    dirText(
      s,
      t(
        `إشعار تجريبي: يستخدم هذا الإصدار بيانات شحنات تركيبية بنسبة 100% (${VERIFIED_METRICS.demoRef}). بوابات التقديم الجمركي الحكومية الحية وتكاملات ERP غير متصلة في هذه النسخة. تعمل جميع الفحوصات واستخراج النصوص (OCR) وسجلات التدقيق محلياً بنسبة 100% على جهازك بدون أي مفاتيح API خارجية.`,
        `Demo Notice: This build uses 100% synthetic shipment data (${VERIFIED_METRICS.demoRef}). Live government customs portal and ERP integrations are not connected in this version. All checks, OCR, and Audit Logs run 100% locally on your device with zero external API keys.`
      ),
      {
        x: bannerPad.x,
        y: 2.1,
        w: bannerPad.w,
        h: 0.72,
        fontSize: 11.8,
        bold: true,
        color: C.amberDark,
        lineSpacingMultiple: 1.32,
      }
    );

    const cw = (INNER_W - 0.35) / 2;
    const activeX = slotX(0, cw, 0.35);
    const pendingX = slotX(1, cw, 0.35);

    addCard(s, activeX, 3.16, cw, 3.55, {
      fill: C.emeraldSoft,
      border: C.emeraldBorder,
      borderPt: 1.1,
      accentTopColor: C.emerald,
    });
    dirText(
      s,
      t('✓  ما يعمل فعلياً في الكود اليوم (Verified Active)', '✓  Verified Active in Repository Today'),
      {
        x: activeX + 0.24,
        y: 3.34,
        w: cw - 0.48,
        h: 0.38,
        fontSize: 13.5,
        bold: true,
        color: C.emeraldDark,
      }
    );
    const activeItems = isAr
      ? [
          '• تطبيق متصفح React / TypeScript / Vite مع تخزين محلي IndexedDB.',
          '• استخراج OCR محلي من 6 مراحل وتنقية الضوضاء وتصنيف المستندات.',
          '• 18 قاعدة امتثال نشطة + 9 مسودات تحديث بانتظار المراجعة البشرية.',
          '• مدقق UCP 600 أوفلاين (10 فحوصات بنكية لرسائل SWIFT MT700).',
          '• بحث حي قراءة فقط لتعريفة EU TARIC / UK HMRC بدون مفتاح API.',
          '• فحص عقوبات UN SC وOFAC محلياً بالعربية والإنجليزية.',
          '• سجل تدقيق محلي 100% لكل تعديل وتجاوز وموافقة وإصدار.',
        ]
      : [
          '• React / TypeScript / Vite browser SPA with IndexedDB local persistence.',
          '• 6-stage local browser OCR, noise sanitization & multi-doc classification.',
          '• 18 active compliance rules + 9 staged drafts awaiting human review.',
          '• Offline UCP 600 L/C checker (10 banking checks for SWIFT MT700).',
          '• Read-only, keyless EU TARIC / UK HMRC 10-digit HS & MFN duty lookup.',
          '• Local UN SC & OFAC sanctions screening (Arabic & English aliases).',
          '• 100% local audit trail for every edit, override, approval & version.',
        ];
    dirText(s, activeItems.join('\n'), {
      x: activeX + 0.24,
      y: 3.82,
      w: cw - 0.48,
      h: 2.7,
      fontSize: 10.9,
      color: C.ink,
      lineSpacingMultiple: 1.44,
    });

    addCard(s, pendingX, 3.16, cw, 3.55, {
      fill: C.white,
      border: C.line,
      borderPt: 1.1,
      accentTopColor: C.navy,
    });
    dirText(
      s,
      t('○  غير متصل بعد + تصحيح صريح لوصف PWA', '○  Not Connected Yet + Honest PWA Correction'),
      {
        x: pendingX + 0.24,
        y: 3.34,
        w: cw - 0.48,
        h: 0.38,
        fontSize: 13.5,
        bold: true,
        color: C.navy,
      }
    );
    const notConnected = isAr
      ? [
          '• بوابات التقديم الحكومية الحية (نافذة / مرسال 2 / فسح) غير متصلة.',
          '• تكاملات أنظمة ERP المؤسسية غير متصلة (مخططة لباقات المخلصين).',
          '• بيانات الشحنات المدمجة: تركيبية 100% للعرض والتحقق فقط.',
          '• لم يتم ربط أي بوابة دفع أو تسعير معتمد داخل هذا الإصدار.',
        ]
      : [
          '• Live government filing portals (NAFEZA / Mirsal 2 / FASAH) are NOT connected.',
          '• Enterprise ERP connectors are NOT connected (planned for Broker Packs).',
          '• Embedded demo shipments: 100% synthetic data for testing only.',
          '• No payment gateway or finalized pricing tier is enabled in this build.',
        ];
    dirText(s, notConnected.join('\n'), {
      x: pendingX + 0.24,
      y: 3.82,
      w: cw - 0.48,
      h: 1.45,
      fontSize: 10.9,
      color: C.muted,
      lineSpacingMultiple: 1.42,
    });

    addCard(s, pendingX + 0.24, 5.26, cw - 0.48, 1.24, {
      fill: C.amberSoft,
      border: C.amberBorder,
      borderPt: 0.9,
      accentSideColor: C.amberBright,
      accentSideW: 0.08,
    });
    const pwaPad = sidePad(pendingX + 0.24, cw - 0.48, 0.2, 0.14);
    dirText(
      s,
      t(
        'حسم تعارض وصف PWA:\nرغم ورود عبارة "PWA" في البند 11 من ملف MD، لا يحتوي المستودع حالياً على manifest.json أو Service Worker. التغليف الكامل كتطبيق PWA (#2) وخزنة AES-256 (#3) مؤجلان صراحةً لما بعد الاختبار.',
        'PWA Status Resolved:\nAlthough Section 11 of SUBMISSION_NOTES.md mentions "PWA", this repository currently has no manifest.json or Service Worker. Installable PWA packaging (#2) and AES-256 vault (#3) are explicitly deferred post-testing.'
      ),
      {
        x: pwaPad.x,
        y: 5.36,
        w: pwaPad.w,
        h: 1.04,
        fontSize: 9.5,
        color: C.amberDark,
        lineSpacingMultiple: 1.32,
      }
    );
  }

  // -------------------------------------------------------------------------
  // SLIDE 03 — CONCEPT CARD (Workshop Framing)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '03',
      t('الورش · تأطير المفهوم', 'Workshop · Concept Framing'),
      t('بطاقة المفهوم (Concept Card)', 'Concept Card — Single-Slide Framing'),
      t(
        'تُجيب هذه البطاقة بوضوح عن أسئلة الورش ولجنة التحكيم: من المستخدم؟ من المستفيد؟ من الدافع (كفرضية)؟ وما الوعد الواقعي والمخاطرة؟',
        'Answers core workshop & judging questions: who uses it, who benefits, who pays (as an untested hypothesis), realistic promise, and key risk.'
      ),
      C.teal
    );

    const cols = 3;
    const gapX = 0.26;
    const gapY = 0.24;
    const cardW = (INNER_W - gapX * (cols - 1)) / cols;
    const cardH = 2.38;
    const stripeColors = [C.emerald, C.teal, C.indigo, C.amberBright, C.navy, C.rose];

    CONCEPT_CARD_FIELDS.forEach((f, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = slotX(col, cardW, gapX);
      const y = 1.66 + row * (cardH + gapY);
      const isHyp = f.num === '04';

      addCard(s, x, y, cardW, cardH, {
        fill: isHyp ? C.amberSoft : C.white,
        border: isHyp ? C.amberBorder : C.lineSoft,
        borderPt: isHyp ? 1.2 : 0.9,
        accentTopColor: stripeColors[idx],
        accentTopH: 0.08,
      });

      const numBadgeX = isAr ? x + cardW - 0.62 : x + 0.2;
      const tagBadgeX = isAr ? x + 0.2 : x + cardW - 1.85;

      s.addShape('roundRect', {
        x: numBadgeX,
        y: y + 0.2,
        w: 0.42,
        h: 0.3,
        rectRadius: 0.05,
        fill: { color: stripeColors[idx] },
        line: { type: 'none' },
      });
      addLtrText(s, f.num, {
        x: numBadgeX,
        y: y + 0.2,
        w: 0.42,
        h: 0.3,
        fontSize: 10.5,
        bold: true,
        color: C.white,
        align: 'center',
      });

      s.addShape('roundRect', {
        x: tagBadgeX,
        y: y + 0.21,
        w: 1.65,
        h: 0.28,
        rectRadius: 0.05,
        fill: { color: isHyp ? 'FEF3C7' : C.slateBg },
        line: { color: isHyp ? C.amberBorder : C.lineSoft, pt: 0.6 },
      });
      dirText(s, (isAr ? f.tagAr : f.tagEn) ?? '', {
        x: tagBadgeX + 0.04,
        y: y + 0.21,
        w: 1.57,
        h: 0.28,
        fontSize: 8.2,
        bold: true,
        color: isHyp ? C.amberDark : C.muted,
        align: 'center',
        valign: 'middle',
      });

      dirText(s, isAr ? f.labelAr : f.labelEn, {
        x: x + 0.22,
        y: y + 0.64,
        w: cardW - 0.44,
        h: 0.38,
        fontSize: 13.0,
        bold: true,
        color: C.navy,
      });

      dirText(s, isAr ? f.valueAr : f.valueEn, {
        x: x + 0.22,
        y: y + 1.06,
        w: cardW - 0.44,
        h: 1.18,
        fontSize: 10.3,
        color: isHyp ? C.amberDark : C.muted,
        lineSpacingMultiple: 1.36,
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 04 — AGENT SHEET (5-Step Journey + Can Do + Never List + Stop Rule)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '04',
      t('الورش · الرحلة والممنوعات', 'Workshop · Boundaries & Safety'),
      t(
        'بطاقة الوكيل: رحلة 5 خطوات، قائمة الممنوعات، وقاعدة التوقف',
        'Agent Sheet: 5-Step Journey, Never List & Stop Rule'
      ),
      t(
        'توضّح بدقة أين يعمل الوكيل ذاتياً، وأين يُحظر عليه التصرف، ومتى يتوقف فوراً لتصعيد الملف إلى إنسان مختص.',
        'Defines clearly where the agent acts autonomously, what is strictly prohibited, and when execution halts for human escalation.'
      ),
      C.navy
    );

    const sg = 0.16;
    const sw = (INNER_W - sg * 4) / 5;
    const stepColors = [C.navy, C.indigo, C.teal, C.emerald, C.amberBright];

    AGENT_JOURNEY_STEPS.forEach((st, i) => {
      const x = slotX(i, sw, sg);
      addCard(s, x, 1.62, sw, 2.02, {
        fill: C.white,
        border: C.lineSoft,
        accentTopColor: stepColors[i],
        accentTopH: 0.08,
      });
      addLtrText(s, st.step, {
        x: isAr ? x + sw - 0.56 : x + 0.16,
        y: 1.78,
        w: 0.4,
        h: 0.28,
        fontSize: 11,
        bold: true,
        color: stepColors[i],
        align: isAr ? 'right' : 'left',
      });
      dirText(s, isAr ? st.titleAr : st.titleEn, {
        x: x + 0.14,
        y: 2.05,
        w: sw - 0.28,
        h: 0.48,
        fontSize: 10.2,
        bold: true,
        color: C.navy,
        lineSpacingMultiple: 1.15,
      });
      dirText(s, isAr ? st.descAr : st.descEn, {
        x: x + 0.14,
        y: 2.55,
        w: sw - 0.28,
        h: 0.62,
        fontSize: 8.6,
        color: C.muted,
        lineSpacingMultiple: 1.24,
      });
      s.addShape('rect', {
        x: x + 0.1,
        y: 3.22,
        w: sw - 0.2,
        h: 0.34,
        fill: { color: C.slateBg },
        line: { type: 'none' },
      });
      dirText(s, isAr ? st.humanAr : st.humanEn, {
        x: x + 0.12,
        y: 3.22,
        w: sw - 0.24,
        h: 0.34,
        fontSize: 7.9,
        bold: true,
        color: C.navy,
        align: 'center',
        valign: 'middle',
      });
    });

    const bw = (INNER_W - 0.3) / 2;
    const canX = slotX(0, bw, 0.3);
    const neverX = slotX(1, bw, 0.3);

    addCard(s, canX, 3.84, bw, 2.06, {
      fill: C.emeraldSoft,
      border: C.emeraldBorder,
      borderPt: 1.1,
      accentSideColor: C.emerald,
      accentSideW: 0.1,
    });
    const canPad = sidePad(canX, bw, 0.26, 0.2);
    dirText(s, t('✓  المسموح للوكيل (Within Scope)', '✓  Allowed Actions (In Scope)'), {
      x: canPad.x,
      y: 3.96,
      w: canPad.w,
      h: 0.32,
      fontSize: 12.2,
      bold: true,
      color: C.emeraldDark,
    });
    dirText(
      s,
      (isAr ? AGENT_BOUNDARIES.canDoAr : AGENT_BOUNDARIES.canDoEn).map((item) => `• ${item}`).join('\n'),
      {
        x: canPad.x,
        y: 4.3,
        w: canPad.w,
        h: 1.5,
        fontSize: 9.2,
        color: C.ink,
        lineSpacingMultiple: 1.3,
      }
    );

    addCard(s, neverX, 3.84, bw, 2.06, {
      fill: C.roseSoft,
      border: C.roseBorder,
      borderPt: 1.1,
      accentSideColor: C.rose,
      accentSideW: 0.1,
    });
    const neverPad = sidePad(neverX, bw, 0.26, 0.2);
    dirText(s, t('×  قائمة الممنوعات الصارمة (Never List)', '×  Strict Never List (Out of Scope)'), {
      x: neverPad.x,
      y: 3.96,
      w: neverPad.w,
      h: 0.32,
      fontSize: 12.2,
      bold: true,
      color: C.rose,
    });
    dirText(
      s,
      (isAr ? AGENT_BOUNDARIES.neverListAr : AGENT_BOUNDARIES.neverListEn).map((item) => `× ${item}`).join('\n'),
      {
        x: neverPad.x,
        y: 4.3,
        w: neverPad.w,
        h: 1.5,
        fontSize: 9.2,
        color: '881337',
        lineSpacingMultiple: 1.3,
      }
    );

    // Dark Stop & Escalate Rule bar
    addCard(s, MARGIN, 6.08, INNER_W, 0.84, {
      fill: C.navy,
      border: C.amberBright,
      borderPt: 1.1,
      accentSideColor: C.amberBright,
      accentSideW: 0.12,
    });
    const stopPad = sidePad(MARGIN, INNER_W, 0.28, 0.24);
    dirText(
      s,
      t(
        `قاعدة التوقف والتصعيد للإنسان (Stop Rule):  ${AGENT_BOUNDARIES.stopRuleAr}`,
        `Stop & Escalate Rule:  ${AGENT_BOUNDARIES.stopRuleEn}`
      ),
      {
        x: stopPad.x,
        y: 6.16,
        w: stopPad.w,
        h: 0.68,
        fontSize: 9.6,
        bold: true,
        color: C.white,
        valign: 'middle',
        lineSpacingMultiple: 1.3,
      }
    );
  }

  // -------------------------------------------------------------------------
  // SLIDE 05 — THREE BEHAVIOR TESTS (Normal / Incomplete / Conflict & Stop)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '05',
      t('الورش · إثبات الانضباط', 'Workshop · Proof of Discipline'),
      t(
        'اختبارات السلوك الثلاثة: سليم / ناقص / تعارض وخارج النطاق',
        'Three Behavior Tests: Normal, Incomplete & Out-of-Scope'
      ),
      t(
        'قابلة للتجربة فوراً بنقرة واحدة من شريط العرض التفاعلي أعلى البرنامج ومسنودة باختبارات آلية موثقة.',
        'Executable 1-click right inside the app’s Judging Demo Bar and backed by automated Vitest checks.'
      ),
      C.emerald
    );

    const tw = (INNER_W - 0.48) / 3;
    const toneStyles = {
      ready: { fill: C.emeraldSoft, border: C.emeraldBorder, badge: C.emeraldDark, accent: C.emerald },
      incomplete: { fill: C.amberSoft, border: C.amberBorder, badge: C.amber, accent: C.amberBright },
      conflict: { fill: C.roseSoft, border: C.roseBorder, badge: C.rose, accent: C.rose },
    };

    BEHAVIOR_TESTS.forEach((tc, i) => {
      const x = slotX(i, tw, 0.24);
      const st = toneStyles[tc.tone];
      addCard(s, x, 1.68, tw, 4.42, {
        fill: st.fill,
        border: st.border,
        borderPt: 1.2,
        accentTopColor: st.accent,
        accentTopH: 0.1,
      });

      s.addShape('roundRect', {
        x: x + 0.2,
        y: 1.92,
        w: tw - 0.4,
        h: 0.42,
        rectRadius: 0.06,
        fill: { color: st.badge },
        line: { type: 'none' },
      });
      dirText(s, isAr ? tc.typeAr : tc.typeEn, {
        x: x + 0.28,
        y: 1.92,
        w: tw - 0.56,
        h: 0.42,
        fontSize: 10.6,
        bold: true,
        color: C.white,
        align: 'center',
        valign: 'middle',
      });

      addLtrText(s, tc.shipmentRef, {
        x: x + 0.22,
        y: 2.44,
        w: tw - 0.44,
        h: 0.28,
        fontSize: 10,
        bold: true,
        color: C.subtle,
        align: 'center',
      });

      dirText(s, t('المدخلات (Input)', 'Input'), {
        x: x + 0.22,
        y: 2.82,
        w: tw - 0.44,
        h: 0.28,
        fontSize: 11,
        bold: true,
        color: C.navy,
      });
      dirText(s, isAr ? tc.inputAr : tc.inputEn, {
        x: x + 0.22,
        y: 3.12,
        w: tw - 0.44,
        h: 1.15,
        fontSize: 9.8,
        color: C.ink,
        lineSpacingMultiple: 1.34,
      });

      s.addShape('line', {
        x: x + 0.22,
        y: 4.3,
        w: tw - 0.44,
        h: 0,
        line: { color: st.border, pt: 0.8 },
      });
      dirText(s, t('سلوك الوكيل (Agent Behavior)', 'Agent Behavior'), {
        x: x + 0.22,
        y: 4.42,
        w: tw - 0.44,
        h: 0.28,
        fontSize: 11,
        bold: true,
        color: C.navy,
      });
      dirText(s, isAr ? tc.behaviorAr : tc.behaviorEn, {
        x: x + 0.22,
        y: 4.72,
        w: tw - 0.44,
        h: 0.88,
        fontSize: 9.8,
        color: C.ink,
        lineSpacingMultiple: 1.34,
      });

      s.addShape('rect', {
        x: x + 0.14,
        y: 5.56,
        w: tw - 0.28,
        h: 0.4,
        fill: { color: C.white },
        line: { color: st.border, pt: 0.7 },
      });
      dirText(s, isAr ? tc.verifiedAr : tc.verifiedEn, {
        x: x + 0.2,
        y: 5.56,
        w: tw - 0.4,
        h: 0.4,
        fontSize: 9.2,
        bold: true,
        color: st.badge,
        align: 'center',
        valign: 'middle',
      });
    });

    addCard(s, MARGIN, 6.26, INNER_W, 0.56, {
      fill: C.slateBg,
      border: C.line,
      borderPt: 0.8,
    });
    dirText(
      s,
      t(
        `تنويه شفاف: جميع الشحنات الثلاث تركيبية بنسبة 100% (${VERIFIED_METRICS.demoRef}) — لا تمثل بيانات عملاء حقيقية ولا إرسالاً حكومياً حياً.`,
        `Honest note: all three scenarios are 100% synthetic (${VERIFIED_METRICS.demoRef}) — zero customer PII and zero live government filing.`
      ),
      {
        x: MARGIN + 0.2,
        y: 6.26,
        w: INNER_W - 0.4,
        h: 0.56,
        fontSize: 10.0,
        color: C.ink,
        valign: 'middle',
      }
    );
  }

  // -------------------------------------------------------------------------
  // SLIDE 06 — PROBLEM (With Editorial Desk Photo)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '06',
      t('الفجوة التشغيلية', 'The Operational Problem'),
      t(
        'لماذا تُحتجز شحنات المنشآت الصغيرة والمتوسطة في الموانئ؟',
        'Why Cross-Border SME Shipments Face Costly Holds'
      ),
      t(
        'أي اختلاف بسيط في الوزن أو القيمة أو شهادة ناقصة أو تحديث قانوني غير مرصود يتحول فوراً إلى غرامات تأخير وأرضيات.',
        'Minor mismatches in weight, value, missing certificates, or overlooked regulatory updates trigger port holds and demurrage.'
      ),
      C.rose
    );

    const imgX = isAr ? MARGIN : W - MARGIN - 5.55;
    const listX = isAr ? 6.42 : MARGIN;

    addCard(s, imgX, 1.72, 5.55, 4.92, {
      fill: C.white,
      border: C.line,
      borderPt: 1,
    });
    addImageSafe(s, deskImgPath, {
      x: imgX + 0.14,
      y: 1.86,
      w: 5.27,
      h: 4.18,
      sizing: { type: 'cover', w: 5.27, h: 4.18 },
    });
    dirText(
      s,
      t(
        'بدلاً من رفع فواتير الموردين وأسعار التكلفة للسحابة، يفحصها البرنامج محلياً على جهازك.',
        'Instead of uploading supplier pricing to public clouds, files are inspected locally on your device.'
      ),
      {
        x: imgX + 0.2,
        y: 6.14,
        w: 5.15,
        h: 0.4,
        fontSize: 9.0,
        color: C.subtle,
        valign: 'middle',
      }
    );

    const problems = [
      {
        num: '01',
        title: t('تعارضات المستندات ونقص الشهادات الإلزامية', 'Document Mismatches & Missing Certificates'),
        body: t(
          'اختلاف الأوزان والعملات والبنود الجمركية وشروط التسليم (Incoterms) بين الفاتورة وقائمة التعبئة والبوليصة، أو نسيان شهادة منشأ أو مطابقة.',
          'Weight, currency, HS code, and Incoterms drift across Commercial Invoice, Packing List, and Bill of Lading, or mandatory origin/conformity certificates go missing.'
        ),
        color: C.rose,
      },
      {
        num: '02',
        title: t('تغيرات القوانين الجمركية المستمرة', 'Changing Regulatory Mandates'),
        body: t(
          'تحديثات مثل ICS2 R3 الأوروبي، والتعريفة الخليجية ١٢ رقماً، ومرسوم الصين 248/249 تُبطل قوائم Excel اليدوية الثابتة وتفاجئ المصدر عند الميناء.',
          'Decrees like EU ICS2 R3, 12-digit GCC tariffs, and China GACC Decrees 248/249 break static Excel checklists and trigger surprise border holds.'
        ),
        color: C.amberBright,
      },
      {
        num: '03',
        title: t('معضلة الخصوصية السحابية مقابل التكلفة', 'Cloud Privacy vs. Cost Dilemma'),
        body: t(
          'روبوتات الذكاء السحابية العامة قد تكشف أسعار الموردين والعملاء وتُهلوس بالأحكام، بينما أنظمة ERP المؤسسية تتجاوز ميزانية المنشآت الصغيرة.',
          'Generic cloud AI chatbots risk leaking supplier pricing and hallucinating rules, while enterprise ERPs are priced far beyond SME trade teams.'
        ),
        color: C.indigo,
      },
    ];

    problems.forEach((p, idx) => {
      const y = 1.72 + idx * 1.68;
      addCard(s, listX, y, 6.36, 1.48, {
        fill: C.white,
        border: C.lineSoft,
        accentSideColor: p.color,
        accentSideW: 0.12,
      });
      const numX = isAr ? listX + 6.36 - 0.78 : listX + 0.22;
      const ttlX = isAr ? listX + 0.22 : listX + 0.8;
      const bdyX = isAr ? listX + 0.22 : listX + 0.28;
      addLtrText(s, p.num, {
        x: numX,
        y: y + 0.18,
        w: 0.5,
        h: 0.34,
        fontSize: 15,
        bold: true,
        color: p.color,
        align: 'center',
      });
      dirText(s, p.title, {
        x: ttlX,
        y: y + 0.18,
        w: 5.28,
        h: 0.36,
        fontSize: 13.0,
        bold: true,
        color: C.navy,
      });
      dirText(s, p.body, {
        x: bdyX,
        y: y + 0.62,
        w: 5.84,
        h: 0.72,
        fontSize: 10.2,
        color: C.muted,
        lineSpacingMultiple: 1.36,
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 07 — SOLUTION ARCHITECTURE (Offline-First 5-Stage Pipeline)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '07',
      t('المعمارية المحلية', 'Offline-First Architecture'),
      t(
        'الحل: وكيل امتثال محلي أولاً بإشراف بشري إلزامي',
        'Solution: Offline-First, Human-in-the-Loop Architecture'
      ),
      t(
        'تعمل كل الفحوصات الحساسة محلياً داخل المتصفح بتكلفة 0.00 دولار لتوكن الذكاء الاصطناعي عبر سلسلة حتمية من 5 مراحل.',
        'Every sensitive check runs locally inside the browser at $0.00 external LLM token cost across a deterministic 5-stage pipeline.'
      ),
      C.emerald
    );

    const stages = [
      {
        n: '01',
        t: t('OCR محلي 6 مراحل', 'Local 6-Stage OCR'),
        d: t(
          'فحص الجودة والتدوير وتنقية الضوضاء وتقسيم المستندات ومنع التكرار.',
          'Quality check, rotation, noise sanitization, multi-doc splitting & deduplication.'
        ),
        c: C.navy,
      },
      {
        n: '02',
        t: t('المطابقة المتقاطعة', 'Reconciliation'),
        d: t(
          'يقارن الأوزان والقيم والعملات وبند HS والموانئ والأطراف بين كل ملف.',
          'Cross-checks weights, values, currencies, HS codes, ports & parties across docs.'
        ),
        c: C.indigo,
      },
      {
        n: '03',
        t: t('قواعد JSON حتمية', 'Deterministic Rules'),
        d: t(
          '18 قاعدة نشطة + 10 فحوصات UCP 600 + فحص عقوبات محلي.',
          '18 active rules + 10 UCP 600 checks + offline UN/OFAC sanctions cache.'
        ),
        c: C.teal,
      },
      {
        n: '04',
        t: t('مقارنة التحديثات', 'Regulatory Diffs'),
        d: t(
          'يفحص 30 بوابة رسمية ويعرض الفروقات كمسودات دون تفعيل تلقائي.',
          'Checks 30 official portals on demand & stages 9 drafts without auto-activation.'
        ),
        c: C.emerald,
      },
      {
        n: '05',
        t: t('اعتماد بشري وتدقيق', 'HITL Gate & Audit'),
        d: t(
          'بوابة موافقة بشرية إلزامية وأسباب التجاوز وتقرير موحد للمخلص.',
          'Mandatory human approval gate, override reasons & unified broker report.'
        ),
        c: C.amberBright,
      },
    ];

    const sg = 0.2;
    const sw = (INNER_W - sg * 4) / 5;
    stages.forEach((st, i) => {
      const x = slotX(i, sw, sg);
      addCard(s, x, 1.9, sw, 2.75, {
        fill: C.white,
        border: C.lineSoft,
      });
      s.addShape('roundRect', {
        x: x + 0.14,
        y: 2.04,
        w: sw - 0.28,
        h: 0.9,
        rectRadius: 0.06,
        fill: { color: st.c },
        line: { type: 'none' },
      });
      addLtrText(s, st.n, {
        x: x + 0.22,
        y: 2.12,
        w: sw - 0.44,
        h: 0.34,
        fontSize: 18,
        bold: true,
        color: C.white,
        align: 'center',
      });
      dirText(s, st.t, {
        x: x + 0.18,
        y: 2.48,
        w: sw - 0.36,
        h: 0.4,
        fontSize: 10.6,
        bold: true,
        color: C.white,
        align: 'center',
        valign: 'middle',
      });
      dirText(s, st.d, {
        x: x + 0.2,
        y: 3.16,
        w: sw - 0.4,
        h: 1.3,
        fontSize: 10.0,
        color: C.muted,
        lineSpacingMultiple: 1.38,
        align: 'center',
      });
    });

    const pillars = [
      { k: 'React / TS / Vite', v: t('تطبيق متصفح (PWA مؤجل لما بعد الاختبار)', 'Browser SPA (PWA deferred post-testing)'), c: C.indigo },
      { k: 'IndexedDB Vault', v: t('تخزين محلي للقوانين والعقوبات والسجل', 'Local rules, sanctions & audit storage'), c: C.teal },
      { k: '$0.00 / Task', v: t('صفر تكلفة توكن خارجية لكل مهمة', 'Zero external LLM token cost / shipment'), c: C.emerald },
      { k: '100% Audited', v: t('تسجيل كامل لكل تعديل وتجاوز وموافقة', 'Every override, edit & version logged'), c: C.navy },
    ];
    const pw = (INNER_W - 0.48) / 4;
    pillars.forEach((p, i) => {
      const x = slotX(i, pw, 0.16);
      addCard(s, x, 5.1, pw, 1.38, {
        fill: C.white,
        border: C.line,
        accentTopColor: p.c,
        accentTopH: 0.08,
      });
      addLtrText(s, p.k, {
        x: x + 0.15,
        y: 5.38,
        w: pw - 0.3,
        h: 0.42,
        fontSize: 15,
        bold: true,
        color: p.c,
        align: 'center',
      });
      dirText(s, p.v, {
        x: x + 0.15,
        y: 5.84,
        w: pw - 0.3,
        h: 0.48,
        fontSize: 9.6,
        color: C.muted,
        align: 'center',
        valign: 'middle',
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 08 — SIX VERIFIED CAPABILITIES
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '08',
      t('الوحدات الموثقة', 'Verified Modules'),
      t(
        'منظومة واحدة تغطي كامل دورة ما قبل التخليص الجمركي',
        'Six Verified Pre-Clearance Capabilities in One Workspace'
      ),
      t(
        'ست قدرات متكاملة ومختبرة آلياً تعمل داخل مساحة عمل واحدة بدون إرسال مستندات العملاء للخارج.',
        'Six integrated, automated-tested capabilities running in a single workspace without sending sensitive client documents to public clouds.'
      ),
      C.teal
    );

    const caps = [
      {
        n: '01',
        t: t('استخراج OCR متعدد الملفات وتنقية الضوضاء', 'Multi-File Local OCR & Sanitizer'),
        d: t(
          'يدعم الصور وPDF وWord وExcel وCSV وJSON أو اللصق المباشر، ويعزل الفحوص التالفة وإيصالات الدفع.',
          'Accepts PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, JSON, or raw paste. Isolates corrupted scans and POS receipts.'
        ),
        c: C.navy,
      },
      {
        n: '02',
        t: t('محرك الامتثال المزدوج وتنبيهات الدول', 'Dual-Country Compliance Engine'),
        d: t(
          'يشغّل 18 قاعدة نشطة (+ 9 مسودة) للتصدير والاستيراد مع تحديد الدولة والجهة المسئولة ومنع تكرار التنبيه.',
          'Runs 18 active export/import rules (+ 9 staged drafts) with explicit country, authority & alert deduplication.'
        ),
        c: C.emerald,
      },
      {
        n: '03',
        t: t('مدقق تعارضات الاعتماد المستندي (UCP 600)', 'L/C UCP 600 Discrepancy Checker'),
        d: t(
          'يحلل رسائل SWIFT MT700 محلياً وينفذ 10 فحوصات بنكية لتفادي غرامات ورفض البنك قبل التقديم.',
          'Offline SWIFT MT700 parser executing 10 banking checks locally before presenting documents to the bank.'
        ),
        c: C.indigo,
      },
      {
        n: '04',
        t: t('باحث رمز HS العشري (8–10 أرقام) والرسوم الحية', 'Live 8–10 Digit HS & MFN Duty Lookup'),
        d: t(
          'اتصال قراءة فقط بدون مفتاح بالتعريفة الأوروبية (EU TARIC/XI) والبريطانية (UK HMRC) لجلب رسم MFN.',
          'Keyless read-only lookup against EU TARIC/XI and UK HMRC APIs showing MFN third-country duty rates.'
        ),
        c: C.teal,
      },
      {
        n: '05',
        t: t('فحص العقوبات الدولية أوفلاين (UN SC / OFAC)', 'Offline UN SC & OFAC Screening'),
        d: t(
          'يفحص أسماء المصدّر والمستورد والباخرة محلياً بالعربية والإنجليزية داخل المتصفح دون تسريب أي اسم.',
          'Screens exporter, importer & vessel names locally against cached Arabic & English aliases inside IndexedDB.'
        ),
        c: C.rose,
      },
      {
        n: '06',
        t: t('حزم القواعد وسجل التدقيق وتقرير المخلص', 'Rule Packs, Audit Trail & Broker Pack'),
        d: t(
          'إصدارات حزم قواعد قابلة للتراجع، وصلاحيات مشغلين، وإخفاء البيانات الشخصية، وتصدير تقرير مخلص موحد.',
          'Versioned JSON Rule Packs with rollback, role-aware HITL gates, PII redaction & DOCX/PDF/JSON broker export.'
        ),
        c: C.amberBright,
      },
    ];

    const cols = 3;
    const gx = 0.28;
    const gy = 0.28;
    const cw = (INNER_W - gx * 2) / 3;
    const ch = 2.34;
    caps.forEach((cap, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = slotX(col, cw, gx);
      const y = 1.7 + row * (ch + gy);
      addCard(s, x, y, cw, ch, {
        fill: C.white,
        border: C.lineSoft,
        accentTopColor: cap.c,
        accentTopH: 0.08,
      });
      addLtrText(s, cap.n, {
        x: isAr ? x + cw - 0.65 : x + 0.22,
        y: y + 0.22,
        w: 0.45,
        h: 0.34,
        fontSize: 16,
        bold: true,
        color: cap.c,
        align: isAr ? 'right' : 'left',
      });
      dirText(s, cap.t, {
        x: x + 0.22,
        y: y + 0.68,
        w: cw - 0.44,
        h: 0.56,
        fontSize: 12.6,
        bold: true,
        color: C.navy,
        lineSpacingMultiple: 1.2,
      });
      dirText(s, cap.d, {
        x: x + 0.22,
        y: y + 1.32,
        w: cw - 0.44,
        h: 0.86,
        fontSize: 10.1,
        color: C.muted,
        lineSpacingMultiple: 1.36,
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 09 — GLOBAL CORRIDORS (Embedded Map + 4 Regions)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '09',
      t('18 قاعدة نشطة + 9 مسودة', '18 Active + 9 Draft Rules'),
      t(
        'الممرات العالمية: 18 قاعدة نشطة + 9 مسودات + 30 بوابة رسمية',
        'Global Corridors: 18 Active Rules + 9 Drafts + 30 Portals'
      ),
      t(
        'أرقام معدودة مباشرة من ملفات الكود المصدرية (demoShipments.ts وdraftRulePackSeed.ts وkeylessAuditCore.ts).',
        'Exact counts verified directly from demoShipments.ts, draftRulePackSeed.ts, and keylessAuditCore.ts.'
      ),
      C.emerald
    );

    const mapCardW = 6.42;
    const mapCardX = isAr ? MARGIN : W - MARGIN - mapCardW;
    const regCardW = 5.56;
    const regCardX = isAr ? 7.22 : MARGIN;

    addCard(s, mapCardX, 1.72, mapCardW, 4.92, {
      fill: C.white,
      border: C.line,
    });
    addImageSafe(s, mapImgPath, {
      x: mapCardX + 0.14,
      y: 1.86,
      w: 6.14,
      h: 3.68,
      sizing: { type: 'cover', w: 6.14, h: 3.68 },
    });

    const mapStats = [
      { v: '18', l: t('قاعدة نشطة', 'Active rules'), c: C.emerald },
      { v: '9', l: t('مسودة قيد المراجعة', 'Staged drafts'), c: C.amberBright },
      { v: '30', l: t('بوابة رسمية', 'Official portals'), c: C.indigo },
    ];
    const msw = 1.9;
    mapStats.forEach((ms, i) => {
      const mx = slotX(i, msw, 0.15, mapCardX + 0.2, mapCardW - 0.4);
      addCard(s, mx, 5.68, msw, 0.82, {
        fill: C.slateBg,
        border: C.lineSoft,
        accentTopColor: ms.c,
        accentTopH: 0.06,
      });
      addLtrText(s, ms.v, {
        x: mx + 0.08,
        y: 5.8,
        w: msw - 0.16,
        h: 0.34,
        fontSize: 16,
        bold: true,
        color: ms.c,
        align: 'center',
      });
      dirText(s, ms.l, {
        x: mx + 0.08,
        y: 6.14,
        w: msw - 0.16,
        h: 0.26,
        fontSize: 8.6,
        color: C.navy,
        align: 'center',
        valign: 'middle',
      });
    });

    const regColors = [C.emerald, C.rose, C.indigo, C.teal];
    CORRIDOR_REGIONS.forEach((r, idx) => {
      const y = 1.72 + idx * 1.24;
      addCard(s, regCardX, y, regCardW, 1.12, {
        fill: C.white,
        border: C.lineSoft,
        accentSideColor: regColors[idx],
        accentSideW: 0.1,
      });
      const rPad = sidePad(regCardX, regCardW, 0.24, 0.2);
      dirText(s, isAr ? r.regionAr : r.regionEn, {
        x: rPad.x,
        y: y + 0.1,
        w: rPad.w,
        h: 0.28,
        fontSize: 11.5,
        bold: true,
        color: C.navy,
      });
      dirText(s, isAr ? r.authoritiesAr : r.authoritiesEn, {
        x: rPad.x,
        y: y + 0.39,
        w: rPad.w,
        h: 0.26,
        fontSize: 8.4,
        bold: true,
        color: regColors[idx],
      });
      dirText(s, isAr ? r.focusAr : r.focusEn, {
        x: rPad.x,
        y: y + 0.67,
        w: rPad.w,
        h: 0.38,
        fontSize: 8.9,
        color: C.muted,
        lineSpacingMultiple: 1.2,
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 10 — COMPETITIVE MATRIX (Editable Native PPTX Table)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '10',
      t('مقارنة البدائل', 'Competitive Landscape'),
      t(
        'المقارنة التنافسية المباشرة مع البدائل الحالية',
        'Competitive Matrix: TradeFlow vs. Existing Alternatives'
      ),
      t(
        'مقارنة موضوعية مع الجداول اليدوية، روبوتات الذكاء السحابية، والمنصات المؤسسية (Descartes وiCustoms) المذكورة في SUBMISSION_NOTES.md.',
        'Objective comparison against manual spreadsheets, cloud chatbots, Descartes, and iCustoms referenced in SUBMISSION_NOTES.md.'
      ),
      C.navy
    );

    const cellMark = (v: 'yes' | 'partial' | 'no', isTf = false): PptxGenJS.TableCell => {
      if (v === 'yes') {
        return {
          text: t('✓ مدعوم', '✓ Yes'),
          options: dirCell({
            color: isTf ? C.emeraldDark : '065F46',
            fill: { color: isTf ? C.emeraldSoft : C.white },
            bold: true,
            align: 'center',
            valign: 'middle',
            fontSize: 9.0,
            fontFace: FONT,
          }),
        };
      }
      if (v === 'partial') {
        return {
          text: t('− جزئي', '− Partial'),
          options: dirCell({
            color: C.amber,
            fill: { color: isTf ? C.emeraldSoft : C.white },
            bold: true,
            align: 'center',
            valign: 'middle',
            fontSize: 9.0,
            fontFace: FONT,
          }),
        };
      }
      return {
        text: t('× لا', '× No'),
        options: dirCell({
          color: '94A3B8',
          fill: { color: isTf ? C.emeraldSoft : C.white },
          align: 'center',
          valign: 'middle',
          fontSize: 9.0,
          fontFace: FONT,
        }),
      };
    };

    const headerCriterion: PptxGenJS.TableCell = {
      text: t('معيار المقارنة والملاحظة', 'Capability / Requirement'),
      options: dirCell({
        fill: { color: C.navy },
        color: C.white,
        bold: true,
        align: isAr ? 'right' : 'left',
        valign: 'middle',
        fontSize: 9.8,
        fontFace: FONT,
      }),
    };
    const headerExcel: PptxGenJS.TableCell = { text: 'Excel', options: { fill: { color: C.navy }, color: C.white, bold: true, align: 'center', valign: 'middle', fontSize: 9.5, fontFace: FONT } };
    const headerChatbots: PptxGenJS.TableCell = { text: t('Chatbots سحابية', 'Cloud Chatbots'), options: dirCell({ fill: { color: C.navy }, color: C.white, bold: true, align: 'center', valign: 'middle', fontSize: 9.0, fontFace: FONT }) };
    const headerDescartes: PptxGenJS.TableCell = { text: 'Descartes', options: { fill: { color: C.navy }, color: C.white, bold: true, align: 'center', valign: 'middle', fontSize: 9.5, fontFace: FONT } };
    const headerIcustoms: PptxGenJS.TableCell = { text: 'iCustoms', options: { fill: { color: C.navy }, color: C.white, bold: true, align: 'center', valign: 'middle', fontSize: 9.5, fontFace: FONT } };
    const headerTf: PptxGenJS.TableCell = { text: 'TradeFlow Agent Pro', options: { fill: { color: C.emeraldDark }, color: C.white, bold: true, align: 'center', valign: 'middle', fontSize: 9.3, fontFace: FONT } };

    const headerRow: PptxGenJS.TableRow = isAr
      ? [headerTf, headerIcustoms, headerDescartes, headerChatbots, headerExcel, headerCriterion]
      : [headerCriterion, headerExcel, headerChatbots, headerDescartes, headerIcustoms, headerTf];

    const dataRows: PptxGenJS.TableRow[] = COMPETITOR_MATRIX.map((r) => {
      const critCell: PptxGenJS.TableCell = {
        text: isAr ? `${r.criterionAr}\n${r.noteAr}` : `${r.criterionEn}\n${r.noteEn}`,
        options: dirCell({
          fill: { color: C.white },
          color: C.ink,
          align: isAr ? 'right' : 'left',
          valign: 'middle',
          fontSize: 8.3,
          fontFace: FONT,
        }),
      };
      return isAr
        ? [cellMark(r.tradeflow, true), cellMark(r.icustoms), cellMark(r.descartes), cellMark(r.chatbots), cellMark(r.excel), critCell]
        : [critCell, cellMark(r.excel), cellMark(r.chatbots), cellMark(r.descartes), cellMark(r.icustoms), cellMark(r.tradeflow, true)];
    });

    const colW = isAr
      ? [1.95, 1.3, 1.3, 1.55, 1.15, 4.983]
      : [4.983, 1.15, 1.55, 1.3, 1.3, 1.95];

    s.addTable([headerRow, ...dataRows], {
      x: MARGIN,
      y: 1.66,
      w: INNER_W,
      colW,
      rowH: [0.44, ...COMPETITOR_MATRIX.map(() => 0.44)],
      border: { type: 'solid', color: C.lineSoft, pt: 0.75 },
      autoPage: false,
    });

    addCard(s, MARGIN, 6.22, INNER_W, 0.58, {
      fill: C.slateBg,
      border: C.line,
      borderPt: 0.8,
      accentSideColor: C.navy,
      accentSideW: 0.1,
    });
    const notePad = sidePad(MARGIN, INNER_W, 0.28, 0.2);
    dirText(
      s,
      t(
        'ملاحظة موضوعية: تتفوق Descartes وiCustoms حالياً في التكامل المباشر مع البوابات الحكومية وERP للمؤسسات الكبرى، بينما يتفوق TradeFlow في طبقة ما قبل التخليص السرية المحلية بتكلفة 0.00 دولار لكل مهمة.',
        'Objective note: Descartes and iCustoms currently lead live government filing & enterprise ERP integration. TradeFlow wins the SME pre-clearance layer with offline privacy and $0.00 per-task cost.'
      ),
      {
        x: notePad.x,
        y: 6.22,
        w: notePad.w,
        h: 0.58,
        fontSize: 9.4,
        color: C.ink,
        valign: 'middle',
      }
    );
  }

  // -------------------------------------------------------------------------
  // SLIDE 11 — UNIQUE MOAT (4 Differentiators)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '11',
      t('التفرد التنافسي', 'Unique Moat'),
      t(
        'ما يقدمه TradeFlow ولا يجتمع في أي برنامج منافس آخر',
        'Four Differentiators No Competing Tool Combines for SMEs'
      ),
      t(
        'أربع ركائز معمارية تمنح المنشآت الصغيرة والمتوسطة حماية سيادية ومصداقية قابلة للتدقيق بتكلفة صفرية للتشغيل.',
        'Four architectural pillars giving SME exporters and brokers sovereign privacy and auditable accuracy at zero external token cost.'
      ),
      C.emerald
    );

    const moats = [
      {
        n: '01',
        t: t('سرية سيادية بدون مفتاح API', 'Sovereign Zero-Key Privacy'),
        b: t(
          'تُفحص فواتير الموردين وهوامش الربح والاعتمادات البنكية محلياً بالكامل داخل المتصفح دون إرسال بايت واحد إلى أي واجهة ذكاء اصطناعي خارجية.',
          'Supplier invoices, margins, and bank L/Cs are inspected completely inside the browser without sending a single byte to external LLM APIs.'
        ),
        p: t('✓  موثّق: تكلفة $0.00 لكل مهمة على الجهاز', '✓  Verified: $0.00 external API token cost / task'),
        c: C.navy,
      },
      {
        n: '02',
        t: t('قرارات حتمية بصفر هلوسة لغوية', 'Deterministic Logic · Zero Hallucination'),
        b: t(
          'تصدر الأحكام وفروقات الأوزان ومطابقة رمز HS عبر قواعد JSON حتمية مختبرة آلياً، لا عبر تخمين نصي احتمالي قد يخترع متطلبات غير موجودة.',
          'Legal verdicts, weight tolerances, and HS prefix checks execute through unit-tested JSON rules rather than probabilistic text generation.'
        ),
        p: t('✓  موثّق: خط أساس 14/14 ← 67/67 اختبار ناجح', '✓  Verified: 14/14 baseline → 67/67 live Vitest pass'),
        c: C.emerald,
      },
      {
        n: '03',
        t: t('مقارنة فروقات القوانين مع اعتماد بشري', 'Side-by-Side Regulatory Diffs + HITL'),
        b: t(
          'تُحفظ التحديثات كمسودات بمقارنة جنباً إلى جنب (جديد / معدّل / مستبدل / مكرر) ولا تُفعّل تلقائياً أبداً قبل موافقة المشغل البشري.',
          'Updates are staged side-by-side (new / modified / superseded / duplicate) and never activate until a human operator approves.'
        ),
        p: t('✓  موثّق: سجل تدقيق محلي 100% لكل إصدار وتجاوز', '✓  Verified: 100% local audit trail of rule versions'),
        c: C.indigo,
      },
      {
        n: '04',
        t: t('التقاء الامتثال الجمركي والبنكي والتعريفي', 'Unified Trade + Bank + Tariff Convergence'),
        b: t(
          'يجمع OCR المحلي (6 مراحل) مع 18 قانوناً نشطاً و10 فحوصات اعتماد مستندي UCP 600 وتعريفة EU/UK الحية وفحص العقوبات في واجهة واحدة.',
          'Combines 6-stage OCR, 18 active laws, 10 UCP 600 banking checks, keyless EU/UK tariffs & offline UN/OFAC screening in one workspace.'
        ),
        p: t('✓  مسنود بـ 30 بوابة رسمية مسجلة', '✓  Backed by 30 mapped official portals'),
        c: C.teal,
      },
    ];

    const mw = (INNER_W - 0.36) / 2;
    const mh = 2.38;
    moats.forEach((m, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = slotX(col, mw, 0.36);
      const y = 1.72 + row * (mh + 0.32);

      addCard(s, x, y, mw, mh, {
        fill: C.white,
        border: C.lineSoft,
        accentTopColor: m.c,
        accentTopH: 0.1,
      });
      addLtrText(s, m.n, {
        x: isAr ? x + mw - 0.72 : x + 0.24,
        y: y + 0.24,
        w: 0.48,
        h: 0.42,
        fontSize: 20,
        bold: true,
        color: m.c,
        align: isAr ? 'right' : 'left',
      });
      dirText(s, m.t, {
        x: isAr ? x + 0.24 : x + 0.82,
        y: y + 0.3,
        w: mw - 1.06,
        h: 0.4,
        fontSize: 14.5,
        bold: true,
        color: C.navy,
      });
      dirText(s, m.b, {
        x: x + 0.24,
        y: y + 0.84,
        w: mw - 0.48,
        h: 0.9,
        fontSize: 10.8,
        color: C.muted,
        lineSpacingMultiple: 1.38,
      });
      s.addShape('rect', {
        x: x + 0.2,
        y: y + mh - 0.56,
        w: mw - 0.4,
        h: 0.38,
        fill: { color: C.emeraldSoft },
        line: { color: C.emeraldBorder, pt: 0.6 },
      });
      dirText(s, m.p, {
        x: x + 0.3,
        y: y + mh - 0.56,
        w: mw - 0.6,
        h: 0.38,
        fontSize: 9.8,
        bold: true,
        color: C.emeraldDark,
        valign: 'middle',
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 12 — MARKET, GTM & COMMERCIAL MODEL (STRICT MD — NO PRICES)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '12',
      t('المصدر المعتمد · بدون أسعار مفترضة', 'Strict MD Source · No Prices'),
      t(
        'الفرصة السوقية وخطة الإطلاق والنموذج التجاري',
        'Market Opportunity, GTM & Commercial Model'
      ),
      t(
        'مطابقة صارمة للبندين 02 و09 و10 من SUBMISSION_NOTES.md بدون إدراج أي أسعار أو توقعات إيرادات غير معتمدة.',
        'Strict alignment with Sections 02, 09 & 10 of SUBMISSION_NOTES.md — zero unapproved prices, MRR, or ARR projections.'
      ),
      C.indigo
    );

    const markets = [
      {
        k: 'TAM',
        t: t('امتثال التجارة للمنشآت الصغيرة عالمياً', 'Global SME Trade Compliance'),
        d: t(
          'جميع المصدرين والمستوردين ومكاتب التخليص الصغيرة والمتوسطة عبر الحدود عالمياً.',
          'Cross-border SME exporters, importers & customs brokerage offices worldwide.'
        ),
        c: C.navy,
      },
      {
        k: 'SAM',
        t: t('مصر والخليج والشرق الأوسط', 'MENA–GCC & Egypt–UAE Corridors'),
        d: t(
          'الشركات التي تدير 15–150 شحنة شهرياً وتحتاج فحصاً استباقياً سرياً دون سحابة عامة.',
          'Teams managing 15–150 monthly shipments privately without public-cloud exposure.'
        ),
        c: C.indigo,
      },
      {
        k: 'SOM',
        t: t('ممر بورسعيد ↔ جبل علي', 'Port Said ↔ Jebel Ali Launch'),
        d: t(
          'نقطة الانطلاق للبضائع العامة والمنسوجات قبل التوسع إلى بقية الممرات الدولية.',
          'Initial general cargo & textile SME pilot wedge before expanding rule packs.'
        ),
        c: C.emerald,
      },
    ];
    const mkW = (INNER_W - 0.48) / 3;
    markets.forEach((m, i) => {
      const x = slotX(i, mkW, 0.24);
      addCard(s, x, 1.72, mkW, 1.88, {
        fill: C.white,
        border: C.lineSoft,
        accentTopColor: m.c,
        accentTopH: 0.1,
      });
      const pillX = isAr ? x + mkW - 0.92 : x + 0.22;
      s.addShape('roundRect', {
        x: pillX,
        y: 1.96,
        w: 0.68,
        h: 0.34,
        rectRadius: 0.05,
        fill: { color: m.c },
        line: { type: 'none' },
      });
      addLtrText(s, m.k, {
        x: pillX,
        y: 1.96,
        w: 0.68,
        h: 0.34,
        fontSize: 11,
        bold: true,
        color: C.white,
        align: 'center',
      });
      dirText(s, m.t, {
        x: x + 0.22,
        y: 2.42,
        w: mkW - 0.44,
        h: 0.44,
        fontSize: 12.6,
        bold: true,
        color: C.navy,
      });
      dirText(s, m.d, {
        x: x + 0.22,
        y: 2.88,
        w: mkW - 0.44,
        h: 0.58,
        fontSize: 10.0,
        color: C.muted,
        lineSpacingMultiple: 1.32,
      });
    });

    const cw = (INNER_W - 0.36) / 2;
    const gtmX = slotX(0, cw, 0.36);
    const bizX = slotX(1, cw, 0.36);

    addCard(s, gtmX, 3.9, cw, 2.75, {
      fill: C.white,
      border: C.lineSoft,
      accentSideColor: C.teal,
      accentSideW: 0.1,
    });
    const gtmPad = sidePad(gtmX, cw, 0.28, 0.24);
    dirText(s, t('خطة الدخول إلى السوق (GTM — 12 شهراً)', 'Go-to-Market Roadmap (12 Months)'), {
      x: gtmPad.x,
      y: 4.08,
      w: gtmPad.w,
      h: 0.36,
      fontSize: 13.0,
      bold: true,
      color: C.navy,
    });
    const gtm = [
      {
        h: t('الأشهر 1–3', 'Months 1–3'),
        b: t(
          'تواصل وتجربة ميدانية مباشرة مع مكاتب التخليص والشركات في بورسعيد ودبي.',
          'Direct pilot outreach with SME exporters & brokers in Port Said and Dubai.'
        ),
      },
      {
        h: t('الأشهر 4–6', 'Months 4–6'),
        b: t(
          'الشراكة مع الغرف التجارية وشبكة غرفة دبي الرقمية (Dubai Chamber Digital).',
          'Partner with trade chambers & the Dubai Chamber Digital network.'
        ),
      },
      {
        h: t('الأشهر 7–12', 'Months 7–12'),
        b: t(
          'تحويل المكاتب التجريبية إلى مساحات عمل جماعية مشتركة (Team Workspaces).',
          'Convert pilot offices into shared Team Workspaces with governance.'
        ),
      },
    ];
    gtm.forEach((g, i) => {
      const gy = 4.58 + i * 0.66;
      const hx = isAr ? gtmX + cw - 1.48 : gtmX + 0.28;
      const bx = isAr ? gtmX + 0.24 : gtmX + 1.56;
      s.addShape('roundRect', {
        x: hx,
        y: gy,
        w: 1.15,
        h: 0.44,
        rectRadius: 0.05,
        fill: { color: C.tealSoft },
        line: { color: C.teal, pt: 0.7 },
      });
      dirText(s, g.h, {
        x: hx,
        y: gy,
        w: 1.15,
        h: 0.44,
        fontSize: 8.8,
        bold: true,
        color: C.teal,
        align: 'center',
        valign: 'middle',
      });
      dirText(s, g.b, {
        x: bx,
        y: gy - 0.02,
        w: cw - 1.85,
        h: 0.52,
        fontSize: 9.8,
        color: C.ink,
        valign: 'middle',
        lineSpacingMultiple: 1.24,
      });
    });

    addCard(s, bizX, 3.9, cw, 2.75, {
      fill: C.white,
      border: C.lineSoft,
      accentSideColor: C.emerald,
      accentSideW: 0.1,
    });
    const bizPad = sidePad(bizX, cw, 0.28, 0.24);
    dirText(
      s,
      t('النموذج التجاري المعتمد (بدون أسعار مفترضة)', 'Commercial Model per MD (No Unapproved Prices)'),
      {
        x: bizPad.x,
        y: 4.08,
        w: bizPad.w,
        h: 0.36,
        fontSize: 12.6,
        bold: true,
        color: C.navy,
      }
    );
    const tiers = [
      {
        h: t('النواة المفتوحة المجانية (الحالية)', 'Free Open-Source Core (Current)'),
        b: t(
          'تشغيل محلي مجاني لجهاز واحد لتسريع التبني وبناء الثقة.',
          'Free single-device local build driving adoption & trust.'
        ),
      },
      {
        h: t('اشتراك الفرق ومساحات العمل', 'Team / Workspace Subscription (Planned)'),
        b: t(
          'تسعير مستقبلي حسب المقاعد والحوكمة المشتركة (يُحدد بعد التجربة الميدانية).',
          'Seat-based pricing for shared governance (price validated post-pilot).'
        ),
      },
      {
        h: t('باقات المخلصين والممرات المخصصة', 'Custom / Broker Packs (Planned)'),
        b: t(
          'حزم قواعد مخصصة وموصلات ERP مستقبلية حسب احتياج المكتب.',
          'Dedicated corridor rule packs & future ERP connectors per office.'
        ),
      },
    ];
    tiers.forEach((tr, i) => {
      const ty = 4.58 + i * 0.66;
      dirText(s, `•  ${tr.h}`, {
        x: bizPad.x,
        y: ty - 0.02,
        w: bizPad.w,
        h: 0.26,
        fontSize: 10.2,
        bold: true,
        color: C.emeraldDark,
      });
      dirText(s, tr.b, {
        x: bizPad.x,
        y: ty + 0.24,
        w: bizPad.w,
        h: 0.32,
        fontSize: 9.4,
        color: C.muted,
      });
    });
  }

  // -------------------------------------------------------------------------
  // SLIDE 13 — EVIDENCE RECONCILIATION (MD vs Live Repo)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '13',
      t('توحيد الأدلة والأرقام', 'Evidence Reconciliation'),
      t(
        'سجل التوحيد والشفافية: مطابقة ملف MD مع الكود الحي',
        'Evidence Reconciliation: SUBMISSION_NOTES.md vs. Live Repo'
      ),
      t(
        'يحسم كل الفروقات بين SUBMISSION_NOTES.md والكود الحي: 14/14 مقابل 67/67، حالة PWA، عدد القواعد، واستبعاد الأسعار غير المعتمدة.',
        'Resolves every cross-document delta: 14/14 baseline vs. 67/67 live tests, PWA status, rule counts, and quarantined pricing.'
      ),
      C.emerald
    );

    const hItem: PptxGenJS.TableCell = { text: t('البند / المؤشر', 'Metric / Item'), options: dirCell({ fill: { color: C.navy }, color: C.white, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 9.4, fontFace: FONT }) };
    const hMd: PptxGenJS.TableCell = { text: t('ملف MD الرسمي', 'SUBMISSION_NOTES.md'), options: dirCell({ fill: { color: C.navy }, color: C.white, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 9.2, fontFace: FONT }) };
    const hRepo: PptxGenJS.TableCell = { text: t('الفحص الحي بالكود', 'Verified Live Repo'), options: dirCell({ fill: { color: C.emeraldDark }, color: C.white, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 9.2, fontFace: FONT }) };
    const hNote: PptxGenJS.TableCell = { text: t('التوضيح / المرجع', 'Audit Note / Source'), options: dirCell({ fill: { color: C.navy }, color: C.white, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 9.2, fontFace: FONT }) };

    const headerRow: PptxGenJS.TableRow = isAr
      ? [hNote, hRepo, hMd, hItem]
      : [hItem, hMd, hRepo, hNote];

    const bodyRows: PptxGenJS.TableRow[] = EVIDENCE_RECONCILIATION_ROWS.map((r) => {
      const cItem: PptxGenJS.TableCell = { text: isAr ? r.itemAr : r.itemEn, options: dirCell({ fill: { color: C.slateBg }, color: C.navy, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 8.6, fontFace: FONT }) };
      const cMd: PptxGenJS.TableCell = { text: isAr ? r.mdValueAr : r.mdValueEn, options: dirCell({ fill: { color: C.white }, color: C.ink, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 8.4, fontFace: FONT }) };
      const cRepo: PptxGenJS.TableCell = { text: isAr ? r.repoValueAr : r.repoValueEn, options: dirCell({ fill: { color: C.emeraldSoft }, color: C.emeraldDark, bold: true, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 8.4, fontFace: FONT }) };
      const cNote: PptxGenJS.TableCell = { text: isAr ? r.noteAr : r.noteEn, options: dirCell({ fill: { color: C.white }, color: C.muted, align: isAr ? 'right' : 'left', valign: 'middle', fontSize: 8.2, fontFace: FONT }) };
      return isAr ? [cNote, cRepo, cMd, cItem] : [cItem, cMd, cRepo, cNote];
    });

    const colW = isAr
      ? [3.95, 3.25, 2.75, 2.283]
      : [2.283, 2.75, 3.25, 3.95];

    s.addTable([headerRow, ...bodyRows], {
      x: MARGIN,
      y: 1.66,
      w: INNER_W,
      colW,
      rowH: [0.42, ...EVIDENCE_RECONCILIATION_ROWS.map(() => 0.52)],
      border: { type: 'solid', color: C.lineSoft, pt: 0.75 },
      autoPage: false,
    });

    addCard(s, MARGIN, 5.92, INNER_W, 0.86, {
      fill: C.amberSoft,
      border: C.amberBorder,
      borderPt: 1.1,
      accentSideColor: C.amberBright,
      accentSideW: 0.12,
    });
    const estPad = sidePad(MARGIN, INNER_W, 0.3, 0.24);
    dirText(
      s,
      t(
        'التقديرات (بانتظار التجربة الميدانية في بورسعيد ودبي):\nلا يدّعي هذا الملف أي نسب توفير زمني أو مالي غير مقاسة. سيتم قياس الوقت الموفّر لكل ملف شحنة، وتقليل إعادة العمل مع المخلص، ومعدل كشف تعارضات UCP 600 ميدانياً خلال التجربة.',
        'Estimates (Pending Port Said & Dubai Pilot):\nNo unmeasured ROI or time-savings percentages are claimed. Time saved per shipment pack, broker rework reduction, and UCP 600 pre-presentation catch rate will be measured live during the pilot.'
      ),
      {
        x: estPad.x,
        y: 6.0,
        w: estPad.w,
        h: 0.7,
        fontSize: 9.6,
        bold: true,
        color: C.amberDark,
        valign: 'middle',
        lineSpacingMultiple: 1.32,
      }
    );
  }

  // -------------------------------------------------------------------------
  // SLIDE 14 — AI AGENT BUSINESS CANVAS (ALL 12 OFFICIAL MD SECTIONS)
  // -------------------------------------------------------------------------
  {
    const s = pres.addSlide();
    applySlideChrome(
      s,
      '14',
      t('12 قسماً رسمياً', '12 Official Sections'),
      t(
        'مخطط أعمال وكيل الذكاء الاصطناعي (12 قسماً رسمياً)',
        'AI Agent Business Canvas — All 12 Official Sections'
      ),
      t(
        'النص الرسمي الموحّد المتوافق مع SUBMISSION_NOTES.md وجاهز للنسخ مباشرة في خانات بوابة التأهل دون أسعار مخترعة.',
        'Official copy aligned with SUBMISSION_NOTES.md, ready to paste directly into the qualification portal with zero invented prices.'
      ),
      C.navy
    );

    const cols = 4;
    const rows = 3;
    const gx = 0.16;
    const gy = 0.16;
    const cw = (INNER_W - gx * (cols - 1)) / cols;
    const ch = (5.2 - gy * (rows - 1)) / rows;
    const colors = [
      C.navy, C.indigo, C.teal, C.emerald,
      C.teal, C.emerald, C.navy, C.indigo,
      C.emerald, C.amberBright, C.indigo, C.navy,
    ];

    BUSINESS_CANVAS_SECTIONS.forEach((sec, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = slotX(col, cw, gx);
      const y = 1.66 + row * (ch + gy);

      addCard(s, x, y, cw, ch, {
        fill: C.white,
        border: C.lineSoft,
        accentTopColor: colors[idx],
        accentTopH: 0.06,
      });

      dirText(s, `${sec.num}  ·  ${isAr ? sec.titleAr : sec.titleEn}`, {
        x: x + 0.13,
        y: y + 0.12,
        w: cw - 0.26,
        h: 0.3,
        fontSize: 9.2,
        bold: true,
        color: colors[idx],
      });

      dirText(s, isAr ? sec.bodyAr : sec.bodyEn, {
        x: x + 0.13,
        y: y + 0.44,
        w: cw - 0.26,
        h: ch - 0.54,
        fontSize: 8.1,
        color: C.muted,
        lineSpacingMultiple: 1.22,
      });
    });
  }

  const outFile = `TradeFlow-Agent-Pro-Qualification-Deck-2026-${lang}.pptx`;
  const outPath = path.join(root, 'public', outFile);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await pres.writeFile({ fileName: outPath });
  const stat = fs.statSync(outPath);
  console.log(`Generated PPTX (${lang.toUpperCase()}):`, outPath, 'bytes:', stat.size);
  return outPath;
}

async function main() {
  const arPath = await buildPptx('ar');
  await buildPptx('en');
  // Keep default filename pointing to Arabic copy for backward compatibility
  const defaultPath = path.join(root, 'public', 'TradeFlow-Agent-Pro-Qualification-Deck-2026.pptx');
  fs.copyFileSync(arPath, defaultPath);
  console.log('Copied default PPTX:', defaultPath, 'bytes:', fs.statSync(defaultPath).size);
}

main().catch((err) => {
  console.error('PPTX build failed:', err);
  process.exit(1);
});
