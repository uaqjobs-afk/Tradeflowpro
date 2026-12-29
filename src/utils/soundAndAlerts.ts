import { AppAlert, ComplianceEvaluation, CustomsLawRule, ShipmentRecord } from '../types/tradeflow';
import {
  localizeAuthorityAr,
  localizeCountryOrBlocAr,
  localizeJurisdictionAr,
  localizeUrgencyAr,
} from './arabicLawLocalization';

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export type SoundToneType = 'critical' | 'warning' | 'chime' | 'law_update';

export interface ResolvedRuleOrigin {
  countryEn: string;
  countryAr: string;
  authorityEn: string;
  authorityAr: string;
}

export function resolveRuleCountryAndAuthority(
  rule: Pick<
    CustomsLawRule,
    'ruleId' | 'jurisdiction' | 'originCountries' | 'destinationCountries' | 'titleEn' | 'updateSummaryEn'
  >
): ResolvedRuleOrigin {
  const haystack = [
    rule.ruleId || '',
    rule.jurisdiction || '',
    ...(rule.originCountries || []),
    ...(rule.destinationCountries || []),
    rule.titleEn || '',
  ]
    .join(' ')
    .toLowerCase();

  // Check rule-specific combined/well-known jurisdictions first
  if (/val-nafezah|valuation.*origin/i.test(rule.ruleId || '')) {
    return {
      countryEn: 'Egypt / Cross-Border',
      countryAr: 'مصر / عابر للحدود (دولي)',
      authorityEn: 'National Single Window (Nafeza) / WTO Customs Valuation Agreement',
      authorityAr: 'النافذة القومية الواحدة (نافذة) / منظمة التجارة العالمية (WTO)',
    };
  }
  if (/srv-purpose-code|rbi\s*\/\s*fema/i.test(haystack)) {
    return {
      countryEn: 'India',
      countryAr: 'الهند',
      authorityEn: 'Reserve Bank of India (RBI) & CBIC / ICEGATE',
      authorityAr: 'بنك الاحتياطي الهندي (RBI) ومصلحة الجمارك الهندية (ICEGATE)',
    };
  }
  if (/free zone.*gafi|law 72\/2017/i.test(haystack)) {
    return {
      countryEn: 'Egypt',
      countryAr: 'مصر',
      authorityEn: 'GAFI (General Authority for Investment) & Egyptian Customs Authority (ECA)',
      authorityAr: 'الهيئة العامة للاستثمار والمناطق الحرة (GAFI) ومصلحة الجمارك المصرية',
    };
  }

  // Country-specific detection
  const specificDest = (rule.destinationCountries || []).find((c) => c.trim() && c.trim() !== '*');
  const specificOrigin = (rule.originCountries || []).find((c) => c.trim() && c.trim() !== '*');
  const rawCountry = specificDest || specificOrigin || '';
  const combinedTarget = `${rawCountry} ${rule.jurisdiction || ''} ${rule.ruleId || ''}`.toLowerCase();

  if (/\begypt\b|\bnafeza\b|\beca\b|\bgoeic\b|\bacid\b|^eg-/i.test(combinedTarget)) {
    return {
      countryEn: 'Egypt',
      countryAr: 'مصر',
      authorityEn: 'Egyptian Customs Authority (ECA) & National Single Window (Nafeza)',
      authorityAr: 'مصلحة الجمارك المصرية والنافذة القومية الواحدة (نافذة)',
    };
  }
  if (/\bsaudi\b|\bksa\b|\bzatca\b|\bsaso\b|\bsaber\b|\bfasah\b|^ksa-/i.test(combinedTarget)) {
    return {
      countryEn: 'Saudi Arabia',
      countryAr: 'المملكة العربية السعودية',
      authorityEn: 'Zakat, Tax and Customs Authority (ZATCA) & SASO (SABER)',
      authorityAr: 'هيئة الزكاة والضريبة والجمارك (ZATCA) والهيئة السعودية للمواصفات (سابر)',
    };
  }
  if (/\bunited arab emirates\b|\buae\b|\bdubai\b|\bmirsal\b|\bicp\b|^uae-|^ae-/i.test(combinedTarget)) {
    return {
      countryEn: 'United Arab Emirates',
      countryAr: 'الإمارات العربية المتحدة',
      authorityEn: 'Federal Authority for Identity, Citizenship, Customs and Port Security (ICP) & Dubai Customs',
      authorityAr: 'الهيئة الاتحادية للهوية والجمارك وأمن المنافذ (ICP) وجمارك دبي',
    };
  }
  if (/\bgermany\b|\bzoll\b|\bustg\b|^de-/i.test(combinedTarget)) {
    return {
      countryEn: 'Germany / European Union',
      countryAr: 'ألمانيا / الاتحاد الأوروبي',
      authorityEn: 'German Federal Customs (Zoll) & European Commission DG TAXUD',
      authorityAr: 'الجمارك الفيدرالية الألمانية (Zoll) والمفوضية الأوروبية للضرائب والجمارك (DG TAXUD)',
    };
  }
  if (/\beuropean union\b|\beu\b|\bics2\b|\beur-lex\b|\btaric\b|\bcbam\b|^eu-/i.test(combinedTarget)) {
    return {
      countryEn: 'European Union',
      countryAr: 'الاتحاد الأوروبي',
      authorityEn: 'European Commission DG TAXUD (EUR-Lex / TARIC)',
      authorityAr: 'المفوضية الأوروبية للضرائب والجمارك (DG TAXUD)',
    };
  }
  if (/\bunited kingdom\b|\buk\b|\bgov\.uk\b|\bhmrc\b|^gb-|^uk-/i.test(combinedTarget)) {
    return {
      countryEn: 'United Kingdom',
      countryAr: 'المملكة المتحدة',
      authorityEn: 'HM Revenue & Customs (HMRC) / UK Trade Tariff',
      authorityAr: 'مصلحة الضرائب والجمارك البريطانية (HMRC / GOV.UK)',
    };
  }
  if (/\bunited states\b|\busa\b|\bu\.s\.\b|\bcbp\b|\bfederal register\b|^us-/i.test(combinedTarget)) {
    return {
      countryEn: 'United States',
      countryAr: 'الولايات المتحدة',
      authorityEn: 'U.S. Customs and Border Protection (CBP)',
      authorityAr: 'إدارة الجمارك وحماية الحدود الأمريكية (CBP)',
    };
  }
  if (/\bindia\b|\brbi\b|\bicegate\b|\bcbic\b|\bdgft\b|\bbis\b|^in-/i.test(combinedTarget)) {
    return {
      countryEn: 'India',
      countryAr: 'الهند',
      authorityEn: 'Reserve Bank of India (RBI) & CBIC / ICEGATE',
      authorityAr: 'بنك الاحتياطي الهندي (RBI) ومصلحة الجمارك الهندية (ICEGATE)',
    };
  }
  if (/\bchina\b|\bprc\b|\bgacc\b|\bciq\b|\bccc\b|\bcifer\b|\bmofcom\b|\bsamr\b|^cn-/i.test(combinedTarget)) {
    return {
      countryEn: 'China',
      countryAr: 'الصين',
      authorityEn: 'General Administration of Customs of China (GACC) & SAMR',
      authorityAr: 'الإدارة العامة للجمارك الصينية (GACC) وإدارة تنظيم السوق (SAMR)',
    };
  }
  if (/\bsouth korea\b|\bkorea\b|\bkcs\b|\buni-pass\b|\bkats\b|^kr-/i.test(combinedTarget)) {
    return {
      countryEn: 'South Korea',
      countryAr: 'كوريا الجنوبية',
      authorityEn: 'Korea Customs Service (KCS / UNI-PASS) & KATS',
      authorityAr: 'هيئة الجمارك الكورية (KCS / UNI-PASS) وهيئة السلامة (KATS)',
    };
  }
  if (/\brussia\b|\brussian federation\b|\bfts\b|\beaeu\b|\beac\b|\btn ved\b|^ru-/i.test(combinedTarget)) {
    return {
      countryEn: 'Russia / EAEU',
      countryAr: 'روسيا / الاتحاد الاقتصادي الأوراسي',
      authorityEn: 'Federal Customs Service of Russia (FTS) & EAEU',
      authorityAr: 'مصلحة الجمارك الفيدرالية الروسية (FTS) والاتحاد الاقتصادي الأوراسي',
    };
  }
  if (/\bglobal\b|\binternational\b|\bwto\b|\bwco\b|\bippc\b|\bsanitary\b|\bphytosanitary\b|^glb-|^sps-/i.test(combinedTarget)) {
    return {
      countryEn: 'International / Cross-Border',
      countryAr: 'دولي / عابر للحدود',
      authorityEn: 'World Customs Organization (WCO) / WTO / IPPC',
      authorityAr: 'منظمة الجمارك العالمية (WCO) / منظمة التجارة العالمية (WTO) / IPPC',
    };
  }

  // Generic country parsed from destination/origin or jurisdiction
  const customsMatch = (rule.jurisdiction || '').match(/^(.+?)\s+Customs Authority$/i);
  const fallbackCountryEn = rawCountry || customsMatch?.[1]?.trim() || 'International / Cross-Border';
  const fallbackCountryAr = localizeCountryOrBlocAr(fallbackCountryEn) || 'دولي / عابر للحدود';
  const fallbackAuthEn = rule.jurisdiction?.trim() || `${fallbackCountryEn} Customs Authority`;
  const fallbackAuthAr =
    localizeJurisdictionAr(fallbackAuthEn) || localizeAuthorityAr(fallbackAuthEn) || fallbackAuthEn;

  return {
    countryEn: fallbackCountryEn,
    countryAr: fallbackCountryAr,
    authorityEn: fallbackAuthEn,
    authorityAr: fallbackAuthAr,
  };
}

