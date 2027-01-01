import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Crop,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Flag,
  Layers,
  Link2,
  Plus,
  RefreshCw,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { DOCUMENT_CATALOG } from '../data/demoShipments';
import {
  ComplianceEvaluation,
  DocumentCategory,
  DocumentSegment,
  EntityDocsSummary,
  Language,
  ShipmentFields,
  ShipmentRecord,
  TradeRegime,
  UploadedFileRecord,
  VerificationState,
} from '../types/tradeflow';
import { mergeChecklistWithMatchedLaws } from '../utils/complianceEngine';
import {
  detectDocumentCategoryFromText,
  extractFieldsFromText,
  mergeSegmentedPacketFields,
  parseUploadedFileOffline,
  redactPiiText,
  renderTextPagePreviewDataUrl,
  RoiCropSpec,
  SAMPLE_COMMERCIAL_INVOICE_DATA,
  splitAndClassifyDocumentSections,
} from '../utils/documentEngine';
import { hasFontStreamNoise } from '../utils/maritimeSanitizer';
import {
  ALL_MANUAL_FIELD_SPECS,
  buildDynamicDocumentFieldGroups,
  buildLegalIntegritySummary,
  DynamicDocumentFieldGroup,
} from '../utils/documentFieldSchema';

function RoiCropCanvas({
  file,
  roi,
  onChangeRoi,
}: {
  file: UploadedFileRecord;
  roi: RoiCropSpec;
  onChangeRoi: (next: RoiCropSpec) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragStartRef = useRef<{ xPct: number; yPct: number } | null>(null);
  const [imgObj, setImgObj] = useState<HTMLImageElement | null>(null);

  const previewSrc =
    file.previewDataUrl ||
    renderTextPagePreviewDataUrl(file.name, file.extractedTextSnippet || '') ||
    '';

  useEffect(() => {
    if (!previewSrc) {
      setImgObj(null);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled) setImgObj(img);
    };
    img.onerror = () => {
      if (!cancelled) setImgObj(null);
    };
    img.src = previewSrc;
    return () => {
      cancelled = true;
    };
  }, [previewSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, w, h);

    const rot = roi.rotationDeg ?? 0;
    if (imgObj && imgObj.width > 0 && imgObj.height > 0) {
      const swap = rot === 90 || rot === 270;
      const srcW = swap ? imgObj.height : imgObj.width;
      const srcH = swap ? imgObj.width : imgObj.height;
      const scale = Math.min((w - 16) / srcW, (h - 16) / srcH);
      const drawW = imgObj.width * scale;
      const drawH = imgObj.height * scale;

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);
      ctx.drawImage(imgObj, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = '13px sans-serif';
      ctx.fillText(`Preview (${file.name})`, 24, 40);
    }

    // Draw semi-transparent backdrop + highlighted ROI crop box
    const rx = Math.round((Math.max(0, Math.min(95, roi.xPct)) / 100) * w);
    const ry = Math.round((Math.max(0, Math.min(95, roi.yPct)) / 100) * h);
    const rw = Math.max(16, Math.round((Math.max(5, Math.min(100 - roi.xPct, roi.wPct)) / 100) * w));
    const rh = Math.max(16, Math.round((Math.max(5, Math.min(100 - roi.yPct, roi.hPct)) / 100) * h));

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(0, 0, w, ry);
    ctx.fillRect(0, ry + rh, w, h - (ry + rh));
    ctx.fillRect(0, ry, rx, rh);
    ctx.fillRect(rx + rw, ry, w - (rx + rw), rh);

    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    // Corner handles
    ctx.fillStyle = '#d97706';
    const hs = 6;
    ctx.fillRect(rx - hs / 2, ry - hs / 2, hs, hs);
    ctx.fillRect(rx + rw - hs / 2, ry - hs / 2, hs, hs);
    ctx.fillRect(rx - hs / 2, ry + rh - hs / 2, hs, hs);
    ctx.fillRect(rx + rw - hs / 2, ry + rh - hs / 2, hs, hs);
  }, [file.name, imgObj, roi]);

  const toPctCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { xPct: 0, yPct: 0 };
    const rect = canvas.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(0, Math.min(100, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    return { xPct, yPct };
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="roi-crop-canvas"
      width={460}
      height={300}
      onPointerDown={(e) => {
        dragStartRef.current = toPctCoords(e);
      }}
      onPointerMove={(e) => {
        if (!dragStartRef.current) return;
        const cur = toPctCoords(e);
        const start = dragStartRef.current;
        const xPct = Math.min(start.xPct, cur.xPct);
        const yPct = Math.min(start.yPct, cur.yPct);
        const wPct = Math.max(10, Math.abs(cur.xPct - start.xPct));
        const hPct = Math.max(10, Math.abs(cur.yPct - start.yPct));
        onChangeRoi({ ...roi, xPct, yPct, wPct, hPct });
      }}
      onPointerUp={() => {
        dragStartRef.current = null;
      }}
      onPointerLeave={() => {
        dragStartRef.current = null;
      }}
      className="h-auto w-full cursor-crosshair rounded-lg border border-slate-300 bg-slate-100"
    />
  );
}

interface IntakeAndReviewViewProps {
  lang: Language;
  shipment: ShipmentRecord;
  evaluation: ComplianceEvaluation;
  piiRedactionMode?: boolean;
  onUpdateField: (
    field: keyof ShipmentFields,
    value: string | number | boolean | EntityDocsSummary | null
  ) => void;
  onToggleFieldVerification: (field: keyof ShipmentFields, next: VerificationState) => void;
  onToggleDocPresence: (category: DocumentCategory, present: boolean) => void;
  onToggleDocVerification: (category: DocumentCategory, next: VerificationState) => void;
  onApplyExtractedData: (
    fields: Partial<ShipmentFields>,
    detectedCategory: DocumentCategory | null,
    fileRecord?: UploadedFileRecord,
    sourceAction?: 'DOCUMENT_UPLOADED' | 'OCR_SIMULATED',
    replaceFields?: boolean,
    segmentsOverride?: DocumentSegment[]
  ) => void;
  onAddUploadedFiles: (
    files: UploadedFileRecord[],
    mode?: 'auto' | 'append' | 'replace'
  ) => void;
  onRemoveUploadedFile: (fileId: string) => void;
  onClearUploadedFiles: () => void;
  onReprocessUploadedFile?: (
    fileId: string,
    roi?: RoiCropSpec,
    onProgress?: (pct: number, status: string) => void
  ) => Promise<void>;
  onViewMatchedLaws: () => void;
  lcCheckerPanel?: React.ReactNode;
  hsLookupPanel?: React.ReactNode;
}

