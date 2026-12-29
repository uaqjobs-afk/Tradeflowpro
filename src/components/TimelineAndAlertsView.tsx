import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import {
  AppAlert,
  ComplianceEvaluation,
  Language,
  ShipmentRecord,
} from '../types/tradeflow';
import { localizeUrgencyAr } from '../utils/arabicLawLocalization';

interface TimelineAndAlertsViewProps {
  lang: Language;
  shipment: ShipmentRecord;
  evaluation: ComplianceEvaluation;
  alerts: AppAlert[];
  onMarkAllAlertsRead: () => void;
  onMarkAlertRead: (alertId: string) => void;
  onGoToIntake: () => void;
}

export function TimelineAndAlertsView({
  lang,
  shipment,
  evaluation,
  alerts,
  onMarkAllAlertsRead,
  onMarkAlertRead,
  onGoToIntake,
}: TimelineAndAlertsViewProps) {
  const isAr = lang === 'ar';
  const { schedule } = evaluation;

  const formatCountdown = (days: number | null) => {
    if (days === null) return isAr ? 'غير محدد' : 'Not set';
    if (days < 0) {
      return isAr
        ? `متأخر بـ ${Math.abs(days)} يوم`
        : `Overdue by ${Math.abs(days)}d`;
    }
    if (days === 0) return isAr ? 'اليوم (٠ يوم)' : 'Today (0d)';
    return isAr ? `متبقي ${days} يوم` : `${days}d remaining`;
  };

  const getCardStyle = (days: number | null) => {
    if (days === null) return 'border-slate-200 bg-white text-slate-900';
    if (days < 0) return 'border-red-500 bg-red-50 text-red-900';
    if (days <= 5) return 'border-amber-500 bg-amber-50 text-amber-900';
    return 'border-emerald-500 bg-emerald-50 text-emerald-900';
  };

  const urgencyBannerStyle =
    schedule.urgency === 'OVERDUE' || schedule.urgency === 'CRITICAL'
      ? 'border-red-500 bg-red-50 text-red-900'
      : schedule.urgency === 'WARNING'
      ? 'border-amber-500 bg-amber-50 text-amber-900'
      : 'border-emerald-500 bg-emerald-50 text-emerald-900';

  const lawAlerts = alerts.filter((a) => a.group === 'LAW_UPDATE');
  const deadlineAlerts = alerts.filter((a) => a.group === 'DEADLINE_PROXIMITY');
  const errorAlerts = alerts.filter((a) => a.group === 'UNFIXED_ERROR');

  return (
    <div className="flex flex-col gap-6">
      {/* Schedule Overview & Countdown Cards */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isAr
                ? 'تتبع الجدول الزمني ومواعيد الشحن والوصول لمنع التأخير'
                : 'Shipment Schedule, Cutoff Countdown & Delay-Prevention Tracker'}
            </h2>
            <p className="text-xs text-slate-600">
              {isAr
                ? `مراقبة فورية لتواريخ الإغلاق والإبحار (ETD) والوصول (ETA) للشحنة ${shipment.fields.shipmentRef}.`
                : `Real-time local countdown monitoring Doc Cutoff, ETD, and ETA for ${shipment.fields.shipmentRef}.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToIntake}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            {isAr ? 'تعديل التواريخ والمستندات' : 'Edit Dates & Docs'}
          </button>
        </div>

        {/* Urgency Banner */}
        <div className={`mb-5 flex items-start gap-3 rounded-lg border p-4 ${urgencyBannerStyle}`}>
          {schedule.urgency === 'ON_TRACK' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : schedule.urgency === 'WARNING' ? (
            <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <div>
            <div className="text-xs font-bold uppercase tracking-wide">
              {isAr
                ? `مستوى الاستعجال: ${localizeUrgencyAr(schedule.urgency)}`
                : `Schedule Status: ${schedule.urgency}`}
            </div>
            <p className="mt-1 text-sm font-medium">
              {isAr ? schedule.summaryAr : schedule.summaryEn}
            </p>
          </div>
        </div>

        {/* 3 Milestone Cards */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className={`rounded-xl border p-4 ${getCardStyle(schedule.cutoffDaysRemaining)}`}>
            <div className="flex items-center justify-between text-xs font-medium opacity-80">
              <span>{isAr ? 'إغلاق المستندات (Doc Cutoff)' : 'Document Cutoff Date'}</span>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono-tabular text-xl font-bold">
              {shipment.fields.docCutoffDate || '—'}
            </div>
            <div className="mt-1 font-mono-tabular text-xs font-semibold">
              {formatCountdown(schedule.cutoffDaysRemaining)}
            </div>
          </div>

          <div className={`rounded-xl border p-4 ${getCardStyle(schedule.etdDaysRemaining)}`}>
            <div className="flex items-center justify-between text-xs font-medium opacity-80">
              <span>{isAr ? 'موعد الشحن / الإبحار (ETD)' : 'Estimated Departure (ETD)'}</span>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono-tabular text-xl font-bold">
              {shipment.fields.etdDate || '—'}
            </div>
            <div className="mt-1 font-mono-tabular text-xs font-semibold">
              {formatCountdown(schedule.etdDaysRemaining)}
            </div>
          </div>

          <div className={`rounded-xl border p-4 ${getCardStyle(schedule.etaDaysRemaining)}`}>
            <div className="flex items-center justify-between text-xs font-medium opacity-80">
              <span>{isAr ? 'موعد الوصول المتوقع (ETA)' : 'Estimated Arrival (ETA)'}</span>
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="mt-2 font-mono-tabular text-xl font-bold">
              {shipment.fields.etaDate || '—'}
            </div>
            <div className="mt-1 font-mono-tabular text-xs font-semibold">
              {formatCountdown(schedule.etaDaysRemaining)}
            </div>
          </div>
        </div>

        {/* Prioritized Pre-Shipment Action Checklist */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-800">
            {isAr
              ? 'قائمة الإجراءات الوقائية قبل الشحن لمنع الغرامات والتأخير'
              : 'Prioritized Pre-Shipment Delay-Prevention Steps'}
          </h3>
          <ul className="mt-2.5 flex flex-col gap-2">
            {(isAr ? schedule.preventiveStepsAr : schedule.preventiveStepsEn).map(
              (step, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
                >
                  <span className="font-mono-tabular font-bold text-slate-900">
                    0{idx + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              )
            )}
          </ul>
        </div>
      </section>

      {/* Grouped Notification Center */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-slate-800" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              {isAr
                ? 'مركز التنبيهات المجمّع (القوانين + المواعيد + الأخطاء)'
                : 'Grouped Notification Center (Laws, Deadlines & Unfixed Errors)'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onMarkAllAlertsRead}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isAr ? 'تحديد الكل كمقروء' : 'Mark All Read'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {[
            {
              key: 'LAW_UPDATE',
              titleEn: '1. Law & Rule Updates',
              titleAr: '١. تحديثات القوانين واللوائح',
              items: lawAlerts,
            },
            {
              key: 'DEADLINE_PROXIMITY',
              titleEn: '2. Approaching ETD / ETA Dates',
              titleAr: '٢. مواعيد الشحن والوصول الوشيكة',
              items: deadlineAlerts,
            },
            {
              key: 'UNFIXED_ERROR',
              titleEn: '3. Unfixed Errors & Gaps',
              titleAr: '٣. الأخطاء والمستندات غير المحلولة',
              items: errorAlerts,
            },
          ].map((col) => (
            <div
              key={col.key}
              className="flex flex-col gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                <span>{isAr ? col.titleAr : col.titleEn}</span>
                <span className="font-mono-tabular text-slate-600">{col.items.length}</span>
              </div>
              {col.items.length === 0 ? (
                <p className="rounded-md border border-slate-200 bg-white p-3 text-xs text-slate-500">
                  {isAr ? 'لا توجد تنبيهات نشطة في هذا القسم.' : 'No active alerts in this category.'}
                </p>
              ) : (
                col.items.map((alert) => (
                  <div
                    key={alert.id}
                    className={`rounded-lg border p-3 text-xs ${
                      alert.severity === 'critical'
                        ? 'border-red-400 bg-red-50 text-red-900'
                        : alert.severity === 'warning'
                        ? 'border-amber-400 bg-amber-50 text-amber-900'
                        : 'border-slate-300 bg-white text-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 font-semibold">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {isAr ? alert.titleAr : alert.titleEn}
                      </span>
                      {!alert.read && (
                        <button
                          type="button"
                          onClick={() => onMarkAlertRead(alert.id)}
                          className="shrink-0 underline opacity-80 hover:opacity-100"
                        >
                          {isAr ? 'تم' : 'Ack'}
                        </button>
                      )}
                    </div>
                    {(alert.countryAr || alert.countryEn || alert.authorityAr || alert.authorityEn) && (
                      <div className="mt-1.5 flex flex-col gap-0.5 border-s-2 border-current/30 ps-2 text-[11px] opacity-90">
                        {(isAr ? alert.countryAr : alert.countryEn) && (
                          <div>
                            <span className="font-semibold">
                              {isAr ? 'الدولة: ' : 'Country: '}
                            </span>
                            <span>{isAr ? alert.countryAr : alert.countryEn}</span>
                          </div>
                        )}
                        {(isAr ? alert.authorityAr : alert.authorityEn) && (
                          <div>
                            <span className="font-semibold">
                              {isAr ? 'الجهة المسئولة: ' : 'Responsible Authority: '}
                            </span>
                            <span>{isAr ? alert.authorityAr : alert.authorityEn}</span>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="mt-1.5 leading-relaxed opacity-90">
                      {isAr ? alert.descriptionAr : alert.descriptionEn}
                    </p>
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