const RULE_TOKEN_RE =
  /\b(REG-UPD-\d+|VAL-[A-Z0-9-]+|SRV-[A-Z0-9-]+|DRAFT-[A-Z0-9-]+|LIVE-[A-Z0-9-]+|EG-[A-Z0-9-]+|KSA-[A-Z0-9-]+|UAE-[A-Z0-9-]+|AE-[A-Z0-9-]+|EU-[A-Z0-9-]+|DE-[A-Z0-9-]+|IN-[A-Z0-9-]+|US-[A-Z0-9-]+|UK-[A-Z0-9-]+|GB-[A-Z0-9-]+|GLB-[A-Z0-9-]+|SPS-[A-Z0-9-]+|FR-[A-Z0-9-]+)\b/i;

export function extractAlertRuleKey(alert: AppAlert): string | null {
  if (alert.ruleId && alert.ruleId.trim()) {
    return alert.ruleId.trim().toUpperCase();
  }
  const combined = `${alert.titleEn} ${alert.titleAr} ${alert.descriptionEn} ${alert.descriptionAr}`;
  const match = combined.match(RULE_TOKEN_RE);
  return match ? match[1].toUpperCase() : null;
}

function severityRank(severity: AppAlert['severity']): number {
  if (severity === 'critical') return 3;
  if (severity === 'warning') return 2;
  return 1;
}

