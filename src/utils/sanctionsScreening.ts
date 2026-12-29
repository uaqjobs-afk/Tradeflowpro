// Pure offline sanctions & denied-party screening engine.
// All entity/vessel/bank comparisons run 100% locally in memory — zero shipment names ever leave the device.

export type SanctionsSourceId = 'UN_SC' | 'OFAC_SDN' | 'EU_FSF' | 'CUSTOM_JSON';

export interface SanctionsEntry {
  id: string;
  source: SanctionsSourceId;
  name: string;
  aliases: string[];
  schema: string;
  countries: string[];
  programs: string[];
}

export interface SanctionsSnapshot {
  version: string;
  downloadedAt: string;
  sources: SanctionsSourceId[];
  checksum: string;
  totalEntries: number;
  entries: SanctionsEntry[];
}

export type ScreenedFieldKey =
  | 'exporterName'
  | 'importerName'
  | 'vesselName'
  | 'bankName';

export interface SanctionsMatch {
  field: ScreenedFieldKey;
  queriedValue: string;
  matchedName: string;
  entryId: string;
  source: SanctionsSourceId;
  programs: string[];
  countries: string[];
  schema: string;
  score: number;
  matchType: 'EXACT' | 'TOKEN_HIGH' | 'FUZZY';
}

export interface SanctionsScreeningReport {
  checkedAt: string;
  listTotalEntries: number;
  listSources: SanctionsSourceId[];
  listDownloadedAt: string | null;
  listChecksum: string | null;
  status: 'NO_LIST_LOADED' | 'CLEAR' | 'REVIEW_REQUIRED';
  screenedCount: number;
  matches: SanctionsMatch[];
}

const LEGAL_SUFFIX_RE =
  /\b(?:llc|ltd|limited|inc|incorporated|corp|corporation|co|company|plc|gmbh|ag|sa|s\.?a\.?e\.?|fzco|fze|pjsc|bsc|sarl|sas|bv|nv|srl|spa|pty|lp|llp)\b/gi;

const ARABIC_LEGAL_RE =
  /(?:^|\s)(?:شركة|مؤسسة|مجموعة|الشركة|المؤسسة|المجموعة|المحدودة|ذ\.م\.م|ش\.م\.م|ش\.م\.ع|ش\.ذ\.م\.م)(?=\s|$)/g;

const GENERIC_TOKENS = new Set([
  'international',
  'trading',
  'trade',
  'group',
  'global',
  'general',
  'industrial',
  'services',
  'logistics',
  'shipping',
  'marine',
  'export',
  'exports',
  'import',
  'imports',
  'supply',
  'supplies',
  'bank',
  'national',
  'development',
  'holdings',
  'holding',
  'commercial',
  'company',
  'corporation',
  'limited',
  'mv',
  'm',
  'v',
  'the',
  'and',
  'of',
  'for',
  'al',
  'el',
  'التجارية',
  'التجارة',
  'الدولية',
  'للشحن',
  'للتصدير',
  'للاستيراد',
  'بنك',
  'البنك',
]);

export function normalizeEntityName(raw: string): string {
  if (!raw) return '';
  let s = raw
    .trim()
    .toLowerCase()
    // Strip Arabic diacritics and tatweel
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Normalize common Arabic letter variants
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');

  s = s.replace(LEGAL_SUFFIX_RE, ' ');
  s = s.replace(ARABIC_LEGAL_RE, ' ');
  // Strip vessel prefixes like M/V or MV.
  s = s.replace(/^\s*m\s*\/?\s*v\.?\s+/i, '');
  // Replace non-letter/non-digit characters (keeping Arabic & Latin) with spaces
  s = s.replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function tokenizeSignificant(normalized: string): string[] {
  return normalized
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !GENERIC_TOKENS.has(t));
}