export function IntakeAndReviewView({
  lang,
  shipment,
  evaluation,
  piiRedactionMode = false,
  onUpdateField,
  onToggleFieldVerification,
  onToggleDocPresence,
  onToggleDocVerification,
  onApplyExtractedData,
  onAddUploadedFiles,
  onRemoveUploadedFile,
  onClearUploadedFiles,
  onReprocessUploadedFile,
  onViewMatchedLaws,
  lcCheckerPanel,
  hsLookupPanel,
}: IntakeAndReviewViewProps) {
  const isAr = lang === 'ar';
  const [isDragging, setIsDragging] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [intakeFeedback, setIntakeFeedback] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'success' | 'warning'>('success');
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [roiModalFileId, setRoiModalFileId] = useState<string | null>(null);
  const [roiDraft, setRoiDraft] = useState<RoiCropSpec>({
    xPct: 0,
    yPct: 0,
    wPct: 100,
    hPct: 100,
    rotationDeg: 0,
  });
  const [showAllManualFields, setShowAllManualFields] = useState(false);
  const [manualEntryOpen, setManualEntryOpen] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<{
    active: boolean;
    pct: number;
    status: string;
    fileLabel?: string;
  } | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const appendInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSelectedFileId(null);
    setRoiModalFileId(null);
    setIntakeFeedback(null);
    setPasteText('');
    setShowAllManualFields(false);
    setManualEntryOpen(false);
    setRoiDraft({ xPct: 0, yPct: 0, wPct: 100, hPct: 100, rotationDeg: 0 });
  }, [shipment.id]);

  useEffect(() => {
    if (shipment.uploadedFiles.length === 0) {
      setSelectedFileId(null);
      setRoiModalFileId(null);
    }
  }, [shipment.uploadedFiles.length]);

  const mergedChecklist = mergeChecklistWithMatchedLaws(
    shipment.documents,
    evaluation.matchedLaws,
    (shipment.fields.regime || (shipment.fields.freeZoneFormRef ? 'FREE_ZONE_IMPORT' : 'COMMERCIAL_IMPORT')) === 'FREE_ZONE_IMPORT'
  );
  const shipmentWithMergedDocs: ShipmentRecord = {
    ...shipment,
    documents: mergedChecklist,
  };
  const dynamicDocGroups = buildDynamicDocumentFieldGroups(shipmentWithMergedDocs, evaluation);
  const legalIntegrity = buildLegalIntegritySummary(
    shipmentWithMergedDocs,
    evaluation,
    dynamicDocGroups
  );
  const claimedFieldKeys = new Set<keyof ShipmentFields>();
  for (const grp of dynamicDocGroups) {
    for (const f of grp.primaryFields) claimedFieldKeys.add(f.key);
  }
  const unclaimedManualSpecs = ALL_MANUAL_FIELD_SPECS.filter(
    (spec) => !claimedFieldKeys.has(spec.key)
  );

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        isAr
          ? 'الكاميرا غير مدعومة في هذا المتصفح. استخدم رفع الملفات أو لصق النص.'
          : 'Camera access is not available in this browser. Use file upload or text paste instead.'
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError(
        isAr
          ? 'تعذر الوصول للكاميرا (تم رفض الإذن أو لا توجد كاميرا). يمكنك رفع صورة أو لصق النص مباشرة.'
          : 'Camera permission denied or no camera device detected. Upload an image file or paste document text.'
      );
    }
  };

  const handleCapturePhoto = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 800;
    canvas.height = video.videoHeight || 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], `camera-scan-${Date.now()}.png`, {
        type: 'image/png',
      });
      setOcrProgress({
        active: true,
        pct: 8,
        status: isAr ? 'جارٍ قراءة نص الفاتورة من الكاميرا...' : 'Recognizing invoice text...',
      });
      try {
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const { record } = await parseUploadedFileOffline(file, {
          language: 'ara+eng',
          onProgress: (pct, status) =>
            setOcrProgress({ active: true, pct, status, fileLabel: file.name }),
        });
        const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        record.extractionDurationMs = Math.max(1, Math.round(endedAt - startedAt));
        const hadExistingFiles = shipment.uploadedFiles.length > 0;
        onAddUploadedFiles([record], hadExistingFiles ? 'append' : 'auto');
        setSelectedFileId(record.id);
        stopCamera();
        const rawCount = record.rawExtractedCount ?? 0;
        setFeedbackTone(record.isImageDraftFallback ? 'warning' : 'success');
        setIntakeFeedback(
          record.isImageDraftFallback
            ? isAr
              ? hadExistingFiles
                ? 'تمت إضافة صورة الكاميرا لقائمة المستندات (٠ حقول مستخرجة — أكمل الحقول يدوياً).'
                : 'تم مسح الحقول السابقة وفحص صورة الكاميرا (٠ حقول نصية — استخدم لصق النص أو الإدخال اليدوي).'
              : hadExistingFiles
              ? 'Added camera scan to packet queue (0 text fields detected — inspect or complete fields manually).'
              : 'Cleared previous shipment data and inspected camera scan (0 text fields detected — complete highlighted fields manually or paste text).'
            : isAr
            ? hadExistingFiles
              ? `تمت إضافة صورة الكاميرا واستخراج ${rawCount} حقل وتوحيدها مع المستندات السابقة.`
              : `تم مسح البيانات القديمة واستخراج ${rawCount} حقل من الصورة عبر OCR.`
            : hadExistingFiles
            ? `Added camera scan (${rawCount} fields) and cross-matched with existing shipment files.`
            : `Cleared old fields and extracted ${rawCount} field(s) via browser OCR.`
        );
      } finally {
        setOcrProgress(null);
      }
    }, 'image/png');
  };

  const handleFilesSelected = async (
    files: FileList | null,
    mode: 'auto' | 'append' | 'replace' = 'auto'
  ) => {
    if (!files || files.length === 0) return;
    const fileArray = Array.from(files);
    const hadExistingFiles = shipment.uploadedFiles.length > 0;
    const isAppending = mode === 'append' || (mode === 'auto' && hadExistingFiles);

    const parsedRecords: UploadedFileRecord[] = [];
    let totalSegments = 0;
    let totalRawFields = 0;
    let sparseCount = 0;

    setOcrProgress({
      active: true,
      pct: 5,
      status: isAr ? 'جارٍ تشغيل محرك OCR المحلي...' : 'Recognizing invoice text...',
      fileLabel: `${fileArray[0].name} (1/${fileArray.length})`,
    });

    try {
      for (let idx = 0; idx < fileArray.length; idx += 1) {
        const file = fileArray[idx];
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const { record } = await parseUploadedFileOffline(file, {
          language: 'ara+eng',
          onProgress: (pct, status) =>
            setOcrProgress({
              active: true,
              pct: Math.round(((idx + pct / 100) / fileArray.length) * 100),
              status,
              fileLabel: `${file.name} (${idx + 1}/${fileArray.length})`,
            }),
        });
        const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        record.extractionDurationMs = Math.max(1, Math.round(endedAt - startedAt));
        parsedRecords.push(record);
        totalSegments += record.segments?.length ?? 1;
        totalRawFields += record.rawExtractedCount ?? Object.keys(record.detectedFields).length;
        if (record.isImageDraftFallback) sparseCount += 1;
      }

      onAddUploadedFiles(parsedRecords, mode);
      setSelectedFileId(parsedRecords[parsedRecords.length - 1]?.id ?? null);

      const allSparse = sparseCount === parsedRecords.length && totalRawFields === 0;
      const hasBlockedOcr = parsedRecords.some(
        (r) =>
          r.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
          r.quarantinedAsPosReceipt ||
          r.quarantinedAsCorrupted
      );
      setFeedbackTone(allSparse || hasBlockedOcr ? 'warning' : 'success');

      if (hasBlockedOcr) {
        setIntakeFeedback(
          isAr
            ? `تم عزل أو حظر تقييم ${fileArray.length} ملف/صور بسبب تشويش OCR أو نمط إيصال POS أو غياب مفاتيح الشحنة الأساسية (OCR_CORRUPTED_REPROCESS_REQUIRED).`
            : `Inspected ${fileArray.length} file(s) — flagged OCR_CORRUPTED_REPROCESS_REQUIRED (font/POS noise or zero core shipment keys). Re-run OCR or apply Manual ROI Crop below.`
        );
      } else if (allSparse) {
        setIntakeFeedback(
          isAr
            ? `تم فحص ${fileArray.length} ملف/صور (٠ حقول مستخرجة — أكمل الحقول المظللة يدوياً أو الصق النص أو اختر تعبئة نموذج).`
            : `Inspected ${fileArray.length} file(s) (0 text fields extracted — complete highlighted fields manually, paste text, or click "Fill Sample Commercial Invoice Data").`
        );
      } else if (parsedRecords.length > 1 || isAppending) {
        const finalCount = isAppending
          ? shipment.uploadedFiles.length + parsedRecords.length
          : parsedRecords.length;
        setIntakeFeedback(
          isAr
            ? `تمت معالجة ${parsedRecords.length} ملف/صور (الإجمالي ${finalCount} في الحزمة) وتوحيد ${totalRawFields} حقل مع مطابقة البيانات عبر الصور والمستندات.`
            : `Processed ${parsedRecords.length} file(s) (${finalCount} total in packet), extracted ${totalRawFields} fields across ${totalSegments} document(s), and updated cross-document match checks.`
        );
      } else {
        const single = parsedRecords[0];
        const segCount = single.segments?.length ?? 0;
        setIntakeFeedback(
          segCount > 1
            ? isAr
              ? `تم تقسيم "${single.name}" إلى ${segCount} مستندات منفصلة واستخراج ${totalRawFields} حقل مع تفعيل مطابقة البيانات عبر المستندات.`
              : `Split "${single.name}" into ${segCount} classified documents, marked checklist items attached, and extracted ${totalRawFields} merged fields with cross-document reconciliation.`
            : isAr
            ? `تم مسح البيانات القديمة واستخراج ${totalRawFields} حقل حقيقي من "${single.name}" وإعادة تقييم القوانين والتنبيهات.`
            : `Cleared previous data and extracted ${totalRawFields} field(s) from "${single.name}" (${single.ocrEngineUsed === 'tesseract' ? 'Tesseract OCR' : 'Document Parser'}). Compliance & laws re-evaluated.`
        );
      }
    } finally {
      setOcrProgress(null);
    }
  };

  const handleParsePastedText = () => {
    if (!pasteText.trim()) return;
    const segments = splitAndClassifyDocumentSections(pasteText, 'pasted-packet.txt');
    const isNoiseOrBlocked =
      hasFontStreamNoise(pasteText) ||
      (segments.length > 0 &&
        segments.every(
          (s) =>
            s.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' || s.quarantinedAsPosReceipt
        ));
    const fields = isNoiseOrBlocked
      ? {}
      : segments.length > 1
      ? mergeSegmentedPacketFields(segments)
      : extractFieldsFromText(pasteText);
    const cat = isNoiseOrBlocked
      ? null
      : segments[0]?.category || detectDocumentCategoryFromText(pasteText, 'pasted-document.txt');
    onApplyExtractedData(
      fields,
      cat || 'commercial_invoice',
      undefined,
      'DOCUMENT_UPLOADED',
      true,
      isNoiseOrBlocked ? [] : segments
    );
    const count = Object.keys(fields).length;
    const hasBlockedSeg =
      isNoiseOrBlocked ||
      segments.some(
        (s) => s.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' || s.quarantinedAsPosReceipt
      );
    if (hasBlockedSeg) {
      setFeedbackTone('warning');
      setIntakeFeedback(
        isAr
          ? 'تم رصد تشويش خطوط PDF أو نمط إيصال POS أو عدم كفاية مفاتيح الشحنة الأساسية (OCR_CORRUPTED_REPROCESS_REQUIRED) — تم حظر التقييم الرقمي.'
          : 'OCR_CORRUPTED_REPROCESS_REQUIRED: Detected PDF font stream noise, quarantined POS receipt text, or zero core shipment keys — numeric compliance score blocked.'
      );
      return;
    }
    setFeedbackTone('success');
    setIntakeFeedback(
      segments.length > 1
        ? isAr
          ? `تم تقسيم النص الملصوق إلى ${segments.length} أقسام مستندات واستخراج ${count} حقل مع تشغيل فحص التطابق.`
          : `Split pasted packet into ${segments.length} document sections and extracted ${count} fields with cross-document checks.`
        : isAr
        ? `تم مسح البيانات القديمة واستخراج ${count} حقل من النص الملصوق بنجاح.`
        : `Cleared old fields and extracted ${count} field(s) from pasted text.`
    );
  };

  const handleTriggerReprocess = async (fileId: string, roi?: RoiCropSpec) => {
    if (!onReprocessUploadedFile) return;
    const target = shipment.uploadedFiles.find((f) => f.id === fileId);
    setOcrProgress({
      active: true,
      pct: 12,
      status: isAr ? 'جارٍ إعادة تشغيل OCR...' : 'Re-running preprocessed OCR...',
      fileLabel: target?.name,
    });
    try {
      await onReprocessUploadedFile(fileId, roi, (pct, status) =>
        setOcrProgress({ active: true, pct, status, fileLabel: target?.name })
      );
      setRoiModalFileId(null);
      setFeedbackTone('success');
      setIntakeFeedback(
        isAr
          ? `تمت إعادة معالجة "${target?.name || 'المستند'}" عبر محرك OCR المحلي وتحديث التقييم.`
          : `Re-processed "${target?.name || 'document'}" with offline OCR preprocessing and updated compliance evaluation.`
      );
    } finally {
      setOcrProgress(null);
    }
  };

  const handleSimulateOcr = () => {
    const sampleOcrFields: Partial<ShipmentFields> = {
      exporterName: shipment.fields.exporterName || 'Alexandria Marine Exports Ltd.',
      importerName: shipment.fields.importerName || 'Gulf Horizon Logistics LLC',
      originCountry: shipment.fields.originCountry || 'Egypt',
      originPort: shipment.fields.originPort || 'Alexandria Port (EGALY)',
      destinationCountry: shipment.fields.destinationCountry || 'UAE',
      destinationPort: shipment.fields.destinationPort || 'Jebel Ali Port (AEJEA)',
      incoterms: shipment.fields.incoterms || 'CIF',
      hsCode: shipment.fields.hsCode || '8544.49',
      goodsDescriptionEn:
        shipment.fields.goodsDescriptionEn || 'Industrial Copper Control Cables',
      goodsDescriptionAr:
        shipment.fields.goodsDescriptionAr || 'كابلات تحكم نحاسية صناعية',
      invoiceNumber: shipment.fields.invoiceNumber || 'INV-2026-OCR-412',
      invoiceCurrency: shipment.fields.invoiceCurrency || 'USD',
      invoiceTotal: shipment.fields.invoiceTotal ?? 48500,
      packingListValue: shipment.fields.packingListValue ?? 48500,
      grossWeightKg: shipment.fields.grossWeightKg ?? 11200,
      netWeightKg: shipment.fields.netWeightKg ?? 10450,
      packagesCount: shipment.fields.packagesCount ?? 24,
      containerNumber: shipment.fields.containerNumber || 'MSKU6194022',
    };
    onApplyExtractedData(sampleOcrFields, 'commercial_invoice', undefined, 'OCR_SIMULATED', false);
    setFeedbackTone('success');
    setIntakeFeedback(
      isAr
        ? 'تمت محاكاة استخراج OCR محلياً وتعبئة حقول الفاتورة وقائمة التعبئة.'
        : 'Offline OCR extraction completed and populated Commercial Invoice & weight fields.'
    );
  };

  const handleFillSampleInvoice = () => {
    onApplyExtractedData(
      SAMPLE_COMMERCIAL_INVOICE_DATA,
      'commercial_invoice',
      undefined,
      'OCR_SIMULATED',
      true
    );
    setFeedbackTone('success');
    setIntakeFeedback(
      isAr
        ? 'تم ملء بيانات فاتورة تجارية نموذجية جاهزة للتقييم الجمركي في القسم ٢.'
        : 'Filled Sample Commercial Invoice Data into Section 2 for immediate compliance evaluation.'
    );
  };

  const isAwaitingIntake = evaluation.issues.some((i) => i.code === 'AWAITING_INTAKE');

  const verdictStyle = isAwaitingIntake
    ? 'border-slate-300 bg-slate-50 text-slate-900'
    : evaluation.verdict === 'READY'
    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
    : evaluation.verdict === 'INCOMPLETE'
    ? 'border-amber-500 bg-amber-50 text-amber-900'
    : 'border-red-500 bg-red-50 text-red-900';

  const verdictLabel = isAwaitingIntake
    ? isAr
      ? 'بانتظار رفع المستندات أو البيانات'
      : 'AWAITING DOCUMENTS / DETAILS'
    : evaluation.verdict === 'READY'
    ? isAr
      ? 'جاهز للتخليص'
      : 'READY FOR CLEARANCE'
    : evaluation.verdict === 'INCOMPLETE'
    ? isAr
      ? 'غير مكتمل — يتطلب استكمال'
      : 'INCOMPLETE — ACTION REQUIRED'
    : isAr
    ? 'تعارض / غير متحقق'
    : 'UNVERIFIED OR CONFLICT';

  const inspectedFile =
    shipment.uploadedFiles.find((f) => f.id === selectedFileId) ||
    shipment.uploadedFiles[0];
  const cleanPurposeCode = (shipment.fields.purposeCode || '').trim();
  const hasValidPurposeCode = /^[A-Z0-9]{4,8}$/i.test(cleanPurposeCode);
  const hasHsCode = Boolean(shipment.fields.hsCode.trim());
  const isService = Boolean(shipment.fields.isServiceInvoice);
  const isServiceHighlight = isService || (hasValidPurposeCode && !hasHsCode);

  const requiredHighlightKeys = isServiceHighlight
    ? new Set<keyof ShipmentFields>([
        'shipmentRef',
        'exporterName',
        'importerName',
        'originCountry',
        ...(hasHsCode ? [] : (['purposeCode'] as Array<keyof ShipmentFields>)),
        'invoiceNumber',
        'invoiceDate',
        'invoiceTotal',
      ])
    : new Set<keyof ShipmentFields>([
        'shipmentRef',
        'exporterName',
        'importerName',
        'destinationCountry',
        ...(hasValidPurposeCode ? [] : (['hsCode'] as Array<keyof ShipmentFields>)),
        'invoiceNumber',
        'invoiceTotal',
        'grossWeightKg',
        'netWeightKg',
        'etdDate',
        'etaDate',
      ]);

  const hasEmptyRequiredFields = Array.from(requiredHighlightKeys).some((k) => {
    const v = shipment.fields[k];
    return v === null || v === undefined || String(v).trim() === '';
  });

  const renderFieldInput = (
    key: keyof ShipmentFields,
    labelEn: string,
    labelAr: string,
    type: 'text' | 'number' | 'date' = 'text',
    placeholder?: string
  ) => {
    const val = shipment.fields[key];
    const isEmpty = val === null || val === undefined || String(val).trim() === '';
    const isHighlightedEmpty = isEmpty && requiredHighlightKeys.has(key);
    const vState = shipment.fieldVerification[key] || 'pending';
    const hasFieldIssue = evaluation.issues.some((i) => i.field === key);
    const issueSeverity = evaluation.issues.find((i) => i.field === key)?.severity;
    const hasCrossDocConflict = evaluation.crossDocComparisons.some(
      (c) => c.status === 'MISMATCH' && c.field === key
    );
    const hasCrossDocMatch = evaluation.crossDocComparisons.some(
      (c) => c.status === 'MATCHED' && c.field === key
    );
    const fieldSources = shipment.fieldSources?.[key] || [];
    const fieldProv = shipment.fieldProvenance?.[key] || [];
    const provenanceLabels =
      fieldProv.length > 0
        ? fieldProv.map((p) => `${p.fileName} p.${p.pageNumber}`)
        : fieldSources;
    const isRecognizedValidPurpose =
      key === 'purposeCode' &&
      !isEmpty &&
      /^[A-Z0-9]{4,8}$/i.test(String(val).trim()) &&
      !hasFieldIssue;

    const borderClass =
      vState === 'flagged' || issueSeverity === 'error' || hasCrossDocConflict
        ? 'border-red-500 bg-red-50/40'
        : hasFieldIssue || isHighlightedEmpty
        ? 'border-amber-500 bg-amber-50/50'
        : vState === 'verified' || isRecognizedValidPurpose
        ? 'border-emerald-500 bg-emerald-50/20'
        : 'border-slate-300 bg-white';

    return (
      <div key={key} className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor={`field-${key}`}
            className="text-xs font-medium text-slate-700"
          >
            {isAr ? labelAr : labelEn}
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onToggleFieldVerification(
                  key,
                  vState === 'verified' ? 'pending' : 'verified'
                )
              }
              aria-label={`${isAr ? 'تحقق من' : 'Verify'} ${labelEn}`}
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                vState === 'verified'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
              }`}
            >
              {vState === 'verified'
                ? isAr
                  ? '✓ متحقق'
                  : '✓ Verified'
                : isAr
                ? 'تحقق'
                : 'Verify'}
            </button>
            <button
              type="button"
              onClick={() =>
                onToggleFieldVerification(
                  key,
                  vState === 'flagged' ? 'pending' : 'flagged'
                )
              }
              aria-label={`${isAr ? 'وسم للمراجعة' : 'Flag'} ${labelEn}`}
              className={`rounded px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                vState === 'flagged'
                  ? 'bg-red-100 text-red-800'
                  : 'bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-800'
              }`}
            >
              {vState === 'flagged' ? (isAr ? '⚑ موسوم' : '⚑ Flagged') : isAr ? 'وسم' : 'Flag'}
            </button>
          </div>
        </div>

        <input
          id={`field-${key}`}
          type={type}
          readOnly={
            piiRedactionMode &&
            type === 'text' &&
            (key === 'exporterName' ||
              key === 'importerName' ||
              key === 'goodsDescriptionEn' ||
              key === 'goodsDescriptionAr' ||
              key === 'acidOrLc')
          }
          value={
            val === null || val === undefined
              ? ''
              : piiRedactionMode &&
                type === 'text' &&
                (key === 'exporterName' ||
                  key === 'importerName' ||
                  key === 'goodsDescriptionEn' ||
                  key === 'goodsDescriptionAr' ||
                  key === 'acidOrLc')
              ? redactPiiText(String(val))
              : String(val)
          }
          placeholder={placeholder}
          onChange={(e) => {
            if (piiRedactionMode) return;
            const raw = e.target.value;
            if (type === 'number') {
              onUpdateField(key, raw === '' ? null : Number(raw));
            } else {
              onUpdateField(key, raw);
            }
          }}
          className={`w-full rounded-lg border px-3 py-2 text-sm text-slate-900 transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900 ${
            type === 'number' || type === 'date' ? 'font-mono-tabular' : ''
          } ${borderClass}`}
        />
        {provenanceLabels.length > 0 && (
          <div
            className={`truncate text-[11px] font-medium ${
              hasCrossDocConflict
                ? 'text-red-700'
                : hasCrossDocMatch
                ? 'text-emerald-700'
                : 'text-slate-500'
            }`}
            title={provenanceLabels.join(', ')}
          >
            {hasCrossDocConflict
              ? isAr
                ? `تعارض في: ${provenanceLabels.join('، ')}`
                : `Conflict: ${provenanceLabels.join(', ')}`
              : hasCrossDocMatch && provenanceLabels.length > 1
              ? isAr
                ? `متطابق عبر: ${provenanceLabels.join('، ')}`
                : `Matched: ${provenanceLabels.join(', ')}`
              : isAr
              ? `المصدر: ${provenanceLabels.join('، ')}`
              : `Source: ${provenanceLabels.join(', ')}`}
          </div>
        )}
      </div>
    );
  };

  const corruptedQueueFiles = shipment.uploadedFiles.filter(
    (f) =>
      f.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
      f.quarantinedAsPosReceipt ||
      f.quarantinedAsCorrupted
  );
  const firstCorruptedFile =
    corruptedQueueFiles[0] ||
    (inspectedFile &&
    (inspectedFile.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
      inspectedFile.quarantinedAsPosReceipt ||
      inspectedFile.quarantinedAsCorrupted)
      ? inspectedFile
      : undefined);
  const roiTargetFile = shipment.uploadedFiles.find((f) => f.id === roiModalFileId);
  const currentEntityDocs: EntityDocsSummary = shipment.fields.entityDocs ?? {
    poa: false,
    commercial_registry: false,
    tax_card: false,
    national_id: false,
  };
  const activeRegime: TradeRegime =
    shipment.fields.regime ||
    (shipment.fields.freeZoneFormRef?.trim()
      ? 'FREE_ZONE_IMPORT'
      : isService
      ? 'SERVICE_EXPORT'
      : 'COMMERCIAL_IMPORT');

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      {/* Left 8 Columns: Intake, Editable Fields & Checklist */}
      <div className="flex min-w-0 flex-col gap-6 xl:col-span-8">
        {/* Document Intake Dropzone & Paste/Camera/OCR */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isAr
                  ? '١. استلام وتحليل المستندات عبر OCR المتصفح'
                  : '1. Multi-Format Document Intake & Browser OCR'}
              </h2>
              <p className="text-xs text-slate-600">
                {isAr
                  ? 'اسحب وأفلت أو ارفع PNG / JPG / WEBP / PDF / DOCX / XLSX / CSV / JSON، أو الصق النص مباشرة.'
                  : 'Upload PNG, JPG, WEBP, TIFF, PDF, DOCX, XLSX, CSV, TXT, or JSON — runs real in-browser Tesseract OCR on images.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSimulateOcr}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap"
              >
                <ScanText className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <span>
                  {isAr ? 'محاكاة استخراج OCR' : 'Simulate OCR Extraction'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleFillSampleInvoice}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
              >
                <FileText className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <span>
                  {isAr
                    ? 'ملء بيانات فاتورة تجارية نموذجية'
                    : 'Fill Sample Commercial Invoice Data'}
                </span>
              </button>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : handleStartCamera}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
              >
                <Camera className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <span>
                  {cameraActive
                    ? isAr
                      ? 'إغلاق الكاميرا'
                      : 'Close Camera'
                    : isAr
                    ? 'مسح بالكاميرا'
                    : 'Camera Scan'}
                </span>
              </button>
            </div>
          </div>

          {/* Full-coverage transparent file input dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors ${
              isDragging
                ? 'border-slate-900 bg-slate-100'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-100/60'
            }`}
          >
            <input
              type="file"
              multiple
              accept="image/*,.pdf,.docx,.xlsx,.csv,.txt,.json"
              aria-label={
                isAr ? 'رفع مستندات أو صور شحن متعددة' : 'Upload shipment document files or images'
              }
              onChange={(e) => {
                handleFilesSelected(e.target.files, 'auto');
                e.target.value = '';
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
            <UploadCloud className="mb-2 h-8 w-8 text-slate-500" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-800">
              {shipment.uploadedFiles.length > 0
                ? isAr
                  ? 'انقر أو اسحب لإضافة المزيد من صور الفاتورة / البوليصة / قائمة التعبئة / المنشأ'
                  : 'Click or drop more images/docs to add & cross-match with this shipment'
                : isAr
                ? 'انقر هنا أو اسحب عدة صور أو مستندات (فاتورة، قائمة تعبئة، بوليصة، شهادة منشأ)'
                : 'Click or drag & drop multiple images or files (Invoice, Packing List, B/L, Certificate of Origin)'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {isAr
                ? 'يدعم رفع عدة صور دفعة واحدة أو تباعاً مع استخراج كل صورة وتوحيدها وفحص التطابق تلقائياً'
                : 'Supports batch multi-image upload or adding photos sequentially — extracts each file independently and cross-checks compliance'}
            </p>
          </div>

          {ocrProgress?.active && (
            <div
              role="status"
              aria-live="polite"
              className="mt-3 rounded-lg border border-slate-300 bg-slate-50 p-3 text-xs text-slate-900"
            >
              <div className="flex items-center justify-between gap-2 font-medium">
                <span>
                  {isAr
                    ? `جارٍ التعرف على النص${ocrProgress.fileLabel ? ` (${ocrProgress.fileLabel})` : ''}... ${ocrProgress.pct}%`
                    : `Recognizing invoice text${ocrProgress.fileLabel ? ` (${ocrProgress.fileLabel})` : ''}... ${ocrProgress.pct}%`}
                </span>
                <span className="font-mono-tabular font-bold">{ocrProgress.pct}%</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-slate-900 transition-all duration-200"
                  style={{ width: `${ocrProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          {cameraError && (
            <div className="mt-3 rounded-lg border border-amber-500 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {cameraError}
            </div>
          )}

          {cameraActive && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-950 p-3">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="mx-auto max-h-64 rounded-lg object-contain"
              />
              <div className="mt-3 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {isAr ? 'التقاط وفحص الصورة' : 'Capture & Inspect Frame'}
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-lg bg-slate-700 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-600"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            </div>
          )}

          {intakeFeedback && (
            <div
              className={`mt-3 flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                feedbackTone === 'warning'
                  ? 'border-amber-500 bg-amber-50 text-amber-900'
                  : 'border-emerald-500 bg-emerald-50 text-emerald-900'
              }`}
            >
              <span>{intakeFeedback}</span>
              <button
                type="button"
                onClick={() => setIntakeFeedback(null)}
                aria-label={isAr ? 'إغلاق الإشعار' : 'Dismiss message'}
                className="shrink-0 p-0.5 opacity-80 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {evaluation.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' && (
            <div
              data-testid="ocr-corrupted-gate-banner"
              className="mt-3 flex flex-col gap-2.5 rounded-lg border border-red-500 bg-red-50 p-3.5 text-xs text-red-950"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
                  <span>
                    {isAr
                      ? 'OCR_CORRUPTED_REPROCESS_REQUIRED — تم حظر التقييم الرقمي (BLOCKED)'
                      : 'OCR_CORRUPTED_REPROCESS_REQUIRED — Numeric Compliance Scoring BLOCKED'}
                  </span>
                </div>
                {firstCorruptedFile && onReprocessUploadedFile && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="banner-rerun-ocr-btn"
                      onClick={() => void handleTriggerReprocess(firstCorruptedFile.id)}
                      className="inline-flex items-center gap-1 rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>{isAr ? 'إعادة تشغيل OCR' : 'Re-run OCR'}</span>
                    </button>
                    <button
                      type="button"
                      data-testid="banner-manual-roi-btn"
                      onClick={() => {
                        setRoiDraft(
                          firstCorruptedFile.appliedRoi ?? {
                            xPct: 0,
                            yPct: 0,
                            wPct: 100,
                            hPct: 100,
                            rotationDeg: 0,
                          }
                        );
                        setRoiModalFileId(firstCorruptedFile.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-red-400 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-900 hover:bg-red-100"
                    >
                      <Crop className="h-3 w-3" aria-hidden="true" />
                      <span>{isAr ? 'قص ROI وتدوير يدوي' : 'Manual ROI Crop'}</span>
                    </button>
                  </div>
                )}
              </div>
              <p className="leading-relaxed">
                {isAr
                  ? 'أظهرت نتائج الاستخراج تشويش خطوط/بيانات PDF أو نمط إيصال POS غير تجاري أو غياب مفاتيح الشحنة الأساسية (B/L أو نموذج المنطقة الحرة أو اسم الباخرة أو رقم الفاتورة). أعد تشغيل OCR أو حدد منطقة القص يدوياً.'
                  : 'Extraction yielded PDF metadata/font-stream noise, quarantined POS receipt tokens, or zero core shipment keys (B/L, Free Zone Form, Vessel, or Invoice No). Re-run OCR or use Manual ROI Crop before clearance.'}
              </p>
              {corruptedQueueFiles.length > 0 && (
                <div
                  data-testid="corrupted-queue-filenames"
                  className="rounded border border-red-300 bg-white/80 px-2.5 py-1.5 font-mono-tabular text-[11px] font-semibold text-red-900"
                >
                  {isAr ? 'الملفات المحظورة في الحزمة النشطة: ' : 'Active packet blocked file(s): '}
                  {corruptedQueueFiles.map((f) => f.name).join(', ')}
                </div>
              )}
            </div>
          )}

          {inspectedFile?.isImageDraftFallback && hasEmptyRequiredFields && (
            <div className="mt-3 rounded-lg border border-amber-400 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
              <div className="font-semibold">
                {isAr
                  ? 'ملاحظة OCR: لم يتم استخراج حقول نصية كافية من الصورة'
                  : 'OCR Notice: Insufficient Text Extracted From Image'}
              </div>
              <p className="mt-1 leading-relaxed">
                {isAr
                  ? 'تم مسح البيانات القديمة وتظليل الحقول الإلزامية الفارغة باللون الأصفر في القسم ٢. يمكنك تعبئتها يدوياً أو عبر لصق النص أو "ملء بيانات فاتورة تجارية نموذجية".'
                  : 'Old demo fields were cleared and empty required fields are highlighted in amber in Section 2. Complete them manually, via pasted text, or via "Fill Sample Commercial Invoice Data".'}
              </p>
            </div>
          )}

          {/* Multi-Image / Multi-Document Upload Queue */}
          {shipment.uploadedFiles.length > 0 && (
            <div
              data-testid="uploaded-files-queue"
              className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900">
                  {isAr
                    ? `الصور والمستندات المرفوعة لهذه الشحنة (${shipment.uploadedFiles.length})`
                    : `Uploaded Packet Queue (${shipment.uploadedFiles.length})`}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={appendInputRef}
                    type="file"
                    multiple
                    accept="image/*,.pdf,.docx,.xlsx,.csv,.txt,.json"
                    aria-label={isAr ? 'إضافة صور أو مستندات للشحنة' : 'Add more images or documents'}
                    onChange={(e) => {
                      handleFilesSelected(e.target.files, 'append');
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => appendInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'إضافة صور / مستندات' : 'Add More Images / Docs'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFileId(null);
                      onClearUploadedFiles();
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isAr ? 'مسح الحزمة' : 'Clear Packet'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {shipment.uploadedFiles.map((file) => {
                  const isSelected = inspectedFile?.id === file.id;
                  const catInfo = file.detectedCategory
                    ? DOCUMENT_CATALOG[file.detectedCategory]
                    : null;
                  const extractedCount =
                    file.rawExtractedCount ?? Object.keys(file.detectedFields).length;
                  const statusTone =
                    file.quarantinedAsPosReceipt ||
                    file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ||
                    file.extractionStatus === 'failed'
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : file.extractionStatus === 'sparse' || file.isImageDraftFallback
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-900';
                  const statusLabel = file.quarantinedAsPosReceipt
                    ? isAr
                      ? 'معزول (POS/غير تجاري)'
                      : 'Quarantined POS'
                    : file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
                    ? isAr
                      ? 'يتطلب إعادة OCR'
                      : 'Reprocess OCR'
                    : file.extractionStatus === 'sparse' || file.isImageDraftFallback
                    ? isAr
                      ? 'OCR محدود'
                      : 'Sparse OCR'
                    : file.extractionStatus === 'failed'
                    ? isAr
                      ? 'فشل القراءة'
                      : 'Failed'
                    : isAr
                    ? `مكتمل · ${extractedCount} حقل`
                    : `Extracted · ${extractedCount}`;

                  return (
                    <div
                      key={file.id}
                      data-testid={`queued-file-${file.name}`}
                      className={`flex flex-col justify-between gap-2 rounded-lg border p-2.5 text-xs transition-colors ${
                        isSelected
                          ? 'border-slate-900 bg-white ring-1 ring-slate-900'
                          : 'border-slate-200 bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        {file.previewDataUrl ? (
                          <img
                            src={file.previewDataUrl}
                            alt={file.name}
                            referrerPolicy="no-referrer"
                            className="h-12 w-12 shrink-0 rounded border border-slate-200 bg-slate-50 object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50">
                            <FileSpreadsheet className="h-5 w-5 text-slate-600" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-slate-900" title={file.name}>
                            {file.name}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600">
                            {catInfo
                              ? isAr
                                ? catInfo.nameAr
                                : catInfo.nameEn
                              : isAr
                              ? 'مستند غير مصنف'
                              : 'Unclassified Document'}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusTone}`}
                            >
                              {statusLabel}
                            </span>
                            <span className="font-mono-tabular text-[10px] text-slate-500">
                              {(file.sizeBytes / 1024).toFixed(1)} KB
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-slate-100 pt-1.5">
                        {onReprocessUploadedFile && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleTriggerReprocess(file.id)}
                              aria-label={`${isAr ? 'إعادة تشغيل OCR' : 'Re-run OCR'} ${file.name}`}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                            >
                              <RefreshCw className="h-3 w-3" aria-hidden="true" />
                              <span>{isAr ? 'إعادة OCR' : 'Re-run'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRoiDraft(
                                  file.appliedRoi ?? {
                                    xPct: 0,
                                    yPct: 0,
                                    wPct: 100,
                                    hPct: 100,
                                    rotationDeg: 0,
                                  }
                                );
                                setRoiModalFileId(file.id);
                              }}
                              aria-label={`${isAr ? 'قص ROI' : 'Manual ROI Crop'} ${file.name}`}
                              className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                            >
                              <Crop className="h-3 w-3" aria-hidden="true" />
                              <span>ROI</span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedFileId(file.id)}
                          aria-label={`${isAr ? 'معاينة' : 'Inspect'} ${file.name}`}
                          className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
                            isSelected
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <Eye className="h-3 w-3" aria-hidden="true" />
                          <span>{isAr ? 'معاينة' : 'Inspect'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedFileId === file.id) {
                              setSelectedFileId(null);
                            }
                            onRemoveUploadedFile(file.id);
                          }}
                          aria-label={`${isAr ? 'إزالة' : 'Remove'} ${file.name}`}
                          className="inline-flex items-center gap-1 rounded bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>{isAr ? 'إزالة' : 'Remove'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected / Inspected File Preview & Raw OCR Text */}
          {inspectedFile && (
            <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-3">
              {inspectedFile.previewDataUrl ? (
                <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1">
                  <img
                    src={inspectedFile.previewDataUrl}
                    alt={inspectedFile.name}
                    referrerPolicy="no-referrer"
                    className="max-h-40 w-full rounded object-contain"
                  />
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-4 text-center">
                  <FileSpreadsheet className="mb-1 h-7 w-7 text-slate-600" aria-hidden="true" />
                  <span className="max-w-full truncate text-xs font-medium text-slate-800">
                    {inspectedFile.name}
                  </span>
                </div>
              )}
              <div className="flex flex-col justify-between gap-2 sm:col-span-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">{inspectedFile.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {(inspectedFile.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                    {inspectedFile.ocrEngineUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-800">
                          {inspectedFile.ocrEngineUsed === 'tesseract'
                            ? isAr
                              ? 'محرك Tesseract OCR'
                              : 'Tesseract OCR'
                            : inspectedFile.ocrEngineUsed === 'text_detector'
                            ? 'Browser TextDetector'
                            : inspectedFile.ocrEngineUsed === 'structured'
                            ? isAr
                              ? 'تحليل مستند منظم'
                              : 'Structured Parser'
                            : isAr
                            ? 'وضع الاحتياط'
                            : 'Fallback'}
                        </span>
                      </>
                    )}
                  </div>
                  {inspectedFile.qualityReport && (
                    <p
                      className={`mt-1 text-xs font-medium ${
                        inspectedFile.qualityReport.status === 'DARK_SCAN' ||
                        inspectedFile.qualityReport.status === 'LOW_CONTRAST'
                          ? 'text-amber-800'
                          : 'text-emerald-800'
                      }`}
                    >
                      {isAr
                        ? inspectedFile.qualityReport.messageAr
                        : inspectedFile.qualityReport.messageEn}
                    </p>
                  )}
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    <span>{isAr ? 'النص المستخرج عبر OCR:' : 'Raw OCR Extracted Text:'}</span>
                    {piiRedactionMode && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-400 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        {isAr ? 'تم إخفاء البيانات الشخصية' : 'PII Redacted'}
                      </span>
                    )}
                  </div>
                  <pre
                    data-testid="raw-ocr-text"
                    className="max-h-28 overflow-auto whitespace-pre-wrap rounded border border-slate-200 bg-white p-2 text-[11px] text-slate-700 font-mono-tabular"
                  >
                    {piiRedactionMode
                      ? redactPiiText(inspectedFile.extractedTextSnippet)
                      : inspectedFile.extractedTextSnippet}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* Direct Paste Text / CSV / JSON */}
          <div className="mt-4 flex flex-col gap-2">
            <label
              htmlFor="paste-intake-textarea"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>
                {isAr
                  ? 'أو الصق نص الفاتورة / CSV / JSON مباشرة للاستخراج الفوري:'
                  : 'Or paste Invoice / CSV / JSON text directly for instant extraction:'}
              </span>
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                id="paste-intake-textarea"
                rows={2}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={
                  isAr
                    ? 'مثال: Invoice No: INV-2026-501 | HS Code: 8537.10 | Destination: KSA | Invoice Total: USD 50,000 | Gross Weight: 12000 | Net Weight: 11200'
                    : 'Example: Invoice No: INV-2026-501 | HS Code: 8537.10 | Destination: KSA | Invoice Total: USD 50,000 | Gross Weight: 12000 | Net Weight: 11200'
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 font-mono-tabular focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <button
                type="button"
                onClick={handleParsePastedText}
                disabled={!pasteText.trim()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {isAr ? 'تحليل وتعبئة الحقول' : 'Parse & Populate'}
              </button>
            </div>
          </div>
        </section>

        {/* Multi-Document Splitting & Cross-Document Reconciliation */}
        {((shipment.documentSegments && shipment.documentSegments.length > 0) ||
          evaluation.crossDocComparisons.length > 0) && (
          <section
            data-testid="multi-doc-reconciliation-section"
            className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-slate-700" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    {isAr
                      ? 'ملخص المطابقة عبر الصور والمستندات المتعددة'
                      : 'Cross-Document & Multi-Image Match Summary'}
                  </h2>
                  <p className="text-xs text-slate-600">
                    {isAr
                      ? 'تصنيف كل صورة أو صفحة مستند ومطابقة القيم والأوزان والأطراف والأكواد عبر الحزمة الكاملة لاكتشاف أي تعارض فوراً.'
                      : 'Classifies every uploaded image or packet section and cross-checks values, weights, packages, ports, codes, and parties.'}
                  </p>
                </div>
              </div>
              {evaluation.crossDocComparisons.length > 0 && (
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {(shipment.deduplicatedCount ?? 0) > 0 && (
                    <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-slate-700 font-mono-tabular">
                      {shipment.deduplicatedCount} {isAr ? 'مكرر مستبعد' : 'Deduped'}
                    </span>
                  )}
                  <span className="rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-emerald-900 font-mono-tabular">
                    {evaluation.crossDocComparisons.filter((c) => c.status === 'MATCHED').length}{' '}
                    {isAr ? 'متطابق' : 'Matched'}
                  </span>
                  {evaluation.crossDocComparisons.some((c) => c.status === 'MISMATCH') && (
                    <span className="rounded border border-red-400 bg-red-50 px-2 py-0.5 text-red-900 font-mono-tabular">
                      {evaluation.crossDocComparisons.filter((c) => c.status === 'MISMATCH').length}{' '}
                      {isAr ? 'تعارض' : 'Mismatch'}
                    </span>
                  )}
                </div>
              )}
            </div>

            {evaluation.blGroups && evaluation.blGroups.length > 0 && (
              <div
                data-testid="bl-vessel-groups-panel"
                className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-700">
                  {isAr ? 'مجموعات البوليصة / الباخرة:' : 'B/L & Vessel Groups:'}
                </span>
                {evaluation.blGroups.map((g) => (
                  <span
                    key={g.groupKey}
                    className="rounded border border-slate-300 bg-white px-2 py-0.5 font-mono-tabular text-[11px] font-medium text-slate-800"
                  >
                    {g.blNumber || g.groupKey}
                    {g.vesselName ? ` · ${g.vesselName}` : ''} ({g.segmentCount}{' '}
                    {isAr ? 'صفحة/قسم' : 'sec'})
                  </span>
                ))}
              </div>
            )}

            {shipment.documentSegments && shipment.documentSegments.length > 0 && (
              <div data-testid="packet-segments-panel" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {shipment.documentSegments.map((seg) => {
                  const summaryBits: string[] = [];
                  if (seg.referenceNumber) summaryBits.push(seg.referenceNumber);
                  const docVal =
                    seg.category === 'packing_list'
                      ? seg.extractedFields.packingListValue ?? seg.extractedFields.invoiceTotal
                      : seg.extractedFields.invoiceTotal;
                  if (docVal !== undefined && docVal !== null) {
                    summaryBits.push(
                      `${seg.extractedFields.invoiceCurrency || shipment.fields.invoiceCurrency || 'USD'} ${docVal.toLocaleString()}`
                    );
                  }
                  if (seg.extractedFields.grossWeightKg !== undefined && seg.extractedFields.grossWeightKg !== null) {
                    summaryBits.push(`Gross ${seg.extractedFields.grossWeightKg.toLocaleString()} kg`);
                  }
                  if (seg.extractedFields.hsCode) {
                    summaryBits.push(`HS ${seg.extractedFields.hsCode}`);
                  }
                  const segSourceBadge =
                    seg.sourceFileName && seg.sourceFileName !== seg.pageOrSectionLabel
                      ? `${seg.sourceFileName} · ${seg.pageOrSectionLabel}`
                      : seg.pageOrSectionLabel;
                  return (
                    <div
                      key={seg.id}
                      className="flex flex-col justify-between gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono-tabular font-semibold text-slate-700" title={segSourceBadge}>
                          {segSourceBadge}
                        </span>
                        <span className="shrink-0 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                          {isAr ? 'مرفق ✓' : 'Attached ✓'}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900">
                        {isAr ? seg.titleAr : seg.titleEn}
                      </div>
                      {summaryBits.length > 0 && (
                        <div className="font-mono-tabular text-[11px] text-slate-600">
                          {summaryBits.join(' · ')}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {evaluation.crossDocComparisons.length > 0 && (
              <div data-testid="cross-doc-matrix" className="flex flex-col gap-2">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {isAr ? 'مصفوفة التطابق عبر الصور والمستندات' : 'Cross-Document Consistency Matrix'}
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {evaluation.crossDocComparisons.map((cmp) => {
                    const isMismatch = cmp.status === 'MISMATCH';
                    const isMatched = cmp.status === 'MATCHED';
                    return (
                      <div
                        key={cmp.id}
                        className={`rounded-lg border p-3 text-xs ${
                          isMismatch
                            ? 'border-red-500 bg-red-50/70 text-red-950 md:col-span-2'
                            : isMatched
                            ? 'border-emerald-300 bg-emerald-50/40 text-emerald-950'
                            : 'border-slate-200 bg-slate-50/60 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span>{isAr ? cmp.labelAr : cmp.labelEn}</span>
                          <span className="font-mono-tabular text-[11px]">
                            {isMismatch
                              ? isAr
                                ? '✕ تعارض'
                                : '✕ MISMATCH'
                              : isMatched
                              ? isAr
                                ? '✓ متطابق'
                                : '✓ MATCHED'
                              : isAr
                              ? 'مصدر واحد'
                              : 'SINGLE DOC'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {cmp.valuesByDoc.map((v, idx) => (
                            <span
                              key={`${cmp.id}-${v.category}-${idx}`}
                              className="rounded border border-black/10 bg-white/80 px-2 py-0.5 text-[11px] font-medium"
                            >
                              {isAr ? v.docNameAr : v.docNameEn} ({v.sectionLabel}):{' '}
                              <span className="font-mono-tabular font-semibold">{v.value}</span>
                            </span>
                          ))}
                        </div>
                        {isMismatch && (cmp.conflictDetailEn || cmp.remediationEn) && (
                          <div className="mt-2 border-t border-red-200 pt-1.5 text-[11px] leading-relaxed">
                            <p>{isAr ? cmp.conflictDetailAr : cmp.conflictDetailEn}</p>
                            {(cmp.remediationEn || cmp.remediationAr) && (
                              <p className="mt-0.5 font-semibold">
                                {isAr ? 'الإجراء: ' : 'Fix: '}
                                {isAr ? cmp.remediationAr : cmp.remediationEn}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Dynamic Document-Driven Shipment Data, Cross-Doc Matching & Legal Integrity Review */}
        <section
          data-testid="dynamic-fields-section"
          className="rounded-xl border border-slate-200 bg-white p-5"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isAr
                  ? '٢. الحقول المستخرجة حسب مستندات الشحنة ومراجعة الامتثال القانوني'
                  : '2. Document-Driven Fields, Legal Compliance & Cross-Match Review'}
              </h2>
              <p className="text-xs text-slate-600">
                {isAr
                  ? 'تُدرج الحقول ديناميكياً حسب المستندات الفعلية للشحنة والمستندات الإلزامية قانونياً، مع فحص تطابق القيم وتنبيهات منع الإيقاف أو الغرامات.'
                  : 'Fields are organized dynamically by actual shipment documents and law-mandated requirements, highlighting cross-doc matches, conflicts, and hold/penalty risks.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800">
                <span>{isAr ? 'النظام الجمركي:' : 'Regime:'}</span>
                <select
                  aria-label={isAr ? 'النظام الجمركي' : 'Trade Regime'}
                  value={activeRegime}
                  onChange={(e) => onUpdateField('regime', e.target.value as TradeRegime)}
                  className="bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                >
                  <option value="COMMERCIAL_IMPORT">
                    {isAr ? 'استيراد تجاري (Commercial Import)' : 'Commercial Import'}
                  </option>
                  <option value="COMMERCIAL_EXPORT">
                    {isAr ? 'تصدير تجاري (Commercial Export)' : 'Commercial Export'}
                  </option>
                  <option value="FREE_ZONE_IMPORT">
                    {isAr ? 'منطقة حرة (قانون ٧٢/٢٠١٧)' : 'Free Zone (Law 72/2017)'}
                  </option>
                  <option value="TRANSIT">
                    {isAr ? 'ترانزيت غير مباشر (معفى من ACID)' : 'Indirect Transit (ACID-Exempt)'}
                  </option>
                  <option value="SERVICE_EXPORT">
                    {isAr ? 'تصدير خدمات' : 'Service Export'}
                  </option>
                </select>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={isService}
                  onChange={(e) => onUpdateField('isServiceInvoice', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                />
                <span>
                  {isAr
                    ? 'فاتورة خدمات (الأوزان غير مطلوبة)'
                    : 'Service Invoice (Weights Optional / N/A)'}
                </span>
              </label>
            </div>
          </div>

          {/* Port-Aware Shipment Classification & Legal Exemptions Strip */}
          {evaluation.shipmentProfile && (
            <div
              data-testid="shipment-legal-profile"
              className="mb-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs text-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-slate-900">
                  <span>
                    {isAr
                      ? evaluation.shipmentProfile.directionLabelAr
                      : evaluation.shipmentProfile.directionLabelEn}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-700">
                    {isAr
                      ? evaluation.shipmentProfile.cargoLabelAr
                      : evaluation.shipmentProfile.cargoLabelEn}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span className="text-slate-600">
                    {isAr
                      ? evaluation.shipmentProfile.transportLabelAr
                      : evaluation.shipmentProfile.transportLabelEn}
                  </span>
                </div>
                <span className="font-mono-tabular text-[11px] font-medium text-slate-600">
                  {evaluation.shipmentProfile.originCountryCode || '—'}{' '}
                  {isAr ? '←' : '→'}{' '}
                  {evaluation.shipmentProfile.destinationCountryCode || '—'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-slate-700">
                    {isAr ? 'إجراء بلد/ميناء الشحن:' : 'Origin / Loading Port Filing:'}{' '}
                  </span>
                  <span className="text-slate-600">
                    {isAr
                      ? evaluation.shipmentProfile.originFilingAr
                      : evaluation.shipmentProfile.originFilingEn}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-700">
                    {isAr ? 'إجراء بلد/ميناء الوصول:' : 'Destination / Discharge Clearance:'}{' '}
                  </span>
                  <span className="text-slate-600">
                    {isAr
                      ? evaluation.shipmentProfile.destinationFilingAr
                      : evaluation.shipmentProfile.destinationFilingEn}
                  </span>
                </div>
              </div>
              {evaluation.shipmentProfile.exemptDocs.length > 0 && (
                <div className="mt-2 rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-3 py-2 text-[11px] text-emerald-950">
                  <span className="font-semibold">
                    {isAr
                      ? 'مستندات غير مطلوبة قانونياً لهذا النوع من الشحنات:'
                      : 'Legally Not Required for This Shipment Type:'}{' '}
                  </span>
                  {evaluation.shipmentProfile.exemptDocs
                    .map((ex) => {
                      const label = isAr
                        ? DOCUMENT_CATALOG[ex.category].nameAr
                        : DOCUMENT_CATALOG[ex.category].nameEn;
                      return `${label} (${isAr ? ex.reasonAr : ex.reasonEn})`;
                    })
                    .join(isAr ? ' · ' : ' · ')}
                </div>
              )}
            </div>
          )}

          {/* Legal Integrity & Hold/Penalty Prevention Summary Strip */}
          <div
            data-testid="legal-integrity-summary"
            className={`mb-4 rounded-xl border p-4 ${
              isAwaitingIntake
                ? 'border-slate-200 bg-slate-50/70'
                : legalIntegrity.integrityStatus === 'CONFLICT_HOLD_RISK'
                ? 'border-red-300 bg-red-50/60'
                : legalIntegrity.integrityStatus === 'REQUIRES_COMPLETION'
                ? 'border-amber-300 bg-amber-50/60'
                : 'border-emerald-300 bg-emerald-50/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isAwaitingIntake ? (
                  <FileText className="h-5 w-5 text-slate-600" aria-hidden="true" />
                ) : legalIntegrity.integrityStatus === 'LEGALLY_INTEGRATED' ? (
                  <ShieldCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                ) : legalIntegrity.integrityStatus === 'CONFLICT_HOLD_RISK' ? (
                  <ShieldAlert className="h-5 w-5 text-red-700" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
                )}
                <span className="text-sm font-semibold text-slate-900">
                  {isAwaitingIntake
                    ? isAr
                      ? 'بانتظار رفع المستندات أو إدخال المسار والبند الجمركي لتفعيل الفحص'
                      : 'Awaiting Documents or Route / HS Details to Activate Compliance Checks'
                    : legalIntegrity.integrityStatus === 'LEGALLY_INTEGRATED'
                    ? isAr
                      ? 'المستندات متكاملة ومتطابقة قانونياً وجاهزة للتخليص'
                      : 'Legally Integrated & Cross-Matched Shipment Packet'
                    : legalIntegrity.integrityStatus === 'CONFLICT_HOLD_RISK'
                    ? isAr
                      ? 'خطر إيقاف أو غرامات: توجد تعارضات أو عوائق امتثال'
                      : 'Hold / Penalty Risk: Conflicts or Blocking Compliance Issues'
                    : isAr
                    ? 'ملف الشحنة غير مكتمل قانونياً — يلزم استيفاء المستندات والحقول الناقصة'
                    : 'Incomplete Legal Packet — Complete Missing Documents & Fields'}
                </span>
              </div>
              <span className="rounded border border-black/10 bg-white/80 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-slate-800">
                {legalIntegrity.matchedLawsCount} {isAr ? 'قوانين منطبقة' : 'Matched Laws'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-black/10 bg-white/80 px-3 py-2">
                <div className="text-[11px] text-slate-600">
                  {isAr ? 'تكامل المستندات' : 'Doc Completeness'}
                </div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900">
                  {legalIntegrity.attachedDocCount} / {legalIntegrity.requiredDocCount}
                </div>
              </div>
              <div className="rounded-lg border border-black/10 bg-white/80 px-3 py-2">
                <div className="text-[11px] text-slate-600">
                  {isAr ? 'تطابق البيانات' : 'Cross-Doc Checks'}
                </div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900">
                  {legalIntegrity.matchedChecksCount === 0 &&
                  legalIntegrity.mismatchChecksCount === 0 ? (
                    <span
                      className={`text-xs font-semibold ${
                        legalIntegrity.integrityStatus === 'CONFLICT_HOLD_RISK'
                          ? 'text-red-700'
                          : legalIntegrity.integrityStatus === 'LEGALLY_INTEGRATED'
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {legalIntegrity.integrityStatus === 'CONFLICT_HOLD_RISK'
                        ? isAr
                          ? 'تعارض قيم/أوزان'
                          : 'Field Conflict'
                        : legalIntegrity.integrityStatus === 'LEGALLY_INTEGRATED'
                        ? isAr
                          ? 'سليم ومتسق'
                          : 'Consistent'
                        : isAr
                        ? 'بانتظار المطابقة'
                        : 'Pending Match'}
                    </span>
                  ) : (
                    <>
                      {legalIntegrity.matchedChecksCount > 0 && (
                        <span className="text-emerald-700">
                          {legalIntegrity.matchedChecksCount} ✓
                        </span>
                      )}
                      {legalIntegrity.mismatchChecksCount > 0 && (
                        <span
                          className={
                            legalIntegrity.matchedChecksCount > 0
                              ? 'ms-1.5 text-red-700'
                              : 'text-red-700'
                          }
                        >
                          {legalIntegrity.mismatchChecksCount} ✕
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>
              <div className="rounded-lg border border-black/10 bg-white/80 px-3 py-2">
                <div className="text-[11px] text-slate-600">
                  {isAr ? 'اكتمال الحقول الإلزامية' : 'Required Fields'}
                </div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900">
                  {legalIntegrity.filledRequiredFields} / {legalIntegrity.totalRequiredFields}
                </div>
              </div>
              <div className="rounded-lg border border-black/10 bg-white/80 px-3 py-2">
                <div className="text-[11px] text-slate-600">
                  {isAr ? 'مستندات بانتظار المراجعة' : 'Unverified Docs'}
                </div>
                <div className="font-mono-tabular text-sm font-bold text-slate-900">
                  {legalIntegrity.unverifiedDocsCount}
                </div>
              </div>
            </div>

            {legalIntegrity.topRisks.length > 0 && (
              <ul className="mt-2.5 flex flex-col gap-1 text-xs text-slate-800">
                {legalIntegrity.topRisks.map((risk) => (
                  <li key={risk.code} className="flex items-start gap-1.5">
                    <span
                      className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${
                        risk.severity === 'critical' ? 'bg-red-600' : 'bg-amber-600'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{isAr ? risk.textAr : risk.textEn}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Dynamic Per-Document Field Groups */}
          {isAwaitingIntake && !manualEntryOpen ? (
            <div
              data-testid="awaiting-docs-empty-fields"
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-5 py-8 text-center"
            >
              <FileText className="h-7 w-7 text-slate-400" aria-hidden="true" />
              <h3 className="mt-2.5 text-sm font-semibold text-slate-900">
                {isAr
                  ? 'لم يتم رفع أي مستندات بعد — ستظهر الحقول تلقائياً حسب المستند'
                  : 'No Documents Uploaded Yet — Fields Appear Dynamically After Upload'}
              </h3>
              <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-600">
                {isAr
                  ? 'ارفع فاتورة تجارية أو قائمة تعبئة أو بوليصة شحن أو شهادة منشأ في القسم 1 أعلاه. ستظهر هنا فقط الحقول الخاصة بالمستندات المرفوعة والبيانات المستخرجة منها مع مطابقة القوانين تلقائياً.'
                  : 'Upload a Commercial Invoice, Packing List, Bill of Lading, or Certificate of Origin in Section 1 above. Only the fields belonging to your uploaded documents and extracted data will appear here.'}
              </p>
              <button
                type="button"
                data-testid="open-manual-entry-btn"
                onClick={() => setManualEntryOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isAr ? 'إدخال بيانات الشحنة يدوياً' : 'Enter Shipment Details Manually'}
                </span>
              </button>
            </div>
          ) : (
            <div data-testid="dynamic-doc-field-groups" className="flex flex-col gap-4">
              {dynamicDocGroups.map((group: DynamicDocumentFieldGroup) => {
              const isMissingDoc = group.groupKind === 'missing_required_doc';
              const isConflict = group.status === 'CONFLICT';
              const isComplete = group.status === 'COMPLETE';
              const cardBorder = isConflict
                ? 'border-red-300 bg-red-50/20'
                : isMissingDoc
                ? 'border-dashed border-amber-400 bg-amber-50/30'
                : isComplete
                ? 'border-emerald-300 bg-emerald-50/15'
                : 'border-slate-200 bg-slate-50/30';

              const statusBadge = isConflict
                ? {
                    cls: 'border-red-300 bg-red-100 text-red-900',
                    text: isAr ? 'تعارض / مراجعة فورية' : 'Conflict / Review',
                  }
                : isMissingDoc
                ? {
                    cls: 'border-amber-400 bg-amber-100 text-amber-950',
                    text: isAr ? 'مستند ناقص — إلزامي قانونياً' : 'Missing — Required by Law',
                  }
                : isComplete
                ? {
                    cls: 'border-emerald-300 bg-emerald-100 text-emerald-900',
                    text: isAr ? 'مكتمل ومتحقق ✓' : 'Complete & Verified ✓',
                  }
                : group.status === 'UNVERIFIED'
                ? {
                    cls: 'border-slate-300 bg-white text-slate-800',
                    text: isAr ? 'مرفق — بانتظار الاعتماد' : 'Attached — Pending Review',
                  }
                : {
                    cls: 'border-amber-300 bg-amber-50 text-amber-900',
                    text: isAr ? 'بيانات غير مكتملة' : 'Partial Fields',
                  };

              return (
                <div
                  key={group.id}
                  data-testid={`doc-field-group-${group.category || group.groupKind}`}
                  className={`rounded-xl border p-4 ${cardBorder}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          {isAr ? group.titleAr : group.titleEn}
                        </h3>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${statusBadge.cls}`}
                        >
                          {statusBadge.text}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {isAr ? group.purposeAr : group.purposeEn}
                      </p>
                      {(group.sourceFiles.length > 0 || group.requiredByLaws.length > 0) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                          {group.sourceFiles.length > 0 && (
                            <span className="rounded bg-white px-2 py-0.5 font-mono-tabular border border-slate-200">
                              {isAr ? 'المصدر:' : 'Source:'} {group.sourceFiles.join(', ')}
                            </span>
                          )}
                          {group.requiredByLaws.length > 0 && (
                            <span className="rounded bg-white px-2 py-0.5 font-mono-tabular border border-slate-200">
                              {isAr ? 'مطلوب بموجب:' : 'Mandated by:'}{' '}
                              {group.requiredByLaws.join(', ')}
                            </span>
                          )}
                          {group.requiredCount > 0 && (
                            <span className="font-mono-tabular font-medium text-slate-700">
                              {group.filledCount}/{group.primaryFields.length}{' '}
                              {isAr ? 'حقل مملوء' : 'fields populated'}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {isMissingDoc && group.category && (
                      <button
                        type="button"
                        onClick={() => onToggleDocPresence(group.category!, true)}
                        className="shrink-0 rounded-lg border border-amber-500 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950 transition-colors hover:bg-amber-200"
                      >
                        {isAr ? '+ تحديد كمرفق' : '+ Mark Attached'}
                      </button>
                    )}
                  </div>

                  {isMissingDoc && (group.penaltyRiskEn || group.penaltyRiskAr) && (
                    <div className="mt-2.5 rounded-lg border border-amber-300/70 bg-white/70 px-3 py-2 text-[11px] text-amber-950">
                      <span className="font-semibold">
                        {isAr ? 'مخاطر عدم الإرفاق: ' : 'Hold / Penalty Risk: '}
                      </span>
                      {isAr ? group.penaltyRiskAr : group.penaltyRiskEn}
                    </div>
                  )}

                  {group.primaryFields.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      {group.primaryFields.map((spec) => (
                        <div
                          key={spec.key}
                          className={spec.fullWidth ? 'sm:col-span-2 lg:col-span-3' : ''}
                        >
                          {renderFieldInput(
                            spec.key,
                            spec.labelEn,
                            spec.labelAr,
                            spec.type,
                            spec.placeholder
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {group.crossRefFields.length > 0 && (
                    <div className="mt-3 border-t border-slate-200/80 pt-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                        <Link2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                        <span>
                          {isAr
                            ? 'حقول مشتركة ومطابقة مع المستندات الأخرى:'
                            : 'Shared Fields Cross-Referenced with Other Documents:'}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.crossRefFields.map((ref) => {
                          const chipStyle =
                            ref.status === 'MISMATCH'
                              ? 'border-red-400 bg-red-50 text-red-900'
                              : ref.status === 'MATCHED'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-white text-slate-700';
                          const statusTag =
                            ref.status === 'MISMATCH'
                              ? isAr
                                ? '✕ تعارض'
                                : '✕ Conflict'
                              : ref.status === 'MATCHED'
                              ? isAr
                                ? '✓ متطابق'
                                : '✓ Matched'
                              : ref.status === 'MISSING_ON_THIS_DOC'
                              ? isAr
                                ? 'غير ظاهر بهذا المستند'
                                : 'Not on this doc'
                              : isAr
                              ? 'مرجع'
                              : 'Ref';
                          return (
                            <button
                              key={`${group.id}-ref-${ref.key}`}
                              type="button"
                              onClick={() => {
                                const el = document.getElementById(`field-${ref.key}`);
                                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                (el as HTMLInputElement | null)?.focus();
                              }}
                              title={
                                isAr
                                  ? `انقر للانتقال إلى الحقل الرئيسي في ${ref.primaryDocNameAr}`
                                  : `Jump to primary field in ${ref.primaryDocNameEn}`
                              }
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors hover:brightness-95 ${chipStyle}`}
                            >
                              <span className="font-semibold">
                                {isAr ? ref.labelAr : ref.labelEn}:
                              </span>
                              <span className="font-mono-tabular">
                                {ref.thisDocValue || ref.masterValue}
                              </span>
                              <span className="opacity-80">· {statusTag}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          )}

          {/* Toggle for any remaining optional/manual fields not tied to active shipment documents */}
          {(!isAwaitingIntake || manualEntryOpen) && unclaimedManualSpecs.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowAllManualFields((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {showAllManualFields
                    ? isAr
                      ? 'إخفاء الحقول الإضافية غير المستخدمة'
                      : 'Hide Unused Optional Fields'
                    : isAr
                    ? `عرض حقول إضافية اختيارية (${unclaimedManualSpecs.length})`
                    : `Show Optional / Additional Fields (${unclaimedManualSpecs.length})`}
                </span>
              </button>
              {showAllManualFields && (
                <div className="mt-3 grid grid-cols-1 gap-3.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4 sm:grid-cols-2 lg:grid-cols-3">
                  {unclaimedManualSpecs.map((spec) => (
                    <div
                      key={spec.key}
                      className={spec.fullWidth ? 'sm:col-span-2 lg:col-span-3' : ''}
                    >
                      {renderFieldInput(
                        spec.key,
                        spec.labelEn,
                        spec.labelAr,
                        spec.type,
                        spec.placeholder
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Entity Docs Verification Strip — shown dynamically for Free Zone Law 72/2017, when detected, or when expanded */}
          {(activeRegime === 'FREE_ZONE_IMPORT' ||
            showAllManualFields ||
            currentEntityDocs.poa ||
            currentEntityDocs.commercial_registry ||
            currentEntityDocs.tax_card ||
            currentEntityDocs.national_id) && (
            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-slate-700">
                {isAr ? 'مستندات الكيان (Entity Docs):' : 'Entity Verification Docs:'}
              </span>
              {(
                [
                  { key: 'poa', en: 'POA (توكيل)', ar: 'توكيل رسمي (POA)' },
                  { key: 'commercial_registry', en: 'Commercial Registry', ar: 'السجل التجاري' },
                  { key: 'tax_card', en: 'Tax Card', ar: 'البطاقة الضريبية' },
                  { key: 'national_id', en: 'National ID', ar: 'بطاقة الرقم القومي' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(currentEntityDocs[item.key])}
                    onChange={(e) =>
                      onUpdateField('entityDocs', {
                        ...currentEntityDocs,
                        [item.key]: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded border-slate-400 text-slate-900 focus:ring-slate-900"
                  />
                  <span>{isAr ? item.ar : item.en}</span>
                </label>
              ))}
            </div>
          )}
        </section>

        {/* Required Document Checklist */}
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isAr
                  ? '٣. قائمة المستندات الإلزامية (مرتبطة بالقوانين المطابقة)'
                  : '3. Required Documentary Packet Checklist'}
              </h2>
              <p className="text-xs text-slate-600">
                {isAr
                  ? 'يتم تحديث القائمة تلقائياً حسب رمز HS وبلد الوصول. يجب توفير كل مستند إلزامي والتحقق منه بشرياً.'
                  : 'Auto-updated from matched customs laws. Mark each document Attached and Verified after review.'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {mergedChecklist.map((doc) => {
              const rowBg = !doc.present && doc.required
                ? 'bg-amber-50/50'
                : doc.verification === 'flagged'
                ? 'bg-red-50/50'
                : doc.present && doc.verification === 'verified'
                ? 'bg-emerald-50/30'
                : 'bg-white';

              return (
                <div
                  key={doc.id}
                  className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${rowBg}`}
                >
                  <div className="flex items-start gap-3">
                    <FileText
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        !doc.present && doc.required
                          ? 'text-amber-700'
                          : doc.verification === 'flagged'
                          ? 'text-red-700'
                          : doc.present && doc.verification === 'verified'
                          ? 'text-emerald-700'
                          : 'text-slate-500'
                      }`}
                      aria-hidden="true"
                    />
                    <div>
                      <div className="text-sm font-medium text-slate-900">
                        {isAr ? doc.nameAr : doc.nameEn}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                        <span>
                          {doc.required
                            ? isAr
                              ? 'إلزامي'
                              : 'Required'
                            : isAr
                            ? 'اختياري'
                            : 'Optional'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {doc.present
                            ? doc.fileName || (isAr ? 'مرفق' : 'Attached')
                            : isAwaitingIntake && !doc.required
                            ? isAr
                              ? 'لم يُرفع بعد'
                              : 'Not uploaded yet'
                            : isAr
                            ? 'غير مرفق'
                            : 'Missing'}
                        </span>
                        {doc.referenceNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-tabular">{doc.referenceNumber}</span>
                          </>
                        )}
                      </div>
                      {(doc.notesEn || doc.notesAr) && (
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {isAr ? doc.notesAr || doc.notesEn : doc.notesEn || doc.notesAr}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleDocPresence(doc.category, !doc.present)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        doc.present
                          ? 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                          : isAwaitingIntake && !doc.required
                          ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          : 'border-amber-500 bg-amber-100 text-amber-900 hover:bg-amber-200'
                      }`}
                    >
                      {doc.present
                        ? isAr
                          ? 'مرفق ✓'
                          : 'Attached ✓'
                        : isAr
                        ? '+ تحديد كمرفق'
                        : '+ Mark Attached'}
                    </button>

                    <button
                      type="button"
                      disabled={!doc.present}
                      onClick={() =>
                        onToggleDocVerification(
                          doc.category,
                          doc.verification === 'verified' ? 'pending' : 'verified'
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40 ${
                        doc.verification === 'verified'
                          ? 'border-emerald-500 bg-emerald-100 text-emerald-900'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-emerald-50'
                      }`}
                    >
                      {doc.verification === 'verified'
                        ? isAr
                          ? 'تم التحقق البشري'
                          : 'Verified by Reviewer'
                        : isAr
                        ? 'اعتماد التحقق'
                        : 'Verify'}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onToggleDocVerification(
                          doc.category,
                          doc.verification === 'flagged' ? 'pending' : 'flagged'
                        )
                      }
                      aria-label={`${isAr ? 'وسم مستند' : 'Flag document'} ${doc.nameEn}`}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        doc.verification === 'flagged'
                          ? 'border-red-500 bg-red-100 text-red-900'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-red-50'
                      }`}
                    >
                      <Flag className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {doc.verification === 'flagged'
                          ? isAr
                            ? 'موسوم'
                            : 'Flagged'
                          : isAr
                          ? 'وسم'
                          : 'Flag'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {lcCheckerPanel}
        {hsLookupPanel}
      </div>

      {/* Right 4 Columns: Live Compliance Verdict, Errors & Action Guidance */}
      <aside className="flex min-w-0 flex-col gap-5 xl:col-span-4">
        <div className={`rounded-xl border p-5 ${verdictStyle}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide opacity-80">
                {isAr ? 'الحكم الجمركي المباشر' : 'Live Compliance Verdict'}
              </div>
              <h3 className="mt-1 text-lg font-bold">{verdictLabel}</h3>
            </div>
            {isAwaitingIntake ? (
              <FileText className="h-7 w-7 shrink-0 text-slate-500" aria-hidden="true" />
            ) : evaluation.verdict === 'READY' ? (
              <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-700" aria-hidden="true" />
            ) : evaluation.verdict === 'INCOMPLETE' ? (
              <AlertTriangle className="h-7 w-7 shrink-0 text-amber-700" aria-hidden="true" />
            ) : (
              <ShieldAlert className="h-7 w-7 shrink-0 text-red-700" aria-hidden="true" />
            )}
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>{isAr ? 'نسبة جاهزية الملف' : 'Packet Readiness'}</span>
              <span data-testid="right-rail-readiness-value" className="font-mono-tabular font-bold">
                {evaluation.isNumericScoreBlocked ? 'BLOCKED' : `${evaluation.scorePercent}%`}
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/70">
              <div
                className={`h-full transition-all duration-300 ${
                  evaluation.verdict === 'READY'
                    ? 'bg-emerald-600'
                    : evaluation.verdict === 'INCOMPLETE'
                    ? 'bg-amber-600'
                    : 'bg-red-600'
                }`}
                style={{ width: `${evaluation.isNumericScoreBlocked ? 0 : evaluation.scorePercent}%` }}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
            <span>
              {isAr
                ? `${evaluation.matchedLaws.length} قوانين مطابقة`
                : `${evaluation.matchedLaws.length} Matched Laws`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isAr
                ? `${evaluation.issues.length} ملاحظات/أخطاء`
                : `${evaluation.issues.length} Issue(s)`}
            </span>
          </div>

          <button
            type="button"
            onClick={onViewMatchedLaws}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800"
          >
            <span>
              {isAr
                ? 'عرض القوانين والمتطلبات المطابقة'
                : 'View Matched Laws & Requirements'}
            </span>
            {isAr ? (
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Color-Coded Error & Delay-Prevention Guidance */}
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            {isAr
              ? 'الأخطاء المكتشفة وإرشادات منع التأخير'
              : 'Detected Issues & Delay-Prevention Guidance'}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            {isAr
              ? 'توجيه فوري لحل كل تعارض أو نقص قبل وصول الشحنة للجمارك.'
              : 'Actionable remediation steps calculated offline before customs filing.'}
          </p>

          {evaluation.issues.length === 0 ? (
            <div className="mt-4 rounded-lg border border-emerald-500 bg-emerald-50 p-4 text-xs text-emerald-900">
              <div className="font-semibold">
                {isAr
                  ? 'لا توجد أخطاء أو مستندات ناقصة.'
                  : 'Zero discrepancies or missing documents detected.'}
              </div>
              <p className="mt-1 opacity-90">
                {isAr
                  ? 'الشحنة مستوفية لكافة القوانين الجمركية المطابقة وجاهزة للاعتماد البشري النهائي.'
                  : 'Shipment satisfies all matched customs rules and is eligible for final human approval.'}
              </p>
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              {evaluation.issues.map((issue) => {
                const isErr = issue.severity === 'error';
                const isInfo = issue.severity === 'info';
                return (
                  <div
                    key={issue.id}
                    className={`rounded-lg border p-3.5 text-xs ${
                      isErr
                        ? 'border-red-500 bg-red-50 text-red-900'
                        : isInfo
                        ? 'border-slate-300 bg-slate-50 text-slate-800'
                        : 'border-amber-500 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <div className="flex flex-col gap-0.5 font-semibold">
                      <span className="break-words">{isAr ? issue.titleAr : issue.titleEn}</span>
                      <span className="break-all font-mono-tabular text-[10px] opacity-75">
                        {issue.code}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed">
                      {isAr ? issue.detailAr : issue.detailEn}
                    </p>
                    <div className="mt-2 border-t border-black/10 pt-2 font-medium">
                      <span className="opacity-75">
                        {isAr ? 'الإجراء المطلوب: ' : 'Recommended Fix: '}
                      </span>
                      <span>{isAr ? issue.remediationAr : issue.remediationEn}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Manual ROI Crop & Orientation Modal */}
      {roiTargetFile && (
        <div
          data-testid="manual-roi-crop-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isAr ? 'تحديد منطقة القص ROI وتدوير الصفحة' : 'Manual ROI Crop & Rotation OCR'}
                </h3>
                <p className="text-xs text-slate-600">{roiTargetFile.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setRoiModalFileId(null)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 flex flex-col gap-1.5">
              <div className="text-[11px] font-medium text-slate-600">
                {isAr
                  ? 'اسحب فوق معاينة الصفحة لتحديد منطقة القص ROI أو عدّل الإحداثيات والتدوير أدناه:'
                  : 'Drag directly across the page canvas to select an ROI crop box, or adjust coordinates & rotation below:'}
              </div>
              <RoiCropCanvas
                file={roiTargetFile}
                roi={roiDraft}
                onChangeRoi={setRoiDraft}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
              {(
                [
                  { key: 'xPct', label: 'X (%)', max: 95 },
                  { key: 'yPct', label: 'Y (%)', max: 95 },
                  { key: 'wPct', label: 'Width (%)', max: 100 },
                  { key: 'hPct', label: 'Height (%)', max: 100 },
                ] as const
              ).map((ctrl) => (
                <label key={ctrl.key} className="flex flex-col gap-1 font-medium text-slate-700">
                  <span>{ctrl.label}</span>
                  <input
                    type="number"
                    min={ctrl.key === 'wPct' || ctrl.key === 'hPct' ? 10 : 0}
                    max={ctrl.max}
                    value={roiDraft[ctrl.key]}
                    onChange={(e) =>
                      setRoiDraft((d) => ({ ...d, [ctrl.key]: Number(e.target.value) || 0 }))
                    }
                    className="rounded-md border border-slate-300 px-2 py-1.5 font-mono-tabular text-xs text-slate-900"
                  />
                </label>
              ))}
              <label className="flex flex-col gap-1 font-medium text-slate-700">
                <span>{isAr ? 'التدوير' : 'Rotate'}</span>
                <select
                  value={roiDraft.rotationDeg ?? 0}
                  onChange={(e) =>
                    setRoiDraft((d) => ({
                      ...d,
                      rotationDeg: Number(e.target.value) as 0 | 90 | 180 | 270,
                    }))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono-tabular text-xs text-slate-900"
                >
                  <option value={0}>0°</option>
                  <option value={90}>90°</option>
                  <option value={180}>180°</option>
                  <option value={270}>270°</option>
                </select>
              </label>
            </div>

            <div className="mt-4 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setRoiModalFileId(null)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                data-testid="apply-roi-rerun-ocr-btn"
                onClick={() => void handleTriggerReprocess(roiTargetFile.id, roiDraft)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'تطبيق وإعادة تشغيل OCR' : 'Apply ROI & Re-run OCR'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