export function deduplicateAlerts(alerts: AppAlert[]): AppAlert[] {
  const result: AppAlert[] = [];
  const lawKeyToIndex = new Map<string, number>();
  const signatureToIndex = new Map<string, number>();
  const seenIds = new Set<string>();
  let verifiedAuditIndex: number | null = null;

  for (const alert of alerts) {
    if (seenIds.has(alert.id)) continue;

    // Keep only the latest verified-audit summary alert
    if (
      alert.group === 'LAW_UPDATE' &&
      (alert.id.startsWith('gemini-verified-') ||
        /Verified Regulatory Audit|تدقيق قانوني موثق/i.test(`${alert.titleEn} ${alert.titleAr}`))
    ) {
      if (verifiedAuditIndex === null) {
        verifiedAuditIndex = result.length;
        seenIds.add(alert.id);
        result.push(alert);
      } else {
        const existing = result[verifiedAuditIndex];
        if (alert.timestamp > existing.timestamp) {
          result[verifiedAuditIndex] = alert;
        }
      }
      continue;
    }

    if (alert.group === 'LAW_UPDATE') {
      const ruleKey = extractAlertRuleKey(alert);
      if (ruleKey) {
        const existingIdx = lawKeyToIndex.get(ruleKey);
        if (existingIdx !== undefined) {
          const existing = result[existingIdx];
          // Prefer whichever alert carries richer origin metadata or higher severity
          const existingRich = Boolean(existing.countryAr || existing.authorityAr);
          const candidateRich = Boolean(alert.countryAr || alert.authorityAr);
          const winner =
            severityRank(alert.severity) > severityRank(existing.severity)
              ? { ...alert }
              : candidateRich && !existingRich
              ? { ...alert }
              : { ...existing };
          const loser = winner.id === alert.id ? existing : alert;
          const maxSeverity =
            severityRank(alert.severity) > severityRank(existing.severity)
              ? alert.severity
              : existing.severity;
          result[existingIdx] = {
            ...winner,
            severity: maxSeverity,
            ruleId: winner.ruleId || loser.ruleId || ruleKey,
            countryEn: winner.countryEn || loser.countryEn,
            countryAr: winner.countryAr || loser.countryAr,
            authorityEn: winner.authorityEn || loser.authorityEn,
            authorityAr: winner.authorityAr || loser.authorityAr,
            read: existing.read && alert.read,
          };
          seenIds.add(alert.id);
          continue;
        }
        lawKeyToIndex.set(ruleKey, result.length);
      }
    }

    const sig = `${alert.group}::${alert.titleEn.trim().toLowerCase()}::${alert.titleAr.trim()}`;
    const existingSigIdx = signatureToIndex.get(sig);
    if (existingSigIdx !== undefined) {
      const existing = result[existingSigIdx];
      result[existingSigIdx] = {
        ...existing,
        countryEn: existing.countryEn || alert.countryEn,
        countryAr: existing.countryAr || alert.countryAr,
        authorityEn: existing.authorityEn || alert.authorityEn,
        authorityAr: existing.authorityAr || alert.authorityAr,
        read: existing.read && alert.read,
      };
      seenIds.add(alert.id);
      continue;
    }

    signatureToIndex.set(sig, result.length);
    seenIds.add(alert.id);
    result.push(alert);
  }

  return result;
}

