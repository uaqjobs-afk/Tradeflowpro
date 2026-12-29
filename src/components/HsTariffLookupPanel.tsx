import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Search,
} from 'lucide-react';
import type { Language } from '../types/tradeflow';

interface TariffItem {
  code: string;
  formattedCode: string;
  description: string;
  declarable: boolean;
  officialUrl: string;
}

interface TariffLookupData {
  market: 'uk' | 'eu';
  heading: string;
  headingTitle: string;
  queryPrefix: string;
  totalDeclarable: number;
  items: TariffItem[];
  sourceUrl: string;
  fetchedAt: string;
}

interface TariffDutyData {
  market: 'uk' | 'eu';
  code: string;
  formattedCode: string;
  description: string;
  mfnDuty: string;
  officialUrl: string;
  fetchedAt: string;
}

interface HsTariffLookupPanelProps {
  lang: Language;
  currentHsCode: string;
  onApplyHsCode: (formattedHs: string, description?: string) => void;
}

const CACHE_KEY = 'tradeflow_hs_lookup_cache_v1';

export function HsTariffLookupPanel({
  lang,
  currentHsCode,
  onApplyHsCode,
}: HsTariffLookupPanelProps) {
  const isAr = lang === 'ar';
  const [expanded, setExpanded] = useState(true);
  const [market, setMarket] = useState<'eu' | 'uk'>('eu');
  const [query, setQuery] = useState(() => currentHsCode.replace(/[^0-9]/g, '').slice(0, 6) || '8544');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<TariffLookupData | null>(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      return raw ? (JSON.parse(raw) as TariffLookupData) : null;
    } catch {
      return null;
    }
  });
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [dutyData, setDutyData] = useState<TariffDutyData | null>(null);
  const [dutyLoading, setDutyLoading] = useState(false);

  useEffect(() => {
    const clean = currentHsCode.replace(/[^0-9]/g, '');
    if (clean.length >= 4 && !data) {
      setQuery(clean.slice(0, 6));
    }
  }, [currentHsCode, data]);

  const handleLookup = async (overrideMarket?: 'eu' | 'uk') => {
    const targetMarket = overrideMarket ?? market;
    const digits = query.replace(/[^0-9]/g, '');
    if (digits.length < 4) {
      setErrorMsg(
        isAr
          ? 'أدخل ٤ أرقام على الأقل من البند الجمركي (مثال: 8544 أو 8481).'
          : 'Enter at least 4 HS digits (e.g. 8544 or 8481).'
      );
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setDutyData(null);
    setSelectedCode(null);
    try {
      const resp = await fetch(`/api/tariff/lookup?hs=${encodeURIComponent(digits)}&market=${targetMarket}`);
      const json = await resp.json();
      if (!resp.ok) {
        setErrorMsg(json?.error || (isAr ? 'تعذر جلب التعريفة الآن.' : 'Tariff lookup failed.'));
        return;
      }
      setData(json as TariffLookupData);
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify(json));
      } catch {
        // ignore storage quota errors
      }
    } catch {
      setErrorMsg(
        isAr
          ? 'لا يوجد اتصال حالياً — يتم عرض آخر نتيجة محفوظة محلياً إن وُجدت.'
          : 'Offline — showing last locally cached heading if available.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCheckDuty = async (code: string) => {
    setSelectedCode(code);
    setDutyLoading(true);
    setDutyData(null);
    try {
      const resp = await fetch(`/api/tariff/duty?hs=${encodeURIComponent(code)}&market=${market}`);
      const json = await resp.json();
      if (resp.ok) {
        setDutyData(json as TariffDutyData);
      }
    } catch {
      // silent fallback
    } finally {
      setDutyLoading(false);
    }
  };

  const visibleItems = useMemo(() => {
    if (!data) return [];
    const kw = keyword.trim().toLowerCase();
    if (!kw) return data.items;
    return data.items.filter(
      (i) => i.code.includes(kw) || i.formattedCode.includes(kw) || i.description.toLowerCase().includes(kw)
    );
  }, [data, keyword]);

  return (
    <section
      data-testid="hs-tariff-lookup-panel"
      aria-label={isAr ? 'باحث رمز HS التفصيلي (8–10 أرقام) والرسوم' : '8–10 Digit HS/CN Tariff Lookup'}
      className="rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Layers className="h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              {isAr
                ? '٥. باحث رمز HS التفصيلي (٨–١٠ أرقام) والرسوم الجمركية الحية'
                : '5. Live 8–10 Digit HS/CN Tariff & MFN Duty Lookup'}
            </h2>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {expanded ? (isAr ? 'طي' : 'Hide') : isAr ? 'فتح' : 'Open'}
            </button>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            {isAr
              ? 'ابحث في التعريفة الأوروبية (TARIC/XI) أو البريطانية (HMRC) بدون مفتاح API لاختيار الرمز العشري الدقيق ومعرفة رسم الاستيراد القياسي (MFN).'
              : 'Browse official EU TARIC/XI or UK HMRC declarable 10-digit codes and check live MFN third-country duty rates without an API key.'}
          </p>
        </div>

        <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMarket('eu');
              if (data && data.market !== 'eu') void handleLookup('eu');
            }}
            className={`px-3 py-1.5 transition-colors ${
              market === 'eu' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isAr ? 'الاتحاد الأوروبي (TARIC)' : 'EU TARIC'}
          </button>
          <button
            type="button"
            onClick={() => {
              setMarket('uk');
              if (data && data.market !== 'uk') void handleLookup('uk');
            }}
            className={`px-3 py-1.5 transition-colors ${
              market === 'uk' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isAr ? 'بريطانيا (HMRC)' : 'UK HMRC'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              dir="ltr"
              data-testid="hs-lookup-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleLookup();
              }}
              placeholder="8544 or 854449"
              aria-label={isAr ? 'رقم البند الجمركي' : 'HS Heading or prefix'}
              className="w-40 rounded-lg border border-slate-300 px-3 py-1.5 font-mono-tabular text-xs text-slate-900"
            />
            <button
              type="button"
              data-testid="hs-lookup-search-btn"
              onClick={() => void handleLookup()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{isAr ? 'جلب الرموز الفرعية' : 'Fetch 10-Digit Codes'}</span>
            </button>
            {data && (
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder={isAr ? 'تصفية بالوصف أو الرقم...' : 'Filter by keyword or code...'}
                className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              />
            )}
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {errorMsg}
            </div>
          )}

          {data && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <div className="min-w-0 flex-1">
                  <span dir="ltr" className="font-mono-tabular font-bold text-slate-900">
                    HS {data.heading}
                  </span>{' '}
                  <span className="text-slate-600">— {data.headingTitle}</span>
                </div>
                <span className="shrink-0 font-semibold text-sky-800">
                  {isAr
                    ? `${data.totalDeclarable} رمز تصريح رسمي`
                    : `${data.totalDeclarable} declarable codes`}
                </span>
              </div>

              {(dutyLoading || dutyData) && (
                <div
                  data-testid="hs-live-duty-banner"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950"
                >
                  {dutyLoading ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      {isAr ? 'جاري جلب نسبة الرسوم الجمركية القياسية (MFN)...' : 'Fetching live MFN duty rate...'}
                    </span>
                  ) : dutyData ? (
                    <>
                      <div>
                        <strong dir="ltr" className="font-mono-tabular">
                          {dutyData.formattedCode}
                        </strong>
                        {' · '}
                        <span>
                          {isAr ? 'رسم الاستيراد القياسي (MFN / ERGA OMNES): ' : 'MFN Third-Country Duty: '}
                        </span>
                        <strong dir="ltr" className="font-mono-tabular text-sky-900">
                          {dutyData.mfnDuty}
                        </strong>
                      </div>
                      <a
                        href={dutyData.officialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-sky-800 hover:underline"
                      >
                        <span>{isAr ? 'المصدر الرسمي' : 'Official Sheet'}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </>
                  ) : null}
                </div>
              )}

              <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {visibleItems.map((item) => {
                  const isSelected = selectedCode === item.code;
                  return (
                    <div
                      key={item.code}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs transition-colors ${
                        isSelected
                          ? 'border-sky-400 bg-sky-50'
                          : 'border-slate-100 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleCheckDuty(item.code)}
                        className="min-w-0 flex-1 text-start"
                      >
                        <div className="flex items-center gap-2">
                          <span dir="ltr" className="font-mono-tabular font-bold text-slate-900">
                            {item.formattedCode}
                          </span>
                          <span className="truncate text-slate-700" dir="ltr">
                            {item.description}
                          </span>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCheckDuty(item.code)}
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {isAr ? 'الرسوم' : 'Duty'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onApplyHsCode(item.formattedCode, item.description)}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>{isAr ? 'تطبيق' : 'Apply'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
                {visibleItems.length === 0 && (
                  <p className="py-4 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد رموز مطابقة للتصفية.' : 'No matching codes found.'}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
