// Pure deterministic regulatory diff, deduplication, and offline snapshot integrity engine.
// Zero DOM/Node-only APIs so it runs identically in browser, server, and Vitest.

import { CustomsLawRule } from '../types/tradeflow';
import { localizeDocTypeAr } from './arabicLawLocalization';

export type RuleDiffClassification = 'NEW' | 'AMENDED' | 'SUPERSEDES' | 'DUPLICATE';

export interface RuleDiffChanges {
  effectiveDateChanged: boolean;
  previousEffectiveDate?: string;
  nextEffectiveDate?: string;
  requiredDocsAdded: string[];
  requiredDocsRemoved: string[];
  hsPrefixesAdded: string[];
  severityChanged: boolean;
  previousSeverity?: string;
  nextSeverity?: string;
  summaryChanged: boolean;
}

export interface RuleDiffResult {
  incomingRuleId: string;
  classification: RuleDiffClassification;
  matchedRuleId?: string;
  matchedDecisionRef?: string;
  changes: RuleDiffChanges;
  labelEn: string;
  labelAr: string;
  detailEn: string;
  detailAr: string;
}

export interface SmartDiffBatchSummary {
  newCount: number;
  amendedCount: number;
  supersedesCount: number;
  duplicateCount: number;
  results: RuleDiffResult[];
  byIncomingId: Map<string, RuleDiffResult>;
}

export interface VerifiedRulePackSnapshot {
  schema: 'tradeflow.rule_pack_snapshot.v1';
  version: string;
  exportedAt: string;
  ruleCount: number;
  checksum: string;
  laws: CustomsLawRule[];
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Deterministic 64-bit hex checksum over canonical sorted regulatory law content */
export function computeRulePackChecksum(laws: CustomsLawRule[]): string {
  const canonical = [...laws]
    .sort((a, b) => a.ruleId.localeCompare(b.ruleId))
    .map((r) => ({
      id: (r.ruleId || '').trim(),
      jur: (r.jurisdiction || '').trim().toLowerCase(),
      ref: (r.decisionRef || '').trim().toLowerCase(),
      eff: (r.effectiveDate || '').trim(),
      upd: (r.lastUpdated || '').trim(),
      sev: r.severity,
      hs: [...(r.hsPrefixes || [])].sort(),
      docs: [...(r.requiredDocs || [])].sort(),
      orig: [...(r.originCountries || [])].sort(),
      dest: [...(r.destinationCountries || [])].sort(),
      title: (r.titleEn || '').trim(),
    }));
  const payload = JSON.stringify(canonical);
  const h1 = fnv1a32(payload, 0x811c9dc5).toString(16).padStart(8, '0');
  const h2 = fnv1a32(payload, 0x9e3779b9).toString(16).padStart(8, '0');
  return `tf-${h1}${h2}`;
}

function normalizeCountryKey(rule: CustomsLawRule): string {
  const jur = (rule.jurisdiction || '').toLowerCase();
  if (/egypt|مصر|nafeza|نافذة|gafi/.test(jur)) return 'egypt';
  if (/saudi|ksa|zatca|saso|saber|السعودية/.test(jur)) return 'ksa';
  if (/uae|emirates|dubai|mirsal|الإمارات|دبي/.test(jur)) return 'uae';
  if (/eu|europe|germany|zoll|ics2|taric|cbam|الأوروبي|ألمانيا/.test(jur)) return 'eu';
  if (/india|rbi|cbic|icegate|الهند/.test(jur)) return 'india';
  if (/usa|united states|cbp|ita|أمريكا|الولايات المتحدة/.test(jur)) return 'usa';
  if (/uk|britain|gov\.uk|بريطانيا/.test(jur)) return 'uk';
  const combined = [...(rule.destinationCountries || []), ...(rule.originCountries || [])]
    .filter((c) => c && c !== '*')
    .map((c) => c.toLowerCase().trim())
    .sort()
    .join('|');
  return combined || jur.slice(0, 32) || 'intl';
}

function normalizeDecisionRefKey(ref?: string): string {
  if (!ref) return '';
  const stripped = ref
    .replace(/\s*·\s*https?:\/\/\S+/gi, '')
    .toLowerCase()
    .replace(/live-\d{8}/g, '')
    .replace(/\b(no|number|decree|circular|directive|regulation|law|order|notice|resolution|قرار|قانون|منشور|تعميم|رقم|لائحة)\b/gi, ' ')
    .replace(/[^a-z0-9\u0600-\u06FF/.-]+/g, '')
    .trim();
  // Require at least one digit to treat as a canonical statutory reference key
  return /\d/.test(stripped) && stripped.length >= 2 ? stripped : '';
}

function tokenizeWords(text: string): Set<string> {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'under', 'into', 'new', 'update',
    'updated', 'notice', 'customs', 'trade', 'rule', 'rules', 'official', 'من', 'في', 'على',
    'إلى', 'عن', 'تم', 'الجمارك', 'تحديث', 'قانون', 'قرار',
  ]);
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stop.has(w))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter += 1;
  return inter / (a.size + b.size - inter);
}

