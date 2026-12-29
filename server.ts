import 'dotenv/config';
import { createHash } from 'crypto';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  buildCorridorSearchQueries,
  crossAuditKeylessItems,
  getAllPortalsByRegion,
  type KeylessAuditCandidateRule,
  type KeylessPortalStatus,
  parseRssOrAtomXml,
  type PortalRegion,
  selectPortalsForCorridor,
  selectRssFeedsForCorridor,
} from './src/utils/keylessAuditCore.ts';
import {
  buildSanctionsSnapshot,
  parseOfacSdnCsv,
  parseOpenSanctionsCsv,
  type SanctionsSnapshot,
} from './src/utils/sanctionsScreening.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL = 'gemini-helium';
const KEYLESS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_FEED_BYTES = 1_000_000; // 1 MB safety cap per fetched RSS feed
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CORRIDOR_COOLDOWN_MS = 8 * 1000; // 8 seconds anti-spam cooldown per corridor
const ALLOWED_CATEGORIES = new Set([
  'commercial_invoice',
  'packing_list',
  'bill_of_lading',
  'certificate_of_origin',
  'saber_conformity',
  'eur1_rex_declaration',
  'phytosanitary_cert',
  'customs_declaration',
]);

type GroundedCitation = {
  url: string;
  title: string;
  domain: string;
  isOfficialDomain: boolean;
};

type VerifySyncRequest = {
  originCountry?: string;
  destinationCountry?: string;
  originPort?: string;
  destinationPort?: string;
  hsCode?: string;
  purposeCode?: string;
  tradeRegime?: string;
  isServiceInvoice?: boolean;
  goodsDescription?: string;
  docCategories?: string[];
  existingRuleIds?: string[];
  language?: 'ar' | 'en';
  forceRefresh?: boolean;
  mode?: 'keyless' | 'auto' | 'gemini';
};

type Stage1Candidate = {
  ruleId?: string;
  jurisdiction?: string;
  jurisdictionRole?: string;
  decisionRef?: string;
  titleEn?: string;
  titleAr?: string;
  hsPrefixes?: string[];
  destinationCountries?: string[];
  originCountries?: string[];
  cargoScope?: string;
  effectiveDate?: string;
  lastUpdated?: string;
  updateSummaryEn?: string;
  updateSummaryAr?: string;
  requiredDocs?: string[];
  actionGuidanceEn?: string;
  actionGuidanceAr?: string;
  severity?: string;
  claimedUrls?: string[];
};

type Stage2AuditDecision = {
  ruleId?: string;
  verdict?: string;
  confidence?: string;
  supportingUrls?: string[];
  auditNoteEn?: string;
  auditNoteAr?: string;
  correctedEffectiveDate?: string;
  correctedDecisionRef?: string;
};

type VerifiedRuleResult = {
  ruleId: string;
  jurisdiction: string;
  jurisdictionRole: 'export' | 'import' | 'cross_border';
  decisionRef: string;
  titleEn: string;
  titleAr: string;
  hsPrefixes: string[];
  originCountries: string[];
  destinationCountries: string[];
  cargoScope: 'physical' | 'service' | 'all';
  effectiveDate: string;
  lastUpdated: string;
  isRecentUpdate: boolean;
  updateSummaryEn: string;
  updateSummaryAr: string;
  requiredDocs: string[];
  actionGuidanceEn: string;
  actionGuidanceAr: string;
  severity: 'critical' | 'warning' | 'info';
  officialUrl: string;
  verificationStatus: 'verified_multi_source' | 'verified_official';
  verifiedCitations: GroundedCitation[];
  sourceCount: number;
  officialDomainCount: number;
  verificationNoteEn: string;
  verificationNoteAr: string;
  auditedAt: string;
  syncSource: 'gemini_search_grounded' | 'keyless_official_feeds';
};

type VerifySyncResponse = {
  corridorKey: string;
  auditedAt: string;
  cached: boolean;
  engineUsed: 'gemini_search_grounded' | 'keyless_official_feeds';
  fallbackReason?: string;
  totalSearchedCandidates: number;
  verifiedCount: number;
  filteredOutCount: number;
  uniqueSources: GroundedCitation[];
  portalChecks?: KeylessPortalStatus[];
  auditSummaryEn: string;
  auditSummaryAr: string;
  verifiedRules: Array<VerifiedRuleResult | KeylessAuditCandidateRule>;
};

const syncCache = new Map<string, { expiresAt: number; payload: VerifySyncResponse }>();
const lastRunByCorridor = new Map<string, number>();
const feedConditionalCache = new Map<
  string,
  { etag?: string; lastModified?: string; contentHash: string; xml: string; fetchedAt: number }
>();

async function fetchBoundedText(url: string, timeoutMs = 6500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const cachedFeed = feedConditionalCache.get(url);
  try {
    const reqHeaders: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 TradeFlowCompliance/1.0',
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.1',
    };
    if (cachedFeed?.etag) reqHeaders['If-None-Match'] = cachedFeed.etag;
    if (cachedFeed?.lastModified) reqHeaders['If-Modified-Since'] = cachedFeed.lastModified;

    const resp = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: reqHeaders,
    });
    if (resp.status === 304 && cachedFeed) {
      feedConditionalCache.set(url, { ...cachedFeed, fetchedAt: Date.now() });
      return cachedFeed.xml;
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const reader = resp.body?.getReader();
    let xml = '';
    if (!reader) {
      xml = (await resp.text()).slice(0, MAX_FEED_BYTES);
    } else {
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > MAX_FEED_BYTES) break;
          chunks.push(value);
        }
      }
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        const sliceLen = Math.min(c.byteLength, merged.byteLength - offset);
        merged.set(c.subarray(0, sliceLen), offset);
        offset += sliceLen;
      }
      xml = new TextDecoder('utf-8', { fatal: false }).decode(merged);
    }
    const contentHash = createHash('sha256').update(xml).digest('hex');
    feedConditionalCache.set(url, {
      etag: resp.headers.get('etag') || undefined,
      lastModified: resp.headers.get('last-modified') || undefined,
      contentHash,
      xml: cachedFeed?.contentHash === contentHash ? cachedFeed.xml : xml,
      fetchedAt: Date.now(),
    });
    return xml;
  } finally {
    clearTimeout(timer);
  }
}