function fnv1aHash(str: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function computeSanctionsChecksum(entries: SanctionsEntry[]): string {
  const canonical = entries
    .map((e) => `${e.source}:${e.id}:${e.name}:${e.programs.join(',')}`)
    .sort()
    .join('|');
  return `sf-${fnv1aHash(canonical, 0x811c9dc5)}${fnv1aHash(canonical, 0x9e3779b1)}`;
}

// Lightweight RFC-4180 CSV parser supporting quoted fields & escaped double quotes
export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (csvText[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && csvText[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

export function parseOpenSanctionsCsv(
  csvText: string,
  source: SanctionsSourceId = 'UN_SC'
): SanctionsEntry[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string) => headers.indexOf(name);
  const idIdx = idx('id');
  const schemaIdx = idx('schema');
  const nameIdx = idx('name');
  const aliasesIdx = idx('aliases');
  const countriesIdx = idx('countries');
  const programsIdx = idx('program_ids');
  const sanctionsIdx = idx('sanctions');

  if (idIdx < 0 || nameIdx < 0) return [];

  const entries: SanctionsEntry[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const id = (cols[idIdx] || '').trim();
    const name = (cols[nameIdx] || '').trim();
    if (!id || !name) continue;
    const aliases = aliasesIdx >= 0 && cols[aliasesIdx]
      ? cols[aliasesIdx].split(';').map((a) => a.trim()).filter(Boolean).slice(0, 12)
      : [];
    const countries = countriesIdx >= 0 && cols[countriesIdx]
      ? cols[countriesIdx].split(';').map((c) => c.trim().toUpperCase()).filter(Boolean).slice(0, 6)
      : [];
    const rawPrograms = (programsIdx >= 0 ? cols[programsIdx] : '') || (sanctionsIdx >= 0 ? cols[sanctionsIdx] : '');
    const programs = rawPrograms
      ? rawPrograms.split(';').map((p) => p.trim()).filter(Boolean).slice(0, 6)
      : [source];

    entries.push({
      id,
      source,
      name,
      aliases,
      schema: (schemaIdx >= 0 ? cols[schemaIdx] : '') || 'Entity',
      countries,
      programs,
    });
  }
  return entries;
}

export function parseOfacSdnCsv(csvText: string): SanctionsEntry[] {
  const rows = parseCsvRows(csvText);
  const entries: SanctionsEntry[] = [];
  for (const cols of rows) {
    if (cols.length < 4) continue;
    const id = (cols[0] || '').trim();
    const name = (cols[1] || '').trim();
    const sdnType = (cols[2] || '').trim().replace(/^-0-$/, '').trim();
    const programRaw = (cols[3] || '').trim().replace(/^-0-$/, '').trim();
    const remarks = (cols[11] || '').trim().replace(/^-0-$/, '').trim();
    if (!id || !/^\d+$/.test(id) || !name) continue;

    // Extract a.k.a. aliases cleanly from Remarks column
    const aliases: string[] = [];
    const akaRe = /a\.k\.a\.\s*'([^']+)'/gi;
    let m: RegExpExecArray | null;
    while ((m = akaRe.exec(remarks)) !== null) {
      const a = m[1].trim();
      if (a && !aliases.includes(a)) {
        aliases.push(a);
        if (aliases.length >= 8) break;
      }
    }

    const programs = programRaw
      ? programRaw.split(/[\[\];,]+/).map((p) => p.trim()).filter(Boolean).slice(0, 5)
      : ['OFAC-SDN'];

    entries.push({
      id: `OFAC-${id}`,
      source: 'OFAC_SDN',
      name,
      aliases,
      schema: sdnType ? sdnType : 'Entity',
      countries: [],
      programs,
    });
  }
  return entries;
}

export function buildSanctionsSnapshot(
  entries: SanctionsEntry[],
  sources: SanctionsSourceId[],
  downloadedAt: string = new Date().toISOString()
): SanctionsSnapshot {
  const deduped = new Map<string, SanctionsEntry>();
  for (const e of entries) {
    const key = `${e.source}::${e.id}`;
    if (!deduped.has(key)) deduped.set(key, e);
  }
  const cleanEntries = Array.from(deduped.values());
  const uniqueSources = Array.from(new Set(sources));
  return {
    version: `sanctions-${downloadedAt.slice(0, 10)}`,
    downloadedAt,
    sources: uniqueSources,
    checksum: computeSanctionsChecksum(cleanEntries),
    totalEntries: cleanEntries.length,
    entries: cleanEntries,
  };
}

export function mergeSanctionsSnapshots(
  existing: SanctionsSnapshot | null,
  incoming: SanctionsSnapshot
): SanctionsSnapshot {
  if (!existing) return incoming;
  // Replace entries from any source present in incoming while keeping other loaded sources
  const incomingSources = new Set(incoming.sources);
  const kept = existing.entries.filter((e) => !incomingSources.has(e.source));
  return buildSanctionsSnapshot(
    [...kept, ...incoming.entries],
    [...existing.sources, ...incoming.sources],
    incoming.downloadedAt
  );
}

export function parseUploadedSanctionsFile(
  text: string,
  filename: string
): SanctionsSnapshot {
  const trimmed = text.trim();
  const nowIso = new Date().toISOString();
  if (trimmed.startsWith('{') || filename.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(trimmed) as Partial<SanctionsSnapshot> & {
      entries?: SanctionsEntry[];
    };
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
      throw new Error('JSON file does not contain a valid non-empty "entries" array.');
    }
    const sources = Array.isArray(parsed.sources) && parsed.sources.length > 0
      ? parsed.sources
      : Array.from(new Set(parsed.entries.map((e) => e.source || 'CUSTOM_JSON')));
    return buildSanctionsSnapshot(parsed.entries, sources, parsed.downloadedAt || nowIso);
  }

  // Detect OpenSanctions header CSV vs OFAC SDN headerless CSV
  const firstLine = trimmed.split(/\r?\n/, 1)[0].toLowerCase();
  if (firstLine.includes('name') && firstLine.includes('id') && firstLine.includes('schema')) {
    const entries = parseOpenSanctionsCsv(trimmed, 'UN_SC');
    if (entries.length === 0) throw new Error('No sanctions entries parsed from CSV.');
    return buildSanctionsSnapshot(entries, ['UN_SC'], nowIso);
  }

  const ofacEntries = parseOfacSdnCsv(trimmed);
  if (ofacEntries.length === 0) {
    throw new Error('Unsupported sanctions file format. Use JSON snapshot, UN OpenSanctions CSV, or OFAC SDN.CSV.');
  }
  return buildSanctionsSnapshot(ofacEntries, ['OFAC_SDN'], nowIso);
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function scoreNamePair(
  qNorm: string,
  qTokens: string[],
  cRaw: string
): { score: number; matchType: SanctionsMatch['matchType'] } | null {
  const cNorm = normalizeEntityName(cRaw);
  if (!cNorm || cNorm.length < 4) return null;

  if (qNorm === cNorm) {
    return { score: 1, matchType: 'EXACT' };
  }

  // Multi-token strong overlap (requires >=2 significant tokens in BOTH to prevent false hits)
  const cTokens = tokenizeSignificant(cNorm);
  if (qTokens.length >= 2 && cTokens.length >= 2) {
    const cSet = new Set(cTokens);
    let overlap = 0;
    for (const t of qTokens) {
      if (cSet.has(t)) overlap++;
    }
    if (overlap >= 2) {
      const ratioMin = overlap / Math.min(qTokens.length, cTokens.length);
      const ratioMax = overlap / Math.max(qTokens.length, cTokens.length);
      if (ratioMin === 1 && ratioMax >= 0.75) {
        return {
          score: Number((0.86 + 0.12 * ratioMax).toFixed(2)),
          matchType: 'TOKEN_HIGH',
        };
      }
    }
  }

  // Conservative fuzzy Levenshtein for close misspellings on longer names only
  const maxLen = Math.max(qNorm.length, cNorm.length);
  const minLen = Math.min(qNorm.length, cNorm.length);
  if (minLen >= 8 && maxLen - minLen <= 2) {
    const dist = levenshteinDistance(qNorm, cNorm);
    const sim = 1 - dist / maxLen;
    if (sim >= 0.88) {
      return { score: Number(sim.toFixed(2)), matchType: 'FUZZY' };
    }
  }

  return null;
}

export function screenShipmentAgainstSanctions(
  fields: {
    exporterName?: string;
    importerName?: string;
    vesselName?: string;
  },
  snapshot: SanctionsSnapshot | null,
  extraBankNames: string[] = []
): SanctionsScreeningReport {
  const checkedAt = new Date().toISOString();
  if (!snapshot || snapshot.entries.length === 0) {
    return {
      checkedAt,
      listTotalEntries: 0,
      listSources: [],
      listDownloadedAt: null,
      listChecksum: null,
      status: 'NO_LIST_LOADED',
      screenedCount: 0,
      matches: [],
    };
  }

  const queries: Array<{ field: ScreenedFieldKey; raw: string }> = [];
  if (fields.exporterName?.trim()) queries.push({ field: 'exporterName', raw: fields.exporterName.trim() });
  if (fields.importerName?.trim()) queries.push({ field: 'importerName', raw: fields.importerName.trim() });
  if (fields.vesselName?.trim()) queries.push({ field: 'vesselName', raw: fields.vesselName.trim() });
  for (const bank of extraBankNames) {
    if (bank.trim()) queries.push({ field: 'bankName', raw: bank.trim() });
  }

  const matches: SanctionsMatch[] = [];
  const seenHits = new Set<string>();

  for (const q of queries) {
    const qNorm = normalizeEntityName(q.raw);
    if (qNorm.length < 4) continue;
    const qTokens = tokenizeSignificant(qNorm);

    let bestForQuery: SanctionsMatch | null = null;
    for (const entry of snapshot.entries) {
      const candidates = [entry.name, ...entry.aliases];
      for (const cand of candidates) {
        const hit = scoreNamePair(qNorm, qTokens, cand);
        if (!hit) continue;
        if (!bestForQuery || hit.score > bestForQuery.score) {
          bestForQuery = {
            field: q.field,
            queriedValue: q.raw,
            matchedName: cand,
            entryId: entry.id,
            source: entry.source,
            programs: entry.programs,
            countries: entry.countries,
            schema: entry.schema,
            score: hit.score,
            matchType: hit.matchType,
          };
        }
        if (hit.score === 1) break;
      }
      if (bestForQuery?.score === 1) break;
    }

    if (bestForQuery) {
      const key = `${bestForQuery.field}::${bestForQuery.entryId}`;
      if (!seenHits.has(key)) {
        seenHits.add(key);
        matches.push(bestForQuery);
      }
    }
  }

  matches.sort((a, b) => b.score - a.score);

  return {
    checkedAt,
    listTotalEntries: snapshot.totalEntries,
    listSources: snapshot.sources,
    listDownloadedAt: snapshot.downloadedAt,
    listChecksum: snapshot.checksum,
    status: matches.length > 0 ? 'REVIEW_REQUIRED' : 'CLEAR',
    screenedCount: queries.length,
    matches,
  };
}