const SUPERSEDE_KEYWORDS_RE =
  /\b(supersede[sd]?|repeal[sd]?|replace[sd]?|revok(?:e|ed|es)|amendment replacing|replaces prior)\b|(?:يلغي|يستبدل|بدلاً من|إلغاء القرار|يحل محل)/i;

const DOC_CATEGORY_LABELS_AR: Record<string, string> = {
  commercial_invoice: 'الفاتورة التجارية',
  packing_list: 'قائمة التعبئة',
  bill_of_lading: 'بوليصة الشحن',
  certificate_of_origin: 'شهادة المنشأ',
  saber_conformity: 'شهادة المطابقة سابر',
  eur1_rex_declaration: 'إقرار منشأ EUR.1 / REX',
  phytosanitary_cert: 'شهادة الصحة النباتية',
  customs_declaration: 'الإقرار الجمركي المسبق',
};

function formatDocAr(doc: string): string {
  return DOC_CATEGORY_LABELS_AR[doc] || localizeDocTypeAr(doc);
}

function computeChanges(incoming: CustomsLawRule, existing: CustomsLawRule): RuleDiffChanges {
  const prevDocs = new Set(existing.requiredDocs || []);
  const nextDocs = new Set(incoming.requiredDocs || []);
  const requiredDocsAdded = Array.from(nextDocs).filter((d) => !prevDocs.has(d));
  const requiredDocsRemoved = Array.from(prevDocs).filter((d) => !nextDocs.has(d));

  const prevHs = new Set(existing.hsPrefixes || []);
  const hsPrefixesAdded = (incoming.hsPrefixes || []).filter((h) => !prevHs.has(h));

  const effectiveDateChanged =
    Boolean(incoming.effectiveDate) &&
    Boolean(existing.effectiveDate) &&
    incoming.effectiveDate !== existing.effectiveDate;
  const severityChanged = incoming.severity !== existing.severity;
  const summaryChanged =
    (incoming.updateSummaryEn || '').trim().toLowerCase() !==
      (existing.updateSummaryEn || '').trim().toLowerCase() &&
    (incoming.updateSummaryEn || '').trim().length > 0;

  return {
    effectiveDateChanged,
    previousEffectiveDate: existing.effectiveDate,
    nextEffectiveDate: incoming.effectiveDate,
    requiredDocsAdded,
    requiredDocsRemoved,
    hsPrefixesAdded,
    severityChanged,
    previousSeverity: existing.severity,
    nextSeverity: incoming.severity,
    summaryChanged,
  };
}

function hasMaterialChange(changes: RuleDiffChanges): boolean {
  return (
    changes.requiredDocsAdded.length > 0 ||
    changes.requiredDocsRemoved.length > 0 ||
    changes.hsPrefixesAdded.length > 0 ||
    changes.effectiveDateChanged ||
    changes.severityChanged
  );
}

function buildChangeSummary(changes: RuleDiffChanges): { en: string; ar: string } {
  const partsEn: string[] = [];
  const partsAr: string[] = [];
  if (changes.requiredDocsAdded.length > 0) {
    partsEn.push(`+${changes.requiredDocsAdded.length} required doc(s)`);
    partsAr.push(`إضافة مستند: ${changes.requiredDocsAdded.map(formatDocAr).join('، ')}`);
  }
  if (changes.requiredDocsRemoved.length > 0) {
    partsEn.push(`-${changes.requiredDocsRemoved.length} required doc(s)`);
    partsAr.push(`حذف مستند: ${changes.requiredDocsRemoved.map(formatDocAr).join('، ')}`);
  }
  if (changes.effectiveDateChanged && changes.nextEffectiveDate) {
    partsEn.push(`effective ${changes.previousEffectiveDate} → ${changes.nextEffectiveDate}`);
    partsAr.push(`تاريخ السريان: ${changes.previousEffectiveDate} ← ${changes.nextEffectiveDate}`);
  }
  if (changes.hsPrefixesAdded.length > 0) {
    partsEn.push(`HS added: ${changes.hsPrefixesAdded.join(', ')}`);
    partsAr.push(`بنود HS جديدة: ${changes.hsPrefixesAdded.join('، ')}`);
  }
  if (changes.severityChanged) {
    partsEn.push(`severity ${changes.previousSeverity} → ${changes.nextSeverity}`);
    partsAr.push(`درجة الأهمية تغيّرت`);
  }
  return {
    en: partsEn.join(' · ') || 'Updated wording/metadata',
    ar: partsAr.join(' · ') || 'تحديث في نص أو بيانات الإشعار',
  };
}