async function checkOfficialPortal(
  target: {
    id: string;
    nameEn: string;
    nameAr: string;
    url: string;
    domain: string;
    region: PortalRegion;
    role: 'export' | 'import' | 'cross_border';
  },
  checkedAt: string
): Promise<KeylessPortalStatus> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const resp = await fetch(target.url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 TradeFlowCompliance/1.0' },
    });
    // Cancel body immediately — we only need reachability status
    try {
      await resp.body?.cancel();
    } catch {
      // ignore cancel errors
    }
    return {
      id: target.id,
      nameEn: target.nameEn,
      nameAr: target.nameAr,
      url: target.url,
      domain: target.domain,
      region: target.region,
      role: target.role,
      reachable: resp.status >= 200 && resp.status < 400,
      httpStatus: resp.status,
      checkedAt,
    };
  } catch {
    return {
      id: target.id,
      nameEn: target.nameEn,
      nameAr: target.nameAr,
      url: target.url,
      domain: target.domain,
      region: target.region,
      role: target.role,
      reachable: false,
      httpStatus: null,
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStructuredGovernmentRules(
  input: {
    originCountry: string;
    destinationCountry: string;
    hsCode: string;
    isServiceInvoice: boolean;
  },
  auditedAt: string
): Promise<KeylessAuditCandidateRule[]> {
  const results: KeylessAuditCandidateRule[] = [];
  const corridorText = `${input.originCountry} ${input.destinationCountry}`.toLowerCase();
  const isUsCorridor = /\bunited states\b|\busa\b|\bu\.s\.\b|\bamerica\b|\bmiami\b|\bnew york\b|\blos angeles\b/.test(
    corridorText
  );
  const isUkOrEuCorridor = /\bunited kingdom\b|\buk\b|\bbritain\b|\bgreat britain\b|\beurope\b|\beu\b|\bgermany\b|\bfrance\b|\bnetherlands\b/.test(
    corridorText
  );
  const hsDigits = (input.hsCode || '').replace(/[^0-9]/g, '');

  const tasks: Array<Promise<KeylessAuditCandidateRule[]>> = [];

  // 1. US Federal Register API (free, keyless, official structured CBP rules)
  if (isUsCorridor || !input.isServiceInvoice) {
    tasks.push(
      (async () => {
        const limit = isUsCorridor ? 3 : 2;
        const url = `https://www.federalregister.gov/api/v1/documents.json?conditions%5Bagencies%5D%5B%5D=u-s-customs-and-border-protection&conditions%5Btype%5D%5B%5D=RULE&per_page=${limit}&order=newest`;
        try {
          const resp = await fetch(url, {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              'User-Agent': 'TradeFlowAgentPro/1.0 (+official-structured-tariff-sync)',
            },
            signal: AbortSignal.timeout(5000),
          });
          if (!resp.ok) return [];
          const data = (await resp.json()) as {
            results?: Array<{
              document_number?: string;
              title?: string;
              abstract?: string;
              publication_date?: string;
              effective_on?: string | null;
              html_url?: string;
            }>;
          };
          const items = Array.isArray(data.results) ? data.results : [];
          return items
            .filter((it) => it.document_number && it.title && it.html_url && /^https:\/\/www\.federalregister\.gov\//.test(it.html_url))
            .map((it): KeylessAuditCandidateRule => {
              const docNum = sanitizeText(it.document_number, 60);
              const title = sanitizeText(it.title, 200);
              const abstractText = sanitizeText(it.abstract || '', 360);
              const pubDate = /^\d{4}-\d{2}-\d{2}$/.test(it.publication_date || '')
                ? String(it.publication_date)
                : auditedAt.slice(0, 10);
              const effDate = /^\d{4}-\d{2}-\d{2}$/.test(it.effective_on || '')
                ? String(it.effective_on)
                : pubDate;
              const safeUrl = String(it.html_url);

              return {
                ruleId: `US-FR-${docNum}`,
                jurisdiction: 'United States — U.S. Customs and Border Protection (CBP)',
                jurisdictionRole: isUsCorridor ? 'import' : 'cross_border',
                decisionRef: `Federal Register Doc. ${docNum}`,
                titleEn: title,
                titleAr: `الولايات المتحدة — قرار الجمارك وحماية الحدود الأمريكية (CBP): مرجع ${docNum}`,
                hsPrefixes: ['*'],
                originCountries: ['*'],
                destinationCountries: isUsCorridor ? ['United States'] : ['*'],
                cargoScope: 'all',
                effectiveDate: effDate,
                lastUpdated: pubDate,
                isRecentUpdate: true,
                updateSummaryEn: abstractText
                  ? `${abstractText} (Source: U.S. Federal Register / CBP, Doc. ${docNum})`
                  : `Official CBP final rule published on ${pubDate} (effective ${effDate}) via U.S. Federal Register.`,
                updateSummaryAr: `صادر عن إدارة الجمارك وحماية الحدود الأمريكية (CBP) — الولايات المتحدة: قرار رسمي موثق برقم ${docNum} نُشر بتاريخ ${pubDate} ويسري بتاريخ ${effDate}. يرجى مراجعة النص الرسمي الكامل عبر بوابة Federal Register.`,
                requiredDocs: ['commercial_invoice', 'customs_declaration'],
                actionGuidanceEn: 'Verify applicability of this CBP rule against shipment HS code and entry filing via federalregister.gov.',
                actionGuidanceAr: 'تحقق من انطباق هذا القرار الأمريكي الصادر عن CBP على رمز النظام المنسق (HS) للشحنة عبر الرابط الرسمي.',
                severity: isUsCorridor ? 'warning' : 'info',
                officialUrl: safeUrl,
                verificationStatus: 'verified_official',
                verifiedCitations: [
                  {
                    url: safeUrl,
                    title: `Federal Register ${docNum}: ${title}`,
                    domain: 'federalregister.gov',
                    isOfficialDomain: true,
                  },
                ],
                sourceCount: 1,
                officialDomainCount: 1,
                verificationNoteEn: 'Structured JSON verified directly from U.S. Federal Register API (CBP).',
                verificationNoteAr: 'بيانات مهيكلة موثقة مباشرةً من واجهة السجل الفيدرالي الأمريكي الرسمية (Federal Register API / CBP).',
                auditedAt,
                syncSource: 'keyless_official_feeds',
              };
            });
        } catch {
          return [];
        }
      })()
    );
  }

  // 2. UK Trade Tariff API (free, keyless, official structured HS4 heading & declarable subheadings)
  if (!input.isServiceInvoice && hsDigits.length >= 4 && (isUkOrEuCorridor || hsDigits.length >= 6)) {
    const hs4 = hsDigits.slice(0, 4);
    if (/^\d{4}$/.test(hs4)) {
      tasks.push(
        (async () => {
          const url = `https://www.trade-tariff.service.gov.uk/api/v2/headings/${hs4}`;
          try {
            const resp = await fetch(url, {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                'User-Agent': 'TradeFlowAgentPro/1.0 (+official-structured-tariff-sync)',
              },
              signal: AbortSignal.timeout(5000),
            });
            if (!resp.ok) return [];
            const payload = (await resp.json()) as {
              data?: {
                attributes?: {
                  goods_nomenclature_item_id?: string;
                  description?: string;
                  description_plain?: string;
                  validity_start_date?: string;
                };
                relationships?: {
                  commodities?: { data?: unknown[] };
                };
              };
            };
            const attrs = payload.data?.attributes;
            const rawDesc = attrs?.description_plain || attrs?.description;
            if (!rawDesc) return [];
            const cleanCode = sanitizeText(attrs?.goods_nomenclature_item_id || hs4, 12);
            const cleanDesc = sanitizeText(String(rawDesc).replace(/<[^>]*>/g, ' '), 240);
            const commodityCount = Array.isArray(payload.data?.relationships?.commodities?.data)
              ? payload.data!.relationships!.commodities!.data!.length
              : 0;
            const validStart =
              typeof attrs?.validity_start_date === 'string' &&
              /^\d{4}-\d{2}-\d{2}/.test(attrs.validity_start_date)
                ? attrs.validity_start_date.slice(0, 10)
                : auditedAt.slice(0, 10);
            const safeUrl = `https://www.trade-tariff.service.gov.uk/headings/${hs4}`;

            return [
              {
                ruleId: `UK-TARIFF-${hs4}`,
                jurisdiction: 'United Kingdom — HM Revenue & Customs (HMRC / UK Trade Tariff)',
                jurisdictionRole: isUkOrEuCorridor ? 'import' : 'cross_border',
                decisionRef: `UK Trade Tariff Heading ${hs4}`,
                titleEn: `UK Trade Tariff — HS ${hs4} (${commodityCount} tariff lines): ${cleanDesc}`,
                titleAr: `المملكة المتحدة — تعريفة الجمارك البريطانية (HMRC): بند ${hs4} (${commodityCount} فرع تعريفة)`,
                hsPrefixes: [hs4],
                originCountries: ['*'],
                destinationCountries: isUkOrEuCorridor ? ['United Kingdom'] : ['*'],
                cargoScope: 'physical',
                effectiveDate: validStart,
                lastUpdated: auditedAt.slice(0, 10),
                isRecentUpdate: false,
                updateSummaryEn: `Official UK Trade Tariff heading ${hs4} (${cleanCode}) covers ${commodityCount} subheading/commodity code(s): ${cleanDesc}.`,
                updateSummaryAr: `صادر عن مصلحة الضرائب والجمارك البريطانية (HMRC) — المملكة المتحدة: يغطي البند الجمركي ${hs4} عدد ${commodityCount} رمز تعريفة فرعي. راجع التفصيل الرسمي ونسب الرسوم عبر بوابة GOV.UK.`,
                requiredDocs: ['commercial_invoice', 'certificate_of_origin'],
                actionGuidanceEn: 'Inspect duty rates, VAT, and origin controls for this HS heading on GOV.UK Trade Tariff.',
                actionGuidanceAr: 'راجع الرسوم الجمركية وشروط المنشأ والرقابة لهذا البند عبر بوابة GOV.UK الرسمية.',
                severity: 'info',
                officialUrl: safeUrl,
                verificationStatus: 'verified_official',
                verifiedCitations: [
                  {
                    url: safeUrl,
                    title: `UK Trade Tariff — HS Heading ${hs4}`,
                    domain: 'trade-tariff.service.gov.uk',
                    isOfficialDomain: true,
                  },
                ],
                sourceCount: 1,
                officialDomainCount: 1,
                verificationNoteEn: 'Structured JSON verified directly from UK Trade Tariff API (GOV.UK / HMRC).',
                verificationNoteAr: 'بيانات تعريفة مهيكلة موثقة مباشرةً من واجهة التعريفة الجمركية البريطانية الرسمية (GOV.UK / HMRC).',
                auditedAt,
                syncSource: 'keyless_official_feeds',
              },
            ];
          } catch {
            return [];
          }
        })()
      );

      // 3. EU CN/TARIC-aligned Trade Tariff API (free, keyless, Northern Ireland XI mirror)
      tasks.push(
        (async () => {
          const xiUrl = `https://www.trade-tariff.service.gov.uk/xi/api/v2/headings/${hs4}`;
          try {
            const resp = await fetch(xiUrl, {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                'User-Agent': 'TradeFlowAgentPro/1.0 (+official-structured-taric-sync)',
              },
              signal: AbortSignal.timeout(5000),
            });
            if (!resp.ok) return [];
            const payload = (await resp.json()) as {
              data?: {
                attributes?: {
                  goods_nomenclature_item_id?: string;
                  description?: string;
                  description_plain?: string;
                  validity_start_date?: string;
                };
                relationships?: {
                  commodities?: { data?: unknown[] };
                };
              };
            };
            const attrs = payload.data?.attributes;
            const rawDesc = attrs?.description_plain || attrs?.description;
            if (!rawDesc) return [];
            const cleanDesc = sanitizeText(String(rawDesc).replace(/<[^>]*>/g, ' '), 240);
            const commodityCount = Array.isArray(payload.data?.relationships?.commodities?.data)
              ? payload.data!.relationships!.commodities!.data!.length
              : 0;
            const validStart =
              typeof attrs?.validity_start_date === 'string' &&
              /^\d{4}-\d{2}-\d{2}/.test(attrs.validity_start_date)
                ? attrs.validity_start_date.slice(0, 10)
                : auditedAt.slice(0, 10);
            const safeUrl = `https://www.trade-tariff.service.gov.uk/xi/headings/${hs4}`;

            return [
              {
                ruleId: `EU-TARIC-${hs4}`,
                jurisdiction: 'European Union (TARIC / XI) — EU CN/TARIC Aligned Tariff',
                jurisdictionRole: isUkOrEuCorridor ? 'import' : 'cross_border',
                decisionRef: `EU TARIC Heading ${hs4}`,
                titleEn: `EU TARIC-Aligned Tariff — HS ${hs4} (${commodityCount} CN lines): ${cleanDesc}`,
                titleAr: `الاتحاد الأوروبي (TARIC) — التعريفة الجمركية المتوافقة: بند ${hs4} (${commodityCount} فرع تعريفة)`,
                hsPrefixes: [hs4],
                originCountries: ['*'],
                destinationCountries: isUkOrEuCorridor ? ['European Union', 'Germany'] : ['*'],
                cargoScope: 'physical',
                effectiveDate: validStart,
                lastUpdated: auditedAt.slice(0, 10),
                isRecentUpdate: false,
                updateSummaryEn: `EU CN/TARIC-aligned heading ${hs4} covers ${commodityCount} subheading code(s) for European customs entry checks.`,
                updateSummaryAr: `صادر عن مرجع التعريفة الجمركية الأوروبية المتوافقة (TARIC / XI): يغطي البند الجمركي ${hs4} عدد ${commodityCount} رمز CN فرعي لمتطلبات الدخول الأوروبي.`,
                requiredDocs: ['commercial_invoice', 'eur1_rex_declaration'],
                actionGuidanceEn: 'Verify EU TARIC duty measures, dual-use controls, and REX/EUR.1 origin eligibility.',
                actionGuidanceAr: 'راجع إجراءات TARIC الأوروبية وشروط المنشأ التفضيلي (REX / EUR.1) قبل الشحن لأوروبا.',
                severity: 'info',
                officialUrl: safeUrl,
                verificationStatus: 'verified_official',
                verifiedCitations: [
                  {
                    url: safeUrl,
                    title: `EU TARIC / XI — HS Heading ${hs4}`,
                    domain: 'trade-tariff.service.gov.uk',
                    isOfficialDomain: true,
                  },
                ],
                sourceCount: 1,
                officialDomainCount: 1,
                verificationNoteEn: 'Structured JSON verified directly from EU TARIC-aligned Trade Tariff API (XI).',
                verificationNoteAr: 'بيانات تعريفة أوروبية مهيكلة موثقة مباشرةً من واجهة التعريفة المتوافقة مع TARIC (XI).',
                auditedAt,
                syncSource: 'keyless_official_feeds',
              },
            ];
          } catch {
            return [];
          }
        })()
      );
    }
  }

  const settled = await Promise.allSettled(tasks);
  for (const s of settled) {
    if (s.status === 'fulfilled' && s.value.length > 0) {
      results.push(...s.value);
    }
  }
  return results;
}

