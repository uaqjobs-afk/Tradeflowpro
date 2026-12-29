/**
 * 100% Offline PDF.js reader & page rasterizer for TradeFlow Agent Pro.
 * Uses local bundled worker, CMaps, and standard fonts under /ocr/ — zero external CDN fetches.
 * Returns null cleanly in headless Node/Vitest environments so pure-JS PDF fallbacks keep working.
 */

export interface PdfTextItemLike {
  str: string;
  transform: number[];
  width?: number;
  height?: number;
}

export interface OfflinePdfPageResult {
  pageNumber: number;
  text: string;
  needsOcr: boolean;
  imageDataUrl?: string;
}

export interface OfflinePdfReadResult {
  numPages: number;
  pages: OfflinePdfPageResult[];
}

export interface OfflinePdfReadOptions {
  maxPages?: number;
  targetWidthPx?: number;
  onProgress?: (progressPct: number, statusText: string) => void;
}

export interface LayoutWordBox {
  text: string;
  x0: number;
  y0: number; // top-down coordinate (0 = top of page)
  x1: number;
  y1: number;
  conf?: number;
}

const KNOWN_HEADER_LABEL_RE =
  /^(?:(?:shipper|exporter|seller)(?:\s*\/\s*(?:exporter|shipper|seller))?|(?:consignee|importer|buyer)(?:\s*\/\s*(?:importer|consignee|buyer))?|notify\s*party|ocean\s*vessel|carrying\s*vessel|vessel(?:\s*name)?(?:\s*\/\s*voyage)?|port\s*of\s*loading|loading\s*port|pol|port\s*of\s*discharge|discharge\s*port|pod|country\s*of\s*origin|origin\s*country|destination\s*country|final\s*destination|invoice\s*(?:no\.?|num|number|#|ref)|invoice\s*date|bill\s*of\s*lading(?:\s*no\.?|#)?|b\/l(?:\s*no\.?|#)?|awb(?:\s*no\.?|#)?|container(?:\s*no\.?|#)?|hs\s*code|tariff\s*code|incoterms?|delivery\s*terms|gross\s*weight(?:\s*\(kg\))?|net\s*weight(?:\s*\(kg\))?|total\s*packages|packages?(?:\s*count)?|no\.?\s*of\s*packages|currency|grand\s*total|invoice\s*total|total\s*amount|total\s*value|declared\s*value|goods\s*description|description\s*of\s*goods|commodity(?:\s*description)?|acid(?:\s*no\.?|#)?|l\/c(?:\s*no\.?|#)?|free\s*zone\s*form(?:\s*no\.?|ref)?|etd|eta|doc\s*cutoff(?:\s*date)?|المصدر|الشاحن|المصدر\s*\/\s*الشاحن|المستورد|المرسل\s*إليه|المرسل\s*اليه|اسم\s*(?:الباخرة|الباخره|السفينة|السفينه)|الباخرة|السفينة|ميناء\s*الشحن|ميناء\s*التحميل|ميناء\s*الوصول|ميناء\s*التفريغ|بلد\s*المنشأ|بلد\s*المنشا|بلد\s*الوصول|رقم\s*الفاتورة|رقم\s*الفاتوره|تاريخ\s*الفاتورة|تاريخ\s*الفاتوره|رقم\s*البوليصة|رقم\s*البوليصه|رقم\s*الحاوية|البند\s*الجمركي|الرمز\s*المنسق|شروط\s*التسليم|الوزن\s*القائم|الوزن\s*الصافي|عدد\s*الطرود|الإجمالي|الاجمالي|قيمة\s*الفاتورة|وصف\s*البضاعة|وصف\s*البضاعه|العملة|العمله|رقم\s*acid|نموذج\s*المنطقة\s*الحرة)\s*[:\-=]*$/i;

function normalizeCellLabelText(text: string): string {
  return text
    .replace(/^[\[\(]+|[\]\)]+$/g, '')
    .replace(/\s*[:\-=]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLabelOnlyCell(text: string): boolean {
  const cleaned = normalizeCellLabelText(text);
  if (!cleaned || cleaned.length > 42) return false;
  return KNOWN_HEADER_LABEL_RE.test(cleaned);
}

interface LayoutCell {
  rowIdx: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  text: string;
}

function isWatermarkOrStampCell(text: string): boolean {
  const cleaned = text.replace(/[\[\](){}|~—–_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return /^(?:first|second|third|fourth|1st|2nd|3rd)?\s*(?:orig(?:inal|\.)?|duplicate|triplicate|copy(?:\s+non[\-\s]*negotiable)?|non[\-\s]*negotiable|negotiable\s+copy|surrendered|telex\s+release|draft|cancelled|void)$/i.test(
    cleaned
  );
}

function isArabicWord(w: string): boolean {
  return /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(w);
}

function isPredominantlyArabicBoxes(words: LayoutWordBox[]): boolean {
  let arCount = 0;
  let latCount = 0;
  for (const w of words) {
    const ar = (w.text.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    const lat = (w.text.match(/[A-Za-z]/g) || []).length;
    arCount += ar;
    latCount += lat;
  }
  return arCount > 0 && arCount >= latCount;
}

/**
 * Joins word boxes inside a single cell in natural reading order:
 * - For Arabic (RTL) cells: words are ordered right-to-left, while contiguous
 *   English/numeric runs (e.g. "ULSAN", "15,500,000.00", "AEULPO2601") remain left-to-right.
 * - For English/numeric (LTR) cells: words are ordered left-to-right.
 */
function stripBidiMarks(s: string): string {
  return s.replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
}

function joinBoxesInReadingOrder(words: LayoutWordBox[]): string {
  if (words.length <= 1) return stripBidiMarks(words.map((w) => w.text).join('')).trim();
  if (!isPredominantlyArabicBoxes(words)) {
    return stripBidiMarks(
      [...words]
        .sort((a, b) => a.x0 - b.x0)
        .map((w) => w.text)
        .join(' ')
    )
      .replace(/\s+([:,;])/g, '$1')
      .trim();
  }
  // Right-to-left base ordering for Arabic cells
  const rtlSorted = [...words].sort((a, b) => b.x0 - a.x0);
  const out: string[] = [];
  let i = 0;
  while (i < rtlSorted.length) {
    const cur = rtlSorted[i];
    if (!isArabicWord(cur.text) && /[A-Za-z0-9]/.test(cur.text)) {
      // Collect contiguous LTR English/number run and emit it left-to-right
      const ltrRun: LayoutWordBox[] = [cur];
      let j = i + 1;
      while (j < rtlSorted.length && !isArabicWord(rtlSorted[j].text) && /[A-Za-z0-9]/.test(rtlSorted[j].text)) {
        ltrRun.push(rtlSorted[j]);
        j++;
      }
      ltrRun.sort((a, b) => a.x0 - b.x0);
      out.push(...ltrRun.map((w) => stripBidiMarks(w.text)));
      i = j;
    } else {
      out.push(stripBidiMarks(cur.text));
      i++;
    }
  }
  return out
    .join(' ')
    .replace(/\s+([:,;])/g, '$1')
    .trim();
}

/**
 * Reconstructs layout-aware lines from positioned word boxes (PDF.js or Tesseract TSV):
 * - Separates parallel columns with ` | ` so neighbor phrases never merge into the left cell.
 * - Preserves RTL Arabic reading order inside Arabic cells and rows.
 * - When a cell contains ONLY a known customs header label (e.g. "Shipper / Exporter:" left,
 *   "Invoice No:" right), binds it directly to the value cell IMMEDIATELY BELOW it inside
 *   the same X-column band instead of grabbing the parallel phrase on the same horizontal row.
 */
export function reconstructLayoutAwareTextFromBoxes(rawBoxes: LayoutWordBox[]): string {
  const boxes = rawBoxes
    .map((b) => ({
      text: (b.text || '').trim(),
      x0: Number(b.x0) || 0,
      y0: Number(b.y0) || 0,
      x1: Number(b.x1) || Number(b.x0) || 0,
      y1: Number(b.y1) || Number(b.y0) + 10,
      conf: b.conf,
    }))
    .filter((b) => {
      if (!b.text) return false;
      // Drop ultra-low-confidence isolated punctuation/speckle noise from OCR TSV
      if (typeof b.conf === 'number' && b.conf >= 0 && b.conf < 18) {
        if (b.text.length <= 2 && !/[A-Za-z0-9\u0600-\u06FF]/.test(b.text)) return false;
      }
      return true;
    });

  if (boxes.length === 0) return '';

  // Group boxes into horizontal visual rows (top-down y0 ascending)
  boxes.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const rows: Array<{ yMid: number; avgH: number; boxes: LayoutWordBox[] }> = [];
  for (const box of boxes) {
    const h = Math.max(6, box.y1 - box.y0);
    const yMid = (box.y0 + box.y1) / 2;
    const tol = Math.max(4, Math.min(18, h * 0.65));
    const existing = rows.find((r) => Math.abs(r.yMid - yMid) <= tol);
    if (existing) {
      existing.boxes.push(box);
      const count = existing.boxes.length;
      existing.yMid = (existing.yMid * (count - 1) + yMid) / count;
      existing.avgH = (existing.avgH * (count - 1) + h) / count;
    } else {
      rows.push({ yMid, avgH: h, boxes: [box] });
    }
  }
  rows.sort((a, b) => a.yMid - b.yMid);

  // Build horizontal column cells inside each row using wide horizontal gutters
  const rowCells: LayoutCell[][] = [];
  const allCells: LayoutCell[] = [];
  const medianRowH =
    rows.length > 0
      ? rows.map((r) => r.avgH).sort((a, b) => a - b)[Math.floor(rows.length / 2)]
      : 12;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx];
    row.boxes.sort((a, b) => a.x0 - b.x0);
    const cellGapThreshold = Math.max(22, row.avgH * 2.15);
    const cells: LayoutCell[] = [];
    let current: LayoutWordBox[] = [];

    const flush = () => {
      if (current.length === 0) return;
      const text = joinBoxesInReadingOrder(current);
      if (!text) {
        current = [];
        return;
      }
      const cell: LayoutCell = {
        rowIdx: rIdx,
        x0: current[0].x0,
        x1: Math.max(...current.map((w) => w.x1)),
        y0: Math.min(...current.map((w) => w.y0)),
        y1: Math.max(...current.map((w) => w.y1)),
        text,
      };
      cells.push(cell);
      allCells.push(cell);
      current = [];
    };

    let prevEnd = -Infinity;
    for (const w of row.boxes) {
      // Split columns when Tesseract inserts horizontal rule noise like "~~", "___", "——"
      const isRuleSeparator = /^[~—–_=|]{2,}$/.test(w.text);
      if (isRuleSeparator) {
        flush();
        prevEnd = Math.max(prevEnd, w.x1);
        continue;
      }
      if (current.length > 0 && w.x0 - prevEnd > cellGapThreshold) {
        flush();
      }
      current.push(w);
      prevEnd = Math.max(prevEnd, w.x1);
    }
    flush();
    rowCells.push(cells);
  }

  // Pair label-only header cells with the value cell directly below in the same X-column band
  const synthesizedPairs: string[] = [];
  const consumedBelowCellKeys = new Set<string>();
  const keyOf = (c: LayoutCell) => `${c.rowIdx}:${c.x0.toFixed(1)}:${c.y0.toFixed(1)}`;
  const horizMargin = Math.max(18, medianRowH * 1.8);
  const maxVerticalLookahead = Math.max(40, medianRowH * 3.6);

  for (let rIdx = 0; rIdx < rowCells.length; rIdx++) {
    const cellsInRow = rowCells[rIdx];
    for (const cell of cellsInRow) {
      if (!isLabelOnlyCell(cell.text)) continue;

      const labelText = normalizeCellLabelText(cell.text);
      const cellWidth = Math.max(10, cell.x1 - cell.x0);
      // Determine horizontal column boundary so we never leak into an adjacent column
      const nextRightCell = cellsInRow.find((other) => other !== cell && other.x0 > cell.x1 - 2);
      const prevLeftCell = [...cellsInRow]
        .reverse()
        .find((other) => other !== cell && other.x1 < cell.x0 + 2);
      const bandLeft = prevLeftCell
        ? (prevLeftCell.x1 + cell.x0) / 2
        : Math.max(0, cell.x0 - horizMargin);
      const bandRight = nextRightCell
        ? (cell.x1 + nextRightCell.x0) / 2
        : cell.x1 + Math.max(horizMargin * 3, cellWidth * 2.2);

      // Search up to 2 subsequent rows strictly inside this column band
      const belowValues: string[] = [];
      for (let nr = rIdx + 1; nr < Math.min(rowCells.length, rIdx + 3); nr++) {
        const candidates = rowCells[nr].filter((cand) => {
          if (cand.y0 - cell.y1 > maxVerticalLookahead) return false;
          if (isWatermarkOrStampCell(cand.text)) return false;
          // Never steal a value that obviously sits under a DIFFERENT column header in the same row
          const overlapLeft = Math.max(bandLeft, cand.x0);
          const overlapRight = Math.min(bandRight, cand.x1);
          const overlap = Math.max(0, overlapRight - overlapLeft);
          const candW = Math.max(1, cand.x1 - cand.x0);
          const candCenterX = (cand.x0 + cand.x1) / 2;
          return candCenterX >= bandLeft && candCenterX <= bandRight && overlap >= Math.min(candW, cellWidth) * 0.35;
        });
        if (candidates.length === 0) continue;

        // Stop if we hit another header label in the same column
        if (candidates.some((c) => isLabelOnlyCell(c.text))) break;

        // Sort candidates in natural reading order within the band
        const candRowIsAr = candidates.some((c) => isArabicWord(c.text));
        candidates.sort((a, b) => (candRowIsAr ? b.x0 - a.x0 : a.x0 - b.x0));
        const valueLine = candidates
          .map((c) => c.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();

        // Don't swallow an inline "OtherLabel: value" row from another field
        if (belowValues.length === 0 && /^[A-Za-z\u0600-\u06FF\s/]{3,26}:\s*\S/.test(valueLine)) {
          const maybeLabel = valueLine.split(':')[0];
          if (isLabelOnlyCell(maybeLabel)) break;
        }

        // Don't let a Port of loading / Port of discharge label swallow a vessel name ("MV. ...")
        if (
          /port\s*of\s*(?:loading|discharge)|ميناء/i.test(labelText) &&
          /^(?:m\/?v\.?|ss\.?)\s+[a-z0-9\s.\-]+$/i.test(valueLine)
        ) {
          continue;
        }

        if (valueLine) {
          belowValues.push(valueLine);
          candidates.forEach((c) => consumedBelowCellKeys.add(keyOf(c)));
          // Single-line fields like dates/numbers/codes shouldn't swallow the next unrelated line
          if (
            belowValues.length >= 1 &&
            /(?:\d{2,4}[-\/]\d{1,2}[-\/]\d{1,4}|\b\d{4}\.\d{2}\b|\b(?:USD|EUR|SAR|AED|EGP|FOB|CIF|CFR)\b|invoice|date|total|weight|port|vessel|رقم|تاريخ|ميناء)/i.test(
              labelText
            )
          ) {
            break;
          }
          if (belowValues.length >= 2) break;
        }
      }

      if (belowValues.length > 0) {
        synthesizedPairs.push(`${labelText}: ${belowValues.join(' ')}`);
        consumedBelowCellKeys.add(keyOf(cell));
      }
    }
  }

  // Emit paired Header: Value lines plus remaining non-consumed cells isolated by ` | `
  const outLines: string[] = [];
  for (const row of rowCells) {
    const remaining = row.filter((c) => !consumedBelowCellKeys.has(keyOf(c)));
    if (remaining.length === 0) continue;
    const rowTextAll = remaining.map((c) => c.text).join(' ');
    const arLen = (rowTextAll.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    const latLen = (rowTextAll.match(/[A-Za-z]/g) || []).length;
    const ordered =
      arLen > latLen ? [...remaining].sort((a, b) => b.x0 - a.x0) : remaining;
    outLines.push(ordered.map((c) => c.text).join(' | '));
  }

  if (synthesizedPairs.length > 0) {
    return [...synthesizedPairs, ...outLines].join('\n').trim();
  }
  return outLines.join('\n').trim();
}

/** Parses Tesseract TSV output (word level=5) into spatial word boxes */
export function parseTesseractTsvToWordBoxes(tsv: string): LayoutWordBox[] {
  if (!tsv || typeof tsv !== 'string') return [];
  const lines = tsv.split(/\r?\n/);
  if (lines.length < 2) return [];
  const boxes: LayoutWordBox[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split('\t');
    if (parts.length < 12) continue;
    const level = Number(parts[0]);
    if (level !== 5) continue;
    const left = Number(parts[6]);
    const top = Number(parts[7]);
    const width = Number(parts[8]);
    const height = Number(parts[9]);
    const conf = Number(parts[10]);
    const text = parts.slice(11).join('\t').trim();
    if (!text || !Number.isFinite(left) || !Number.isFinite(top) || width <= 0 || height <= 0) {
      continue;
    }
    boxes.push({
      text,
      x0: left,
      y0: top,
      x1: left + width,
      y1: top + height,
      conf: Number.isFinite(conf) ? conf : undefined,
    });
  }
  return boxes;
}

/** Computes weighted mean word confidence (0..100) from Tesseract TSV output */
export function computeTsvMeanConfidence(tsv: string): number {
  const boxes = parseTesseractTsvToWordBoxes(tsv);
  if (boxes.length === 0) return 0;
  let weightedSum = 0;
  let weightTotal = 0;
  for (const b of boxes) {
    if (typeof b.conf !== 'number' || !Number.isFinite(b.conf) || b.conf < 0) continue;
    const w = Math.max(1, b.text.length);
    weightedSum += b.conf * w;
    weightTotal += w;
  }
  return weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;
}

/** Converts Tesseract TSV spatial boxes into clean column-isolated text, falling back safely to flat text */
export function reconstructTextFromTesseractTsv(tsv: string, fallbackText: string): string {
  const boxes = parseTesseractTsvToWordBoxes(tsv);
  if (boxes.length < 3) return (fallbackText || '').trim();
  const layoutText = reconstructLayoutAwareTextFromBoxes(boxes);
  return layoutText || (fallbackText || '').trim();
}

/**
 * Reconstructs readable, column-isolated multi-column lines from PDF.js positioned
 * text items — converting PDF bottom-up Y to top-down coordinates so column headers
 * automatically pair with values located directly below them.
 */
export function reconstructPdfTextLinesFromItems(items: PdfTextItemLike[]): string {
  const valid = items
    .map((item) => {
      const str = typeof item.str === 'string' ? item.str : '';
      const x = Array.isArray(item.transform) ? Number(item.transform[4] ?? 0) : 0;
      const y = Array.isArray(item.transform) ? Number(item.transform[5] ?? 0) : 0;
      const w = typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : str.length * 5;
      const h =
        typeof item.height === 'number' && Number.isFinite(item.height) && item.height > 0
          ? item.height
          : 10;
      return { str, x, y, w, h };
    })
    .filter((i) => i.str.trim().length > 0);

  if (valid.length === 0) return '';

  const maxY = Math.max(...valid.map((v) => v.y + v.h));
  const boxes: LayoutWordBox[] = valid.map((v) => {
    const topY = maxY - (v.y + v.h);
    return {
      text: v.str.trim(),
      x0: v.x,
      y0: topY,
      x1: v.x + Math.max(2, v.w),
      y1: topY + v.h,
    };
  });

  return reconstructLayoutAwareTextFromBoxes(boxes);
}

/**
 * Checks whether an extracted PDF text layer is genuine, legible document text
 * rather than empty, replacement-char garbled, or font-license noise.
 */
export function isPdfExtractedTextUsable(rawText: string): boolean {
  const trimmed = (rawText || '').trim();
  if (trimmed.length < 18) return false;

  const replacementCount = (trimmed.match(/\uFFFD/g) || []).length;
  if (replacementCount / trimmed.length > 0.05) return false;

  const readableChars = (
    trimmed.match(/[A-Za-z0-9\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []
  ).length;
  if (readableChars < 12) return false;

  const nonSpaceChars = trimmed.replace(/\s+/g, '').length;
  if (nonSpaceChars > 0 && readableChars / nonSpaceChars < 0.45) return false;

  if (
    /opentype layout logic|copyright\s*(?:\(c\)|©)?.*hancock/i.test(trimmed) &&
    readableChars < 240
  ) {
    return false;
  }

  return true;
}

/**
 * Reads a PDF buffer entirely offline in the browser via pdfjs-dist, extracting
 * positioned text lines and rendering page 1 + any scanned/unreadable page to
 * crisp PNG canvas data URLs for Tesseract OCR and Manual ROI cropping.
 */
export async function readPdfPagesOfflineWithPdfJs(
  buffer: ArrayBuffer,
  options?: OfflinePdfReadOptions
): Promise<OfflinePdfReadResult | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  const maxPages = Math.max(1, Math.min(25, options?.maxPages ?? 20));
  const targetWidthPx = Math.max(1000, Math.min(2200, options?.targetWidthPx ?? 1650));

  interface PdfLoadingTaskLike {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getTextContent: () => Promise<{ items: unknown[] }>;
        getViewport: (params: { scale: number }) => { width: number; height: number };
        render: (params: {
          canvasContext: CanvasRenderingContext2D;
          viewport: { width: number; height: number };
          canvas: HTMLCanvasElement;
        }) => { promise: Promise<void> };
      }>;
    }>;
    destroy: () => Promise<void>;
  }

  let loadingTask: PdfLoadingTaskLike | null = null;

  try {
    const [pdfjs, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    if (pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
    }

    // Clone buffer so PDF.js worker transfer cannot detach caller's ArrayBuffer
    const dataCopy = new Uint8Array(buffer.slice(0));
    options?.onProgress?.(8, 'Reading PDF pages offline...');

    const task = pdfjs.getDocument({
      data: dataCopy,
      cMapUrl: '/ocr/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/ocr/standard_fonts/',
      useSystemFonts: true,
      disableFontFace: false,
    }) as unknown as PdfLoadingTaskLike;
    loadingTask = task;

    const pdfDoc = await task.promise;
    const pagesToRead = Math.min(pdfDoc.numPages, maxPages);
    const pages: OfflinePdfPageResult[] = [];

    for (let pageNumber = 1; pageNumber <= pagesToRead; pageNumber++) {
      const pct = Math.min(34, 10 + Math.round((pageNumber / Math.max(1, pagesToRead)) * 24));
      options?.onProgress?.(pct, `Inspecting PDF page ${pageNumber} of ${pagesToRead}...`);

      const page = await pdfDoc.getPage(pageNumber);
      let reconstructedText = '';
      try {
        const textContent = await page.getTextContent();
        const textItems = (textContent.items || []).filter(
          (item: unknown): item is PdfTextItemLike =>
            typeof item === 'object' &&
            item !== null &&
            'str' in item &&
            'transform' in item &&
            Array.isArray((item as PdfTextItemLike).transform)
        );
        reconstructedText = reconstructPdfTextLinesFromItems(textItems);
      } catch {
        reconstructedText = '';
      }

      const usable = isPdfExtractedTextUsable(reconstructedText);
      const needsOcr = !usable;
      let imageDataUrl: string | undefined;

      // Render page 1 always (for ROI cropper/thumbnail) and any page needing OCR
      if (needsOcr || pageNumber === 1) {
        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const rawScale = targetWidthPx / Math.max(1, baseViewport.width);
          const scale = Math.max(1.2, Math.min(3.0, rawScale));
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            // Lossless PNG for pages going to OCR prevents JPEG ringing halos around Arabic dots & small digits
            imageDataUrl = needsOcr
              ? canvas.toDataURL('image/png')
              : canvas.toDataURL('image/jpeg', 0.88);
          }
        } catch {
          imageDataUrl = undefined;
        }
      }

      pages.push({
        pageNumber,
        text: usable ? reconstructedText : '',
        needsOcr,
        imageDataUrl,
      });
    }

    return {
      numPages: pdfDoc.numPages,
      pages,
    };
  } catch {
    return null;
  } finally {
    if (loadingTask) {
      try {
        await (loadingTask as PdfLoadingTaskLike).destroy();
      } catch {
        // Ignore cleanup failure
      }
    }
  }
}
