import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileUp,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Language } from '../types/tradeflow';
import {
  SanctionsScreeningReport,
  SanctionsSnapshot,
  SanctionsSourceId,
} from '../utils/sanctionsScreening';

interface SanctionsScreeningPanelProps {
  lang: Language;
  snapshot: SanctionsSnapshot | null;
  report: SanctionsScreeningReport;
  syncingSource: SanctionsSourceId | null;
  statusMessage: string | null;
  onSyncSource: (source: 'UN_SC' | 'OFAC_SDN') => void;
  onImportFile: (file: File) => void;
  onExportSnapshot: () => void;
}

const FIELD_LABELS: Record<string, { ar: string; en: string }> = {
  exporterName: { ar: 'المصدّر / الشاحن', en: 'Exporter / Shipper' },
  importerName: { ar: 'المستورد / المرسل إليه', en: 'Importer / Consignee' },
  vesselName: { ar: 'اسم الباخرة', en: 'Vessel Name' },
  bankName: { ar: 'البنك', en: 'Bank' },
};

const SOURCE_LABELS: Record<SanctionsSourceId, { ar: string; en: string }> = {
  UN_SC: { ar: 'مجلس الأمن الدولي (UN SC)', en: 'UN Security Council' },
  OFAC_SDN: { ar: 'الخزانة الأمريكية (OFAC SDN)', en: 'U.S. OFAC SDN' },
  EU_FSF: { ar: 'الاتحاد الأوروبي (EU FSF)', en: 'EU Consolidated Sanctions' },
  CUSTOM_JSON: { ar: 'قائمة محلية مستوردة', en: 'Local Imported List' },
};