async function runKeylessOfficialSourceAudit(input: {
  corridorKey: string;
  originCountry: string;
  destinationCountry: string;
  hsCode: string;
  purposeCode: string;
  tradeRegime: string;
  isServiceInvoice: boolean;
  fallbackReason?: string;
}): Promise<VerifySyncResponse> {
  const auditedAt = new Date().toISOString();
  const officialFeeds = selectRssFeedsForCorridor(input.originCountry, input.destinationCountry);
  const searchQueries = buildCorridorSearchQueries({
    originCountry: input.originCountry,
    destinationCountry: input.destinationCountry,
    hsCode: input.hsCode,
    purposeCode: input.purposeCode,
    tradeRegime: input.tradeRegime,
    isServiceInvoice: input.isServiceInvoice,
  });
  const portalTargets = selectPortalsForCorridor(input.originCountry, input.destinationCountry);

  // Fetch structured official govt APIs + allow-listed RSS feeds + live search queries + portal checks in parallel
  const [structuredRules, officialFeedResults, searchFeedResults, portalChecks] = await Promise.all([
    fetchStructuredGovernmentRules(input, auditedAt),
    Promise.allSettled(
      officialFeeds.map(async (f) => {
        const xml = await fetchBoundedText(f.url);
        return parseRssOrAtomXml(xml, {
          feedId: f.id,
          defaultDomain: f.domain,
          isOfficialFeed: true,
        });
      })
    ),
    Promise.allSettled(
      searchQueries.map(async (q) => {
        const xml = await fetchBoundedText(q.url);
        return parseRssOrAtomXml(xml, {
          feedId: q.id,
          defaultDomain: 'news.google.com',
          isOfficialFeed: false,
        });
      })
    ),
    Promise.all(portalTargets.map((p) => checkOfficialPortal(p, auditedAt))),
  ]);

  const allItems = [];
  let feedsSucceeded = 0;
  for (const r of [...officialFeedResults, ...searchFeedResults]) {
    if (r.status === 'fulfilled') {
      feedsSucceeded += 1;
      allItems.push(...r.value);
    }
  }

  const auditOut = crossAuditKeylessItems(allItems, {
    originCountry: input.originCountry,
    destinationCountry: input.destinationCountry,
    hsCode: input.hsCode,
    tradeRegime: input.tradeRegime,
    isServiceInvoice: input.isServiceInvoice,
    auditedAt,
  });

  // Merge structured government API rules ahead of RSS notices, deduplicating by ruleId/decisionRef/url
  const combinedRules: KeylessAuditCandidateRule[] = [];
  const seenRuleRefs = new Set<string>();
  for (const rule of [...structuredRules, ...auditOut.verifiedRules]) {
    const keyId = rule.ruleId.toUpperCase();
    const keyUrl = normalizeUrlForCompare(rule.officialUrl);
    if (seenRuleRefs.has(keyId) || (keyUrl && seenRuleRefs.has(keyUrl))) continue;
    seenRuleRefs.add(keyId);
    if (keyUrl) seenRuleRefs.add(keyUrl);
    combinedRules.push(rule);
  }

  const usedSourcesMap = new Map<string, GroundedCitation>();
  for (const rule of combinedRules) {
    for (const cit of rule.verifiedCitations) {
      const k = normalizeUrlForCompare(cit.url);
      if (!usedSourcesMap.has(k)) {
        usedSourcesMap.set(k, cit);
      }
    }
  }

  const reachablePortalsCount = portalChecks.filter((p) => p.reachable).length;
  const structuredCount = structuredRules.length;
  const fallbackNoteEn = input.fallbackReason
    ? ` (auto-switched from Gemini due to ${input.fallbackReason})`
    : '';
  const fallbackNoteAr = input.fallbackReason
    ? ` (تحويل تلقائي من Gemini بسبب ${input.fallbackReason})`
    : '';
  const structuredNoteEn =
    structuredCount > 0 ? ` including ${structuredCount} structured government API record(s)` : '';
  const structuredNoteAr =
    structuredCount > 0 ? ` منها ${structuredCount} سجل مهيكل من واجهات حكومية رسمية مباشرة` : '';

  return {
    corridorKey: input.corridorKey,
    auditedAt,
    cached: false,
    engineUsed: 'keyless_official_feeds',
    fallbackReason: input.fallbackReason,
    totalSearchedCandidates: auditOut.totalSearched + structuredCount,
    verifiedCount: combinedRules.length,
    filteredOutCount: auditOut.filteredOutCount,
    uniqueSources: Array.from(usedSourcesMap.values()),
    portalChecks,
    auditSummaryEn: `Zero-key live audit${fallbackNoteEn}: scanned ${auditOut.totalSearched + structuredCount} live notice(s) across ${feedsSucceeded} open feed(s), verified ${combinedRules.length} corroborated/official update(s)${structuredNoteEn}, filtered out ${auditOut.filteredOutCount} unverified item(s). ${reachablePortalsCount}/${portalChecks.length} official customs portals reachable online.`,
    auditSummaryAr: `تدقيق مباشر بدون مفتاح API${fallbackNoteAr}: تم فحص ${auditOut.totalSearched + structuredCount} إشعار عبر ${feedsSucceeded} مصدر مفتوح، وتوثيق ${combinedRules.length} تحديث رسمي/متقاطع${structuredNoteAr}، واستبعاد ${auditOut.filteredOutCount} بند غير موثق. ${reachablePortalsCount}/${portalChecks.length} بوابة جمركية رسمية متصلة مباشرة.`,
    verifiedRules: combinedRules,
  };
}

