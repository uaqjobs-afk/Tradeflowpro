import {
  BASELINE_RULE_PACK_META,
  INITIAL_DRAFT_RULE_PACK,
} from '../data/draftRulePackSeed';
import { INITIAL_CUSTOMS_LAWS } from '../data/demoShipments';
import {
  ActiveRulePackMetadata,
  CustomsLawRule,
  DocumentCategory,
  DraftRuleEntry,
  DraftRulePackDocument,
  OperatorRole,
  RulePackManagerState,
  RulePackSourceType,
} from '../types/tradeflow';
import { extractPdfPagesText } from './documentEngine';
import {
  localizeAuthorityAr,
  localizeCountryOrBlocAr,
  localizeDocTypeAr,
  localizeIndicativeLabelAr,
} from './arabicLawLocalization';
import { sanitizeCustomsLaws } from './complianceEngine';

const RULE_PACK_STORAGE_KEY = 'tradeflow_rule_pack_manager_v1';

export function computeCanonicalDigest(input: string): string {
  // Deterministic lightweight FNV-1a 64-bit hex digest for offline browser/node use
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fnv1a-${hex1}${hex2}`;
}

export function createInitialRulePackState(): RulePackManagerState {
  return {
    activePack: { ...BASELINE_RULE_PACK_META },
    activeLaws: [...INITIAL_CUSTOMS_LAWS],
    draftPack: {
      ...INITIAL_DRAFT_RULE_PACK,
      draft_rule_pack: INITIAL_DRAFT_RULE_PACK.draft_rule_pack.map((r) => ({
        ...r,
        hs_codes: [...r.hs_codes],
        document_types: [...r.document_types],
        hitl_review_flags: [...r.hitl_review_flags],
      })),
      source_verification_log: INITIAL_DRAFT_RULE_PACK.source_verification_log.map((s) => ({
        ...s,
        canonical_urls: [...s.canonical_urls],
      })),
    },
    rollbackHistory: [],
    lastFlagsInspectedAt: null,
  };
}

export function loadRulePackState(): RulePackManagerState {
  const fallback = createInitialRulePackState();
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(RULE_PACK_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<RulePackManagerState>;
    if (!parsed.activePack || !Array.isArray(parsed.activeLaws) || parsed.activeLaws.length === 0) {
      return fallback;
    }
    const sanitized = sanitizeCustomsLaws(parsed.activeLaws);
    const nextState: RulePackManagerState = {
      activePack: {
        ...parsed.activePack,
        ruleCount: sanitized.laws.length,
      },
      activeLaws: sanitized.laws,
      draftPack: parsed.draftPack ?? fallback.draftPack,
      rollbackHistory: Array.isArray(parsed.rollbackHistory) ? parsed.rollbackHistory : [],
      lastFlagsInspectedAt: parsed.lastFlagsInspectedAt ?? null,
    };
    if (sanitized.modified) {
      persistRulePackState(nextState);
    }
    return nextState;
  } catch {
    return fallback;
  }
}

export function persistRulePackState(state: RulePackManagerState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(RULE_PACK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

function mapDocumentTypeNamesToCategories(docTypes: string[]): DocumentCategory[] {
  const found = new Set<DocumentCategory>();
  for (const raw of docTypes) {
    const lower = raw.toLowerCase();
    if (/commercial\s*invoice|service.*invoice|invoice/.test(lower)) {
      found.add('commercial_invoice');
    }
    if (/packing\s*list/.test(lower)) {
      found.add('packing_list');
    }
    if (/bill\s*of\s*lading|air\s*waybill|awb|b\/l|transport\s*document|cmr|cim/.test(lower)) {
      found.add('bill_of_lading');
    }
    if (/certificate\s*of\s*origin|pafta/.test(lower)) {
      found.add('certificate_of_origin');
    }
    if (/saber|pcoc|scoc/.test(lower)) {
      found.add('saber_conformity');
    }
    if (/eur\.?1|rex|taric.*origin/.test(lower)) {
      found.add('eur1_rex_declaration');
    }
    if (/phyto|ispm-?12|health/.test(lower)) {
      found.add('phytosanitary_cert');
    }
    if (/customs\s*declaration|aci|acid|ens|ics2|fasah|mirsal|irm|firc|cbam|gst/.test(lower)) {
      found.add('customs_declaration');
    }
  }
  if (found.size === 0) {
    found.add('commercial_invoice');
  }
  return Array.from(found);
}

function mapCountryTokens(countryOrBloc: string): string[] {
  const lower = countryOrBloc.toLowerCase();
  if (/egypt/.test(lower)) return ['Egypt', 'EG'];
  if (/india/.test(lower)) return ['India', 'IN'];
  if (/uae|united arab emirates|dubai|abu dhabi/.test(lower)) {
    return ['UAE', 'United Arab Emirates', 'AE'];
  }
  if (/saudi|ksa|zatca|saber/.test(lower)) return ['KSA', 'Saudi Arabia', 'SA'];
  if (/germany|european union|eu\b/.test(lower)) {
    return ['EU', 'Germany', 'DE', 'Netherlands', 'France', 'Italy', 'Spain', 'Belgium'];
  }
  if (/global|international|multilateral/.test(lower)) return ['*'];
  return [countryOrBloc];
}

function mapHsPrefixes(hsCodes: string[]): {
  hsPrefixes: string[];
  purposePrefixes?: string[];
  cargoScope: 'physical' | 'service' | 'all';
} {
  const purposeCodes = hsCodes.filter((c) => /^P\d{3,5}$/i.test(c.trim()));
  const isServiceRule =
    purposeCodes.length > 0 || hsCodes.some((c) => /SAC_|IT_SERVICES/i.test(c));
  if (isServiceRule) {
    return {
      hsPrefixes: ['*'],
      purposePrefixes: purposeCodes.length > 0 ? purposeCodes.map((p) => p.slice(0, 3).toUpperCase()) : ['P08'],
      cargoScope: 'service',
    };
  }
  const hasWildcard = hsCodes.some((c) => /^ALL_/i.test(c) || c.trim() === '*');
  if (hasWildcard) {
    const isPhysicalOnly = hsCodes.some((c) => /PHYSICAL/i.test(c));
    return {
      hsPrefixes: ['*'],
      cargoScope: isPhysicalOnly ? 'physical' : 'all',
    };
  }
  const numericPrefixes = Array.from(
    new Set(
      hsCodes.flatMap((c) => {
        const trimmed = c.trim();
        const rangeMatch = trimmed.match(/^(\d{2})\s*-\s*(\d{2})$/);
        if (rangeMatch) {
          const start = Number(rangeMatch[1]);
          const end = Number(rangeMatch[2]);
          if (start <= end && end - start <= 30) {
            const expanded: string[] = [];
            for (let ch = start; ch <= end; ch++) {
              expanded.push(String(ch).padStart(2, '0'));
            }
            return expanded;
          }
        }
        const digits = trimmed.replace(/[^0-9]/g, '');
        return digits.length >= 2 ? [digits] : [];
      })
    )
  );
  return {
    hsPrefixes: numericPrefixes.length > 0 ? numericPrefixes : ['*'],
    cargoScope: 'physical',
  };
}

export function convertDraftPackToCustomsLaws(draft: DraftRulePackDocument): CustomsLawRule[] {
  if (draft.customRulesOverride && draft.customRulesOverride.length > 0) {
    return draft.customRulesOverride.map((r) => ({
      ...r,
      lastUpdated: r.lastUpdated || draft.retrieved_at_utc.slice(0, 10),
      indicativeNotice: r.indicativeNotice || draft.compliance_disclaimer,
    }));
  }

  return draft.draft_rule_pack.map((entry) => {
    const isEgyptImportAcidRule =
      entry.rule_id === 'DRAFT-EG-ECA-ACI-AIR-2026' ||
      (/egypt/i.test(entry.country_or_bloc) && /\baci\b|\bacid\b/i.test(entry.rule_id));
    const isTransitRule =
      entry.jurisdiction_scope === 'transit' ||
      entry.rule_id === 'DRAFT-EG-ECA-TRANSIT-CIRC19-2026' ||
      entry.hs_codes.some((c) => /INDIRECT_TRANSIT/i.test(c));
    const isIntlPhytoRule = entry.rule_id === 'DRAFT-INTL-WCO-IPPC-UN-2026';

    const parsedHs = mapHsPrefixes(entry.hs_codes);
    const hsPrefixes = isIntlPhytoRule
      ? Array.from({ length: 24 }, (_, idx) => String(idx + 1).padStart(2, '0'))
      : parsedHs.hsPrefixes;
    const purposePrefixes = parsedHs.purposePrefixes;
    const cargoScope = isIntlPhytoRule ? 'physical' : parsedHs.cargoScope;

    const countryTokens = mapCountryTokens(entry.country_or_bloc);
    const isOrigin = !isEgyptImportAcidRule && entry.jurisdiction_scope === 'origin';
    const isDest = isEgyptImportAcidRule || entry.jurisdiction_scope === 'destination';
    const jurisdictionRole = isOrigin
      ? 'export'
      : isDest
      ? 'import'
      : 'cross_border';

    const originCountries = isOrigin ? countryTokens : ['*'];
    const destinationCountries = isDest ? countryTokens : ['*'];
    const regimeScope = isEgyptImportAcidRule
      ? (['COMMERCIAL_IMPORT'] as const)
      : isTransitRule
      ? (['TRANSIT'] as const)
      : undefined;

    const isUae12Digit =
      entry.rule_id === 'DRAFT-AE-ICP-12DIGIT-HS-2025' ||
      (/uae|united arab emirates|dubai/i.test(entry.country_or_bloc) &&
        /12-?digit/i.test(entry.summary_of_change));

    const severity: 'critical' | 'warning' | 'info' =
      /mandatory|prohibit|strict|dual-use|definitive|full eu-wide/i.test(entry.summary_of_change)
        ? 'critical'
        : /expand|require|12-digit|purpose code/i.test(entry.summary_of_change)
        ? 'warning'
        : 'info';

    const requiredDocs = mapDocumentTypeNamesToCategories(entry.document_types);
    const titleEn = `${entry.country_or_bloc}: ${entry.authority_name.split('&')[0].trim()} Update (${entry.rule_id})`;
    const countryAr = localizeCountryOrBlocAr(entry.country_or_bloc);
    const authorityShortAr = localizeAuthorityAr(entry.authority_name.split('&')[0].trim());
    const titleAr = `${countryAr}: تحديث ${authorityShortAr}`;

    const hitlNote =
      entry.hitl_review_flags.length > 0
        ? ` HITL Verified Note: ${entry.hitl_review_flags[0]}`
        : '';

    const docTypesAr = entry.document_types.map((d) => localizeDocTypeAr(d)).join('، ');
    const authorityFullAr = localizeAuthorityAr(entry.authority_name);
    const indicativeAr = localizeIndicativeLabelAr(entry.indicative_label);
    const summaryArText =
      entry.summary_of_change_ar && /[\u0600-\u06FF]/.test(entry.summary_of_change_ar)
        ? entry.summary_of_change_ar
        : `تحديث تنظيمي صادر عن ${authorityFullAr} بشأن ${docTypesAr}. يرجى مراجعة النص الرسمي عبر الرابط الموثق قبل التفعيل.`;

    return {
      ruleId: entry.rule_id,
      jurisdiction: `${entry.country_or_bloc} — ${entry.authority_name}`,
      jurisdictionRole,
      decisionRef: `${entry.rule_id} · ${entry.official_url}`,
      titleEn,
      titleAr,
      hsPrefixes,
      purposePrefixes,
      originCountries,
      destinationCountries,
      regimeScope: regimeScope ? [...regimeScope] : undefined,
      cargoScope,
      effectiveDate: entry.effective_date || draft.retrieved_at_utc.slice(0, 10),
      lastUpdated: entry.retrieved_at_utc.slice(0, 10),
      isRecentUpdate: true,
      updateSummaryEn: `${entry.summary_of_change} (${entry.indicative_label})`,
      updateSummaryAr: `${summaryArText} (${indicativeAr})`,
      requiredDocs,
      actionGuidanceEn: `Ensure ${entry.document_types.join(', ')} align with ${entry.authority_name} requirements (${entry.official_url}).${hitlNote}`,
      actionGuidanceAr: `تأكد من استيفاء ${docTypesAr} وفق متطلبات ${authorityFullAr} ومراجعة المرجع الرسمي المرفق قبل الاعتماد.`,
      severity,
      officialUrl: entry.official_url,
      indicativeNotice: entry.indicative_label,
      requiresMinHsDigits: isUae12Digit ? 12 : undefined,
    };
  });
}

function computeEffectiveDateRange(dates: string[]): string {
  const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  if (valid.length === 0) return new Date().toISOString().slice(0, 10);
  if (valid[0] === valid[valid.length - 1]) return valid[0];
  return `${valid[0]} to ${valid[valid.length - 1]}`;
}

export function importRulePackFromJson(
  rawJson: string,
  fileName: string = 'imported-rule-pack.json',
  sourceType: RulePackSourceType = 'Imported JSON Draft'
): DraftRulePackDocument {
  const parsed = JSON.parse(rawJson) as Record<string, unknown> | unknown[];
  const nowIso = new Date().toISOString();

  const dedupeDraftEntries = (items: DraftRuleEntry[]): DraftRuleEntry[] => {
    const byId = new Map<string, DraftRuleEntry>();
    for (const item of items) {
      if (!item || typeof item.rule_id !== 'string' || !item.rule_id.trim()) continue;
      const key = item.rule_id.trim();
      byId.set(key, {
        ...item,
        rule_id: key,
        hs_codes: Array.isArray(item.hs_codes) ? item.hs_codes : ['*'],
        document_types: Array.isArray(item.document_types) ? item.document_types : ['Commercial Invoice'],
        effective_date: item.effective_date || nowIso.slice(0, 10),
        retrieved_at_utc: item.retrieved_at_utc || nowIso,
        indicative_label:
          item.indicative_label ||
          'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
        hitl_review_flags:
          Array.isArray(item.hitl_review_flags) && item.hitl_review_flags.length > 0
            ? item.hitl_review_flags
            : ['Verify official circular text and effective date before activating.'],
        checksum_or_source_hash:
          item.checksum_or_source_hash || computeCanonicalDigest(JSON.stringify(item)),
      });
    }
    return Array.from(byId.values());
  };

  // Case 1: Draft Rule Pack envelope ({ draft_rule_pack: [...] })
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.draft_rule_pack)) {
    const entries = dedupeDraftEntries(parsed.draft_rule_pack as DraftRuleEntry[]);
    if (entries.length === 0) {
      throw new Error('Draft rule pack JSON has an empty or invalid draft_rule_pack array.');
    }
    const effectiveDates = entries.map((e) => e.effective_date);
    return {
      id: `draft-${computeCanonicalDigest(rawJson)}`,
      version:
        typeof parsed.version === 'string' && parsed.version.trim()
          ? parsed.version.trim()
          : `v${nowIso.slice(0, 10).replace(/-/g, '.')}-draft`,
      status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
      auto_activated: false,
      sourceType,
      fileName,
      importedAt: nowIso,
      retrieved_at_utc:
        typeof parsed.retrieved_at_utc === 'string' ? parsed.retrieved_at_utc : nowIso,
      effectiveDateRange: computeEffectiveDateRange(effectiveDates),
      compliance_disclaimer:
        typeof parsed.compliance_disclaimer === 'string'
          ? parsed.compliance_disclaimer
          : 'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      corridor_scope:
        (parsed.corridor_scope as DraftRulePackDocument['corridor_scope']) ?? undefined,
      draft_rule_pack: entries,
      source_verification_log: Array.isArray(parsed.source_verification_log)
        ? (parsed.source_verification_log as DraftRulePackDocument['source_verification_log'])
        : [],
    };
  }

  // Case 2: Normalize { rules: [...] }, { laws: [...] }, top-level array, or single rule object
  let candidateList: unknown[];
  if (Array.isArray(parsed)) {
    candidateList = parsed;
  } else if (parsed && Array.isArray(parsed.rules)) {
    candidateList = parsed.rules;
  } else if (parsed && Array.isArray(parsed.laws)) {
    candidateList = parsed.laws;
  } else {
    candidateList = [parsed];
  }

  if (candidateList.length === 0) {
    throw new Error('Imported JSON contains no rules.');
  }

  const first = candidateList[0] as Record<string, unknown>;
  if (first && typeof first.rule_id === 'string') {
    const entries = dedupeDraftEntries(candidateList as DraftRuleEntry[]);
    if (entries.length === 0) {
      throw new Error('Imported JSON contains no valid rule_id entries.');
    }
    const metaVersion =
      !Array.isArray(parsed) && typeof parsed.version === 'string' && parsed.version.trim()
        ? parsed.version.trim()
        : `v${nowIso.slice(0, 10).replace(/-/g, '.')}-json`;
    return {
      id: `draft-${computeCanonicalDigest(rawJson)}`,
      version: metaVersion,
      status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
      auto_activated: false,
      sourceType,
      fileName,
      importedAt: nowIso,
      retrieved_at_utc: nowIso,
      effectiveDateRange: computeEffectiveDateRange(entries.map((e) => e.effective_date)),
      compliance_disclaimer:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      draft_rule_pack: entries,
      source_verification_log: [],
    };
  }

  const validCustomsRules = (candidateList as CustomsLawRule[]).filter(
    (r) => r && typeof r.ruleId === 'string' && typeof r.titleEn === 'string'
  );
  if (validCustomsRules.length > 0) {
    const dedupedByRuleId = new Map<string, CustomsLawRule>();
    for (const r of validCustomsRules) {
      dedupedByRuleId.set(r.ruleId.trim(), r);
    }
    const customRules = Array.from(dedupedByRuleId.values());
    const entries: DraftRuleEntry[] = customRules.map((r) => ({
      rule_id: r.ruleId,
      jurisdiction_scope:
        r.jurisdictionRole === 'export'
          ? 'origin'
          : r.jurisdictionRole === 'import'
          ? 'destination'
          : 'international',
      country_or_bloc: r.destinationCountries.join(', ') || r.jurisdiction,
      authority_name: r.jurisdiction,
      official_url: r.officialUrl || 'https://customs.gov.eg',
      hs_codes: r.hsPrefixes,
      document_types: r.requiredDocs,
      effective_date: r.effectiveDate,
      retrieved_at_utc: nowIso,
      summary_of_change: r.updateSummaryEn,
      summary_of_change_ar: r.updateSummaryAr,
      indicative_label:
        r.indicativeNotice ||
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'medium',
      checksum_or_source_hash: computeCanonicalDigest(JSON.stringify(r)),
      hitl_review_flags: [
        `Imported from local JSON (${fileName}); human compliance officer must confirm rule scope and effective date prior to activation.`,
      ],
    }));

    return {
      id: `draft-${computeCanonicalDigest(rawJson)}`,
      version: `v${nowIso.slice(0, 10).replace(/-/g, '.')}-json`,
      status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
      auto_activated: false,
      sourceType,
      fileName,
      importedAt: nowIso,
      retrieved_at_utc: nowIso,
      effectiveDateRange: computeEffectiveDateRange(customRules.map((r) => r.effectiveDate)),
      compliance_disclaimer:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      draft_rule_pack: entries,
      source_verification_log: [],
      customRulesOverride: customRules,
    };
  }

  throw new Error(
    'Unrecognized JSON rule pack format. Expected draft_rule_pack, rules array, or CustomsLawRule objects.'
  );
}

export function importRulePackFromPdfText(
  rawText: string,
  fileName: string = 'local-circular-draft.pdf'
): DraftRulePackDocument {
  const cleaned = rawText.replace(/\s+/g, ' ').trim();
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  // Detect effective date, HS codes, country, and circular ref from PDF text
  const dateMatch = cleaned.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const effectiveDate = dateMatch?.[1] || todayIso;

  const hsMatches = Array.from(
    new Set(
      Array.from(cleaned.matchAll(/\b(\d{4}(?:\.\d{2}(?:\.\d{2,4})?)?)\b/g))
        .map((m) => m[1])
        .filter((code) => !/^20\d{2}$/.test(code))
    )
  ).slice(0, 8);

  const countryMatch = cleaned.match(
    /\b(Egypt|UAE|United Arab Emirates|Saudi Arabia|KSA|Germany|European Union|EU|India)\b/i
  );
  const country = countryMatch ? countryMatch[1] : 'International / Bilateral';

  const circularMatch = cleaned.match(
    /\b(?:Circular|Decree|Notice|Decision|Regulation)\s*(?:No\.?\s*)?([A-Z0-9\/-]{2,18})/i
  );
  const ruleSuffix = circularMatch?.[1]?.replace(/[^A-Z0-9]/gi, '').toUpperCase() || '01';
  const ruleId = `PDF-DRAFT-${country.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase() || 'INTL'}-${ruleSuffix}`;

  const docTypes: string[] = ['Commercial Invoice'];
  if (/saber|scoc|pcoc/i.test(cleaned)) docTypes.push('SASO SABER SCoC');
  if (/acid|aci|nafeza/i.test(cleaned)) docTypes.push('Pre-Arrival Customs Declaration (ACI / ACID)');
  if (/eur\.?1|rex/i.test(cleaned)) docTypes.push('EUR.1 / REX Origin Declaration');
  if (/phyto|ispm/i.test(cleaned)) docTypes.push('Phytosanitary Certificate');
  if (/origin/i.test(cleaned)) docTypes.push('Certificate of Origin');

  const snippet = cleaned.slice(0, 320) || `Local PDF draft imported from ${fileName}.`;

  const entry: DraftRuleEntry = {
    rule_id: ruleId,
    jurisdiction_scope: /export|origin|nafeza|rbi/i.test(cleaned)
      ? 'origin'
      : /import|destination|zatca|saber|ics2|dubai|uae|germany/i.test(cleaned)
      ? 'destination'
      : 'international',
    country_or_bloc: country,
    authority_name: `Local PDF Circular Draft (${fileName})`,
    official_url: 'https://www.wcoomd.org',
    hs_codes: hsMatches.length > 0 ? hsMatches : ['*'],
    document_types: docTypes,
    effective_date: effectiveDate,
    retrieved_at_utc: nowIso,
    summary_of_change: snippet,
    indicative_label:
      'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
    confidence_level: 'medium',
    checksum_or_source_hash: computeCanonicalDigest(rawText || fileName),
    hitl_review_flags: [
      `Extracted from local PDF "${fileName}" — human reviewer MUST verify circular number, HS codes (${hsMatches.join(', ') || 'wildcard'}), and official authority URL before activation.`,
    ],
  };

  return {
    id: `draft-pdf-${computeCanonicalDigest(fileName + rawText)}`,
    version: `v${todayIso.replace(/-/g, '.')}-pdf-draft`,
    status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
    auto_activated: false,
    sourceType: 'Local PDF Draft',
    fileName,
    importedAt: nowIso,
    retrieved_at_utc: nowIso,
    effectiveDateRange: effectiveDate,
    compliance_disclaimer:
      'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
    draft_rule_pack: [entry],
    source_verification_log: [
      {
        jurisdiction: country,
        authority: `Local PDF Upload (${fileName})`,
        canonical_urls: [],
        verification_status: 'requires_manual_circular_check',
        notes: 'Parsed offline from local PDF document; awaiting human approval.',
      },
    ],
  };
}

export async function importRulePackFromPdfFile(file: File): Promise<DraftRulePackDocument> {
  const buf = await file.arrayBuffer();
  const pages = await extractPdfPagesText(buf);
  const fullText = pages.join('\n').trim();
  if (!fullText) {
    return importRulePackFromPdfText(
      `Local scanned PDF circular "${file.name}" (${file.size} bytes) — no embedded text stream extracted; manual review required.`,
      file.name
    );
  }
  return importRulePackFromPdfText(fullText, file.name);
}

export function markDraftFlagsInspected(state: RulePackManagerState): RulePackManagerState {
  const next: RulePackManagerState = {
    ...state,
    lastFlagsInspectedAt: new Date().toISOString(),
  };
  persistRulePackState(next);
  return next;
}

export function stageDraftRulePack(
  state: RulePackManagerState,
  draft: DraftRulePackDocument,
  mergeExisting: boolean = false
): RulePackManagerState {
  let finalDraft: DraftRulePackDocument = {
    ...draft,
    status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
    auto_activated: false,
  };

  if (mergeExisting && state.draftPack) {
    const byId = new Map<string, DraftRuleEntry>();
    for (const prevRule of state.draftPack.draft_rule_pack) {
      byId.set(prevRule.rule_id, prevRule);
    }
    for (const incomingRule of draft.draft_rule_pack) {
      byId.set(incomingRule.rule_id, incomingRule);
    }
    const mergedEntries = Array.from(byId.values());

    const mergedCustomById = new Map<string, CustomsLawRule>();
    for (const prevCustom of state.draftPack.customRulesOverride ?? []) {
      mergedCustomById.set(prevCustom.ruleId, prevCustom);
    }
    for (const incomingCustom of draft.customRulesOverride ?? []) {
      mergedCustomById.set(incomingCustom.ruleId, incomingCustom);
    }

    const mergedLogsByKey = new Map(
      state.draftPack.source_verification_log.map((s) => [`${s.jurisdiction}|${s.authority}`, s])
    );
    for (const log of draft.source_verification_log) {
      mergedLogsByKey.set(`${log.jurisdiction}|${log.authority}`, log);
    }

    finalDraft = {
      ...finalDraft,
      draft_rule_pack: mergedEntries,
      source_verification_log: Array.from(mergedLogsByKey.values()),
      customRulesOverride:
        mergedCustomById.size > 0 ? Array.from(mergedCustomById.values()) : undefined,
      effectiveDateRange: computeEffectiveDateRange(mergedEntries.map((e) => e.effective_date)),
    };
  }

  const next: RulePackManagerState = {
    ...state,
    draftPack: finalDraft,
    lastFlagsInspectedAt: null,
  };
  persistRulePackState(next);
  return next;
}

export function approveAndActivateDraftPack(
  state: RulePackManagerState,
  actorRole: OperatorRole
): {
  nextState: RulePackManagerState;
  activatedPack: ActiveRulePackMetadata;
  addedOrUpdatedCount: number;
} {
  if (!state.draftPack) {
    throw new Error('No inactive draft rule pack is staged for approval.');
  }
  const draft = state.draftPack;
  const converted = convertDraftPackToCustomsLaws(draft);

  const byId = new Map<string, CustomsLawRule>();
  state.activeLaws.forEach((r) => byId.set(r.ruleId, r));
  let addedOrUpdatedCount = 0;
  for (const rule of converted) {
    byId.set(rule.ruleId, rule);
    addedOrUpdatedCount += 1;
  }
  const nextLaws = Array.from(byId.values());

  const snapshot = {
    meta: { ...state.activePack },
    laws: state.activeLaws.map((l) => ({ ...l })),
  };

  const nextSourceType: RulePackSourceType =
    draft.sourceType === 'Imported JSON Draft' ? 'Approved Draft JSON' : draft.sourceType;

  const activatedPack: ActiveRulePackMetadata = {
    packId: draft.id,
    version: draft.version,
    effectiveDateRange: draft.effectiveDateRange,
    sourceType: nextSourceType,
    activatedAt: new Date().toISOString(),
    activatedByRole: actorRole,
    ruleCount: nextLaws.length,
    checksumOrDigest: computeCanonicalDigest(JSON.stringify(converted)),
  };

  const nextState: RulePackManagerState = {
    ...state,
    activePack: activatedPack,
    activeLaws: nextLaws,
    rollbackHistory: [snapshot, ...state.rollbackHistory].slice(0, 10),
  };

  persistRulePackState(nextState);
  return { nextState, activatedPack, addedOrUpdatedCount };
}

export function rollbackToPreviousPack(state: RulePackManagerState): {
  nextState: RulePackManagerState;
  restoredPack: ActiveRulePackMetadata;
} {
  if (state.rollbackHistory.length === 0) {
    throw new Error('No previous rule pack snapshot available for rollback.');
  }
  const [latestSnapshot, ...remainingHistory] = state.rollbackHistory;
  const restoredPack: ActiveRulePackMetadata = {
    ...latestSnapshot.meta,
  };

  const nextState: RulePackManagerState = {
    ...state,
    activePack: restoredPack,
    activeLaws: latestSnapshot.laws.map((l) => ({ ...l })),
    rollbackHistory: remainingHistory,
  };

  persistRulePackState(nextState);
  return { nextState, restoredPack };
}