export function playOfflineAlertTone(type: SoundToneType, muted: boolean): boolean {
  if (muted) return false;
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    const now = ctx.currentTime;

    const scheduleNote = (
      freq: number,
      startOffset: number,
      duration: number,
      wave: OscillatorType,
      peakGain: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (type === 'critical') {
      scheduleNote(523.25, 0, 0.16, 'triangle', 0.12);
      scheduleNote(392.0, 0.18, 0.22, 'triangle', 0.12);
    } else if (type === 'warning') {
      scheduleNote(440.0, 0, 0.18, 'sine', 0.09);
      scheduleNote(554.37, 0.19, 0.18, 'sine', 0.08);
    } else if (type === 'law_update') {
      scheduleNote(587.33, 0, 0.14, 'sine', 0.09);
      scheduleNote(783.99, 0.14, 0.22, 'sine', 0.1);
    } else {
      // soft completion chime
      scheduleNote(523.25, 0, 0.14, 'sine', 0.07);
      scheduleNote(659.25, 0.12, 0.2, 'sine', 0.08);
    }
    return true;
  } catch {
    return false;
  }
}

export function buildSystemAlertsForShipment(
  shipment: ShipmentRecord,
  evaluation: ComplianceEvaluation,
  laws: CustomsLawRule[]
): AppAlert[] {
  const nowIso = new Date().toISOString();
  const alerts: AppAlert[] = [];
  const seenLawIds = new Set<string>();

  // 1. Law & Rule Updates matched to active shipment (deduplicated by ruleId)
  evaluation.matchedLaws
    .filter((law) => law.isRecentUpdate)
    .forEach((law) => {
      if (seenLawIds.has(law.ruleId)) return;
      seenLawIds.add(law.ruleId);
      const origin = resolveRuleCountryAndAuthority(law);
      alerts.push({
        id: `alert-law-${law.ruleId}-${shipment.id}`,
        ruleId: law.ruleId,
        countryEn: origin.countryEn,
        countryAr: origin.countryAr,
        authorityEn: origin.authorityEn,
        authorityAr: origin.authorityAr,
        group: 'LAW_UPDATE',
        severity: law.severity === 'critical' ? 'critical' : 'warning',
        shipmentId: shipment.id,
        shipmentRef: shipment.fields.shipmentRef,
        titleEn: `Rule Update: ${law.ruleId}`,
        titleAr: `تحديث قانوني: ${law.ruleId}`,
        descriptionEn: `${law.titleEn} — ${law.updateSummaryEn}`,
        descriptionAr: `${law.titleAr} — ${law.updateSummaryAr}`,
        timestamp: law.lastUpdated,
        read: false,
      });
    });

  // Also show any recently updated law globally if not already included
  laws
    .filter((l) => l.isRecentUpdate && !seenLawIds.has(l.ruleId) && !evaluation.matchedLaws.some((m) => m.ruleId === l.ruleId))
    .slice(0, 1)
    .forEach((law) => {
      seenLawIds.add(law.ruleId);
      const origin = resolveRuleCountryAndAuthority(law);
      alerts.push({
        id: `alert-global-law-${law.ruleId}`,
        ruleId: law.ruleId,
        countryEn: origin.countryEn,
        countryAr: origin.countryAr,
        authorityEn: origin.authorityEn,
        authorityAr: origin.authorityAr,
        group: 'LAW_UPDATE',
        severity: 'info',
        titleEn: `Regulatory Update: ${law.ruleId}`,
        titleAr: `تحديث تنظيمي: ${law.ruleId}`,
        descriptionEn: law.updateSummaryEn,
        descriptionAr: law.updateSummaryAr,
        timestamp: law.lastUpdated,
        read: true,
      });
    });

  // 2. Approaching Shipment / Arrival Dates
  const { etaDaysRemaining, cutoffDaysRemaining, etdDaysRemaining, urgency } = evaluation.schedule;
  if (urgency !== 'ON_TRACK') {
    const partsEn: string[] = [];
    const partsAr: string[] = [];
    if (cutoffDaysRemaining !== null && cutoffDaysRemaining <= 5) {
      partsEn.push(
        cutoffDaysRemaining < 0
          ? `Doc Cutoff overdue by ${Math.abs(cutoffDaysRemaining)}d`
          : `Doc Cutoff in ${cutoffDaysRemaining}d`
      );
      partsAr.push(
        cutoffDaysRemaining < 0
          ? `إغلاق المستندات متأخر بـ ${Math.abs(cutoffDaysRemaining)} يوم`
          : `إغلاق المستندات خلال ${cutoffDaysRemaining} يوم`
      );
    }
    if (etaDaysRemaining !== null && etaDaysRemaining <= 5) {
      partsEn.push(
        etaDaysRemaining < 0
          ? `ETA passed ${Math.abs(etaDaysRemaining)}d ago`
          : `ETA in ${etaDaysRemaining}d`
      );
      partsAr.push(
        etaDaysRemaining < 0
          ? `تاريخ الوصول مضى قبل ${Math.abs(etaDaysRemaining)} يوم`
          : `الوصول خلال ${etaDaysRemaining} يوم`
      );
    }
    if (etdDaysRemaining !== null && etdDaysRemaining >= 0 && etdDaysRemaining <= 3) {
      partsEn.push(`ETD in ${etdDaysRemaining}d`);
      partsAr.push(`الإبحار خلال ${etdDaysRemaining} يوم`);
    }

    alerts.push({
      id: `alert-deadline-${shipment.id}`,
      group: 'DEADLINE_PROXIMITY',
      severity: urgency === 'OVERDUE' || urgency === 'CRITICAL' ? 'critical' : 'warning',
      shipmentId: shipment.id,
      shipmentRef: shipment.fields.shipmentRef,
      titleEn: `Schedule Urgency (${urgency}): ${shipment.fields.shipmentRef}`,
      titleAr: `تنبيه موعد (${localizeUrgencyAr(urgency)}): ${shipment.fields.shipmentRef}`,
      descriptionEn: partsEn.join(' · ') || evaluation.schedule.summaryEn,
      descriptionAr: partsAr.join(' · ') || evaluation.schedule.summaryAr,
      timestamp: nowIso,
      read: false,
    });
  }

  // 3. Unfixed Errors & Documentary Gaps (cite responsible country/authority for missing docs)
  const missingDocCats = new Set(
    (evaluation.missingRequiredDocs || []).map((d) => d.category)
  );
  const citingLawsForMissing = evaluation.matchedLaws.filter((law) =>
    law.requiredDocs.some((cat) => missingDocCats.has(cat))
  );

  evaluation.issues.forEach((issue) => {
    let extraEn = '';
    let extraAr = '';
    let ruleId: string | undefined;
    let countryEn: string | undefined;
    let countryAr: string | undefined;
    let authorityEn: string | undefined;
    let authorityAr: string | undefined;

    if (issue.code === 'MISSING_DOCS' && citingLawsForMissing.length > 0) {
      const uniqueIds = Array.from(new Set(citingLawsForMissing.map((l) => l.ruleId)));
      const primaryOrigin = resolveRuleCountryAndAuthority(citingLawsForMissing[0]);
      ruleId = uniqueIds[0];
      countryEn = primaryOrigin.countryEn;
      countryAr = primaryOrigin.countryAr;
      authorityEn = primaryOrigin.authorityEn;
      authorityAr = primaryOrigin.authorityAr;
      extraEn = ` Cited rule(s): ${uniqueIds.join(', ')}.`;
      extraAr = ` المرجع التنظيمي: ${uniqueIds.join('، ')}.`;
    }

    alerts.push({
      id: `alert-issue-${issue.id}-${shipment.id}`,
      ruleId,
      countryEn,
      countryAr,
      authorityEn,
      authorityAr,
      group: 'UNFIXED_ERROR',
      severity: issue.severity === 'error' ? 'critical' : 'warning',
      shipmentId: shipment.id,
      shipmentRef: shipment.fields.shipmentRef,
      titleEn: issue.titleEn,
      titleAr: issue.titleAr,
      descriptionEn: `${issue.detailEn}${extraEn} Action: ${issue.remediationEn}`,
      descriptionAr: `${issue.detailAr}${extraAr} الإجراء: ${issue.remediationAr}`,
      timestamp: nowIso,
      read: false,
    });
  });

  return deduplicateAlerts(alerts);
}