function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length >= 10);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!isGeminiConfigured()) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    (err as Error & { code?: string }).code = 'API_KEY_MISSING';
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeStringList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const clean = sanitizeText(item, maxLen);
    if (clean && !out.includes(clean)) {
      out.push(clean);
      if (out.length >= maxItems) break;
    }
  }
  return out;
}

function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeUrlForCompare(raw: string): string {
  try {
    const u = new URL(raw.trim());
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.protocol}//${u.hostname.toLowerCase()}${pathname}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

function extractDomain(raw: string): string {
  try {
    return new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isOfficialLikeDomain(domain: string): boolean {
  if (!domain) return false;
  return (
    /(?:^|\.)gov(?:\.[a-z]{2,3})?$/.test(domain) ||
    /(?:^|\.)go\.[a-z]{2,3}$/.test(domain) ||
    /(?:^|\.)gouv\.[a-z]{2,3}$/.test(domain) ||
    /(?:^|\.)gob\.[a-z]{2,3}$/.test(domain) ||
    /(?:^|\.)europa\.eu$/.test(domain) ||
    /(?:^|\.)int$/.test(domain) ||
    /(?:^|\.)org$/.test(domain) && /(?:wto|wcoomd|unctad|iccwbo|iso|fao|imf|worldbank|unece|ippc)/.test(domain) ||
    /(?:customs|nafeza|fasah|zatca|saber|gafi|goeic|cbic|rbi|dgft|tax\.gov|mof\.gov|customs\.gov|unipass|fta\.gov|dubaitrade|ec\.europa|bundesbank|gesetze-im-internet|trade\.gov)/.test(domain)
  );
}

function extractGroundedCitations(interaction: unknown): GroundedCitation[] {
  const byKey = new Map<string, GroundedCitation>();
  const steps = (interaction as { steps?: unknown[] } | null)?.steps;
  if (!Array.isArray(steps)) return [];

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const typed = step as { type?: string; content?: unknown[] };
    if (typed.type !== 'model_output' || !Array.isArray(typed.content)) continue;

    for (const block of typed.content) {
      if (!block || typeof block !== 'object') continue;
      const b = block as { type?: string; annotations?: unknown[] };
      if (b.type !== 'text' || !Array.isArray(b.annotations)) continue;

      for (const ann of b.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && isSafeHttpUrl(a.url)) {
          const key = normalizeUrlForCompare(a.url);
          if (!byKey.has(key)) {
            const domain = extractDomain(a.url);
            byKey.set(key, {
              url: a.url.trim(),
              title: sanitizeText(a.title, 140) || domain || 'Official Source',
              domain,
              isOfficialDomain: isOfficialLikeDomain(domain),
            });
          }
        }
      }
    }
  }

  return Array.from(byKey.values());
}

function parseJsonSafe<T>(text: string | undefined): T | null {
  if (!text) return null;
  const trimmed = text.trim();
  const tryParse = (s: string): T | null => {
    try {
      return JSON.parse(s) as T;
    } catch {
      return null;
    }
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) {
    const inner = tryParse(fenced[1].trim());
    if (inner) return inner;
  }

  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return tryParse(trimmed.slice(start, end + 1));
  }
  return null;
}

function isRetryableError(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  if (status === 429 || (typeof status === 'number' && status >= 500)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /timeout|econnreset|socket|network|503|429|temporar/i.test(msg);
}

async function createInteractionWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isRetryableError(err)) {
        throw err;
      }
      attempt += 1;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

function buildCorridorKey(input: {
  originCountry: string;
  destinationCountry: string;
  hsCode: string;
  purposeCode: string;
  tradeRegime: string;
  isServiceInvoice: boolean;
}): string {
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-|-$/g, '') || 'any';
  const code = input.isServiceInvoice
    ? `svc-${norm(input.purposeCode)}`
    : `hs-${norm(input.hsCode.replace(/[^0-9]/g, '').slice(0, 6))}`;
  return `${norm(input.originCountry)}__${norm(input.destinationCountry)}__${code}__${norm(input.tradeRegime)}`;
}

function normalizeDateIso(raw: unknown, fallback: string): string {
  const s = sanitizeText(raw, 30);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return fallback;
}

function matchUrlsToGroundedPool(
  claimed: string[],
  pool: GroundedCitation[]
): GroundedCitation[] {
  const byNorm = new Map<string, GroundedCitation>();
  const byDomain = new Map<string, GroundedCitation[]>();
  for (const c of pool) {
    byNorm.set(normalizeUrlForCompare(c.url), c);
    const list = byDomain.get(c.domain) ?? [];
    list.push(c);
    byDomain.set(c.domain, list);
  }

  const matched = new Map<string, GroundedCitation>();
  for (const rawUrl of claimed) {
    if (!isSafeHttpUrl(rawUrl)) continue;
    const norm = normalizeUrlForCompare(rawUrl);
    const exact = byNorm.get(norm);
    if (exact) {
      matched.set(norm, exact);
      continue;
    }
    // Only allow domain-level fallback if the exact grounded domain exists in real search results
    const dom = extractDomain(rawUrl);
    const domainMatches = dom ? byDomain.get(dom) : undefined;
    if (domainMatches && domainMatches.length > 0) {
      const preferred = domainMatches[0];
      matched.set(normalizeUrlForCompare(preferred.url), preferred);
    }
  }
  return Array.from(matched.values());
}

