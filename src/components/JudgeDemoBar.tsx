import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FilePlus2,
  ShieldAlert,
} from 'lucide-react';
import { Language, ShipmentRecord, VerdictStatus } from '../types/tradeflow';

interface JudgeDemoBarProps {
  lang: Language;
  shipments: ShipmentRecord[];
  activeShipmentId: string;
  verdictsByShipmentId: Record<string, VerdictStatus>;
  onSelectShipment: (shipmentId: string) => void;
  onTriggerLawUpdate: () => void;
  onCreateBlankShipment: () => void;
  onSwitchToProduction?: () => void;
}

export function JudgeDemoBar({
  lang,
  shipments,
  activeShipmentId,
  verdictsByShipmentId,
  onSelectShipment,
  onTriggerLawUpdate,
  onCreateBlankShipment,
  onSwitchToProduction,
}: JudgeDemoBarProps) {
  const isAr = lang === 'ar';

  const demoPresets = shipments.slice(0, 3);

  const getStatusStyle = (verdict: VerdictStatus, isActive: boolean) => {
    if (verdict === 'READY') {
      return isActive
        ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-600'
        : 'border-emerald-300 bg-white text-slate-800 hover:bg-emerald-50/70';
    }
    if (verdict === 'INCOMPLETE') {
      return isActive
        ? 'border-amber-500 bg-amber-50 text-amber-900 ring-1 ring-amber-500'
        : 'border-amber-300 bg-white text-slate-800 hover:bg-amber-50/70';
    }
    return isActive
      ? 'border-red-500 bg-red-50 text-red-900 ring-1 ring-red-500'
      : 'border-red-300 bg-white text-slate-800 hover:bg-red-50/70';
  };

  const getStatusIcon = (verdict: VerdictStatus) => {
    if (verdict === 'READY') {
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />;
    }
    if (verdict === 'INCOMPLETE') {
      return <Clock className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />;
    }
    return <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />;
  };

  const getVerdictLabel = (verdict: VerdictStatus) => {
    if (verdict === 'READY') return isAr ? 'جاهز' : 'READY';
    if (verdict === 'INCOMPLETE') return isAr ? 'ناقص' : 'INCOMPLETE';
    return isAr ? 'تعارض' : 'CONFLICT';
  };

  return (
    <section
      aria-label={isAr ? 'شريط العرض التفاعلي للجنة التحكيم' : 'Judging Panel Demo Mode'}
      className="no-print border-b border-slate-200 bg-slate-100/80 px-4 py-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-[1400px] flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-xs font-semibold tracking-wide text-slate-900">
            {isAr
              ? 'وضع العرض السريع للجنة التحكيم (اختبار السيناريوهات بنقرة واحدة)'
              : 'Judging Panel Demo Mode — 1-Click Compliance Scenarios'}
          </h2>
          <p className="text-xs text-slate-600">
            {isAr
              ? 'بدّل بين الشحنات الجاهزة أو الناقصة أو المتعارضة، أو أطلق تحديثاً قانونياً فورياً أو أنشئ شحنة فارغة.'
              : 'Switch across live Ready, Approaching-ETA Incomplete, and Conflict shipments, trigger a rule update, or test from scratch.'}
          </p>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {demoPresets.map((preset) => {
            const verdict = verdictsByShipmentId[preset.id] || 'INCOMPLETE';
            const isActive = preset.id === activeShipmentId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectShipment(preset.id)}
                className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-start text-xs font-medium transition-colors sm:whitespace-nowrap ${getStatusStyle(
                  verdict,
                  isActive
                )}`}
              >
                {getStatusIcon(verdict)}
                <span className="font-mono-tabular font-semibold">
                  {preset.fields.shipmentRef}
                </span>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <span>{getVerdictLabel(verdict)}</span>
              </button>
            );
          })}

          {shipments.slice(3).map((extra) => {
            const verdict = verdictsByShipmentId[extra.id] || 'INCOMPLETE';
            const isActive = extra.id === activeShipmentId;
            return (
              <button
                key={extra.id}
                type="button"
                onClick={() => onSelectShipment(extra.id)}
                className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:whitespace-nowrap ${getStatusStyle(
                  verdict,
                  isActive
                )}`}
              >
                {getStatusIcon(verdict)}
                <span className="font-mono-tabular font-semibold">
                  {extra.fields.shipmentRef}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onTriggerLawUpdate}
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-amber-500 hover:bg-amber-50 hover:text-amber-900 sm:whitespace-nowrap"
          >
            <BellRing className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              {isAr ? 'تفعيل تنبيه تحديث قانوني' : 'Trigger Law Update Alert'}
            </span>
          </button>

          <button
            type="button"
            onClick={onCreateBlankShipment}
            className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:whitespace-nowrap"
          >
            <FilePlus2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isAr ? '+ شحنة جديدة فارغة' : '+ New Blank Shipment'}
            </span>
          </button>

          {onSwitchToProduction && (
            <button
              type="button"
              data-testid="switch-to-production-btn"
              onClick={onSwitchToProduction}
              className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-50 sm:whitespace-nowrap"
            >
              <span>
                {isAr ? 'بيئة الإنتاج النظيفة' : 'Production Mode'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle color-key legend without pills */}
      <div className="mx-auto mt-2 flex max-w-[1400px] flex-wrap items-center gap-4 text-[11px] text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>
            {isAr
              ? 'أخضر: مكتمل ومطابق وجاهز للتخليص'
              : 'Green: Compliant & Verified (READY)'}
          </span>
        </span>
        <span aria-hidden="true" className="text-slate-300">
          ·
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
          <span>
            {isAr
              ? 'أصفر: مستندات ناقصة أو موعد وصول وشيك'
              : 'Amber: Missing Docs / Approaching Deadline (INCOMPLETE)'}
          </span>
        </span>
        <span aria-hidden="true" className="text-slate-300">
          ·
        </span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 text-red-700" aria-hidden="true" />
          <span>
            {isAr
              ? 'أحمر: تعارض أوزان/قيم أو تأخر حرج'
              : 'Red: Data Conflict / Overdue Cutoff (UNVERIFIED_OR_CONFLICT)'}
          </span>
        </span>
      </div>

      {/* Required Submission Disclosure Banner */}
      <div
        role="note"
        data-testid="demo-disclosure-banner"
        className="mx-auto mt-2.5 flex max-w-[1400px] items-start gap-2 rounded-lg border border-amber-300/80 bg-amber-50/75 px-3 py-2 text-[11px] leading-relaxed text-amber-950"
      >
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
        <p>
          {isAr ? (
            <>
              <strong className="font-semibold">إشعار تجريبي:</strong> يستخدم هذا الإصدار بيانات شحنات تركيبية بنسبة 100% (
              <span className="font-mono-tabular font-semibold" dir="ltr">
                TRF-2026-DEMO-101
              </span>
              ). بوابات التقديم الجمركي الحكومية الحية وتكاملات ERP غير متصلة في هذه النسخة. تعمل جميع الفحوصات واستخراج النصوص (OCR) وسجلات التدقيق محلياً بنسبة 100% على جهازك بدون أي مفاتيح API خارجية.
            </>
          ) : (
            <>
              <strong className="font-semibold">Demo Notice:</strong> This build uses 100% synthetic shipment data (
              <span className="font-mono-tabular font-semibold">TRF-2026-DEMO-101</span>
              ). Live government customs portal and ERP integrations are not connected in this version. All checks, OCR, and Audit Logs run 100% locally on your device with zero external API keys.
            </>
          )}
        </p>
      </div>
    </section>
  );
}
