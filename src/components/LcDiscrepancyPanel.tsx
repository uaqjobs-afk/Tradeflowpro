import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Landmark,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { Language, ShipmentFields } from '../types/tradeflow';
import {
  createEmptyLcTerms,
  type LcEvaluationReport,
  type LcTerms,
  parseLcText,
} from '../utils/lcChecker';

interface LcDiscrepancyPanelProps {
  lang: Language;
  fields: ShipmentFields;
  terms: LcTerms;
  report: LcEvaluationReport;
  onChangeTerms: (next: LcTerms) => void;
}

export function LcDiscrepancyPanel({
  lang,
  fields,
  terms,
  report,
  onChangeTerms,
}: LcDiscrepancyPanelProps) {
  const isAr = lang === 'ar';
  const [expanded, setExpanded] = useState(true);
  const [rawSwift, setRawSwift] = useState('');
  const [parseNotice, setParseNotice] = useState<string | null>(null);

  const update = <K extends keyof LcTerms>(key: K, value: LcTerms[K]) => {
    onChangeTerms({ ...terms, [key]: value });
  };

  const handleParseText = () => {
    if (!rawSwift.trim()) return;
    const parsed = parseLcText(rawSwift);
    const count = Object.values(parsed).filter((v) => v !== '' && v != null).length;
    if (count === 0) {
      setParseNotice(
        isAr
          ? 'لم يتم العثور على حقول اعتماد واضحة في النص الملصق.'
          : 'No recognizable L/C or SWIFT MT700 fields detected.'
      );
      return;
    }
    onChangeTerms({ ...terms, ...parsed });
    setParseNotice(
      isAr
        ? `تم استخراج ${count} حقل من نص الاعتماد محلياً بدون إنترنت.`
        : `Parsed ${count} L/C field(s) offline from message text.`
    );
  };

  const handleFillSampleFromShipment = () => {
    const sampleAmount =
      fields.invoiceTotal != null && fields.invoiceTotal > 0 ? fields.invoiceTotal : 64200;
    onChangeTerms({
      lcNumber: `LC-${new Date().getUTCFullYear()}-482910`,
      issuingBank: 'Emirates NBD Bank PJSC',
      beneficiary: fields.exporterName || 'Nile Precision Cables S.A.E.',
      applicant: fields.importerName || 'Al Futtaim Industrial Supply LLC',
      currency: fields.invoiceCurrency || 'USD',
      amount: sampleAmount,
      tolerancePct: 5,
      expiryDate: fields.etaDate || '2027-01-30',
      latestShipmentDate: fields.etdDate || '2027-01-10',
      portOfLoading: fields.originPort || 'Alexandria Port (EGALY)',
      portOfDischarge: fields.destinationPort || 'Jebel Ali Port (AEJEA)',
      incoterms: fields.incoterms || 'CIF',
      goodsDescription: fields.goodsDescriptionEn || 'Insulated Copper Power Cables',
      presentationDays: 21,
      partialShipmentsAllowed: true,
      transshipmentAllowed: true,
    });
    setParseNotice(
      isAr
        ? 'تم تعبئة نموذج اعتماد مستندي مطابق للشحنة — عدّل أي رقم أو تاريخ لاختبار كشف التعارضات.'
        : 'Loaded sample L/C matching this shipment — change any amount, port, or date to test discrepancy detection.'
    );
  };

  const statusBadge =
    report.status === 'CLEAN'
      ? {
          cls: 'border-emerald-300 bg-emerald-50 text-emerald-900',
          label: isAr ? 'مطابق للاعتماد (UCP 600)' : 'Clean Presentation',
        }
      : report.status === 'DISCREPANCIES_FOUND'
      ? {
          cls:
            report.criticalCount > 0
              ? 'border-red-300 bg-red-50 text-red-900'
              : 'border-amber-300 bg-amber-50 text-amber-900',
          label: isAr
            ? `${report.discrepancies.length} تعارض بنكي مرصود`
            : `${report.discrepancies.length} Discrepancy(ies)`,
        }
      : {
          cls: 'border-slate-200 bg-slate-50 text-slate-600',
          label: isAr ? 'اختياري — بانتظار بيانات الاعتماد' : 'Optional — Awaiting L/C',
        };

  return (
    <section
      data-testid="lc-checker-panel"
      aria-label={isAr ? 'مدقق تعارضات الاعتماد المستندي (UCP 600)' : 'L/C Discrepancy Checker (UCP 600)'}
      className="rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Landmark className="h-4 w-4 shrink-0 text-slate-800" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-900">
              {isAr
                ? '٤. مدقق تعارضات الاعتماد المستندي (L/C — قواعد UCP 600)'
                : '4. L/C Discrepancy Checker (UCP 600 — 100% Offline)'}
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
              ? 'افحص توافق الفاتورة وبوليصة الشحن مع شروط الاعتماد البنكي (SWIFT MT700) محلياً لتفادي غرامات ورفض البنك.'
              : 'Cross-check invoice and B/L against SWIFT MT700 credit terms locally before presenting documents to the bank.'}
          </p>
        </div>

        <span
          data-testid="lc-status-badge"
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${statusBadge.cls}`}
        >
          {statusBadge.label}
        </span>
      </div>

      {expanded && (
        <div className="space-y-4 p-4">
          {/* Quick Actions & SWIFT MT700 Offline Paste */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="lc-fill-sample-btn"
              onClick={handleFillSampleFromShipment}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تعبئة اعتماد نموذجي مطابق للشحنة' : 'Load Sample L/C for Shipment'}</span>
            </button>
            {report.status !== 'NO_TERMS' && (
              <button
                type="button"
                onClick={() => {
                  onChangeTerms(createEmptyLcTerms());
                  setParseNotice(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'مسح بيانات الاعتماد' : 'Clear L/C'}</span>
              </button>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isAr
                  ? 'الصق نص رسالة SWIFT MT700 أو ملخص الاعتماد البنكي للاستخراج الفوري:'
                  : 'Paste SWIFT MT700 text or plain L/C summary for offline parsing:'}
              </span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                rows={2}
                data-testid="lc-swift-textarea"
                value={rawSwift}
                onChange={(e) => setRawSwift(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: :20:LC2026-991 | :31D:270125 | :32B:USD64200,00 | :44C:270105 | :44E:Alexandria | :44F:Jebel Ali'
                    : 'e.g. :20:LC2026-991 | :31D:270125 | :32B:USD64200,00 | :44C:270105 | :44E:Alexandria | :44F:Jebel Ali'
                }
                dir="ltr"
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
              <button
                type="button"
                data-testid="lc-parse-swift-btn"
                onClick={handleParseText}
                disabled={!rawSwift.trim()}
                className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isAr ? 'تحليل محلي' : 'Parse Offline'}
              </button>
            </div>
            {parseNotice && (
              <p className="mt-1.5 text-[11px] font-medium text-sky-800">{parseNotice}</p>
            )}
          </div>

          {/* Structured L/C Fields */}
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'رقم الاعتماد (L/C No.)' : 'L/C Number (:20:)'}</span>
              <input
                type="text"
                dir="ltr"
                value={terms.lcNumber}
                onChange={(e) => update('lcNumber', e.target.value)}
                placeholder="LC-2026-482910"
                className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'العملة (:32B:)' : 'Currency (:32B:)'}</span>
              <input
                type="text"
                dir="ltr"
                maxLength={3}
                value={terms.currency}
                onChange={(e) => update('currency', e.target.value.toUpperCase())}
                placeholder="USD"
                className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs uppercase text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">
                {isAr ? 'قيمة الاعتماد والسماحية (±%)' : 'L/C Amount & Tolerance (±%)'}
              </span>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  dir="ltr"
                  data-testid="lc-amount-input"
                  value={terms.amount ?? ''}
                  onChange={(e) =>
                    update('amount', e.target.value === '' ? null : Number(e.target.value))
                  }
                  placeholder="64200"
                  className="min-w-0 flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
                />
                <input
                  type="number"
                  dir="ltr"
                  min={0}
                  max={20}
                  aria-label={isAr ? 'نسبة السماحية' : 'Tolerance percent'}
                  value={terms.tolerancePct}
                  onChange={(e) => update('tolerancePct', Math.max(0, Number(e.target.value) || 0))}
                  className="w-14 rounded-md border border-slate-300 px-2 py-1.5 font-mono-tabular text-xs text-slate-900"
                />
              </div>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'المستفيد / المصدر (:59:)' : 'Beneficiary (:59:)'}</span>
              <input
                type="text"
                value={terms.beneficiary}
                onChange={(e) => update('beneficiary', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'طالب الاعتماد / المستورد (:50:)' : 'Applicant (:50:)'}</span>
              <input
                type="text"
                value={terms.applicant}
                onChange={(e) => update('applicant', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'شروط التسليم (Incoterms)' : 'Incoterms'}</span>
              <input
                type="text"
                dir="ltr"
                value={terms.incoterms}
                onChange={(e) => update('incoterms', e.target.value.toUpperCase())}
                placeholder="CIF"
                className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs uppercase text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'آخر تاريخ شحن (:44C:)' : 'Latest Shipment (:44C:)'}</span>
              <input
                type="date"
                dir="ltr"
                data-testid="lc-latest-ship-input"
                value={terms.latestShipmentDate}
                onChange={(e) => update('latestShipmentDate', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'تاريخ انتهاء الاعتماد (:31D:)' : 'Expiry Date (:31D:)'}</span>
              <input
                type="date"
                dir="ltr"
                value={terms.expiryDate}
                onChange={(e) => update('expiryDate', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 font-mono-tabular text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'ميناء الشحن (:44E:)' : 'Port of Loading (:44E:)'}</span>
              <input
                type="text"
                value={terms.portOfLoading}
                onChange={(e) => update('portOfLoading', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-slate-700">{isAr ? 'ميناء الوصول (:44F:)' : 'Port of Discharge (:44F:)'}</span>
              <input
                type="text"
                value={terms.portOfDischarge}
                onChange={(e) => update('portOfDischarge', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-medium text-slate-700">
                {isAr ? 'وصف البضاعة في الاعتماد (:45A:)' : 'L/C Goods Description (:45A:)'}
              </span>
              <input
                type="text"
                value={terms.goodsDescription}
                onChange={(e) => update('goodsDescription', e.target.value)}
                className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
              />
            </label>
          </div>

          {/* Results Banner */}
          {report.status === 'CLEAN' && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>
                {isAr
                  ? `تم فحص ${report.checkedCount} بند من بنود الاعتماد المستندي (UCP 600) — لا توجد تعارضات بنكية ظاهرة.`
                  : `Verified ${report.checkedCount} UCP 600 check(s) — zero bank discrepancies detected.`}
              </span>
            </div>
          )}

          {report.status === 'DISCREPANCIES_FOUND' && (
            <div className="space-y-2" data-testid="lc-discrepancy-list">
              {report.discrepancies.map((d) => {
                const isCrit = d.severity === 'critical';
                return (
                  <div
                    key={d.id}
                    className={`rounded-lg border p-3 text-xs ${
                      isCrit
                        ? 'border-red-200 bg-red-50 text-red-950'
                        : 'border-amber-200 bg-amber-50 text-amber-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        {isCrit ? (
                          <ShieldAlert className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                        )}
                        <span>{isAr ? d.titleAr : d.titleEn}</span>
                      </span>
                      <span dir="ltr" className="rounded bg-white/80 px-1.5 py-0.5 font-mono-tabular text-[10px]">
                        {d.ucpArticle}
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                      <div>
                        <span className="font-semibold opacity-75">{isAr ? 'الاعتماد: ' : 'L/C: '}</span>
                        <span className="font-mono-tabular">{d.lcValue}</span>
                      </div>
                      <div>
                        <span className="font-semibold opacity-75">{isAr ? 'الشحنة: ' : 'Shipment: '}</span>
                        <span className="font-mono-tabular">{d.shipmentValue}</span>
                      </div>
                    </div>
                    <p className="mt-1.5 border-t border-black/10 pt-1.5 font-medium">
                      {isAr ? d.remediationAr : d.remediationEn}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