const STAGE1_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ruleId: { type: 'string' },
          jurisdiction: { type: 'string' },
          jurisdictionRole: { type: 'string' },
          decisionRef: { type: 'string' },
          titleEn: { type: 'string' },
          titleAr: { type: 'string' },
          hsPrefixes: { type: 'array', items: { type: 'string' } },
          originCountries: { type: 'array', items: { type: 'string' } },
          destinationCountries: { type: 'array', items: { type: 'string' } },
          cargoScope: { type: 'string' },
          effectiveDate: { type: 'string' },
          lastUpdated: { type: 'string' },
          updateSummaryEn: { type: 'string' },
          updateSummaryAr: { type: 'string' },
          requiredDocs: { type: 'array', items: { type: 'string' } },
          actionGuidanceEn: { type: 'string' },
          actionGuidanceAr: { type: 'string' },
          severity: { type: 'string' },
          claimedUrls: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'ruleId',
          'jurisdiction',
          'jurisdictionRole',
          'decisionRef',
          'titleEn',
          'titleAr',
          'updateSummaryEn',
          'updateSummaryAr',
          'requiredDocs',
          'actionGuidanceEn',
          'actionGuidanceAr',
          'severity',
          'claimedUrls',
        ],
      },
    },
  },
  required: ['candidates'],
};

const STAGE2_SCHEMA = {
  type: 'object',
  properties: {
    audits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ruleId: { type: 'string' },
          verdict: { type: 'string' },
          confidence: { type: 'string' },
          supportingUrls: { type: 'array', items: { type: 'string' } },
          auditNoteEn: { type: 'string' },
          auditNoteAr: { type: 'string' },
          correctedEffectiveDate: { type: 'string' },
          correctedDecisionRef: { type: 'string' },
        },
        required: ['ruleId', 'verdict', 'confidence', 'supportingUrls', 'auditNoteEn', 'auditNoteAr'],
      },
    },
    overallSummaryEn: { type: 'string' },
    overallSummaryAr: { type: 'string' },
  },
  required: ['audits', 'overallSummaryEn', 'overallSummaryAr'],
};

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

app.get('/api/regulatory/health', (_req: Request, res: Response) => {
  res.json({
    configured: isGeminiConfigured(),
    keylessAvailable: true,
    defaultMode: 'keyless',
    supportedModes: ['keyless', 'auto', 'gemini'],
    mode: isGeminiConfigured() ? 'gemini_and_keyless' : 'keyless_official_feeds',
    model: MODEL,
  });
});

app.get('/api/regulatory/portals', (_req: Request, res: Response) => {
  res.json({
    regions: getAllPortalsByRegion(),
  });
});