export function SanctionsScreeningPanel({
  lang,
  snapshot,
  report,
  syncingSource,
  statusMessage,
  onSyncSource,
  onImportFile,
  onExportSnapshot,
}: SanctionsScreeningPanelProps) {
  const isAr = lang === 'ar';
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState(true);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportFile(file);
      e.target.value = '';
    }
  };

  return (
    <section
      data-testid="sanctions-screening-panel"
      aria-label={isAr ? 'فحص قوائم العقوبات الدولية محلياً' : 'Offline Sanctions Screening'}
      className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          {report.status === 'REVIEW_REQUIRED' ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          ) : (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                {isAr
                  ? 'فحص قوائم العقوبات الدولية محلياً (UN SC / OFAC — أوفلاين بالكامل)'
                  : 'Offline Sanctions & Denied-Party Screening (UN SC / OFAC)'}
              </h2>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="text-[11px] font-semibold text-slate-600 underline hover:text-slate-900"
              >
                {expanded ? (isAr ? 'طي' : 'Hide') : isAr ? 'عرض' : 'Show'}
              </button>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              {isAr
                ? 'تُحفَظ القوائم الرسمية داخل متصفحك (IndexedDB) ويتم فحص أسماء المصدّر والمستورد والباخرة محلياً دون إرسال أي اسم عميل عبر الإنترنت.'
                : 'Official lists are cached locally in IndexedDB. Exporter, importer, and vessel names are screened strictly offline — zero entity names ever leave your browser.'}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold whitespace-nowrap ${
            report.status === 'REVIEW_REQUIRED'
              ? 'border-red-500 bg-red-50 text-red-900'
              : report.status === 'CLEAR'
              ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
              : 'border-slate-300 bg-slate-50 text-slate-700'
          }`}
        >
          {report.status === 'REVIEW_REQUIRED'
            ? isAr
              ? `مراجعة بشرية (${report.matches.length} تطابق محتمل)`
              : `Review Required (${report.matches.length})`
            : report.status === 'CLEAR'
            ? isAr
              ? 'سليم — لا يوجد تطابق'
              : 'Clear — 0 Hits'
            : isAr
            ? 'بانتظار تحميل قائمة'
            : 'No List Loaded'}
        </span>
      </div>

      {expanded && (
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-3.5">
          {/* Action bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingSource !== null}
              onClick={() => onSyncSource('UN_SC')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingSource === 'UN_SC' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {syncingSource === 'UN_SC'
                  ? isAr
                    ? 'جاري تحميل قائمة مجلس الأمن...'
                    : 'Downloading UN SC List...'
                  : isAr
                  ? 'تحديث قائمة الأمم المتحدة (UN SC)'
                  : 'Sync UN Security Council List'}
              </span>
            </button>

            <button
              type="button"
              disabled={syncingSource !== null}
              onClick={() => onSyncSource('OFAC_SDN')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingSource === 'OFAC_SDN' ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {syncingSource === 'OFAC_SDN'
                  ? isAr
                    ? 'جاري تحميل قائمة OFAC...'
                    : 'Downloading OFAC List...'
                  : isAr
                  ? 'تحديث قائمة الخزانة الأمريكية (OFAC)'
                  : 'Sync U.S. OFAC SDN List'}
              </span>
            </button>

            <input
              ref={fileRef}
              type="file"
              accept=".json,.csv"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'استيراد قائمة محلية (.json / .csv)' : 'Import Local List (.json / .csv)'}</span>
            </button>

            {snapshot && snapshot.entries.length > 0 && (
              <button
                type="button"
                onClick={onExportSnapshot}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'تصدير النسخة المحلية' : 'Export Local Snapshot'}</span>
              </button>
            )}
          </div>

          {statusMessage && (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900">
              {statusMessage}
            </div>
          )}

          {/* Metadata strip */}
          {snapshot && snapshot.entries.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span>
                <strong className="text-slate-900">
                  {isAr ? 'عدد الكيانات المحمّلة: ' : 'Loaded Entries: '}
                </strong>
                <span className="font-mono-tabular">{snapshot.totalEntries.toLocaleString()}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-slate-900">
                  {isAr ? 'المصادر: ' : 'Sources: '}
                </strong>
                {snapshot.sources
                  .map((s) => (isAr ? SOURCE_LABELS[s].ar : SOURCE_LABELS[s].en))
                  .join('، ')}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-slate-900">
                  {isAr ? 'تاريخ التحديث: ' : 'Updated: '}
                </strong>
                <span dir="ltr" className="inline-block font-mono-tabular">
                  {snapshot.downloadedAt.slice(0, 10)}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-slate-900">
                  {isAr ? 'البصمة: ' : 'Checksum: '}
                </strong>
                <span dir="ltr" className="inline-block font-mono-tabular">
                  {snapshot.checksum}
                </span>
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {isAr
                ? 'اضغط على تحديث قائمة الأمم المتحدة (UN SC) لتفعيل الفحص المحلي الفوري باللغتين العربية والإنجليزية بدون أي مفتاح API.'
                : 'Click Sync UN Security Council List to enable instant offline Arabic & English entity screening with zero API keys.'}
            </p>
          )}

          {/* Screening result */}
          {report.status === 'CLEAR' && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                {isAr
                  ? `تم فحص ${report.screenedCount} طرف/وسيلة نقل في الشحنة النشطة مقابل ${report.listTotalEntries.toLocaleString()} كيان مدرج محلياً — لم يُرصد أي تطابق.`
                  : `Screened ${report.screenedCount} party/vessel name(s) against ${report.listTotalEntries.toLocaleString()} locally cached entries — 0 matches found.`}
              </span>
            </div>
          )}

          {report.status === 'REVIEW_REQUIRED' && (
            <div className="flex flex-col gap-2">
              {report.matches.map((m) => (
                <div
                  key={`${m.field}-${m.entryId}`}
                  className="rounded-lg border border-red-400 bg-red-50 p-3 text-xs text-red-950"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                    <span>
                      {isAr ? FIELD_LABELS[m.field]?.ar : FIELD_LABELS[m.field]?.en}:{' '}
                      <span className="underline">{m.queriedValue}</span>
                    </span>
                    <span className="font-mono-tabular rounded border border-red-300 bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-900">
                      {Math.round(m.score * 100)}% · {m.matchType}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] opacity-90">
                    <strong>{isAr ? 'الاسم المطابق: ' : 'Matched Entry: '}</strong>
                    {m.matchedName} ({m.entryId})
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-90">
                    <strong>{isAr ? 'المصدر والبرنامج: ' : 'Source & Program: '}</strong>
                    {isAr ? SOURCE_LABELS[m.source].ar : SOURCE_LABELS[m.source].en} —{' '}
                    {m.programs.join(', ')}
                    {m.countries.length > 0 ? ` · ${m.countries.join(', ')}` : ''}
                  </div>
                  <p className="mt-1 text-[11px] font-medium">
                    {isAr
                      ? 'تنبيه استرشادي: هذا فحص تشابه أولي — يُرجى التحقق البشري من السجل الرسمي الكامل قبل اتخاذ قرار الإيقاف أو الاعتماد.'
                      : 'Advisory match: Please verify manually against the official source record before holding or clearing this shipment.'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
