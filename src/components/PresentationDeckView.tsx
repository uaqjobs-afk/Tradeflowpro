import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Minus,
  Printer,
  Rows3,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import portCoverImg from '../assets/images/deck_port_cover_1798217255153.jpg';
import deskEditorialImg from '../assets/images/deck_corridor_editorial_1798217254100.jpg';
import globalTradeMapImg from '../assets/images/deck_global_trade_map_1798217255154.jpg';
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
} from '../data/presentationDeck';
import { Language } from '../types/tradeflow';

interface PresentationDeckViewProps {
  lang: Language;
}

function SlideImage({
  src,
  alt,
  caption,
  aspectClass = 'aspect-[16/9]',
  gradientFallback,
}: {
  src: string;
  alt: string;
  caption?: string;
  aspectClass?: string;
  gradientFallback?: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="w-full">
      <div
        className={`relative w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${aspectClass}`}
      >
        {!failed ? (
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            className={`flex h-full w-full items-center justify-center p-6 text-center text-sm font-medium text-slate-600 ${
              gradientFallback || 'bg-slate-100'
            }`}
          >
            {alt}
          </div>
        )}
      </div>
      {caption && <figcaption className="mt-2 text-xs text-slate-500">{caption}</figcaption>}
    </figure>
  );
}

function CellMark({
  state,
  isAr,
  highlight = false,
}: {
  state: 'yes' | 'partial' | 'no';
  isAr: boolean;
  highlight?: boolean;
}) {
  if (state === 'yes') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold ${
          highlight ? 'text-emerald-800' : 'text-slate-800'
        }`}
      >
        <Check
          className={`h-3.5 w-3.5 shrink-0 ${highlight ? 'text-emerald-700' : 'text-slate-700'}`}
          aria-hidden="true"
        />
        <span>{isAr ? 'مدعوم' : 'Yes'}</span>
      </span>
    );
  }
  if (state === 'partial') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
        <Minus className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
        <span>{isAr ? 'جزئي' : 'Partial'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-slate-400">
      <X className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
      <span>{isAr ? 'غير متوفر' : 'No'}</span>
    </span>
  );
}

export function PresentationDeckView({ lang }: PresentationDeckViewProps) {
  const isAr = lang === 'ar';
  const [includeAppendix, setIncludeAppendix] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'single' | 'all'>('single');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [downloadState, setDownloadState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [pptxDownloadState, setPptxDownloadState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const containerRef = useRef<HTMLDivElement>(null);

  const visibleSlides = useMemo(
    () => (includeAppendix ? DECK_SLIDES : DECK_SLIDES.filter((s) => !s.isAppendix)),
    [includeAppendix]
  );

  const totalSlides = visibleSlides.length;

  useEffect(() => {
    if (activeIndex >= totalSlides) {
      setActiveIndex(totalSlides - 1);
    }
  }, [activeIndex, totalSlides]);

  const handleDownloadHtml = async () => {
    setDownloadState('loading');
    const langTag = isAr ? 'ar' : 'en';
    const staticFilename = `TradeFlow-Agent-Pro-Presentation-2026-${langTag}.html`;
    const downloadName = `TradeFlow-Agent-Pro-Presentation-2026-${langTag.toUpperCase()}.html`;
    const urls = [`/api/presentation/download?lang=${langTag}`, `/${staticFilename}`];
    try {
      let blob: Blob | null = null;
      for (const url of urls) {
        try {
          const resp = await fetch(url, { cache: 'no-store' });
          if (resp.ok) {
            const text = await resp.text();
            if (text.includes('<!doctype html') || text.includes('<!DOCTYPE html')) {
              blob = new Blob([text], { type: 'text/html;charset=utf-8' });
              break;
            }
          }
        } catch {
          // try next fallback URL
        }
      }
      if (!blob) {
        throw new Error('Unable to fetch standalone HTML deck.');
      }
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setDownloadState('done');
      setTimeout(() => setDownloadState('idle'), 3500);
    } catch {
      setDownloadState('error');
    }
  };

  const handleDownloadPptx = async () => {
    setPptxDownloadState('loading');
    const langTag = isAr ? 'ar' : 'en';
    const staticFilename = `TradeFlow-Agent-Pro-Qualification-Deck-2026-${langTag}.pptx`;
    const downloadName = `TradeFlow-Agent-Pro-Qualification-Deck-2026-${langTag.toUpperCase()}.pptx`;
    const urls = [`/api/presentation/download-pptx?lang=${langTag}`, `/${staticFilename}`];
    try {
      let blob: Blob | null = null;
      for (const url of urls) {
        try {
          const resp = await fetch(url, { cache: 'no-store' });
          if (resp.ok) {
            const buf = await resp.arrayBuffer();
            const bytes = new Uint8Array(buf);
            // Verify ZIP magic bytes (PK\x03\x04) so we never download an SPA HTML fallback
            if (bytes.length > 1000 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
              blob = new Blob([buf], {
                type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              });
              break;
            }
          }
        } catch {
          // try next fallback URL
        }
      }
      if (!blob) {
        throw new Error('Unable to fetch PPTX deck.');
      }
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setPptxDownloadState('done');
      setTimeout(() => setPptxDownloadState('idle'), 3500);
    } catch {
      setPptxDownloadState('error');
    }
  };

  const goTo = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(totalSlides - 1, index));
      setActiveIndex(clamped);
    },
    [totalSlides]
  );

  const goNext = useCallback(() => goTo(activeIndex + 1), [activeIndex, goTo]);
  const goPrev = useCallback(() => goTo(activeIndex - 1), [activeIndex, goTo]);

  useEffect(() => {
    if (viewMode !== 'single') return;
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        if (isAr) goPrev();
        else goNext();
      } else if (e.key === 'ArrowLeft') {
        if (isAr) goNext();
        else goPrev();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goNext, goPrev, isAr, viewMode]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement && containerRef.current?.requestFullscreen) {
        void containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen restrictions inside embedded iframes
    }
  };

  const safeIndex = Math.min(activeIndex, totalSlides - 1);
  const progressPct = ((safeIndex + 1) / totalSlides) * 100;

  const renderSlide = (slideIdx: number) => {
    const meta = visibleSlides[slideIdx];
    const headerRow = (
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
          <span className="font-mono-tabular font-semibold text-slate-900">{meta.number}</span>
          <span aria-hidden="true">·</span>
          <span>{isAr ? meta.chapterAr : meta.chapterEn}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>
            {meta.isAppendix
              ? isAr
                ? 'ملحق غير رسمي · خارج بوابة التأهل'
                : 'Optional Appendix · Excluded from Portal'
              : 'SUBMISSION_NOTES.md + Repo Audit'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">2026</span>
        </div>
      </div>
    );

    switch (meta.id) {
      case 'cover':
        return (
          <div className="flex min-h-[560px] flex-col justify-between gap-8">
            <div className="grid items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-between gap-6 lg:col-span-5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>
                    {isAr ? 'ملف التأهل الرسمي الموحد 2026' : 'Unified Qualification Deck 2026'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{isAr ? 'بورسعيد ↔ جبل علي' : 'Port Said ↔ Jebel Ali'}</span>
                </div>

                <div>
                  <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight text-slate-900 sm:text-4xl lg:text-[2.45rem]">
                    {isAr
                      ? 'TradeFlow Agent Pro — وكيل الامتثال الجمركي المحلي بدون مفاتيح API'
                      : 'TradeFlow Agent Pro — Offline-First Customs Compliance Agent'}
                  </h1>
                  <p className="mt-4 max-w-prose text-sm leading-relaxed text-slate-600 sm:text-base">
                    {isAr
                      ? 'نسخة موحدة ومطابقة بالكامل لوثيقة SUBMISSION_NOTES.md ونتائج الكود الفعلي وإطار سلامة الوكيل (الحدود، التوقف البشري، والاختبارات الثلاثة) بدون أي أرقام مفترضة.'
                      : 'Unified deck reconciled strictly with SUBMISSION_NOTES.md, live repository verification, and agent safety guardrails (boundaries, HITL stop rule & 3 behavior tests) — zero invented figures.'}
                  </p>
                </div>

                <div className="border-t border-slate-200 pt-4 text-xs text-slate-600">
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <div>
                      <div dir="ltr" className="font-mono-tabular text-lg font-bold text-slate-900">
                        {VERIFIED_METRICS.tokenCost}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {isAr ? 'تكلفة التوكن' : 'API token cost'}
                      </div>
                    </div>
                    <div>
                      <div dir="ltr" className="font-mono-tabular text-lg font-bold text-slate-900">
                        14→{VERIFIED_METRICS.liveTotalTests}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {isAr ? 'اختبار ناجح موثق' : 'Baseline → live tests'}
                      </div>
                    </div>
                    <div>
                      <div dir="ltr" className="font-mono-tabular text-lg font-bold text-slate-900">
                        {VERIFIED_METRICS.activeCustomsLaws}+{VERIFIED_METRICS.stagedDraftRules}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {isAr ? 'نشطة + مسودة' : 'Active + draft rules'}
                      </div>
                    </div>
                    <div>
                      <div dir="ltr" className="font-mono-tabular text-lg font-bold text-slate-900">
                        {VERIFIED_METRICS.officialPortals}
                      </div>
                      <div className="mt-0.5 text-slate-500">
                        {isAr ? 'بوابة رسمية' : 'Official portals'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-center lg:col-span-7">
                <SlideImage
                  src={portCoverImg}
                  alt={
                    isAr
                      ? 'ميناء حاويات حديث يربط البحر المتوسط بالخليج عند الفجر'
                      : 'Modern container port connecting the Mediterranean and Gulf at dawn'
                  }
                  caption={
                    isAr
                      ? 'ممر الانطلاق المستهدف: بورسعيد ↔ جبل علي مع توسع عبر حزم القواعد نحو أوروبا وشرق آسيا وأوراسيا.'
                      : 'Initial pilot corridor: Port Said ↔ Jebel Ali, scaling via pluggable rule packs.'
                  }
                  aspectClass="aspect-[16/10] lg:h-full"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-500">
              <span>
                {isAr ? (
                  <>
                    بيانات تركيبية (<span dir="ltr">{VERIFIED_METRICS.demoRef}</span>) · خط الأساس{' '}
                    <span dir="ltr">14/14</span> ← الفحص الحي <span dir="ltr">{VERIFIED_METRICS.liveTotalTests}/{VERIFIED_METRICS.liveTotalTests}</span> · بدون أسعار غير معتمدة
                  </>
                ) : (
                  `Synthetic data (${VERIFIED_METRICS.demoRef}) · MD baseline 14/14 → live ${VERIFIED_METRICS.liveTotalTests}/${VERIFIED_METRICS.liveTotalTests} · No unapproved prices`
                )}
              </span>
              <span dir="ltr" className="font-mono-tabular">
                01 / {String(totalSlides).padStart(2, '0')}
              </span>
            </div>
          </div>
        );

      case 'disclosure':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'الإفصاح الرسمي ونطاق النسخة وحسم حالة PWA'
                : 'Disclosure Notice, Honest Scope & PWA Clarification'}
            </h2>

            <div
              role="note"
              className="rounded-xl border border-amber-300 bg-amber-50/75 p-4 text-sm leading-relaxed text-amber-950"
            >
              <div className="text-xs font-semibold text-amber-900">
                {isAr ? 'النص الرسمي المعتمد داخل التطبيق (SUBMISSION_NOTES.md)' : 'Exact App UI Disclosure Banner (SUBMISSION_NOTES.md)'}
              </div>
              <p className="mt-1.5 font-medium">
                {isAr ? (
                  <>
                    إشعار تجريبي: يستخدم هذا الإصدار بيانات شحنات تركيبية بنسبة 100% (
                    <span className="font-mono-tabular font-semibold" dir="ltr">
                      {VERIFIED_METRICS.demoRef}
                    </span>
                    ). بوابات التقديم الجمركي الحكومية الحية وتكاملات ERP غير متصلة في هذه النسخة. تعمل جميع الفحوصات واستخراج النصوص (OCR) وسجلات التدقيق محلياً بنسبة 100% على جهازك بدون أي مفاتيح API خارجية.
                  </>
                ) : (
                  <>
                    Demo Notice: This build uses 100% synthetic shipment data (
                    <span className="font-mono-tabular font-semibold">{VERIFIED_METRICS.demoRef}</span>
                    ). Live government customs portal and ERP integrations are not connected in this version. All checks, OCR, and Audit Logs run 100% locally on your device with zero external API keys.
                  </>
                )}
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-semibold text-emerald-900">
                  {isAr ? 'ما يعمل فعلياً في الكود اليوم' : 'Verified Active in Repository Today'}
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  <li>
                    {isAr
                      ? '• تطبيق متصفح React / TypeScript / Vite مع تخزين IndexedDB محلي.'
                      : '• React / TypeScript / Vite browser app with IndexedDB local persistence.'}
                  </li>
                  <li>
                    {isAr
                      ? '• استخراج OCR من 6 مراحل وتنظيف الضوضاء وتصنيف المستندات محلياً.'
                      : '• 6-stage local browser OCR, noise sanitization & multi-doc classification.'}
                  </li>
                  <li>
                    {isAr
                      ? `• ${VERIFIED_METRICS.activeCustomsLaws} قاعدة امتثال نشطة + ${VERIFIED_METRICS.stagedDraftRules} مسودات بانتظار المراجعة البشرية.`
                      : `• ${VERIFIED_METRICS.activeCustomsLaws} active baseline rules + ${VERIFIED_METRICS.stagedDraftRules} staged draft rules pending human review.`}
                  </li>
                  <li>
                    {isAr
                      ? `• مدقق UCP 600 أوفلاين (${VERIFIED_METRICS.lcChecks} فحوصات بنكية) + بحث قراءة فقط EU TARIC / UK HMRC + عقوبات محلية.`
                      : `• Offline UCP 600 L/C (${VERIFIED_METRICS.lcChecks} checks) + read-only EU TARIC/UK HMRC + local UN/OFAC cache.`}
                  </li>
                  <li>
                    {isAr
                      ? '• سجل تدقيق محلي 100% لكل تعديل وتجاوز وموافقة وإصدار.'
                      : '• 100% local audit trail for edits, overrides, approvals & rule versions.'}
                  </li>
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                <h3 className="text-base font-semibold text-slate-900">
                  {isAr ? 'غير متصل بعد + تصحيح صريح لوصف PWA' : 'Not Connected Yet + Honest PWA Correction'}
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  <li>
                    {isAr
                      ? '• بوابات التقديم الحكومية الحية (نافذة / مرسال 2 / فسح) غير متصلة.'
                      : '• Live government filing portals (NAFEZA, Mirsal 2, FASAH) are NOT connected.'}
                  </li>
                  <li>
                    {isAr
                      ? '• تكاملات أنظمة ERP المؤسسية غير متصلة في هذا الإصدار.'
                      : '• Enterprise ERP connectors are NOT connected in this build.'}
                  </li>
                  <li>
                    {isAr
                      ? '• بيانات الشحنات المدمجة: تركيبية 100% للعرض والتحقق فقط.'
                      : '• Embedded demo shipments: 100% synthetic data for testing only.'}
                  </li>
                  <li className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs leading-relaxed text-amber-950">
                    <strong>{isAr ? 'حسم تعارض PWA: ' : 'PWA Status Resolved: '}</strong>
                    {isAr
                      ? 'رغم ورود كلمة PWA في بند 11 بملف MD، لا يحتوي المستودع حالياً على manifest.json أو Service Worker. التغليف الكامل كتطبيق PWA (#2) وخزنة AES-256 (#3) مؤجلان لما بعد الاختبار.'
                      : 'Although MD #11 says "PWA", this repository currently has no manifest.json or Service Worker. Installable PWA packaging (#2) and AES-256 vault (#3) are explicitly deferred post-testing.'}
                  </li>
                </ul>
              </div>
            </div>
          </div>
        );

      case 'concept-card':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                {isAr ? 'بطاقة المفهوم (Concept Card)' : 'Concept Card — Single-Slide Framing'}
              </h2>
              <span className="text-xs font-semibold text-emerald-800">
                {isAr ? 'مُستخرجة من SUBMISSION_NOTES.md بدون إضافات' : 'Grounded in SUBMISSION_NOTES.md'}
              </span>
            </div>
            <p className="max-w-3xl text-sm text-slate-600">
              {isAr
                ? 'تُجيب هذه البطاقة بوضوح عن أسئلة الورش: من المستخدم؟ من المستفيد؟ من الدافع (كفرضية قيد الاختبار)؟ وما الوعد الواقعي والمخاطرة؟'
                : 'Directly answers workshop framing questions: who uses it, who benefits, who pays (as an untested hypothesis), realistic promise, and key risk.'}
            </p>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {CONCEPT_CARD_FIELDS.map((field) => (
                <article
                  key={field.num}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono-tabular font-bold text-emerald-800">{field.num}</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                          field.num === '04'
                            ? 'bg-amber-50 text-amber-900'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isAr ? field.tagAr : field.tagEn}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-sm font-bold text-slate-900">
                      {isAr ? field.labelAr : field.labelEn}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {isAr ? field.valueAr : field.valueEn}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        );

      case 'agent-sheet':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'بطاقة الوكيل: رحلة ٥ خطوات، قائمة الممنوعات وقاعدة التوقف'
                : 'Agent Sheet: 5-Step Journey, Never List & Stop Rule'}
            </h2>

            {/* 5-Step Journey */}
            <div className="grid gap-3 md:grid-cols-5">
              {AGENT_JOURNEY_STEPS.map((st) => (
                <div
                  key={st.step}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5"
                >
                  <div>
                    <div className="font-mono-tabular text-xs font-bold text-emerald-800">
                      {st.step}
                    </div>
                    <h3 className="mt-1.5 text-xs font-bold text-slate-900">
                      {isAr ? st.titleAr : st.titleEn}
                    </h3>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                      {isAr ? st.descAr : st.descEn}
                    </p>
                  </div>
                  <div className="mt-3 border-t border-slate-100 pt-2 text-[10px] font-semibold text-slate-700">
                    {isAr ? st.humanAr : st.humanEn}
                  </div>
                </div>
              ))}
            </div>

            {/* Can Do vs Never List */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <span>{isAr ? 'المسموح للوكيل (Within Scope)' : 'Allowed Actions (In Scope)'}</span>
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-800">
                  {(isAr ? AGENT_BOUNDARIES.canDoAr : AGENT_BOUNDARIES.canDoEn).map((x, i) => (
                    <li key={i}>• {x}</li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-950">
                  <ShieldAlert className="h-4 w-4 text-rose-700" aria-hidden="true" />
                  <span>{isAr ? 'قائمة الممنوعات الصارمة (Never List)' : 'Strict Never List (Out of Scope)'}</span>
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-rose-950/90">
                  {(isAr ? AGENT_BOUNDARIES.neverListAr : AGENT_BOUNDARIES.neverListEn).map((x, i) => (
                    <li key={i}>× {x}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Stop & Escalate Rule */}
            <div
              role="note"
              className="rounded-xl border border-slate-900 bg-slate-900 p-4 text-xs leading-relaxed text-slate-100"
            >
              <strong className="text-amber-300">
                {isAr ? 'قاعدة التوقف والتصعيد للإنسان (Stop Rule): ' : 'Stop & Escalate Rule: '}
              </strong>
              {isAr ? AGENT_BOUNDARIES.stopRuleAr : AGENT_BOUNDARIES.stopRuleEn}
            </div>
          </div>
        );

      case 'behavior-tests':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <div>
              <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                {isAr
                  ? 'اختبارات السلوك الثلاثة: سليم / ناقص / تعارض وخارج النطاق'
                  : 'Three Behavior Tests: Normal, Incomplete & Out-of-Scope'}
              </h2>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                {isAr
                  ? 'قابلة للتجربة فوراً بنقرة واحدة من شريط العرض التفاعلي أعلى البرنامج، ومسنودة باختبارات آلية.'
                  : 'Executable 1-click right inside the app’s Judging Demo Bar and backed by automated Vitest checks.'}
              </p>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {BEHAVIOR_TESTS.map((t) => {
                const borderClass =
                  t.tone === 'ready'
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : t.tone === 'incomplete'
                    ? 'border-amber-300 bg-amber-50/40'
                    : 'border-rose-200 bg-rose-50/35';
                const badgeClass =
                  t.tone === 'ready'
                    ? 'bg-emerald-800 text-white'
                    : t.tone === 'incomplete'
                    ? 'bg-amber-700 text-white'
                    : 'bg-rose-800 text-white';

                return (
                  <article
                    key={t.id}
                    className={`flex flex-col justify-between rounded-xl border p-5 ${borderClass}`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                          {isAr ? t.typeAr : t.typeEn}
                        </span>
                        <span dir="ltr" className="font-mono-tabular text-[11px] font-semibold text-slate-600">
                          {t.shipmentRef}
                        </span>
                      </div>

                      <div className="mt-4 space-y-3 text-xs leading-relaxed">
                        <div>
                          <div className="font-bold text-slate-900">
                            {isAr ? 'المدخلات (Input)' : 'Input'}
                          </div>
                          <p className="mt-0.5 text-slate-700">{isAr ? t.inputAr : t.inputEn}</p>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">
                            {isAr ? 'سلوك الوكيل (Behavior)' : 'Agent Behavior'}
                          </div>
                          <p className="mt-0.5 text-slate-700">{isAr ? t.behaviorAr : t.behaviorEn}</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-slate-200/80 pt-3 text-xs font-bold text-slate-900">
                      {isAr ? t.verifiedAr : t.verifiedEn}
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
              {isAr
                ? 'تنويه شفاف: جميع الشحنات الثلاث تركيبية بنسبة 100% (TRF-2026-DEMO-101) — لا تمثل بيانات عملاء حقيقية ولا إرسالاً حكومياً.'
                : 'Honest note: all three scenarios are 100% synthetic (TRF-2026-DEMO-101) — zero customer PII and zero live government filing.'}
            </div>
          </div>
        );

      case 'problem':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <div className="grid items-stretch gap-8 lg:grid-cols-12">
              <div className="flex flex-col justify-between gap-6 lg:col-span-6">
                <div>
                  <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                    {isAr
                      ? 'لماذا تُحتجز شحنات المنشآت الصغيرة والمتوسطة في الموانئ؟'
                      : 'Why Cross-Border SME Shipments Face Costly Holds'}
                  </h2>
                  <p className="mt-3 max-w-prose text-sm leading-relaxed text-slate-600 sm:text-base">
                    {isAr
                      ? 'ترسل الشركات الصغيرة والمتوسطة حزم مستندات متفرقة إلى المخلصين الجمركيين؛ أي اختلاف بسيط في الوزن أو القيمة أو شهادة ناقصة أو تحديث قانوني غير مرصود يتحول فوراً إلى غرامات تأخير وأرضيات.'
                      : 'SME exporters send fragmented invoice, packing list, and certificate files to customs brokers. Minor mismatches, missing certificates, or overlooked regulatory updates trigger port holds and demurrage.'}
                  </p>
                </div>

                <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                  {[
                    {
                      n: '01',
                      tEn: 'Document Mismatches & Missing Certificates',
                      tAr: 'تعارضات المستندات ونقص الشهادات الإلزامية',
                      dEn: 'Weight, currency, HS code, and Incoterms drift across Invoice, Packing List, and Bill of Lading.',
                      dAr: 'اختلاف الأوزان والعملات والبنود الجمركية وشروط التسليم بين الفاتورة وقائمة التعبئة والبوليصة.',
                    },
                    {
                      n: '02',
                      tEn: 'Changing Regulatory Mandates',
                      tAr: 'تغيرات القوانين الجمركية المستمرة',
                      dEn: 'Decrees like ICS2 R3, 12-digit GCC tariffs, or China CIFER/GACC updates break outdated checklists.',
                      dAr: 'تحديثات مثل ICS2 R3 والتعريفة الخليجية ١٢ رقماً ومرسوم الصين 248/249 تُبطل قوائم المراجعة القديمة.',
                    },
                    {
                      n: '03',
                      tEn: 'Cloud Privacy vs. Cost Dilemma',
                      tAr: 'معضلة الخصوصية السحابية مقابل التكلفة',
                      dEn: 'Generic AI chatbots leak supplier pricing to external clouds, while enterprise ERPs price out SMEs.',
                      dAr: 'روبوتات الذكاء السحابية تكشف أسعار الموردين والعملاء، بينما أنظمة ERP المؤسسية خارج ميزانية الشركات الصغيرة.',
                    },
                  ].map((item) => (
                    <div key={item.n} className="grid grid-cols-12 gap-3 py-4">
                      <span className="font-mono-tabular col-span-2 text-xs font-semibold text-slate-400 sm:col-span-1">
                        {item.n}
                      </span>
                      <div className="col-span-10 sm:col-span-11">
                        <h3 className="text-sm font-semibold text-slate-900">
                          {isAr ? item.tAr : item.tEn}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm">
                          {isAr ? item.dAr : item.dEn}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-center lg:col-span-6">
                <SlideImage
                  src={deskEditorialImg}
                  alt={
                    isAr
                      ? 'مكتب امتثال تجاري هادئ يعكس دقة وسرية مراجعة ملفات الشحن'
                      : 'Minimalist trade compliance desk reflecting calm accuracy and confidentiality'
                  }
                  caption={
                    isAr
                      ? 'بدلاً من إرسال فواتيرك وأسعار مورديك للسحابة، يفحصها البرنامج محلياً على جهازك.'
                      : 'Instead of uploading supplier pricing to public clouds, files are inspected locally.'
                  }
                  aspectClass="aspect-[16/10] lg:h-full"
                />
              </div>
            </div>
          </div>
        );

      case 'solution':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'الحل: وكيل امتثال محلي أولاً بإشراف بشري إلزامي'
                : 'Solution: Offline-First, Human-in-the-Loop Architecture'}
            </h2>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-600 sm:text-base">
              {isAr
                ? 'تعمل كل الفحوصات الحساسة محلياً داخل المتصفح بتكلفة $0.00 لتوكن الذكاء الاصطناعي، عبر سلسلة حتمية من ٥ مراحل:'
                : 'Every sensitive check runs locally inside the browser with $0.00 external LLM token cost across a deterministic 5-stage pipeline:'}
            </p>

            <div className="grid gap-4 md:grid-cols-5">
              {[
                {
                  step: '01',
                  titleEn: 'Local 6-Stage OCR',
                  titleAr: 'OCR محلي ٦ مراحل',
                  descEn: 'Quality check, rotation, noise sanitization, multi-doc splitting & deduplication.',
                  descAr: 'فحص جودة الصورة والتدوير وتنقية الضوضاء وتقسيم المستندات ومنع التكرار.',
                },
                {
                  step: '02',
                  titleEn: 'Reconciliation',
                  titleAr: 'المطابقة المتقاطعة',
                  descEn: 'Cross-checks weights, values, currencies, HS codes, ports & parties.',
                  descAr: 'يقارن الأوزان والقيم والعملات وبند HS والموانئ والأطراف بين كل ملف.',
                },
                {
                  step: '03',
                  titleEn: 'Deterministic Rules',
                  titleAr: 'قواعد JSON حتمية',
                  descEn: `${VERIFIED_METRICS.activeCustomsLaws} active rules + ${VERIFIED_METRICS.lcChecks} UCP 600 checks + offline UN/OFAC cache.`,
                  descAr: `${VERIFIED_METRICS.activeCustomsLaws} قاعدة نشطة + ${VERIFIED_METRICS.lcChecks} فحوصات UCP 600 + عقوبات محلية.`,
                },
                {
                  step: '04',
                  titleEn: 'Regulatory Diffs',
                  titleAr: 'مقارنة التحديثات',
                  descEn: `Checks ${VERIFIED_METRICS.officialPortals} official portals on demand & stages ${VERIFIED_METRICS.stagedDraftRules} drafts without auto-activation.`,
                  descAr: `يفحص ${VERIFIED_METRICS.officialPortals} بوابة رسمية ويعرض الفروقات دون تفعيل تلقائي.`,
                },
                {
                  step: '05',
                  titleEn: 'HITL Gate & Audit',
                  titleAr: 'اعتماد بشري وتدقيق',
                  descEn: 'Mandatory human approval gate, override reasons & unified broker report.',
                  descAr: 'بوابة موافقة بشرية إلزامية وأسباب التجاوز وتقرير موحد للمخلص.',
                },
              ].map((stage) => (
                <div
                  key={stage.step}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <div className="font-mono-tabular text-xs font-semibold text-emerald-800">
                      {stage.step}
                    </div>
                    <h3 className="mt-2 text-sm font-bold text-slate-900">
                      {isAr ? stage.titleAr : stage.titleEn}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600">
                      {isAr ? stage.descAr : stage.descEn}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 border-t border-slate-200 pt-5 sm:grid-cols-4">
              {[
                { k: 'React / TS / Vite', vEn: 'Browser SPA (PWA deferred)', vAr: 'تطبيق متصفح (PWA مؤجل)' },
                { k: 'IndexedDB Vault', vEn: 'Local rules & sanctions cache', vAr: 'تخزين محلي للقوانين والعقوبات' },
                { k: '$0.00 / Task', vEn: 'Zero external LLM tokens', vAr: 'صفر تكلفة توكن خارجي' },
                { k: '100% Audited', vEn: 'Every override & version logged', vAr: 'تسجيل كامل لكل تعديل وموافقة' },
              ].map((fact) => (
                <div key={fact.k}>
                  <div dir="ltr" className="font-mono-tabular text-sm font-bold text-slate-900">
                    {fact.k}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">{isAr ? fact.vAr : fact.vEn}</div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'capabilities':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'منظومة واحدة تغطي كامل دورة ما قبل التخليص الجمركي'
                : 'Six Verified Pre-Clearance Capabilities in One Workspace'}
            </h2>

            <div className="grid gap-x-8 gap-y-6 border-t border-slate-200 pt-6 md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  n: '01',
                  tEn: 'Multi-File Local OCR & Sanitizer',
                  tAr: 'استخراج OCR متعدد الملفات وتنقية الضوضاء',
                  dEn: 'Accepts PNG, JPG, WEBP, PDF, DOCX, XLSX, CSV, JSON, or raw paste. Isolates corrupted scans and POS receipts.',
                  dAr: 'يدعم الصور وPDF وWord وExcel وCSV وJSON أو اللصق المباشر، ويعزل الفحوص التالفة وإيصالات الدفع.',
                },
                {
                  n: '02',
                  tEn: 'Dual-Country Compliance Engine',
                  tAr: 'محرك الامتثال المزدوج وتنبيهات الدول',
                  dEn: `Runs ${VERIFIED_METRICS.activeCustomsLaws} active export/import rules (+ ${VERIFIED_METRICS.stagedDraftRules} drafts) with explicit country, authority & alert deduplication.`,
                  dAr: `يشغّل ${VERIFIED_METRICS.activeCustomsLaws} قاعدة نشطة (+ ${VERIFIED_METRICS.stagedDraftRules} مسودة) مع تحديد الدولة والجهة المسئولة ومنع التكرار.`,
                },
                {
                  n: '03',
                  tEn: 'L/C UCP 600 Discrepancy Checker',
                  tAr: 'مدقق تعارضات الاعتماد المستندي (UCP 600)',
                  dEn: `Offline SWIFT MT700 parser executing ${VERIFIED_METRICS.lcChecks} banking checks locally before presenting docs.`,
                  dAr: `يحلل رسائل SWIFT MT700 محلياً وينفذ ${VERIFIED_METRICS.lcChecks} فحوصات بنكية قبل تقديم المستندات.`,
                },
                {
                  n: '04',
                  tEn: 'Live 8–10 Digit HS & MFN Duty Lookup',
                  tAr: 'باحث رمز HS العشري (8–10 أرقام) والرسوم الحية',
                  dEn: 'Keyless read-only lookup against EU TARIC/XI and UK HMRC APIs showing MFN third-country duty rates.',
                  dAr: 'اتصال قراءة فقط بدون مفتاح بالتعريفة الأوروبية والبريطانية لجلب الرمز العشري ورسم MFN.',
                },
                {
                  n: '05',
                  tEn: 'Offline UN SC & OFAC Screening',
                  tAr: 'فحص العقوبات الدولية أوفلاين (UN SC / OFAC)',
                  dEn: 'Screens exporter, importer & vessel names locally against cached Arabic & English aliases inside IndexedDB.',
                  dAr: 'يفحص أسماء المصدّر والمستورد والباخرة محلياً بالعربية والإنجليزية داخل IndexedDB.',
                },
                {
                  n: '06',
                  tEn: 'Rule Packs, Audit Trail & Broker Pack',
                  tAr: 'حزم القواعد وسجل التدقيق وتقرير المخلص',
                  dEn: 'Versioned JSON Rule Packs with rollback, role-aware HITL gates, PII redaction & DOCX/PDF/JSON export.',
                  dAr: 'إصدارات حزم قواعد قابلة للتراجع، وصلاحيات مشغلين، وإخفاء البيانات الشخصية، وتصدير تقرير مخلص موحد.',
                },
              ].map((cap) => (
                <div key={cap.n} className="border-b border-slate-200 pb-5">
                  <div className="font-mono-tabular text-xs font-semibold text-slate-400">{cap.n}</div>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">
                    {isAr ? cap.tAr : cap.tEn}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {isAr ? cap.dAr : cap.dEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        );

      case 'corridors':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <div className="flex flex-col gap-2">
              <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                {isAr
                  ? `تغطية الممرات العالمية: ${VERIFIED_METRICS.activeCustomsLaws} قاعدة نشطة + ${VERIFIED_METRICS.stagedDraftRules} مسودات + ${VERIFIED_METRICS.officialPortals} بوابة رسمية`
                  : `Global Corridors: ${VERIFIED_METRICS.activeCustomsLaws} Active Rules + ${VERIFIED_METRICS.stagedDraftRules} Drafts + ${VERIFIED_METRICS.officialPortals} Portals`}
              </h2>
              <p className="max-w-3xl text-sm text-slate-600">
                {isAr
                  ? 'الأرقام معدودة مباشرة من ملفات الكود المصدرية (demoShipments.ts وdraftRulePackSeed.ts وkeylessAuditCore.ts).'
                  : 'Exact counts verified directly from demoShipments.ts, draftRulePackSeed.ts, and keylessAuditCore.ts.'}
              </p>
            </div>

            <div className="grid items-stretch gap-6 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-7">
                <SlideImage
                  src={globalTradeMapImg}
                  alt={
                    isAr
                      ? 'خريطة المسارات البحرية العالمية بين مصر والخليج وأوروبا والهند والصين وكوريا وروسيا'
                      : 'Global maritime trade arcs connecting Egypt, Gulf, Europe, India, China, South Korea, and Russia'
                  }
                  caption={
                    isAr
                      ? 'حزم قواعد قابلة للتوصيل (Pluggable Rule Packs) حسب الممر والسلعة والجهة المسئولة.'
                      : 'Pluggable corridor and commodity Rule Packs mapped to named national authorities.'
                  }
                  aspectClass="aspect-[16/9]"
                />
              </div>

              <div className="divide-y divide-slate-200 border-t border-b border-slate-200 lg:col-span-5">
                {CORRIDOR_REGIONS.map((c) => (
                  <div key={c.regionEn} className="py-3.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      {isAr ? c.regionAr : c.regionEn}
                    </h3>
                    <div className="mt-1 text-xs font-medium text-emerald-800">
                      {isAr ? c.authoritiesAr : c.authoritiesEn}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">
                      {isAr ? c.focusAr : c.focusEn}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );

      case 'competitors':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <div>
              <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                {isAr
                  ? 'المقارنة التنافسية المباشرة مع البدائل الحالية'
                  : 'Competitive Matrix: TradeFlow vs. Existing Alternatives'}
              </h2>
              <p className="mt-2 max-w-3xl text-sm text-slate-600">
                {isAr
                  ? 'مقارنة موضوعية مع الجداول اليدوية، روبوتات الذكاء السحابية، والمنصات المؤسسية (Descartes وiCustoms) المذكورة في SUBMISSION_NOTES.md.'
                  : 'Objective comparison against manual spreadsheets, cloud chatbots, Descartes, and iCustoms referenced in SUBMISSION_NOTES.md.'}
              </p>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[780px] border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                    <th className="px-4 py-3 text-start font-semibold">
                      {isAr ? 'معيار المقارنة' : 'Capability / Requirement'}
                    </th>
                    <th className="px-3 py-3 text-start font-semibold">{isAr ? 'Excel' : 'Excel'}</th>
                    <th className="px-3 py-3 text-start font-semibold">
                      {isAr ? 'Chatbots سحابية' : 'Cloud Chatbots'}
                    </th>
                    <th className="px-3 py-3 text-start font-semibold">Descartes</th>
                    <th className="px-3 py-3 text-start font-semibold">iCustoms</th>
                    <th className="bg-emerald-50/70 px-3 py-3 text-start font-bold text-emerald-950">
                      TradeFlow Agent Pro
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {COMPETITOR_MATRIX.map((row) => (
                    <tr key={row.criterionEn} className="align-top">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {isAr ? row.criterionAr : row.criterionEn}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {isAr ? row.noteAr : row.noteEn}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <CellMark state={row.excel} isAr={isAr} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <CellMark state={row.chatbots} isAr={isAr} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <CellMark state={row.descartes} isAr={isAr} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <CellMark state={row.icustoms} isAr={isAr} />
                      </td>
                      <td className="bg-emerald-50/40 px-3 py-2.5 whitespace-nowrap">
                        <CellMark state={row.tradeflow} isAr={isAr} highlight />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-slate-500">
              {isAr
                ? 'ملاحظة موضوعية: تتفوق Descartes وiCustoms حالياً في التكامل المباشر مع البوابات الحكومية وERP للمؤسسات الكبرى، بينما يركز TradeFlow على طبقة ما قبل التخليص السرية المحلية بتكلفة $0.00 لكل مهمة.'
                : 'Honest note: Enterprise platforms lead live government filing & ERP integration. TradeFlow wins the SME pre-clearance layer with offline privacy and $0.00 per-task cost.'}
            </p>
          </div>
        );

      case 'moat':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'ما يقدمه TradeFlow ولا يجتمع في أي برنامج منافس آخر'
                : 'Four Differentiators No Competing Tool Combines for SMEs'}
            </h2>

            <div className="grid gap-6 md:grid-cols-2">
              {[
                {
                  num: '01',
                  titleEn: 'Sovereign Zero-Key Privacy',
                  titleAr: 'سرية سيادية بدون مفتاح API',
                  bodyEn:
                    'Supplier invoices, margins, and bank L/Cs are checked completely locally without sending bytes to external LLM APIs.',
                  bodyAr:
                    'تُفحص فواتير الموردين وهوامش الربح والاعتمادات محلياً بالكامل دون تسريب حرف واحد لأي API خارجي.',
                  proofEn: 'Verified: $0.00 external API token cost / task',
                  proofAr: 'موثّق: تكلفة $0.00 لكل مهمة على الجهاز',
                },
                {
                  num: '02',
                  titleEn: 'Deterministic Logic + Zero Hallucination',
                  titleAr: 'قرارات حتمية بصفر هلوسة لغوية',
                  bodyEn:
                    'Legal verdicts, weight tolerances, and HS prefix matches run through unit-tested JSON rules rather than probabilistic text generation.',
                  bodyAr:
                    'تصدر الأحكام وفروقات الأوزان ومطابقة HS عبر قواعد JSON حتمية مختبرة آلياً لا عبر تخمين لغوي.',
                  proofEn: `Verified: 14/14 baseline → ${VERIFIED_METRICS.liveTotalTests}/${VERIFIED_METRICS.liveTotalTests} live Vitest pass`,
                  proofAr: `موثّق: خط أساس 14/14 ← ${VERIFIED_METRICS.liveTotalTests}/${VERIFIED_METRICS.liveTotalTests} ناجح اليوم`,
                },
                {
                  num: '03',
                  titleEn: 'Side-by-Side Regulatory Diffs + HITL',
                  titleAr: 'مقارنة فروقات القوانين مع اعتماد بشري',
                  bodyEn:
                    'Updates are staged side-by-side (new / modified / superseded / duplicate) and never activate until a human approves.',
                  bodyAr:
                    'تُعرض التحديثات جنباً إلى جنب (جديد/تعديل/استبدال/مكرر) ولا تُفعّل أبداً قبل اعتماد المشغل البشري.',
                  proofEn: 'Verified: 100% local audit trail of rule versions',
                  proofAr: 'موثّق: سجل تدقيق محلي 100% لكل إصدار وتجاوز',
                },
                {
                  num: '04',
                  titleEn: 'Unified Trade + Bank + Tariff Convergence',
                  titleAr: 'التقاء الامتثال الجمركي والبنكي والتعريفي',
                  bodyEn:
                    `Combines ${VERIFIED_METRICS.ocrStages}-stage OCR, ${VERIFIED_METRICS.activeCustomsLaws} active laws, ${VERIFIED_METRICS.lcChecks} UCP 600 checks, keyless EU/UK tariffs & offline UN/OFAC screening.`,
                  bodyAr:
                    `يجمع OCR المحلي (${VERIFIED_METRICS.ocrStages} مراحل) مع ${VERIFIED_METRICS.activeCustomsLaws} قانوناً نشطاً و${VERIFIED_METRICS.lcChecks} فحوصات UCP 600 والتعريفة الحية وفحص العقوبات.`,
                  proofEn: `Backed by ${VERIFIED_METRICS.officialPortals} mapped official portals`,
                  proofAr: `مسنود بـ ${VERIFIED_METRICS.officialPortals} بوابة رسمية مسجلة`,
                },
              ].map((item) => (
                <div
                  key={item.num}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6"
                >
                  <div>
                    <div className="font-mono-tabular text-xs font-semibold text-emerald-800">
                      {item.num}
                    </div>
                    <h3 className="mt-2 text-lg font-bold text-slate-900">
                      {isAr ? item.titleAr : item.titleEn}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                      {isAr ? item.bodyAr : item.bodyEn}
                    </p>
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs font-semibold text-emerald-800">
                    {isAr ? item.proofAr : item.proofEn}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

      case 'market-gtm':
        return (
          <div className="flex flex-col gap-6">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'الفرصة السوقية وخطة الإطلاق والنموذج التجاري (طبقاً لملف MD)'
                : 'Market Opportunity, GTM & Commercial Model (Strict MD Source)'}
            </h2>

            <div className="grid gap-4 md:grid-cols-3">
              {[
                {
                  tier: 'TAM',
                  titleEn: 'Global SME Trade Compliance',
                  titleAr: 'امتثال التجارة للمنشآت الصغيرة عالمياً',
                  descEn: 'Cross-border SME exporters, importers & brokerage offices worldwide.',
                  descAr: 'جميع المصدرين والمستوردين ومكاتب التخليص المتوسطة والصغيرة عالمياً.',
                },
                {
                  tier: 'SAM',
                  titleEn: 'MENA–GCC & Egypt–UAE Corridors',
                  titleAr: 'مصر والخليج والشرق الأوسط',
                  descEn: 'Exporters & brokers managing 15–150 monthly shipments privately.',
                  descAr: 'المصدرون والمخلصون الذين يديرون 15–150 شحنة شهرياً دون كشف بيانات الموردين.',
                },
                {
                  tier: 'SOM',
                  titleEn: 'Port Said ↔ Jebel Ali Launch',
                  titleAr: 'ممر بورسعيد ↔ جبل علي',
                  descEn: 'General cargo & textile SMEs pilot wedge before expanding corridors.',
                  descAr: 'انطلاقة مركزة للبضائع العامة والمنسوجات قبل التوسع لبقية الممرات.',
                },
              ].map((m) => (
                <div key={m.tier} className="rounded-xl border border-slate-200 bg-white p-5">
                  <div className="font-mono-tabular text-xs font-bold text-emerald-800">{m.tier}</div>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">
                    {isAr ? m.titleAr : m.titleEn}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    {isAr ? m.descAr : m.descEn}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid gap-6 border-t border-slate-200 pt-5 lg:grid-cols-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isAr ? 'خطة الدخول إلى السوق (GTM)' : 'Go-to-Market Roadmap'}
                </h3>
                <ol className="mt-3 divide-y divide-slate-200 text-sm">
                  <li className="flex gap-4 py-2.5">
                    <span className="font-mono-tabular w-20 shrink-0 text-xs font-semibold text-slate-500">
                      {isAr ? 'شهر 1–3' : 'Months 1–3'}
                    </span>
                    <span className="text-slate-700">
                      {isAr
                        ? 'تواصل وتجربة ميدانية مباشرة مع مكاتب التخليص والشركات في بورسعيد ودبي.'
                        : 'Direct pilot outreach with SME exporters & brokers in Port Said and Dubai.'}
                    </span>
                  </li>
                  <li className="flex gap-4 py-2.5">
                    <span className="font-mono-tabular w-20 shrink-0 text-xs font-semibold text-slate-500">
                      {isAr ? 'شهر 4–6' : 'Months 4–6'}
                    </span>
                    <span className="text-slate-700">
                      {isAr
                        ? 'الغرف التجارية وشبكة غرفة دبي الرقمية (Dubai Chamber Digital).'
                        : 'Trade chambers & Dubai Chamber Digital network.'}
                    </span>
                  </li>
                  <li className="flex gap-4 py-2.5">
                    <span className="font-mono-tabular w-20 shrink-0 text-xs font-semibold text-slate-500">
                      {isAr ? 'شهر 7–12' : 'Months 7–12'}
                    </span>
                    <span className="text-slate-700">
                      {isAr
                        ? 'تحويل المكاتب التجريبية إلى مساحات عمل جماعية مشتركة (Team Workspaces).'
                        : 'Convert pilot offices to shared Team Workspaces.'}
                    </span>
                  </li>
                </ol>
              </div>

              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isAr
                    ? 'النموذج التجاري المعتمد في MD (بدون أسعار مفترضة)'
                    : 'Commercial Model per MD (No Unapproved Prices)'}
                </h3>
                <div className="mt-3 divide-y divide-slate-200 text-sm">
                  <div className="py-2.5">
                    <span className="font-semibold text-slate-900">
                      {isAr ? 'النواة المفتوحة المجانية (الحالية): ' : 'Free Open-Source Core (Current): '}
                    </span>
                    <span className="text-slate-600">
                      {isAr ? 'تشغيل محلي مجاني لجهاز واحد.' : 'Current free single-device build.'}
                    </span>
                  </div>
                  <div className="py-2.5">
                    <span className="font-semibold text-slate-900">
                      {isAr ? 'اشتراك الفرق ومساحات العمل: ' : 'Team / Workspace Subscription (Planned): '}
                    </span>
                    <span className="text-slate-600">
                      {isAr
                        ? 'تسعير حسب المقاعد والحوكمة المشتركة (يُحدد السعر بعد التجربة الميدانية).'
                        : 'Priced by seats & shared governance (price to be validated post-pilot).'}
                    </span>
                  </div>
                  <div className="py-2.5">
                    <span className="font-semibold text-slate-900">
                      {isAr ? 'باقات المخلصين والممرات المخصصة: ' : 'Custom / Broker Packs (Planned): '}
                    </span>
                    <span className="text-slate-600">
                      {isAr
                        ? 'حزم قواعد مخصصة وموصلات ربط مستقبلية.'
                        : 'Dedicated rule packs & future connectors.'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );

      case 'evidence':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr
                ? 'سجل التوحيد والشفافية: مطابقة ملف MD مع الكود الحي'
                : 'Evidence Reconciliation: SUBMISSION_NOTES.md vs. Live Repository'}
            </h2>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-600 sm:text-sm">
              {isAr
                ? 'تم القضاء على أي تضارب بين الأرقام: يوضح الجدول التالي خط الأساس الرسمي (14/14)، الفحص الآلي الحي اليوم (67/67)، حسم حالة PWA، واستبعاد الأسعار غير المعتمدة من النسخة الرسمية.'
                : 'Eliminates every cross-document discrepancy: explains the 14/14 MD baseline vs. today’s live 67/67 Vitest run, resolves PWA status, and quarantines unapproved prices.'}
            </p>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[700px] border-collapse text-start text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                    <th className="px-3.5 py-2.5 text-start font-semibold">{isAr ? 'البند' : 'Metric / Item'}</th>
                    <th className="px-3.5 py-2.5 text-start font-semibold">{isAr ? 'ملف MD الرسمي' : 'SUBMISSION_NOTES.md'}</th>
                    <th className="px-3.5 py-2.5 text-start font-semibold">{isAr ? 'الفحص الحي بالكود' : 'Verified Live Repo'}</th>
                    <th className="px-3.5 py-2.5 text-start font-semibold">{isAr ? 'التوضيح / المرجع' : 'Audit Note / Source'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {EVIDENCE_RECONCILIATION_ROWS.map((r) => (
                    <tr key={r.itemEn} className="align-top">
                      <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                        {isAr ? r.itemAr : r.itemEn}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">{isAr ? r.mdValueAr : r.mdValueEn}</td>
                      <td className="px-3.5 py-2.5 font-semibold text-emerald-900">
                        {isAr ? r.repoValueAr : r.repoValueEn}
                      </td>
                      <td className="px-3.5 py-2.5 text-[11px] text-slate-600">
                        {isAr ? r.noteAr : r.noteEn}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-amber-300/80 bg-amber-50/60 px-4 py-3 text-xs leading-relaxed text-amber-950">
              <strong>{isAr ? 'التقديرات (بانتظار تجربة بورسعيد ودبي): ' : 'Estimates (Pending Live Pilot): '}</strong>
              {isAr
                ? 'لا يدّعي هذا الملف أي نسب توفير زمني أو مالي غير مقاسة. سيتم قياس الوقت الموفّر لكل شحنة، وتقليل إعادة العمل مع المخلص، ومعدل كشف تعارضات UCP 600 ميدانياً خلال التجربة.'
                : 'No unmeasured ROI or time savings are claimed. Time saved per shipment pack, broker rework reduction, and UCP 600 pre-presentation catch rate will be measured in the Port Said & Dubai pilot.'}
            </div>
          </div>
        );

      case 'canvas':
        return (
          <div className="flex flex-col gap-5">
            {headerRow}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-balance text-2xl font-bold text-slate-900 sm:text-3xl">
                {isAr
                  ? 'مخطط أعمال وكيل الذكاء الاصطناعي (١٢ قسماً رسمياً)'
                  : 'AI Agent Business Canvas — All 12 Official Sections'}
              </h2>
              <span className="text-xs text-slate-500">
                {isAr ? 'متوافق مع SUBMISSION_NOTES.md بدون أسعار مخترعة' : 'Aligned with SUBMISSION_NOTES.md · Zero invented prices'}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {BUSINESS_CANVAS_SECTIONS.map((sec) => (
                <article
                  key={sec.num}
                  className="flex flex-col rounded-lg border border-slate-200 bg-white p-3.5"
                >
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
                    <span className="font-mono-tabular text-emerald-800">{sec.num}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-900">{isAr ? sec.titleAr : sec.titleEn}</span>
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-slate-600">
                    {isAr ? sec.bodyAr : sec.bodyEn}
                  </p>
                </article>
              ))}
            </div>
          </div>
        );

      case 'appendix-pricing': {
        const maxArr = Math.max(...REVENUE_SCENARIOS.map((s) => s.arrUsd));
        return (
          <div className="flex flex-col gap-5">
            {headerRow}

            <div
              role="note"
              className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs leading-relaxed text-rose-950"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
              <div>
                <strong>
                  {isAr
                    ? 'ملحق توضيحي منفصل (غير مدرج في ملف SUBMISSION_NOTES.md الرسمي): '
                    : 'Quarantined Appendix (NOT in SUBMISSION_NOTES.md): '}
                </strong>
                {isAr
                  ? 'الأرقام أدناه ($65 / $250 وتوقعات MRR/ARR والهامش) هي فرضية تخطيطية غير معتمدة وليست إيرادات محققة. لا تُنسخ إلى بوابة التأهل الرسمية إلا بعد اعتمادك لها والتحقق منها ميدانياً في بورسعيد ودبي.'
                  : 'The hypothetical prices ($65 / $250), MRR/ARR figures, and margins below are unapproved illustrative planning scenarios — NOT realized revenue and NOT sourced from SUBMISSION_NOTES.md. Do not paste into the qualification portal until approved and validated in pilot.'}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {PRICING_TIERS.map((tier) => (
                <div
                  key={tier.id}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    tier.id === 'team'
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-900'
                  }`}
                >
                  <div>
                    <div
                      className={`text-xs font-semibold ${
                        tier.id === 'team' ? 'text-emerald-300' : 'text-emerald-800'
                      }`}
                    >
                      {isAr ? tier.nameAr : tier.nameEn}
                    </div>
                    <div className="mt-2 flex items-baseline gap-2">
                      <span dir="ltr" className="font-mono-tabular text-2xl font-bold">
                        {isAr ? tier.priceAr : tier.priceEn}
                      </span>
                      <span
                        className={`text-[11px] ${
                          tier.id === 'team' ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {isAr ? tier.unitAr : tier.unitEn}
                      </span>
                    </div>
                    <p
                      className={`mt-1.5 text-xs ${
                        tier.id === 'team' ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {isAr ? tier.roleAr : tier.roleEn}
                    </p>
                    <ul
                      className={`mt-3 space-y-1.5 text-[11px] ${
                        tier.id === 'team' ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      {(isAr ? tier.featuresAr : tier.featuresEn).map((f, i) => (
                        <li key={i}>• {f}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white lg:col-span-8">
                <table className="w-full min-w-[540px] border-collapse text-start text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                      <th className="px-3 py-2 text-start font-semibold">{isAr ? 'السيناريو' : 'Scenario'}</th>
                      <th className="px-3 py-2 text-start font-semibold">{isAr ? 'الفرق ($65)' : 'Team ($65)'}</th>
                      <th className="px-3 py-2 text-start font-semibold">{isAr ? 'المخلصون ($250)' : 'Broker ($250)'}</th>
                      <th className="px-3 py-2 text-start font-semibold">MRR</th>
                      <th className="px-3 py-2 text-start font-semibold">ARR</th>
                      <th className="px-3 py-2 text-start font-semibold">{isAr ? 'الهامش التقديري' : 'Est. Margin'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {REVENUE_SCENARIOS.map((s) => (
                      <tr key={s.id}>
                        <td className="px-3 py-2">
                          <div className="font-semibold text-slate-900">{isAr ? s.labelAr : s.labelEn}</div>
                          <div className="text-[11px] text-slate-500">{isAr ? s.horizonAr : s.horizonEn}</div>
                        </td>
                        <td className="font-mono-tabular px-3 py-2 text-slate-700">{s.teamWorkspaces}</td>
                        <td className="font-mono-tabular px-3 py-2 text-slate-700">{s.brokerPacks}</td>
                        <td dir="ltr" className="font-mono-tabular px-3 py-2 font-semibold text-slate-900">
                          ${s.mrrUsd.toLocaleString('en-US')}
                        </td>
                        <td dir="ltr" className="font-mono-tabular px-3 py-2 font-bold text-emerald-800">
                          ${s.arrUsd.toLocaleString('en-US')}
                        </td>
                        <td className="font-mono-tabular px-3 py-2 text-slate-700">
                          <span dir="ltr">{s.estGrossMarginPct}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 lg:col-span-4">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {isAr ? 'مقارنة ARR التوضيحية' : 'Illustrative ARR'}
                  </div>
                  <div className="mt-3 space-y-2.5">
                    {REVENUE_SCENARIOS.map((s) => (
                      <div key={s.id}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-medium text-slate-700">{isAr ? s.labelAr : s.labelEn}</span>
                          <span dir="ltr" className="font-mono-tabular font-bold text-slate-900">
                            ${s.arrUsd.toLocaleString('en-US')}
                          </span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-700"
                            style={{ width: `${Math.round((s.arrUsd / maxArr) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <p className="mt-3 text-[11px] leading-relaxed text-slate-600">
                  {isAr ? (
                    <>
                      أساس افتراض الهامش (<span dir="ltr">85%–92%</span>): تكلفة توكن AI محلية{' '}
                      <span dir="ltr">$0.00</span> لكل مهمة.
                    </>
                  ) : (
                    'Margin rationale (85%–92% est.): $0.00 local AI token cost per shipment.'
                  )}
                </p>
              </div>
            </div>
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="presentation-deck"
      className={`flex flex-col gap-4 ${
        isFullscreen ? 'min-h-screen overflow-y-auto bg-slate-100 p-4 sm:p-6' : ''
      }`}
    >
      {/* Deck Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="text-sm font-bold text-slate-900 whitespace-nowrap shrink-0">
            {isAr ? 'العرض التقديمي الموحد للتأهل' : 'Unified Qualification Deck'}
          </div>
          <span aria-hidden="true" className="hidden text-slate-300 sm:inline">
            ·
          </span>
          <span dir="ltr" className="font-mono-tabular text-xs text-slate-500 whitespace-nowrap shrink-0">
            {viewMode === 'single'
              ? `${String(safeIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`
              : `${totalSlides} slides`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Official 14 vs + Appendix 15 Scope Toggle */}
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setIncludeAppendix(false)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                !includeAppendix
                  ? 'bg-emerald-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isAr ? 'نسخة التأهل الرسمية (14)' : 'Official Deck (14)'}
            </button>
            <button
              type="button"
              onClick={() => setIncludeAppendix(true)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                includeAppendix
                  ? 'bg-rose-800 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isAr ? 'مع ملحق التسعير (15)' : '+ Appendix (15)'}
            </button>
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('single')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'single'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'عرض شريحة' : 'Slide View'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'عرض الكل' : 'All Slides'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleDownloadPptx()}
            disabled={pptxDownloadState === 'loading'}
            title={
              isAr
                ? 'تنزيل النسخة العربية (RTL) بصيغة PowerPoint المطابقة للغة الشاشة'
                : 'Download English (LTR) PowerPoint deck matching current screen language'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {pptxDownloadState === 'loading'
                ? isAr
                  ? 'جاري التجهيز...'
                  : 'Preparing...'
                : pptxDownloadState === 'done'
                ? isAr
                  ? 'تم تنزيل PPTX (AR) ✓'
                  : 'PPTX Saved (EN) ✓'
                : isAr
                ? 'تنزيل PowerPoint (.pptx)'
                : 'Download (.pptx)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadHtml()}
            disabled={downloadState === 'loading'}
            title={
              isAr
                ? 'تنزيل النسخة العربية (RTL) كملف HTML مستقل مطابق للغة الشاشة'
                : 'Download English (LTR) standalone HTML deck matching current screen language'
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {downloadState === 'loading'
                ? isAr
                  ? 'جاري التجهيز...'
                  : 'Preparing...'
                : downloadState === 'done'
                ? isAr
                  ? 'تم التنزيل (AR) ✓'
                  : 'Downloaded (EN) ✓'
                : isAr
                ? 'تنزيل العرض (.html)'
                : 'Download (.html)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewMode('all');
              setTimeout(() => window.print(), 120);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'طباعة / PDF' : 'Print / PDF'}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={
              isFullscreen
                ? isAr
                  ? 'إنهاء ملء الشاشة'
                  : 'Exit fullscreen'
                : isAr
                ? 'ملء الشاشة'
                : 'Fullscreen'
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isFullscreen ? (isAr ? 'تصغير' : 'Exit') : isAr ? 'ملء الشاشة' : 'Present'}</span>
          </button>
        </div>
      </div>

      {(downloadState === 'error' || pptxDownloadState === 'error') && (
        <div
          role="alert"
          className="no-print rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-950"
        >
          {isAr
            ? 'تعذّر بدء التنزيل التلقائي في هذا المتصفح. يمكنك الضغط على «طباعة / PDF» لحفظ العرض كاملاً كملف PDF أوفلاين.'
            : 'Automatic download was blocked by this browser. Use "Print / PDF" to save the deck offline.'}
        </div>
      )}

      {/* Single Slide Mode */}
      {viewMode === 'single' ? (
        <>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="h-1 w-full bg-slate-100">
              <div
                className="h-full bg-slate-900 transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <article
              key={visibleSlides[safeIndex].id}
              aria-label={`${visibleSlides[safeIndex].number} — ${
                isAr ? visibleSlides[safeIndex].labelAr : visibleSlides[safeIndex].labelEn
              }`}
              className="p-6 sm:p-8 lg:p-10"
            >
              {renderSlide(safeIndex)}
            </article>
          </div>

          <div className="no-print flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={goPrev}
              disabled={safeIndex === 0}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isAr ? (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isAr ? 'الشريحة السابقة' : 'Previous'}</span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-1">
              {visibleSlides.map((s, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => goTo(idx)}
                    title={isAr ? s.labelAr : s.labelEn}
                    aria-label={`${s.number} ${isAr ? s.labelAr : s.labelEn}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={`rounded-md px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? s.isAppendix
                          ? 'bg-rose-800 text-white'
                          : 'bg-slate-900 text-white'
                        : s.isAppendix
                        ? 'text-rose-700 hover:bg-rose-50'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {s.number}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={goNext}
              disabled={safeIndex === totalSlides - 1}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <span>{isAr ? 'الشريحة التالية' : 'Next'}</span>
              {isAr ? (
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-6">
          {visibleSlides.map((s, idx) => (
            <article
              key={s.id}
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm print:rounded-none print:border-0 print:shadow-none print:break-after-page sm:p-8 lg:p-10"
            >
              {renderSlide(idx)}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