app.post('/api/regulatory/verify-sync', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as VerifySyncRequest;
  const requestedMode: 'keyless' | 'auto' | 'gemini' =
    body.mode === 'gemini' || body.mode === 'auto' || body.mode === 'keyless'
      ? body.mode
      : 'keyless';
  const originCountry = sanitizeText(body.originCountry, 80) || 'International';
  const destinationCountry = sanitizeText(body.destinationCountry, 80) || 'Egypt';
  const originPort = sanitizeText(body.originPort, 80);
  const destinationPort = sanitizeText(body.destinationPort, 80);
  const hsCode = sanitizeText(body.hsCode, 30);
  const purposeCode = sanitizeText(body.purposeCode, 20);
  const tradeRegime = sanitizeText(body.tradeRegime, 40) || 'COMMERCIAL_IMPORT';
  const isServiceInvoice = Boolean(body.isServiceInvoice);
  const goodsDescription = sanitizeText(body.goodsDescription, 180);
  const docCategories = sanitizeStringList(body.docCategories, 12, 40).filter((c) =>
    ALLOWED_CATEGORIES.has(c)
  );
  const existingRuleIds = sanitizeStringList(body.existingRuleIds, 60, 60);
  const forceRefresh = Boolean(body.forceRefresh);

  const corridorKey = buildCorridorKey({
    originCountry,
    destinationCountry,
    hsCode,
    purposeCode,
    tradeRegime,
    isServiceInvoice,
  });
  const cacheKey = `${requestedMode}:${corridorKey}`;
  const now = Date.now();
  const cached = syncCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > now) {
    res.json({ ...cached.payload, cached: true });
    return;
  }

  const lastRun = lastRunByCorridor.get(cacheKey) || 0;
  if (forceRefresh && cached && now - lastRun < (requestedMode === 'keyless' ? 5000 : CORRIDOR_COOLDOWN_MS)) {
    res.json({ ...cached.payload, cached: true });
    return;
  }
  lastRunByCorridor.set(cacheKey, now);

  // Zero-API-key unlimited mode
  if (requestedMode === 'keyless' || (requestedMode === 'auto' && !isGeminiConfigured())) {
    try {
      const keylessResult = await runKeylessOfficialSourceAudit({
        corridorKey,
        originCountry,
        destinationCountry,
        hsCode,
        purposeCode,
        tradeRegime,
        isServiceInvoice,
        fallbackReason: requestedMode === 'auto' && !isGeminiConfigured() ? 'no API key' : undefined,
      });
      syncCache.set(cacheKey, { expiresAt: now + KEYLESS_CACHE_TTL_MS, payload: keylessResult });
      res.json(keylessResult);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Keyless feed error';
      console.error('[verify-sync:keyless] error:', msg);
      res.status(502).json({
        code: 'VERIFICATION_FAILED',
        error: 'Unable to fetch open official feeds right now. Offline local rules remain active.',
      });
    }
    return;
  }

  try {
    if (!isGeminiConfigured()) {
      res.status(503).json({
        code: 'API_KEY_MISSING',
        error: 'Server Gemini API key is not configured. Switch to Keyless Direct mode or offline rules.',
      });
      return;
    }

    const ai = getGeminiClient();
    const todayIso = new Date().toISOString().slice(0, 10);

    // Stage 1: Live Google Search grounding discovery across official authorities
    const discoveryPrompt = `You are a strict international customs and trade compliance researcher. Today is ${todayIso}.
Search the live web using Google Search for CURRENT, ACTIVE, OFFICIALLY PUBLISHED customs laws, ministerial decrees, tariff circulars, pre-arrival filing mandates (e.g., ACI/NAFEZA, Free Zone Law 72/2017 Form 1, SABER/FASAH, ICS2/EUR.1, RBI/CBIC), and export/import documentary requirements matching this exact shipment:
- Origin Country: ${originCountry}${originPort ? ` (Port: ${originPort})` : ''}
- Destination Country: ${destinationCountry}${destinationPort ? ` (Port: ${destinationPort})` : ''}
- Cargo Type: ${isServiceInvoice ? 'Cross-border Service Invoice' : 'Physical Goods Shipment'}
- Trade Regime: ${tradeRegime}
- ${isServiceInvoice ? `Purpose Code: ${purposeCode || 'General IT/Services'}` : `HS Code: ${hsCode || 'General cargo'}`}
- Goods/Service Description: ${goodsDescription || 'Not specified'}
- Uploaded/Tracked Document Categories: ${docCategories.join(', ') || 'commercial_invoice, bill_of_lading, packing_list, customs_declaration'}
- Existing local rule IDs to avoid duplicating verbatim unless there is a verified amendment: ${existingRuleIds.slice(0, 25).join(', ') || 'none'}

Strict Rules:
1. Return between 2 and 6 REAL, active regulations/circulars from official customs authorities, ministries, central banks, or official trade portals (prefer .gov, .gov.eg, .go.kr, .gov.sa, .gov.ae, .gov.in, europa.eu, wcoomd.org, wto.org, nafeza.gov.eg, gafi.gov.eg, zatca.gov.sa, etc.).
2. NEVER invent decision numbers, laws, effective dates, or URLs. Every candidate MUST include real URLs actually found in your search results.
3. For requiredDocs use ONLY values from: commercial_invoice, packing_list, bill_of_lading, certificate_of_origin, saber_conformity, eur1_rex_declaration, phytosanitary_cert, customs_declaration.
4. For jurisdictionRole use ONLY: export, import, or cross_border.
5. For severity use ONLY: critical, warning, or info.
6. Provide clear, concise bilingual summaries and action guidance (English and Modern Standard Arabic).
7. Output JSON only matching the requested schema.`;

    const stage1 = await createInteractionWithRetry(() =>
      ai.interactions.create({
        model: MODEL,
        input: discoveryPrompt,
        tools: [{ type: 'google_search' }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STAGE1_SCHEMA,
        },
        store: false,
      })
    );

    const stage1Citations = extractGroundedCitations(stage1);
    const stage1Parsed = parseJsonSafe<{ candidates?: Stage1Candidate[] }>(stage1.output_text);
    const rawCandidates = Array.isArray(stage1Parsed?.candidates)
      ? stage1Parsed!.candidates.slice(0, 8)
      : [];

    if (rawCandidates.length === 0) {
      const emptyResult: VerifySyncResponse = {
        corridorKey,
        auditedAt: new Date().toISOString(),
        cached: false,
        engineUsed: 'gemini_search_grounded',
        totalSearchedCandidates: 0,
        verifiedCount: 0,
        filteredOutCount: 0,
        uniqueSources: stage1Citations,
        auditSummaryEn:
          'Completed live web search for this shipment corridor. No additional verified regulatory amendments exceeded the strict official-source threshold.',
        auditSummaryAr:
          'اكتمل البحث الحي عبر الإنترنت لمسار الشحنة، ولم يتم رصد تعديلات تنظيمية إضافية موثقة بمصادر رسمية تتجاوز عتبة التحقق الصارمة.',
        verifiedRules: [],
      };
      syncCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload: emptyResult });
      res.json(emptyResult);
      return;
    }

    // Stage 2: Independent Cross-Source Verification & Background Audit via Google Search
    const compactCandidates = rawCandidates.map((c, idx) => ({
      ruleId: sanitizeText(c.ruleId, 60) || `VER-${idx + 1}`,
      jurisdiction: sanitizeText(c.jurisdiction, 120),
      decisionRef: sanitizeText(c.decisionRef, 120),
      titleEn: sanitizeText(c.titleEn, 180),
      effectiveDate: sanitizeText(c.effectiveDate, 30),
      claimedUrls: sanitizeStringList(c.claimedUrls, 5, 500),
    }));

    const auditPrompt = `You are an independent legal & customs compliance auditor. Today is ${todayIso}.
Verify EVERY candidate law/circular below by cross-checking it via Google Search against multiple authoritative sources (official customs portals, ministries, official gazettes, WTO/WCO, accredited trade agencies).

Shipment Context: ${originCountry} -> ${destinationCountry}, Regime: ${tradeRegime}, ${isServiceInvoice ? `Purpose: ${purposeCode}` : `HS: ${hsCode || 'general'}`}.

Candidates to audit:
${JSON.stringify(compactCandidates, null, 2)}

Known search URLs from Stage 1:
${stage1Citations.slice(0, 20).map((s) => `- ${s.url} (${s.title})`).join('\n')}

Strict Audit Rules:
1. Mark verdict as "verified_multi_source" ONLY if confirmed by 2+ independent credible web sources (and active/not repealed).
2. Mark verdict as "verified_official" ONLY if confirmed directly on an official government/customs/intergovernmental authority website.
3. Mark verdict as "reject" if unconfirmed, outdated/repealed, vague, inapplicable to ${originCountry} -> ${destinationCountry} (${tradeRegime}), or lacking a real authoritative URL.
4. Provide honest auditNoteEn and auditNoteAr explaining WHY it passed or failed verification.
5. Output JSON only matching the schema.`;

    const stage2 = await createInteractionWithRetry(() =>
      ai.interactions.create({
        model: MODEL,
        input: auditPrompt,
        tools: [{ type: 'google_search' }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STAGE2_SCHEMA,
        },
        store: false,
      })
    );

    const stage2Citations = extractGroundedCitations(stage2);
    const stage2Parsed = parseJsonSafe<{
      audits?: Stage2AuditDecision[];
      overallSummaryEn?: string;
      overallSummaryAr?: string;
    }>(stage2.output_text);

    // Combine real grounded citation pools ONLY from Gemini's actual search annotations
    const combinedPoolMap = new Map<string, GroundedCitation>();
    for (const c of [...stage1Citations, ...stage2Citations]) {
      const k = normalizeUrlForCompare(c.url);
      if (!combinedPoolMap.has(k)) combinedPoolMap.set(k, c);
    }
    const combinedPool = Array.from(combinedPoolMap.values());

    const auditById = new Map<string, Stage2AuditDecision>();
    for (const a of Array.isArray(stage2Parsed?.audits) ? stage2Parsed!.audits : []) {
      const id = sanitizeText(a.ruleId, 60);
      if (id) auditById.set(id, a);
    }

    const auditedAt = new Date().toISOString();
    const verifiedRules: VerifiedRuleResult[] = [];
    let filteredOutCount = 0;

    for (let i = 0; i < rawCandidates.length; i++) {
      const cand = rawCandidates[i];
      const ruleId = sanitizeText(cand.ruleId, 60) || `VER-${i + 1}`;
      const audit = auditById.get(ruleId);
      const verdictRaw = sanitizeText(audit?.verdict, 40).toLowerCase();

      if (!audit || verdictRaw === 'reject' || (verdictRaw !== 'verified_multi_source' && verdictRaw !== 'verified_official')) {
        filteredOutCount += 1;
        continue;
      }

      const claimed = [
        ...sanitizeStringList(audit.supportingUrls, 6, 500),
        ...sanitizeStringList(cand.claimedUrls, 6, 500),
      ];
      const matchedCitations = matchUrlsToGroundedPool(claimed, combinedPool);

      // Zero-tolerance grounding gate: drop any rule with zero real search citations
      if (matchedCitations.length === 0) {
        filteredOutCount += 1;
        continue;
      }

      const uniqueDomains = new Set(matchedCitations.map((c) => c.domain).filter(Boolean));
      const officialDomains = new Set(
        matchedCitations.filter((c) => c.isOfficialDomain).map((c) => c.domain)
      );

      // Downgrade multi-source claim to official if fewer than 2 distinct domains survived grounding check
      let finalStatus: 'verified_multi_source' | 'verified_official';
      if (verdictRaw === 'verified_multi_source' && uniqueDomains.size >= 2) {
        finalStatus = 'verified_multi_source';
      } else if (officialDomains.size >= 1 || uniqueDomains.size >= 1) {
        finalStatus = 'verified_official';
      } else {
        filteredOutCount += 1;
        continue;
      }

      const requiredDocs = sanitizeStringList(cand.requiredDocs, 8, 40).filter((d) =>
        ALLOWED_CATEGORIES.has(d)
      );
      if (requiredDocs.length === 0) requiredDocs.push('customs_declaration');

      const roleRaw = sanitizeText(cand.jurisdictionRole, 20).toLowerCase();
      const jurisdictionRole: 'export' | 'import' | 'cross_border' =
        roleRaw === 'export' || roleRaw === 'import' || roleRaw === 'cross_border'
          ? roleRaw
          : 'cross_border';

      const sevRaw = sanitizeText(cand.severity, 20).toLowerCase();
      const severity: 'critical' | 'warning' | 'info' =
        sevRaw === 'critical' || sevRaw === 'warning' || sevRaw === 'info' ? sevRaw : 'warning';

      const cargoRaw = sanitizeText(cand.cargoScope, 20).toLowerCase();
      const cargoScope: 'physical' | 'service' | 'all' =
        cargoRaw === 'physical' || cargoRaw === 'service' || cargoRaw === 'all'
          ? cargoRaw
          : isServiceInvoice
          ? 'service'
          : 'physical';

      const preferredOfficial =
        matchedCitations.find((c) => c.isOfficialDomain) || matchedCitations[0];

      const effectiveDate = normalizeDateIso(
        audit.correctedEffectiveDate || cand.effectiveDate,
        todayIso
      );
      const lastUpdated = normalizeDateIso(cand.lastUpdated, todayIso);

      verifiedRules.push({
        ruleId: ruleId.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 50),
        jurisdiction: sanitizeText(cand.jurisdiction, 120) || `${destinationCountry} Customs`,
        jurisdictionRole,
        decisionRef: sanitizeText(audit.correctedDecisionRef || cand.decisionRef, 120) || ruleId,
        titleEn: sanitizeText(cand.titleEn, 200) || ruleId,
        titleAr: sanitizeText(cand.titleAr, 200) || sanitizeText(cand.titleEn, 200) || ruleId,
        hsPrefixes: sanitizeStringList(cand.hsPrefixes, 8, 20).length > 0
          ? sanitizeStringList(cand.hsPrefixes, 8, 20)
          : hsCode
          ? [hsCode.replace(/[^0-9]/g, '').slice(0, 4) || '*']
          : ['*'],
        originCountries: sanitizeStringList(cand.originCountries, 8, 60).length > 0
          ? sanitizeStringList(cand.originCountries, 8, 60)
          : [originCountry],
        destinationCountries: sanitizeStringList(cand.destinationCountries, 8, 60).length > 0
          ? sanitizeStringList(cand.destinationCountries, 8, 60)
          : [destinationCountry],
        cargoScope,
        effectiveDate,
        lastUpdated,
        isRecentUpdate: true,
        updateSummaryEn: sanitizeText(cand.updateSummaryEn, 600),
        updateSummaryAr: sanitizeText(cand.updateSummaryAr, 600),
        requiredDocs,
        actionGuidanceEn: sanitizeText(cand.actionGuidanceEn, 500),
        actionGuidanceAr: sanitizeText(cand.actionGuidanceAr, 500),
        severity,
        officialUrl: preferredOfficial.url,
        verificationStatus: finalStatus,
        verifiedCitations: matchedCitations.slice(0, 6),
        sourceCount: uniqueDomains.size,
        officialDomainCount: officialDomains.size,
        verificationNoteEn: sanitizeText(audit.auditNoteEn, 320),
        verificationNoteAr: sanitizeText(audit.auditNoteAr, 320),
        auditedAt,
        syncSource: 'gemini_search_grounded',
      });
    }

    const usedSourcesMap = new Map<string, GroundedCitation>();
    for (const rule of verifiedRules) {
      for (const cit of rule.verifiedCitations) {
        usedSourcesMap.set(normalizeUrlForCompare(cit.url), cit);
      }
    }

    const result: VerifySyncResponse = {
      corridorKey,
      auditedAt,
      cached: false,
      engineUsed: 'gemini_search_grounded',
      totalSearchedCandidates: rawCandidates.length,
      verifiedCount: verifiedRules.length,
      filteredOutCount,
      uniqueSources: Array.from(usedSourcesMap.values()),
      auditSummaryEn:
        sanitizeText(stage2Parsed?.overallSummaryEn, 400) ||
        `Audited ${rawCandidates.length} candidate regulation(s) across live search sources; ${verifiedRules.length} verified and ${filteredOutCount} unverified filtered out.`,
      auditSummaryAr:
        sanitizeText(stage2Parsed?.overallSummaryAr, 400) ||
        `تم تدقيق ${rawCandidates.length} قاعدة مرشحة عبر البحث المباشر؛ تم التحقق من ${verifiedRules.length} واستبعاد ${filteredOutCount} غير موثقة.`,
      verifiedRules,
    };

    syncCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, payload: result });
    res.json(result);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    const status = (err as { status?: number })?.status;
    const message = err instanceof Error ? err.message : 'Unexpected regulatory verification error.';
    console.error('[verify-sync] error:', message);

    // Seamless auto-fallback to zero-API-key official feeds when in 'auto' mode
    if (requestedMode === 'auto') {
      try {
        const fallbackReason =
          status === 429
            ? 'HTTP 429 rate limit'
            : code === 'API_KEY_MISSING'
            ? 'missing API key'
            : 'upstream error';
        const keylessFallback = await runKeylessOfficialSourceAudit({
          corridorKey,
          originCountry,
          destinationCountry,
          hsCode,
          purposeCode,
          tradeRegime,
          isServiceInvoice,
          fallbackReason,
        });
        syncCache.set(cacheKey, { expiresAt: now + KEYLESS_CACHE_TTL_MS, payload: keylessFallback });
        res.json(keylessFallback);
        return;
      } catch (fbErr) {
        console.error('[verify-sync:auto-fallback] error:', fbErr instanceof Error ? fbErr.message : fbErr);
      }
    }

    if (code === 'API_KEY_MISSING') {
      res.status(503).json({ code: 'API_KEY_MISSING', error: 'GEMINI_API_KEY is not configured.' });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        error: 'Live search verification quota is temporarily rate-limited. Switch to Keyless Direct mode or retry shortly.',
      });
      return;
    }
    res.status(status && status >= 400 && status < 600 ? status : 502).json({
      code: 'VERIFICATION_FAILED',
      error: 'Live regulatory verification failed. Please retry or use offline rules.',
    });
  }
});