/** Compare a single incoming verified rule against stored active laws */
export function compareIncomingRuleWithStored(
  incoming: CustomsLawRule,
  storedLaws: CustomsLawRule[]
): RuleDiffResult {
  const emptyChanges: RuleDiffChanges = {
    effectiveDateChanged: false,
    requiredDocsAdded: [],
    requiredDocsRemoved: [],
    hsPrefixesAdded: [],
    severityChanged: false,
    summaryChanged: false,
  };

  // 1) Exact ruleId match
  const exactById = storedLaws.find(
    (s) => s.ruleId.trim().toLowerCase() === incoming.ruleId.trim().toLowerCase()
  );

  // 2) Same country + canonical decision reference match
  const inCountry = normalizeCountryKey(incoming);
  const inRefKey = normalizeDecisionRefKey(incoming.decisionRef);
  const byDecisionRef = !exactById && inRefKey
    ? storedLaws.find(
        (s) =>
          normalizeCountryKey(s) === inCountry &&
          normalizeDecisionRefKey(s.decisionRef) === inRefKey
      )
    : undefined;

  // 3) Supersede / replacement detection via explicit wording + corridor & topic overlap
  const inText = `${incoming.titleEn} ${incoming.updateSummaryEn} ${incoming.titleAr || ''} ${incoming.updateSummaryAr || ''}`;
  const declaresSupersede = SUPERSEDE_KEYWORDS_RE.test(inText);
  const inTokens = tokenizeWords(`${incoming.titleEn} ${incoming.updateSummaryEn}`);

  let bestSimilar: { law: CustomsLawRule; sim: number } | null = null;
  if (!exactById && !byDecisionRef) {
    for (const s of storedLaws) {
      if (normalizeCountryKey(s) !== inCountry) continue;
      const sTokens = tokenizeWords(`${s.titleEn} ${s.updateSummaryEn}`);
      const sim = jaccard(inTokens, sTokens);
      if (sim >= 0.42 && (!bestSimilar || sim > bestSimilar.sim)) {
        bestSimilar = { law: s, sim };
      }
    }
  }

  const matched = exactById || byDecisionRef;
  if (matched) {
    const changes = computeChanges(incoming, matched);
    const newerDate =
      (incoming.lastUpdated || '') > (matched.lastUpdated || '') ||
      (incoming.effectiveDate || '') > (matched.effectiveDate || '');

    if (declaresSupersede && newerDate && matched.ruleId !== incoming.ruleId) {
      const diffTxt = buildChangeSummary(changes);
      return {
        incomingRuleId: incoming.ruleId,
        classification: 'SUPERSEDES',
        matchedRuleId: matched.ruleId,
        matchedDecisionRef: matched.decisionRef,
        changes,
        labelEn: `Supersedes ${matched.ruleId}`,
        labelAr: `يستبدل القرار ${matched.ruleId}`,
        detailEn: diffTxt.en,
        detailAr: diffTxt.ar,
      };
    }

    if (hasMaterialChange(changes) || (newerDate && changes.summaryChanged)) {
      const diffTxt = buildChangeSummary(changes);
      return {
        incomingRuleId: incoming.ruleId,
        classification: 'AMENDED',
        matchedRuleId: matched.ruleId,
        matchedDecisionRef: matched.decisionRef,
        changes,
        labelEn: `Amends ${matched.ruleId}`,
        labelAr: `تعديل على ${matched.ruleId}`,
        detailEn: diffTxt.en,
        detailAr: diffTxt.ar,
      };
    }

    return {
      incomingRuleId: incoming.ruleId,
      classification: 'DUPLICATE',
      matchedRuleId: matched.ruleId,
      matchedDecisionRef: matched.decisionRef,
      changes,
      labelEn: `Already stored (${matched.ruleId})`,
      labelAr: `موجود مسبقاً (${matched.ruleId})`,
      detailEn: 'Identical scope, decision reference, and required documents.',
      detailAr: 'نفس النطاق ورقم القرار والمستندات المطلوبة دون تغيير جوهري.',
    };
  }

  if (bestSimilar && declaresSupersede) {
    const changes = computeChanges(incoming, bestSimilar.law);
    const diffTxt = buildChangeSummary(changes);
    return {
      incomingRuleId: incoming.ruleId,
      classification: 'SUPERSEDES',
      matchedRuleId: bestSimilar.law.ruleId,
      matchedDecisionRef: bestSimilar.law.decisionRef,
      changes,
      labelEn: `Supersedes ${bestSimilar.law.ruleId}`,
      labelAr: `يستبدل القرار ${bestSimilar.law.ruleId}`,
      detailEn: diffTxt.en,
      detailAr: diffTxt.ar,
    };
  }

  if (bestSimilar && bestSimilar.sim >= 0.72) {
    const changes = computeChanges(incoming, bestSimilar.law);
    if (!hasMaterialChange(changes)) {
      return {
        incomingRuleId: incoming.ruleId,
        classification: 'DUPLICATE',
        matchedRuleId: bestSimilar.law.ruleId,
        matchedDecisionRef: bestSimilar.law.decisionRef,
        changes,
        labelEn: `Likely duplicate of ${bestSimilar.law.ruleId}`,
        labelAr: `مكرر مع ${bestSimilar.law.ruleId}`,
        detailEn: 'Very high textual overlap with no new required docs or effective date.',
        detailAr: 'تطابق مرتفع مع قاعدة مخزّنة دون مستندات أو تواريخ سريان جديدة.',
      };
    }
  }

  return {
    incomingRuleId: incoming.ruleId,
    classification: 'NEW',
    changes: emptyChanges,
    labelEn: 'New Regulation',
    labelAr: 'قانون جديد',
    detailEn: 'Not yet present in the active local regulatory database.',
    detailAr: 'غير موجود حالياً في قاعدة القوانين المحلية النشطة.',
  };
}