// Offline-first Sanctions Feed Proxy (zero entity names sent to server — downloads official list ONCE for local browser screening)
const SANCTIONS_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const sanctionsFeedCache = new Map<string, { expiresAt: number; payload: SanctionsSnapshot }>();

const SANCTIONS_SOURCE_URLS: Record<'un' | 'ofac', { url: string; source: 'UN_SC' | 'OFAC_SDN' }> = {
  un: {
    url: 'https://data.opensanctions.org/datasets/latest/un_sc_sanctions/targets.simple.csv',
    source: 'UN_SC',
  },
  ofac: {
    url: 'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',
    source: 'OFAC_SDN',
  },
};

app.get('/api/sanctions/feed', async (req: Request, res: Response) => {
  const rawSource = String(req.query.source || 'un').trim().toLowerCase();
  const key = rawSource === 'ofac' ? 'ofac' : 'un';
  const force = req.query.refresh === '1' || req.query.refresh === 'true';

  const now = Date.now();
  const cached = sanctionsFeedCache.get(key);
  if (!force && cached && cached.expiresAt > now) {
    res.json(cached.payload);
    return;
  }

  const target = SANCTIONS_SOURCE_URLS[key];
  try {
    const resp = await fetch(target.url, {
      method: 'GET',
      headers: {
        Accept: 'text/csv,text/plain,*/*',
        'User-Agent': 'TradeFlowAgentPro/1.0 (+offline-sanctions-list-sync)',
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      res.status(502).json({ error: `Upstream sanctions source returned HTTP ${resp.status}.` });
      return;
    }
    const text = await resp.text();
    if (text.length > 14_000_000) {
      res.status(502).json({ error: 'Upstream sanctions file exceeded safety limit.' });
      return;
    }
    const entries =
      target.source === 'UN_SC'
        ? parseOpenSanctionsCsv(text, 'UN_SC')
        : parseOfacSdnCsv(text);

    if (entries.length === 0) {
      res.status(502).json({ error: 'No entries parsed from official sanctions list.' });
      return;
    }

    const snapshot = buildSanctionsSnapshot(entries, [target.source], new Date().toISOString());
    sanctionsFeedCache.set(key, { expiresAt: now + SANCTIONS_CACHE_TTL_MS, payload: snapshot });
    res.json(snapshot);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sanctions feed download failed';
    console.error('[sanctions/feed] error:', msg);
    res.status(502).json({ error: 'Unable to fetch official sanctions list right now.' });
  }
});

// Keyless 8-10 Digit HS/CN Tariff & MFN Duty Rate Lookup (UK HMRC & EU TARIC/XI)
const TARIFF_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
type TariffLookupItem = {
  code: string;
  formattedCode: string;
  description: string;
  declarable: boolean;
  officialUrl: string;
};
type TariffLookupResponse = {
  market: 'uk' | 'eu';
  heading: string;
  headingTitle: string;
  queryPrefix: string;
  totalDeclarable: number;
  items: TariffLookupItem[];
  sourceUrl: string;
  fetchedAt: string;
};
type TariffDutyResponse = {
  market: 'uk' | 'eu';
  code: string;
  formattedCode: string;
  description: string;
  mfnDuty: string;
  officialUrl: string;
  fetchedAt: string;
};
const tariffLookupCache = new Map<string, { expiresAt: number; payload: TariffLookupResponse }>();
const tariffDutyCache = new Map<string, { expiresAt: number; payload: TariffDutyResponse }>();

function formatHs10(raw: string): string {
  const d = raw.replace(/[^0-9]/g, '');
  if (d.length === 10) return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}.${d.slice(8, 10)}`;
  if (d.length === 8) return `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}`;
  if (d.length >= 6) return `${d.slice(0, 4)}.${d.slice(4, 6)}`;
  return d;
}

const TARIFF_MARKETS = {
  uk: {
    apiBase: 'https://www.trade-tariff.service.gov.uk/api/v2',
    webBase: 'https://www.trade-tariff.service.gov.uk',
  },
  eu: {
    apiBase: 'https://www.trade-tariff.service.gov.uk/xi/api/v2',
    webBase: 'https://www.trade-tariff.service.gov.uk/xi',
  },
} as const;

app.get('/api/tariff/lookup', async (req: Request, res: Response) => {
  const rawHs = String(req.query.hs || '').replace(/[^0-9]/g, '');
  const market: 'uk' | 'eu' = String(req.query.market || 'eu').toLowerCase() === 'uk' ? 'uk' : 'eu';
  if (rawHs.length < 4 || rawHs.length > 10) {
    res.status(400).json({ error: 'Provide 4 to 10 digits for HS heading/code lookup.' });
    return;
  }
  const heading = rawHs.slice(0, 4);
  const cacheKey = `${market}:${heading}`;
  const now = Date.now();
  let basePayload = tariffLookupCache.get(cacheKey);

  if (!basePayload || basePayload.expiresAt <= now) {
    const cfg = TARIFF_MARKETS[market];
    const url = `${cfg.apiBase}/headings/${heading}`;
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'TradeFlowAgentPro/1.0' },
        signal: AbortSignal.timeout(9000),
      });
      if (resp.status === 404) {
        res.status(404).json({ error: `HS heading ${heading} not found in ${market.toUpperCase()} tariff.` });
        return;
      }
      if (!resp.ok) {
        res.status(502).json({ error: `Tariff API returned HTTP ${resp.status}.` });
        return;
      }
      const json = (await resp.json()) as {
        data?: { attributes?: { description_plain?: string; description?: string } };
        included?: Array<{
          type?: string;
          attributes?: {
            goods_nomenclature_item_id?: string;
            description_plain?: string;
            description?: string;
            declarable?: boolean;
          };
        }>;
      };
      const headingTitle = String(
        json.data?.attributes?.description_plain || json.data?.attributes?.description || `HS Heading ${heading}`
      ).trim();
      const commodities = (json.included || [])
        .filter((x) => x.type === 'commodity' && x.attributes?.declarable && x.attributes?.goods_nomenclature_item_id)
        .map((x) => {
          const code = String(x.attributes!.goods_nomenclature_item_id!).replace(/[^0-9]/g, '');
          return {
            code,
            formattedCode: formatHs10(code),
            description: String(x.attributes!.description_plain || x.attributes!.description || '').trim(),
            declarable: true,
            officialUrl: `${cfg.webBase}/commodities/${code}`,
          };
        });

      const payload: TariffLookupResponse = {
        market,
        heading,
        headingTitle,
        queryPrefix: heading,
        totalDeclarable: commodities.length,
        items: commodities,
        sourceUrl: `${cfg.webBase}/headings/${heading}`,
        fetchedAt: new Date().toISOString(),
      };
      basePayload = { expiresAt: now + TARIFF_CACHE_TTL_MS, payload };
      tariffLookupCache.set(cacheKey, basePayload);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tariff lookup error';
      console.error('[tariff/lookup] error:', msg);
      res.status(502).json({ error: 'Unable to reach official trade tariff API right now.' });
      return;
    }
  }

  const filtered =
    rawHs.length > 4
      ? basePayload.payload.items.filter((i) => i.code.startsWith(rawHs))
      : basePayload.payload.items;

  res.json({
    ...basePayload.payload,
    queryPrefix: rawHs,
    items: (filtered.length > 0 ? filtered : basePayload.payload.items).slice(0, 45),
  });
});

app.get('/api/tariff/duty', async (req: Request, res: Response) => {
  const code = String(req.query.hs || '').replace(/[^0-9]/g, '').padEnd(10, '0').slice(0, 10);
  const market: 'uk' | 'eu' = String(req.query.market || 'eu').toLowerCase() === 'uk' ? 'uk' : 'eu';
  if (code.length !== 10 || !/^\d{10}$/.test(code)) {
    res.status(400).json({ error: 'Provide a valid 10-digit HS/CN commodity code.' });
    return;
  }
  const cacheKey = `${market}:${code}`;
  const now = Date.now();
  const cached = tariffDutyCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    res.json(cached.payload);
    return;
  }

  const cfg = TARIFF_MARKETS[market];
  try {
    const resp = await fetch(`${cfg.apiBase}/commodities/${code}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'TradeFlowAgentPro/1.0' },
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) {
      res.status(resp.status === 404 ? 404 : 502).json({ error: `Duty lookup returned HTTP ${resp.status}.` });
      return;
    }
    const json = (await resp.json()) as {
      data?: { attributes?: { description_plain?: string; description?: string } };
      included?: Array<{
        id?: string;
        type?: string;
        attributes?: { base?: string; verbose_duty?: string; description?: string };
        relationships?: {
          geographical_area?: { data?: { id?: string } };
          duty_expression?: { data?: { id?: string } };
          measure_type?: { data?: { id?: string } };
        };
      }>;
    };
    const included = json.included || [];
    const dutyMap = new Map<string, string>();
    for (const item of included) {
      if (item.type === 'duty_expression' && item.id) {
        const val = String(item.attributes?.verbose_duty || item.attributes?.base || '').trim();
        if (val) dutyMap.set(item.id, val);
      }
    }
    // Prefer ERGA OMNES (1011) third-country duty measure (type 103)
    const thirdCountryMeasure =
      included.find(
        (m) =>
          m.type === 'measure' &&
          m.relationships?.geographical_area?.data?.id === '1011' &&
          m.relationships?.measure_type?.data?.id === '103' &&
          m.relationships?.duty_expression?.data?.id
      ) ||
      included.find(
        (m) =>
          m.type === 'measure' &&
          m.relationships?.geographical_area?.data?.id === '1011' &&
          m.relationships?.duty_expression?.data?.id
      );

    const mfnDuty =
      (thirdCountryMeasure?.relationships?.duty_expression?.data?.id &&
        dutyMap.get(thirdCountryMeasure.relationships.duty_expression.data.id)) ||
      Array.from(dutyMap.values())[0] ||
      'Verify on portal';

    const payload: TariffDutyResponse = {
      market,
      code,
      formattedCode: formatHs10(code),
      description: String(
        json.data?.attributes?.description_plain || json.data?.attributes?.description || ''
      ).trim(),
      mfnDuty,
      officialUrl: `${cfg.webBase}/commodities/${code}`,
      fetchedAt: new Date().toISOString(),
    };
    tariffDutyCache.set(cacheKey, { expiresAt: now + TARIFF_CACHE_TTL_MS, payload });
    res.json(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Duty lookup error';
    console.error('[tariff/duty] error:', msg);
    res.status(502).json({ error: 'Unable to fetch live duty rate right now.' });
  }
});