export function summarizeSmartDiffBatch(
  incomingRules: CustomsLawRule[],
  storedLaws: CustomsLawRule[]
): SmartDiffBatchSummary {
  const results = incomingRules.map((r) => compareIncomingRuleWithStored(r, storedLaws));
  const byIncomingId = new Map<string, RuleDiffResult>();
  let newCount = 0;
  let amendedCount = 0;
  let supersedesCount = 0;
  let duplicateCount = 0;

  for (const res of results) {
    byIncomingId.set(res.incomingRuleId, res);
    if (res.classification === 'NEW') newCount += 1;
    else if (res.classification === 'AMENDED') amendedCount += 1;
    else if (res.classification === 'SUPERSEDES') supersedesCount += 1;
    else duplicateCount += 1;
  }

  return { newCount, amendedCount, supersedesCount, duplicateCount, results, byIncomingId };
}

/** Build a portable, checksummed offline rule-pack snapshot for pinning & transfer */
export function buildVerifiedRulePackSnapshot(
  laws: CustomsLawRule[],
  version?: string,
  exportedAt?: string
): VerifiedRulePackSnapshot {
  const iso = exportedAt || new Date().toISOString();
  const ver = version || `snapshot-${iso.slice(0, 10)}`;
  return {
    schema: 'tradeflow.rule_pack_snapshot.v1',
    version: ver,
    exportedAt: iso,
    ruleCount: laws.length,
    checksum: computeRulePackChecksum(laws),
    laws,
  };
}

/** Verify integrity of an imported offline rule-pack snapshot */
export function verifyRulePackSnapshotChecksum(snapshot: unknown): {
  valid: boolean;
  reason?: string;
  computedChecksum?: string;
} {
  if (!snapshot || typeof snapshot !== 'object') {
    return { valid: false, reason: 'Snapshot is not a valid JSON object.' };
  }
  const s = snapshot as Partial<VerifiedRulePackSnapshot>;
  if (s.schema !== 'tradeflow.rule_pack_snapshot.v1' || !Array.isArray(s.laws)) {
    return { valid: false, reason: 'Unrecognized snapshot schema or missing laws array.' };
  }
  const computed = computeRulePackChecksum(s.laws as CustomsLawRule[]);
  if (!s.checksum || s.checksum !== computed) {
    return {
      valid: false,
      computedChecksum: computed,
      reason: `Checksum mismatch (expected ${s.checksum || 'missing'}, computed ${computed}).`,
    };
  }
  return { valid: true, computedChecksum: computed };
}