app.get('/api/presentation/download', async (req: Request, res: Response) => {
  const lang: 'ar' | 'en' = String(req.query.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  const langFilename = `TradeFlow-Agent-Pro-Presentation-2026-${lang}.html`;
  const downloadName = `TradeFlow-Agent-Pro-Presentation-2026-${lang.toUpperCase()}.html`;
  const candidates = [
    path.resolve(__dirname, 'dist', langFilename),
    path.resolve(__dirname, 'public', langFilename),
  ];
  const fsModule = await import('fs');
  const found = candidates.find((p) => fsModule.existsSync(p));
  if (!found) {
    res.status(404).json({ error: 'Presentation file not found on server.' });
    return;
  }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(found);
});

app.get('/api/presentation/download-pptx', async (req: Request, res: Response) => {
  const lang: 'ar' | 'en' = String(req.query.lang || 'ar').toLowerCase() === 'en' ? 'en' : 'ar';
  const langFilename = `TradeFlow-Agent-Pro-Qualification-Deck-2026-${lang}.pptx`;
  const downloadName = `TradeFlow-Agent-Pro-Qualification-Deck-2026-${lang.toUpperCase()}.pptx`;
  const candidates = [
    path.resolve(__dirname, 'dist', langFilename),
    path.resolve(__dirname, 'public', langFilename),
  ];
  const fsModule = await import('fs');
  const found = candidates.find((p) => fsModule.existsSync(p));
  if (!found) {
    res.status(404).json({ error: 'PowerPoint presentation file not found on server.' });
    return;
  }
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(found);
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TradeFlow server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
