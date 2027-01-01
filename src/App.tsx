import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  EyeOff,
  Globe,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HsTariffLookupPanel } from './components/HsTariffLookupPanel';
import { IntakeAndReviewView } from './components/IntakeAndReviewView';
import { JudgeDemoBar } from './components/JudgeDemoBar';
import { LcDiscrepancyPanel } from './components/LcDiscrepancyPanel';
import { SanctionsScreeningPanel } from './components/SanctionsScreeningPanel';

const AuditAndExportView = lazy(() =>
  import('./components/AuditAndExportView').then((m) => ({ default: m.AuditAndExportView }))
);
const ComplianceAndLawsView = lazy(() =>
  import('./components/ComplianceAndLawsView').then((m) => ({ default: m.ComplianceAndLawsView }))
);
const RulePackSettingsPanel = lazy(() =>
  import('./components/RulePackSettingsPanel').then((m) => ({ default: m.RulePackSettingsPanel }))
);
const TimelineAndAlertsView = lazy(() =>
  import('./components/TimelineAndAlertsView').then((m) => ({ default: m.TimelineAndAlertsView }))
);
import {
  createEmptyLcTerms,
  evaluateLcCompliance,
  type LcTerms,
} from './utils/lcChecker';
import {
  localizeDateRangeAr,
  localizeRoleAr,
  localizeSourceTypeAr,
  localizeVerdictAr,
} from './utils/arabicLawLocalization';
import {
  createBlankShipment,
  createChecklistFromCategories,
  createDemoShipments,
  createFreshEmptyFields,
  DOCUMENT_CATALOG,
} from './data/demoShipments';
import {
  ActiveRulePackMetadata,
  ActiveTab,
  AppAlert,
  AuditRecord,
  ComplianceEvaluation,
  CustomsLawRule,
  DocumentCategory,
  DocumentSegment,
  DraftRulePackDocument,
  EntityDocsSummary,
  FieldProvenanceEntry,
  Language,
  OperatorRole,
  RegulatoryEngineMode,
  RegulatorySyncState,
  RulePackManagerState,
  ShipmentFields,
  ShipmentRecord,
  UploadedFileRecord,
  VerdictStatus,
  VerificationState,
} from './types/tradeflow';
import {
  buildShipmentCorridorKey,
  checkOnlineRegulatoryUpdates,
  evaluateShipmentCompliance,
  loadStoredLawsAndSyncMeta,
  matchApplicableLaws,
  mergeChecklistWithMatchedLaws,
  mergeRegulatoryLaws,
  persistLawsAndSyncMeta,
  runGeminiVerifiedRegulatorySync,
  sanitizeCustomsLaws,
} from './utils/complianceEngine';
import { buildShipmentLegalProfile } from './utils/shipmentClassifier';
import {
  computeContentHash,
  consolidateUploadedFiles,
  extractFieldsFromText,
  mergeSegmentedPacketFields,
  RoiCropSpec,
  runTesseractOcr,
  splitAndClassifyDocumentSections,
} from './utils/documentEngine';
import {
  hasFontStreamNoise,
  normalizeGateStatusFromSanitizer,
  sanitizeShipmentExtraction,
  stripFontLicenseNoiseLines,
} from './utils/maritimeSanitizer';
import {
  AdvisoryDecisionAction,
  AdvisoryDecisionRecord,
  AdvisoryNotice,
} from './modules/advisoryGate';
import {
  approveAndActivateDraftPack,
  loadRulePackState,
  markDraftFlagsInspected,
  rollbackToPreviousPack,
  stageDraftRulePack,
} from './utils/rulePackManager';
import {
  buildSystemAlertsForShipment,
  deduplicateAlerts,
  playOfflineAlertTone,
  resolveRuleCountryAndAuthority,
} from './utils/soundAndAlerts';
import {
  loadLawsFromVault,
  loadSanctionsFromVault,
  saveLawsToVault,
  saveSanctionsToVault,
} from './utils/regulatoryIndexedDb';
import {
  mergeSanctionsSnapshots,
  parseUploadedSanctionsFile,
  SanctionsSnapshot,
  SanctionsSourceId,
  screenShipmentAgainstSanctions,
} from './utils/sanctionsScreening';

export default function App() {
  const [lang, setLang] = useState<Language>('en');
  const [role, setRole] = useState<OperatorRole>('Operations Specialist');
  const [activeTab, setActiveTab] = useState<ActiveTab>('intake');
  const [soundMuted, setSoundMuted] = useState<boolean>(false);
  const [piiRedactionMode, setPiiRedactionMode] = useState<boolean>(false);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);

  const initialStored = useMemo(() => loadStoredLawsAndSyncMeta(), []);
  const [rulePackState, setRulePackState] = useState<RulePackManagerState>(() =>
    loadRulePackState()
  );
  const [laws, setLaws] = useState<CustomsLawRule[]>(() => rulePackState.activeLaws);
  const [syncState, setSyncState] = useState<RegulatorySyncState>(() => initialStored.syncState);
  const lawsRef = useRef(laws);
  lawsRef.current = laws;
  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;
  const rulePackStateRef = useRef(rulePackState);
  rulePackStateRef.current = rulePackState;
  const soundMutedRef = useRef(soundMuted);
  soundMutedRef.current = soundMuted;
  const [shipments, setShipments] = useState<ShipmentRecord[]>(() =>
    createDemoShipments()
  );
  const [activeShipmentId, setActiveShipmentId] = useState<string>(
    () => createDemoShipments()[0].id
  );
  const shipmentsRef = useRef(shipments);
  shipmentsRef.current = shipments;
  const activeShipmentIdRef = useRef(activeShipmentId);
  activeShipmentIdRef.current = activeShipmentId;
  const verifyInFlightRef = useRef(false);
  const lastVerifiedAutoAttemptRef = useRef<Record<string, number>>({});
  const [workspaceMode, setWorkspaceMode] = useState<'demo' | 'production'>(() => {
    if (typeof window === 'undefined') return 'demo';
    try {
      return window.localStorage.getItem('tradeflow_workspace_mode_v1') === 'production'
        ? 'production'
        : 'demo';
    } catch {
      return 'demo';
    }
  });
  const [sanctionsSnapshot, setSanctionsSnapshot] = useState<SanctionsSnapshot | null>(null);
  const [sanctionsSyncing, setSanctionsSyncing] = useState<SanctionsSourceId | null>(null);
  const [sanctionsStatusMsg, setSanctionsStatusMsg] = useState<string | null>(null);
  const [lcTermsByShipment, setLcTermsByShipment] = useState<Record<string, LcTerms>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem('tradeflow_lc_terms_v1');
      return raw ? (JSON.parse(raw) as Record<string, LcTerms>) : {};
    } catch {
      return {};
    }
  });
  const [readAlertIds, setReadAlertIds] = useState<Record<string, boolean>>({});
  const [customLawAlerts, setCustomLawAlerts] = useState<AppAlert[]>([]);
  const [importedAdvisoriesByShipment, setImportedAdvisoriesByShipment] = useState<
    Record<string, AdvisoryNotice[]>
  >({});
  const [advisoryDecisionsByShipment, setAdvisoryDecisionsByShipment] = useState<
    Record<string, Record<string, AdvisoryDecisionRecord>>
  >({});
  const [ocrConfirmedByShipment, setOcrConfirmedByShipment] = useState<Record<string, boolean>>({});

  const [auditTrail, setAuditTrail] = useState<AuditRecord[]>(() => {
    const initial = createDemoShipments();
    const initialPack = rulePackState.activePack;
    return [
      {
        id: 'audit-init-1',
        timestamp: new Date().toISOString(),
        shipmentId: initial[0].id,
        shipmentRef: initial[0].fields.shipmentRef,
        actorRole: 'Compliance Officer',
        actionType: 'SCENARIO_LOADED',
        summaryEn: 'Loaded verified Egypt → UAE shipment packet (TF-EG-UAE-2026-001).',
        summaryAr: 'تم تحميل ملف الشحنة المتحقق مصر ← الإمارات (TF-EG-UAE-2026-001).',
        verdictAtTime: 'READY',
        rulePackVersion: initialPack.version,
        rulePackEffectiveDates: initialPack.effectiveDateRange,
        rulePackSourceType: initialPack.sourceType,
      },
    ];
  });

  const isAr = lang === 'ar';

  useEffect(() => {
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
    document.documentElement.lang = isAr ? 'ar' : 'en';
  }, [isAr]);

  useEffect(() => {
    let cancelled = false;
    void loadLawsFromVault().then((vaultLaws) => {
      if (cancelled || !vaultLaws || vaultLaws.length === 0) return;
      const sanitizedVault = sanitizeCustomsLaws(vaultLaws);
      if (sanitizedVault.modified) {
        void saveLawsToVault(sanitizedVault.laws);
      }
      setLaws((prev) => {
        const sanitizedPrev = sanitizeCustomsLaws(prev).laws;
        const existingIds = new Set(sanitizedPrev.map((l) => l.ruleId));
        const missingFromState = sanitizedVault.laws.filter((l) => !existingIds.has(l.ruleId));
        if (missingFromState.length === 0) return sanitizedPrev;
        return mergeRegulatoryLaws(sanitizedPrev, missingFromState).merged;
      });
    });
    void loadSanctionsFromVault().then((snap) => {
      if (cancelled || !snap) return;
      setSanctionsSnapshot(snap);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const runRegulatorySync = async (
    intervalHours: 6 | 12 | 24,
    isManual: boolean = false
  ) => {
    const activeLaws = lawsRef.current;
    const prevLastSyncedAt = syncStateRef.current.lastSyncedAt;
    setSyncState((prev) => ({ ...prev, status: 'checking' }));
    const res = await checkOnlineRegulatoryUpdates(
      activeLaws,
      intervalHours,
      '/regulatory-feed.json',
      prevLastSyncedAt
    );

    const nextSyncState: RegulatorySyncState = {
      ...res.syncState,
      lastSyncedAt: res.syncState.lastSyncedAt ?? prevLastSyncedAt,
    };

    setLaws((prev) => {
      const { merged } = mergeRegulatoryLaws(prev, res.laws);
      persistLawsAndSyncMeta(merged, nextSyncState);
      return merged;
    });
    setSyncState(nextSyncState);

    if (res.addedOrUpdated.length > 0) {
      const syncAlert: AppAlert = {
        id: `sync-laws-${Date.now()}`,
        group: 'LAW_UPDATE',
        severity: 'warning',
        titleEn: `Regulatory Sync: ${res.addedOrUpdated.length} Law/Decision Update(s)`,
        titleAr: `مزامنة تنظيمية: ${res.addedOrUpdated.length} قانون/قرار محدّث`,
        descriptionEn: `Applied: ${res.addedOrUpdated.map((r) => r.ruleId).join(', ')}. All shipments re-evaluated.`,
        descriptionAr: `تم تطبيق: ${res.addedOrUpdated.map((r) => r.ruleId).join('، ')}. تم إعادة تقييم الشحنات.`,
        timestamp: new Date().toISOString(),
        read: false,
      };
      setCustomLawAlerts((prev) => [syncAlert, ...prev]);
      playOfflineAlertTone('law_update', soundMutedRef.current);
    } else if (isManual && nextSyncState.status === 'synced') {
      playOfflineAlertTone('chime', soundMutedRef.current);
    }
  };

  const runVerifiedGeminiSync = async (forceRefresh: boolean = false) => {
    if (verifyInFlightRef.current) return;
    const targetShipment =
      shipmentsRef.current.find((s) => s.id === activeShipmentIdRef.current) ||
      shipmentsRef.current[0];
    if (!targetShipment) return;

    const corridorKey = buildShipmentCorridorKey(targetShipment.fields);
    const nowIso = new Date().toISOString();
    verifyInFlightRef.current = true;
    lastVerifiedAutoAttemptRef.current[corridorKey] = Date.now();

    setSyncState((prev) => ({
      ...prev,
      status: 'checking',
      syncStage: 'searching',
      lastCorridorKey: corridorKey,
    }));

    try {
      const result = await runGeminiVerifiedRegulatorySync(
        targetShipment,
        lawsRef.current,
        {
          language: lang,
          forceRefresh,
          mode: syncStateRef.current.engineMode || 'keyless',
          onStage: (stage) => {
            setSyncState((prev) =>
              prev.status === 'checking' ? { ...prev, syncStage: stage } : prev
            );
          },
        }
      );

      const intervalHours = syncStateRef.current.intervalHours;
      const nextCheckAt = new Date(Date.now() + intervalHours * 3_600_000).toISOString();

      if (result.ok && result.audit) {
        const audit = result.audit;
        const nextSyncState: RegulatorySyncState = {
          ...syncStateRef.current,
          status: 'synced',
          syncStage: 'done',
          geminiStatus: 'ready',
          lastCheckedAt: nowIso,
          lastSyncedAt: nowIso,
          nextCheckAt,
          addedOrUpdatedCount: result.newOrUpdatedCount,
          lastCorridorKey: audit.corridorKey,
          verifiedAudit: audit,
          messageEn:
            audit.verifiedCount > 0
              ? `Verified ${audit.verifiedCount} official regulation(s) via multi-source search (${audit.filteredOutCount} unverified filtered out). Review & approve below.`
              : `Live multi-source audit complete — no additional unverified rules surfaced (${audit.filteredOutCount} filtered out).`,
          messageAr:
            audit.verifiedCount > 0
              ? `تم التحقق من ${audit.verifiedCount} قانون/قرار رسمي عبر بحث ومقارنة المصادر (${audit.filteredOutCount} مستبعد لعدم التوثيق). راجع واعتمد بالأسفل.`
              : `اكتمل البحث والتدقيق المتقاطع — لم تظهر قرارات جديدة إضافية (${audit.filteredOutCount} مستبعد).`,
        };
        setSyncState(nextSyncState);
        persistLawsAndSyncMeta(lawsRef.current, nextSyncState);

        if (audit.verifiedCount > 0) {
          const verifiedAlert: AppAlert = {
            id: `gemini-verified-${Date.now()}`,
            group: 'LAW_UPDATE',
            severity: 'info',
            shipmentId: targetShipment.id,
            shipmentRef: targetShipment.fields.shipmentRef,
            titleEn: `Verified Regulatory Audit: ${audit.verifiedCount} Official Ruling(s) Ready`,
            titleAr: `تدقيق قانوني موثق: ${audit.verifiedCount} قانون/قرار رسمي جاهز للمراجعة`,
            descriptionEn: `Cross-checked across ${audit.uniqueSources.length} source(s); ${audit.filteredOutCount} unverified item(s) filtered out. Review in Compliance & Laws.`,
            descriptionAr: `تمت المقارنة عبر ${audit.uniqueSources.length} مصدر؛ استُبعد ${audit.filteredOutCount} بند غير موثق. راجعها في القوانين والامتثال.`,
            timestamp: nowIso,
            read: false,
          };
          setCustomLawAlerts((prev) => [verifiedAlert, ...prev]);
          if (forceRefresh) {
            playOfflineAlertTone('law_update', soundMutedRef.current);
          }
        } else if (forceRefresh) {
          playOfflineAlertTone('chime', soundMutedRef.current);
        }
      } else {
        const nextStatus: RegulatorySyncState['status'] =
          result.code === 'OFFLINE' ? 'offline' : 'error';
        const nextSyncState: RegulatorySyncState = {
          ...syncStateRef.current,
          status: nextStatus,
          syncStage: 'idle',
          geminiStatus:
            result.code === 'API_KEY_MISSING'
              ? 'missing_key'
              : result.code === 'OFFLINE'
              ? 'offline'
              : 'error',
          lastCheckedAt: nowIso,
          nextCheckAt,
          addedOrUpdatedCount: 0,
          messageEn:
            result.errorMessageEn ||
            'Unable to complete live source verification. Offline local rules remain active.',
          messageAr:
            result.errorMessageAr ||
            'تعذر إتمام التحقق المباشر من المصادر. القواعد المحلية مستمرة في العمل.',
        };
        setSyncState(nextSyncState);
        persistLawsAndSyncMeta(lawsRef.current, nextSyncState);
      }
    } finally {
      verifyInFlightRef.current = false;
    }
  };

  // Periodic regulatory sync scheduler (checks offline local feed + live Gemini verified sync whenever online)
  useEffect(() => {
    const runPeriodicCheck = () => {
      const latest = syncStateRef.current;
      const latestLast = latest.lastCheckedAt ? Date.parse(latest.lastCheckedAt) : 0;
      const intervalMs = latest.intervalHours * 3_600_000;
      const isStale = !latestLast || Date.now() - latestLast >= intervalMs;
      if (!isStale) return;

      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (online && latest.autoSyncOnlineEnabled !== false) {
        void runVerifiedGeminiSync(false);
      } else {
        void runRegulatorySync(latest.intervalHours, false);
      }
    };

    runPeriodicCheck();
    const timer = window.setInterval(runPeriodicCheck, 60_000);

    const handleOnline = () => {
      const latest = syncStateRef.current;
      if (latest.autoSyncOnlineEnabled !== false) {
        void runVerifiedGeminiSync(false);
      } else {
        void runRegulatorySync(latest.intervalHours, false);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncState.intervalHours, syncState.autoSyncOnlineEnabled]);

  const evaluationsById = useMemo(() => {
    const map: Record<string, ComplianceEvaluation> = {};
    shipments.forEach((s) => {
      map[s.id] = evaluateShipmentCompliance(s, laws);
    });
    return map;
  }, [shipments, laws]);

  const verdictsByShipmentId = useMemo(() => {
    const map: Record<string, VerdictStatus> = {};
    Object.entries(evaluationsById).forEach(([id, ev]) => {
      map[id] = ev.verdict;
    });
    return map;
  }, [evaluationsById]);

  const activeShipment =
    shipments.find((s) => s.id === activeShipmentId) || shipments[0];
  const activeEvaluation = evaluationsById[activeShipment.id];

  const activeSanctionsReport = useMemo(
    () =>
      screenShipmentAgainstSanctions(
        {
          exporterName: activeShipment.fields.exporterName,
          importerName: activeShipment.fields.importerName,
          vesselName: activeShipment.fields.vesselName,
        },
        sanctionsSnapshot
      ),
    [
      activeShipment.fields.exporterName,
      activeShipment.fields.importerName,
      activeShipment.fields.vesselName,
      sanctionsSnapshot,
    ]
  );

  const activeAlerts: AppAlert[] = useMemo(() => {
    const generated = buildSystemAlertsForShipment(
      activeShipment,
      activeEvaluation,
      laws
    );
    const sanctionsAlerts: AppAlert[] =
      activeSanctionsReport.status === 'REVIEW_REQUIRED'
        ? activeSanctionsReport.matches.map((m) => ({
            id: `sanctions-${m.field}-${m.entryId}-${activeShipment.id}`,
            ruleId: m.entryId,
            countryEn: m.countries.join(', ') || 'International',
            countryAr: m.countries.join('، ') || 'دولي / مجلس الأمن',
            authorityEn:
              m.source === 'UN_SC'
                ? 'UN Security Council Consolidated Sanctions'
                : m.source === 'OFAC_SDN'
                ? 'U.S. Treasury OFAC SDN'
                : 'Offline Sanctions Watchlist',
            authorityAr:
              m.source === 'UN_SC'
                ? 'لجنة العقوبات — مجلس الأمن الدولي (UN SC)'
                : m.source === 'OFAC_SDN'
                ? 'مكتب مراقبة الأصول الأجنبية الأمريكي (OFAC SDN)'
                : 'قائمة عقوبات محلية مستوردة',
            group: 'UNFIXED_ERROR',
            severity: 'critical',
            shipmentId: activeShipment.id,
            shipmentRef: activeShipment.fields.shipmentRef,
            titleEn: `Sanctions Screening Hit (${Math.round(m.score * 100)}%): ${m.queriedValue}`,
            titleAr: `تطابق محتمل في قوائم العقوبات (${Math.round(m.score * 100)}%): ${m.queriedValue}`,
            descriptionEn: `Matched "${m.matchedName}" (${m.entryId}) under ${m.programs.join(', ')}. Perform mandatory human verification before clearance.`,
            descriptionAr: `تطابق مع «${m.matchedName}» (${m.entryId}) ضمن برنامج ${m.programs.join('، ')}. يلزم التحقق البشري الإلزامي قبل الاعتماد.`,
            timestamp: activeSanctionsReport.checkedAt,
            read: false,
          }))
        : [];
    const deduped = deduplicateAlerts([...sanctionsAlerts, ...customLawAlerts, ...generated]);
    return deduped.map((a) => ({
      ...a,
      read: Boolean(readAlertIds[a.id]) || a.read,
    }));
  }, [activeShipment, activeEvaluation, activeSanctionsReport, laws, customLawAlerts, readAlertIds]);

  const unreadCount = activeAlerts.filter((a) => !a.read).length;

  const appendAudit = (
    shipment: ShipmentRecord,
    verdict: VerdictStatus,
    actionType: AuditRecord['actionType'],
    summaryEn: string,
    summaryAr: string,
    overrideReason?: string,
    packMetaOverride?: ActiveRulePackMetadata
  ) => {
    const packMeta = packMetaOverride ?? rulePackStateRef.current.activePack;
    setAuditTrail((prev) => [
      {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        shipmentId: shipment.id,
        shipmentRef: shipment.fields.shipmentRef || 'UNASSIGNED',
        actorRole: role,
        actionType,
        summaryEn,
        summaryAr,
        overrideReason,
        verdictAtTime: verdict,
        rulePackVersion: packMeta.version,
        rulePackEffectiveDates: packMeta.effectiveDateRange,
        rulePackSourceType: packMeta.sourceType,
      },
      ...prev,
    ]);
  };

  const handleSelectShipment = (shipmentId: string) => {
    setActiveShipmentId(shipmentId);
    const target = shipments.find((s) => s.id === shipmentId);
    const ev = evaluationsById[shipmentId];
    if (target && ev) {
      if (ev.verdict === 'UNVERIFIED_OR_CONFLICT') {
        playOfflineAlertTone('critical', soundMuted);
      } else if (ev.verdict === 'INCOMPLETE') {
        playOfflineAlertTone('warning', soundMuted);
      } else {
        playOfflineAlertTone('chime', soundMuted);
      }
      appendAudit(
        target,
        ev.verdict,
        'SCENARIO_LOADED',
        `Switched active workspace to ${target.fields.shipmentRef}.`,
        `تم التبديل إلى الشحنة ${target.fields.shipmentRef}.`
      );
    }
  };

  const handleCreateBlankShipment = () => {
    const blank = createBlankShipment();
    setShipments((prev) => [...prev, blank]);
    setActiveShipmentId(blank.id);
    setActiveTab('intake');
    const ev = evaluateShipmentCompliance(blank, laws);
    appendAudit(
      blank,
      ev.verdict,
      'SCENARIO_LOADED',
      `Created blank shipment ${blank.fields.shipmentRef} for live testing.`,
      `تم إنشاء شحنة فارغة جديدة ${blank.fields.shipmentRef} للاختبار المباشر.`
    );
  };

  const updateActiveShipment = (
    updater: (prev: ShipmentRecord) => ShipmentRecord,
    auditMeta?: {
      action: AuditRecord['actionType'];
      en: string;
      ar: string;
      overrideReason?: string;
    }
  ) => {
    setShipments((prevList) =>
      prevList.map((s) => {
        if (s.id !== activeShipment.id) return s;
        const next = updater(s);
        const nextEv = evaluateShipmentCompliance(next, laws);
        if (nextEv.verdict === 'UNVERIFIED_OR_CONFLICT' && activeEvaluation.verdict !== 'UNVERIFIED_OR_CONFLICT') {
          playOfflineAlertTone('critical', soundMuted);
        } else if (nextEv.verdict === 'READY' && activeEvaluation.verdict !== 'READY') {
          playOfflineAlertTone('chime', soundMuted);
        }
        if (auditMeta) {
          appendAudit(
            next,
            nextEv.verdict,
            auditMeta.action,
            auditMeta.en,
            auditMeta.ar,
            auditMeta.overrideReason
          );
        }
        return next;
      })
    );
  };

  const handleUpdateField = (
    field: keyof ShipmentFields,
    value: string | number | boolean | EntityDocsSummary | null
  ) => {
    updateActiveShipment(
      (prev) => ({
        ...prev,
        fields: { ...prev.fields, [field]: value },
        approvedAt: undefined,
        approvedByRole: undefined,
      }),
      {
        action: 'FIELD_UPDATED',
        en: `Updated ${field} to "${typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')}".`,
        ar: `تم تعديل الحقل ${field} إلى "${typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '')}".`,
      }
    );
  };

  const handleToggleFieldVerification = (
    field: keyof ShipmentFields,
    nextState: VerificationState
  ) => {
    updateActiveShipment(
      (prev) => ({
        ...prev,
        fieldVerification: { ...prev.fieldVerification, [field]: nextState },
      }),
      {
        action: 'VERIFICATION_TOGGLED',
        en: `Marked field "${field}" as ${nextState}.`,
        ar: `تم تغيير حالة التحقق للحقل "${field}" إلى ${nextState}.`,
      }
    );
  };

  const handleToggleDocPresence = (
    category: DocumentCategory,
    present: boolean
  ) => {
    updateActiveShipment(
      (prev) => {
        const merged = mergeChecklistWithMatchedLaws(
          prev.documents,
          activeEvaluation.matchedLaws
        );
        const nextDocs = merged.map((d) =>
          d.category === category
            ? {
                ...d,
                present,
                verification: present ? d.verification : ('pending' as const),
              }
            : d
        );
        return { ...prev, documents: nextDocs };
      },
      {
        action: 'DOCUMENT_UPLOADED',
        en: `${present ? 'Attached' : 'Removed'} document: ${DOCUMENT_CATALOG[category].nameEn}.`,
        ar: `${present ? 'تم إرفاق' : 'تمت إزالة'} المستند: ${DOCUMENT_CATALOG[category].nameAr}.`,
      }
    );
  };

  const handleToggleDocVerification = (
    category: DocumentCategory,
    nextState: VerificationState
  ) => {
    updateActiveShipment(
      (prev) => {
        const merged = mergeChecklistWithMatchedLaws(
          prev.documents,
          activeEvaluation.matchedLaws
        );
        const nextDocs = merged.map((d) =>
          d.category === category ? { ...d, verification: nextState } : d
        );
        return { ...prev, documents: nextDocs };
      },
      {
        action: 'VERIFICATION_TOGGLED',
        en: `Set ${DOCUMENT_CATALOG[category].nameEn} verification to ${nextState}.`,
        ar: `تم تعيين حالة التحقق للمستند ${DOCUMENT_CATALOG[category].nameAr} إلى ${nextState}.`,
      }
    );
  };

  const rebuildShipmentFromUploadedQueue = (
    prev: ShipmentRecord,
    nextFiles: UploadedFileRecord[],
    isFreshReplace: boolean
  ): ShipmentRecord => {
    if (nextFiles.length === 0) {
      return {
        ...prev,
        labelEn: 'New Shipment Packet',
        labelAr: 'ملف شحنة جديد',
        fields: createFreshEmptyFields(),
        fieldVerification: {},
        fieldSources: undefined,
        fieldProvenance: undefined,
        deduplicatedCount: 0,
        documents: createChecklistFromCategories(['commercial_invoice'], {}),
        documentSegments: undefined,
        uploadedFiles: [],
        approvedByRole: undefined,
        approvedAt: undefined,
        overrideReason: undefined,
      };
    }

    const { mergedFields, segments, fieldSources, fieldProvenance, deduplicatedCount } =
      consolidateUploadedFiles(nextFiles);
    const nextFields: ShipmentFields = createFreshEmptyFields();

    // If appending/updating an existing uploaded packet, preserve any manually entered values
    // for fields that did not originate strictly from a removed uploaded file.
    if (!isFreshReplace) {
      (Object.keys(prev.fields) as (keyof ShipmentFields)[]).forEach((k) => {
        const prevVal = prev.fields[k];
        const hadFileSource = Boolean(prev.fieldSources?.[k]?.length);
        if (
          !hadFileSource &&
          prevVal !== undefined &&
          prevVal !== null &&
          prevVal !== '' &&
          prevVal !== false
        ) {
          (nextFields as unknown as Record<string, unknown>)[k] = prevVal;
        }
      });
    }

    (Object.keys(mergedFields) as (keyof ShipmentFields)[]).forEach((k) => {
      const val = mergedFields[k];
      if (val !== undefined && val !== null && val !== '') {
        (nextFields as unknown as Record<string, unknown>)[k] = val;
      }
    });

    if (!nextFields.shipmentRef) {
      nextFields.shipmentRef =
        nextFields.invoiceNumber ||
        nextFiles[0]?.name?.replace(/\.[^.]+$/, '') ||
        `PKT-${Date.now().toString().slice(-4)}`;
    }

    const matchedForNew = matchApplicableLaws(nextFields, laws);
    const requiredCats = Array.from(
      new Set(matchedForNew.flatMap((l) => l.requiredDocs))
    );

    type ChecklistPresentEntry = {
      present: boolean;
      verified: boolean;
      flagged?: boolean;
      fileName?: string;
      referenceNumber?: string;
      notesEn?: string;
      notesAr?: string;
    };
    const presentMap: Partial<Record<DocumentCategory, ChecklistPresentEntry>> = {};

    const prevDocsByCat = new Map(prev.documents.map((d) => [d.category, d]));
    const segsByFileCount = new Map<string, number>();
    segments.forEach((seg) => {
      const fid = seg.sourceFileId || seg.sourceFileName || 'file';
      segsByFileCount.set(fid, (segsByFileCount.get(fid) || 0) + 1);
    });

    for (const seg of segments) {
      if (seg.isNonTransactional) continue;
      const srcName = seg.sourceFileName || 'Uploaded-File';
      const fid = seg.sourceFileId || srcName;
      const multiInSameFile = (segsByFileCount.get(fid) || 1) > 1;
      const fileLabel = multiInSameFile
        ? `${srcName} (${seg.pageOrSectionLabel})`
        : srcName;
      const prevDoc = !isFreshReplace ? prevDocsByCat.get(seg.category) : undefined;
      const existing = presentMap[seg.category];
      if (existing) {
        if (!existing.fileName?.includes(fileLabel)) {
          existing.fileName = `${existing.fileName}, ${fileLabel}`;
        }
        existing.notesEn = `${existing.notesEn || ''}; ${fileLabel}`;
        existing.notesAr = `${existing.notesAr || ''}؛ ${fileLabel}`;
        if (!existing.referenceNumber && seg.referenceNumber) {
          existing.referenceNumber = seg.referenceNumber;
        }
      } else {
        presentMap[seg.category] = {
          present: true,
          verified: prevDoc?.verification === 'verified',
          flagged: prevDoc?.verification === 'flagged',
          fileName: fileLabel,
          referenceNumber:
            seg.referenceNumber ||
            (seg.category === 'commercial_invoice'
              ? nextFields.invoiceNumber || nextFields.shipmentRef || undefined
              : undefined),
          notesEn: multiInSameFile
            ? `Auto-detected in ${srcName} — ${seg.pageOrSectionLabel}`
            : `Extracted from ${srcName}`,
          notesAr: multiInSameFile
            ? `تم الرصد تلقائياً في ${srcName} — ${seg.pageOrSectionLabel}`
            : `تم الاستخراج من ${srcName}`,
        };
      }
    }

    for (const file of nextFiles) {
      if (
        file.quarantinedAsPosReceipt ||
        file.quarantinedAsCorrupted ||
        file.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
      ) {
        continue;
      }
      if (file.detectedCategory && !presentMap[file.detectedCategory]) {
        const prevDoc = !isFreshReplace ? prevDocsByCat.get(file.detectedCategory) : undefined;
        presentMap[file.detectedCategory] = {
          present: true,
          verified: prevDoc?.verification === 'verified',
          flagged: prevDoc?.verification === 'flagged',
          fileName: file.name,
          referenceNumber:
            file.detectedFields.invoiceNumber ||
            (file.detectedCategory === 'commercial_invoice'
              ? nextFields.invoiceNumber || nextFields.shipmentRef || undefined
              : undefined),
          notesEn: file.isImageDraftFallback
            ? `Uploaded image (${file.name}) attached — sparse OCR; verify or complete fields`
            : `Attached from ${file.name}`,
          notesAr: file.isImageDraftFallback
            ? `تم إرفاق الصورة (${file.name}) — نص OCR محدود؛ راجع الحقول`
            : `مرفق من ${file.name}`,
        };
      }
    }

    const nonQuarantinedFiles = nextFiles.filter(
      (f) =>
        !f.quarantinedAsPosReceipt &&
        !f.quarantinedAsCorrupted &&
        f.ocrGateStatus !== 'OCR_CORRUPTED_REPROCESS_REQUIRED'
    );
    if (Object.keys(presentMap).length === 0 && nonQuarantinedFiles.length > 0) {
      presentMap.commercial_invoice = {
        present: true,
        verified: false,
        fileName: nonQuarantinedFiles[0].name,
      };
    }

    const freshDocs = createChecklistFromCategories(
      requiredCats.length > 0 ? requiredCats : ['commercial_invoice'],
      presentMap
    );

    const displayTitle =
      nextFields.invoiceNumber ||
      nextFields.exporterName ||
      nextFiles[0]?.name ||
      'Uploaded Packet';

    return {
      ...prev,
      labelEn: displayTitle,
      labelAr: displayTitle,
      fields: nextFields,
      fieldVerification: isFreshReplace ? {} : prev.fieldVerification,
      fieldSources: Object.keys(fieldSources).length > 0 ? fieldSources : undefined,
      fieldProvenance: Object.keys(fieldProvenance).length > 0 ? fieldProvenance : undefined,
      deduplicatedCount,
      documents: freshDocs,
      documentSegments: segments.length > 0 ? segments : undefined,
      approvedByRole: undefined,
      approvedAt: undefined,
      overrideReason: undefined,
      uploadedFiles: nextFiles,
    };
  };

  const handleReprocessUploadedFile = async (
    fileId: string,
    roi?: RoiCropSpec,
    onProgress?: (pct: number, status: string) => void
  ): Promise<void> => {
    const target = activeShipment.uploadedFiles.find((f) => f.id === fileId);
    if (!target) return;

    let refreshedText = target.extractedTextSnippet;
    let usedTesseract = target.ocrEngineUsed === 'tesseract';

    if (target.previewDataUrl) {
      const ocrOut = await runTesseractOcr(target.previewDataUrl, {
        language: 'ara+eng',
        roi,
        onProgress,
      });
      if (ocrOut && ocrOut.trim()) {
        refreshedText = ocrOut.trim();
        usedTesseract = true;
      }
    }

    const rawBeforeStrip = refreshedText;
    const cleanedRefreshed = stripFontLicenseNoiseLines(rawBeforeStrip);
    const preSanitize = sanitizeShipmentExtraction({
      fileName: target.name,
      pageNumber: 1,
      rawText: rawBeforeStrip,
    });
    const isHardCorrupted =
      preSanitize.quarantinedAsCorrupted ||
      hasFontStreamNoise(rawBeforeStrip) ||
      preSanitize.noiseRatio > 0.25;

    const rawSegs = isHardCorrupted
      ? []
      : splitAndClassifyDocumentSections(cleanedRefreshed, target.name);
    const segments: DocumentSegment[] = rawSegs.map((s) => ({
      ...s,
      id: `${target.id}-${s.id}`,
      sourceFileId: target.id,
      sourceFileName: target.name,
    }));
    const candidateExtracted = isHardCorrupted
      ? {}
      : segments.length > 0
      ? mergeSegmentedPacketFields(segments)
      : extractFieldsFromText(cleanedRefreshed);
    const gate = normalizeGateStatusFromSanitizer(
      target.name,
      1,
      rawBeforeStrip,
      candidateExtracted
    );
    const isQuarantinedOrBlocked = isHardCorrupted || gate.quarantinedAsPosReceipt;
    const rawExtracted = isQuarantinedOrBlocked ? {} : candidateExtracted;
    const rawExtractedCount = Object.keys(rawExtracted).length;
    const isImageDraftFallback =
      Boolean(target.previewDataUrl) && rawExtractedCount === 0 && !isQuarantinedOrBlocked;
    const effectiveGateStatus =
      isImageDraftFallback || isQuarantinedOrBlocked
        ? 'OCR_CORRUPTED_REPROCESS_REQUIRED'
        : gate.ocrGateStatus;

    const updatedRecord: UploadedFileRecord = {
      ...target,
      extractedTextSnippet: (cleanedRefreshed || rawBeforeStrip).slice(0, 6000),
      detectedFields: isQuarantinedOrBlocked
        ? {}
        : rawExtractedCount > 0
        ? rawExtracted
        : target.detectedFields,
      detectedCategory: isQuarantinedOrBlocked
        ? null
        : segments[0]?.category || target.detectedCategory,
      rawExtractedCount,
      isImageDraftFallback,
      extractionStatus: effectiveGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED' ? 'sparse' : 'completed',
      ocrEngineUsed: usedTesseract ? 'tesseract' : target.ocrEngineUsed,
      segments: !isQuarantinedOrBlocked && segments.length > 0 ? segments : undefined,
      contentHash: computeContentHash(rawBeforeStrip),
      ocrGateStatus: effectiveGateStatus,
      quarantinedAsPosReceipt: gate.quarantinedAsPosReceipt,
      quarantinedAsCorrupted: isHardCorrupted,
      noiseRatio: gate.noiseRatio,
      retries: (target.retries ?? 0) + 1,
      manualRoiApplied: Boolean(roi),
      rotationAppliedDeg: roi?.rotationDeg ?? target.rotationAppliedDeg,
      appliedRoi: roi ?? target.appliedRoi,
    };

    updateActiveShipment(
      (prev) => {
        const nextFiles = prev.uploadedFiles.map((f) => (f.id === fileId ? updatedRecord : f));
        return rebuildShipmentFromUploadedQueue(prev, nextFiles, false);
      },
      {
        action: isQuarantinedOrBlocked ? 'OCR_QUARANTINED' : 'OCR_REPROCESSED',
        en: `Re-processed "${target.name}"${roi ? ` with Manual ROI (${roi.wPct}%x${roi.hPct}%, ${roi.rotationDeg ?? 0}°)` : ''} — extracted ${rawExtractedCount} field(s) [${effectiveGateStatus}].`,
        ar: `تمت إعادة تشغيل OCR للملف "${target.name}"${roi ? ` مع تحديد منطقة القص (${roi.rotationDeg ?? 0}°)` : ''} — استخراج ${rawExtractedCount} حقل [${effectiveGateStatus}].`,
      }
    );
    playOfflineAlertTone('chime', soundMuted);
  };

  const handleAddUploadedFiles = (
    newRecords: UploadedFileRecord[],
    mode: 'auto' | 'append' | 'replace' = 'auto'
  ) => {
    if (newRecords.length === 0) return;
    const shouldReplaceOld =
      mode === 'replace' || (mode === 'auto' && activeShipment.uploadedFiles.length === 0);
    const totalCount = shouldReplaceOld
      ? newRecords.length
      : activeShipment.uploadedFiles.length + newRecords.length;

    const quarantinedRecords = newRecords.filter(
      (r) =>
        r.quarantinedAsPosReceipt ||
        r.quarantinedAsCorrupted ||
        r.ocrGateStatus === 'OCR_CORRUPTED_REPROCESS_REQUIRED'
    );

    updateActiveShipment(
      (prev) => {
        const replacePrev =
          mode === 'replace' || (mode === 'auto' && prev.uploadedFiles.length === 0);
        const nextFiles = replacePrev
          ? newRecords
          : [...prev.uploadedFiles, ...newRecords];
        return rebuildShipmentFromUploadedQueue(prev, nextFiles, replacePrev);
      },
      {
        action: 'DOCUMENT_UPLOADED',
        en: shouldReplaceOld
          ? `Uploaded ${newRecords.length} file(s) (${newRecords.map((f) => f.name).join(', ')}) and evaluated packet compliance.`
          : `Added ${newRecords.length} file(s) (${newRecords.map((f) => f.name).join(', ')}) to packet (${totalCount} total files consolidated).`,
        ar: shouldReplaceOld
          ? `تم رفع ${newRecords.length} ملف/ملفات (${newRecords.map((f) => f.name).join('، ')}) وتقييم امتثال الحزمة.`
          : `تمت إضافة ${newRecords.length} ملف/ملفات (${newRecords.map((f) => f.name).join('، ')}) إلى الشحنة (الإجمالي ${totalCount} ملفات).`,
      }
    );

    if (quarantinedRecords.length > 0) {
      const qNames = quarantinedRecords.map((f) => f.name).join(', ');
      appendAudit(
        activeShipment,
        'UNVERIFIED_OR_CONFLICT',
        'OCR_QUARANTINED',
        `Quarantined / blocked ${quarantinedRecords.length} file(s) from field merge (${qNames}) due to PDF/font metadata noise, POS pattern, or missing shipment keys [OCR_CORRUPTED_REPROCESS_REQUIRED].`,
        `تم عزل وحظر ${quarantinedRecords.length} ملف (${qNames}) من دمج الحقول بسبب تشويش خطوط/بيانات PDF أو نمط POS أو غياب مفاتيح الشحنة.`
      );
    }

    playOfflineAlertTone(quarantinedRecords.length > 0 ? 'warning' : 'chime', soundMuted);
  };

  const handleRemoveUploadedFile = (fileId: string) => {
    const target = activeShipment.uploadedFiles.find((f) => f.id === fileId);
    if (!target) return;
    updateActiveShipment(
      (prev) => {
        const remaining = prev.uploadedFiles.filter((f) => f.id !== fileId);
        return rebuildShipmentFromUploadedQueue(prev, remaining, false);
      },
      {
        action: 'DOCUMENT_UPLOADED',
        en: `Removed "${target.name}" and re-consolidated remaining packet documents.`,
        ar: `تمت إزالة "${target.name}" وإعادة توحيد مستندات الشحنة المتبقية.`,
      }
    );
  };

  const handleClearUploadedFiles = () => {
    updateActiveShipment(
      (prev) => rebuildShipmentFromUploadedQueue(prev, [], true),
      {
        action: 'DOCUMENT_UPLOADED',
        en: 'Cleared uploaded file queue and reset packet fields.',
        ar: 'تم مسح قائمة الملفات المرفوعة وإعادة تعيين حقول الشحنة.',
      }
    );
  };

  const handleApplyExtractedData = (
    extracted: Partial<ShipmentFields>,
    detectedCategory: DocumentCategory | null,
    fileRecord?: ShipmentRecord['uploadedFiles'][number],
    sourceAction: 'DOCUMENT_UPLOADED' | 'OCR_SIMULATED' = 'DOCUMENT_UPLOADED',
    replaceFields: boolean = false,
    segmentsOverride?: DocumentSegment[]
  ) => {
    const activeSegments = segmentsOverride ?? fileRecord?.segments;
    updateActiveShipment(
      (prev) => {
        const nextFields: ShipmentFields = replaceFields
          ? createFreshEmptyFields()
          : { ...prev.fields };

        (Object.keys(extracted) as (keyof ShipmentFields)[]).forEach((k) => {
          const val = extracted[k];
          if (val !== undefined && val !== null && val !== '') {
            (nextFields as unknown as Record<string, unknown>)[k] = val;
          }
        });

        if (replaceFields && !nextFields.shipmentRef) {
          nextFields.shipmentRef =
            nextFields.invoiceNumber ||
            fileRecord?.name?.replace(/\.[^.]+$/, '') ||
            `UPLOAD-${Date.now().toString().slice(-4)}`;
        }

        const sourceName =
          fileRecord?.name || (sourceAction === 'OCR_SIMULATED' ? 'Sample-Packet' : 'Pasted-Packet');

        const nextFieldSources: Partial<Record<keyof ShipmentFields, string[]>> = replaceFields
          ? {}
          : { ...(prev.fieldSources ?? {}) };
        (Object.keys(extracted) as (keyof ShipmentFields)[]).forEach((k) => {
          const val = extracted[k];
          if (val !== undefined && val !== null && val !== '' && val !== false) {
            const list = nextFieldSources[k] ?? [];
            if (!list.includes(sourceName)) {
              nextFieldSources[k] = [...list, sourceName];
            }
          }
        });

        if (replaceFields) {
          const matchedForNew = matchApplicableLaws(nextFields, laws);
          const requiredCats = Array.from(
            new Set(matchedForNew.flatMap((l) => l.requiredDocs))
          );

          type ChecklistPresentEntry = {
            present: boolean;
            verified: boolean;
            fileName?: string;
            referenceNumber?: string;
            notesEn?: string;
            notesAr?: string;
          };
          const presentMap: Partial<Record<DocumentCategory, ChecklistPresentEntry>> = {};

          if (activeSegments && activeSegments.length > 0) {
            for (const seg of activeSegments) {
              if (seg.isNonTransactional) continue;
              const existing = presentMap[seg.category];
              const multiSeg = activeSegments.length > 1;
              if (existing) {
                existing.fileName = `${sourceName} (${existing.fileName?.match(/\(([^)]+)\)$/)?.[1] || ''}, ${seg.pageOrSectionLabel})`;
                existing.notesEn = `${existing.notesEn || ''}, ${seg.pageOrSectionLabel}`;
                existing.notesAr = `${existing.notesAr || ''}، ${seg.pageOrSectionLabel}`;
                if (!existing.referenceNumber && seg.referenceNumber) {
                  existing.referenceNumber = seg.referenceNumber;
                }
              } else {
                presentMap[seg.category] = {
                  present: true,
                  verified: false,
                  fileName: multiSeg ? `${sourceName} (${seg.pageOrSectionLabel})` : sourceName,
                  referenceNumber:
                    seg.referenceNumber ||
                    (seg.category === 'commercial_invoice'
                      ? nextFields.invoiceNumber || nextFields.shipmentRef || undefined
                      : undefined),
                  notesEn: multiSeg
                    ? `Auto-detected in ${sourceName} — ${seg.pageOrSectionLabel}`
                    : undefined,
                  notesAr: multiSeg
                    ? `تم الرصد تلقائياً في ${sourceName} — ${seg.pageOrSectionLabel}`
                    : undefined,
                };
              }
            }
          } else {
            const primaryCategory = detectedCategory || 'commercial_invoice';
            presentMap[primaryCategory] = {
              present: true,
              verified: false,
              fileName: sourceName,
              referenceNumber: nextFields.invoiceNumber || nextFields.shipmentRef || undefined,
            };
          }

          const freshDocs = createChecklistFromCategories(
            requiredCats.length > 0 ? requiredCats : ['commercial_invoice'],
            presentMap
          );

          const displayTitle =
            nextFields.invoiceNumber ||
            nextFields.exporterName ||
            fileRecord?.name ||
            'Uploaded Invoice';

          const nextProvenance: Partial<Record<keyof ShipmentFields, FieldProvenanceEntry[]>> = {};
          if (activeSegments && activeSegments.length > 0) {
            for (const seg of activeSegments) {
              const pName = seg.sourceFileName || sourceName;
              const pNum = seg.pageNumber || 1;
              for (const k of Object.keys(seg.extractedFields) as (keyof ShipmentFields)[]) {
                const v = seg.extractedFields[k];
                if (v !== undefined && v !== null && v !== '') {
                  const arr = nextProvenance[k] ?? [];
                  if (!arr.some((e) => e.fileName === pName && e.pageNumber === pNum)) {
                    nextProvenance[k] = [...arr, { fileName: pName, pageNumber: pNum }];
                  }
                }
              }
            }
          }

          return {
            ...prev,
            labelEn: displayTitle,
            labelAr: displayTitle,
            fields: nextFields,
            fieldVerification: {},
            fieldSources: Object.keys(nextFieldSources).length > 0 ? nextFieldSources : undefined,
            fieldProvenance:
              Object.keys(nextProvenance).length > 0 ? nextProvenance : undefined,
            deduplicatedCount: 0,
            documents: freshDocs,
            documentSegments:
              activeSegments && activeSegments.length > 0 ? activeSegments : undefined,
            approvedByRole: undefined,
            approvedAt: undefined,
            overrideReason: undefined,
            uploadedFiles: fileRecord ? [fileRecord] : [],
          };
        }

        const mergedDocs = mergeChecklistWithMatchedLaws(
          prev.documents,
          activeEvaluation.matchedLaws
        );
        const detectedSet = new Set<DocumentCategory>(
          activeSegments?.map((s) => s.category) ?? (detectedCategory ? [detectedCategory] : [])
        );
        const nextDocs = mergedDocs.map((d) => {
          if (detectedSet.has(d.category)) {
            const seg = activeSegments?.find((s) => s.category === d.category);
            return {
              ...d,
              present: true,
              fileName:
                seg && (activeSegments?.length ?? 0) > 1
                  ? `${sourceName} (${seg.pageOrSectionLabel})`
                  : fileRecord?.name || d.fileName || 'OCR-Extracted-Doc',
              referenceNumber: seg?.referenceNumber || d.referenceNumber,
            };
          }
          if (
            sourceAction === 'OCR_SIMULATED' &&
            (d.category === 'commercial_invoice' || d.category === 'packing_list')
          ) {
            return {
              ...d,
              present: true,
              fileName: d.fileName || 'Simulated-OCR-Packet.png',
            };
          }
          return d;
        });

        return {
          ...prev,
          fields: nextFields,
          fieldSources: Object.keys(nextFieldSources).length > 0 ? nextFieldSources : prev.fieldSources,
          documents: nextDocs,
          documentSegments:
            activeSegments && activeSegments.length > 0 ? activeSegments : prev.documentSegments,
          uploadedFiles: fileRecord
            ? [...prev.uploadedFiles, fileRecord]
            : prev.uploadedFiles,
        };
      },
      {
        action: sourceAction,
        en:
          sourceAction === 'OCR_SIMULATED'
            ? `Populated shipment data (${Object.keys(extracted).length} fields).`
            : activeSegments && activeSegments.length > 1
            ? `Split & analyzed "${fileRecord?.name || 'pasted packet'}" into ${activeSegments.length} document sections (${Object.keys(extracted).length} fields extracted).`
            : `Processed uploaded document "${fileRecord?.name || 'pasted text'}" and replaced previous fields (${Object.keys(extracted).length} fields extracted).`,
        ar:
          sourceAction === 'OCR_SIMULATED'
            ? `تمت تعبئة بيانات الشحنة (${Object.keys(extracted).length} حقل).`
            : activeSegments && activeSegments.length > 1
            ? `تم تقسيم وتحليل "${fileRecord?.name || 'الملف المدمج'}" إلى ${activeSegments.length} أقسام مستندات (${Object.keys(extracted).length} حقل مستخرج).`
            : `تم تحليل المستند المرفوع "${fileRecord?.name || 'نص ملصوق'}" واستبدال الحقول السابقة (${Object.keys(extracted).length} حقل مستخرج).`,
      }
    );
    playOfflineAlertTone('chime', soundMuted);
  };

  const handleTriggerLawUpdate = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const profile = buildShipmentLegalProfile(activeShipment.fields);
    const targetCountry =
      activeShipment.fields.destinationCountry || profile.destinationCountryEn || '*';
    const targetHsPrefix = profile.hsChapter || '*';
    const isService = profile.cargoClass === 'SERVICE';
    const isAgriFood = profile.isAgriFood;

    // Select legally accurate documents by cargo/HS chapter and trade direction (never assign agricultural quarantine to industrial cables!)
    const requiredDocs: DocumentCategory[] = isService
      ? ['commercial_invoice', 'customs_declaration']
      : isAgriFood
      ? ['certificate_of_origin', 'phytosanitary_cert']
      : profile.tradeDirection === 'TRANSIT'
      ? ['bill_of_lading', 'certificate_of_origin']
      : ['certificate_of_origin', 'customs_declaration'];

    // Prevent duplicate emergency rules for identical country + HS prefix + docs
    const existingSimulated = lawsRef.current.find(
      (l) =>
        l.ruleId.startsWith('REG-UPD-') &&
        (l.destinationCountries[0] || '*') === targetCountry &&
        (l.hsPrefixes[0] || '*') === targetHsPrefix &&
        l.requiredDocs.length === requiredDocs.length &&
        requiredDocs.every((d) => l.requiredDocs.includes(d))
    );

    const nextSeq =
      lawsRef.current
        .map((l) => {
          const m = l.ruleId.match(/^REG-UPD-(\d+)$/);
          return m ? Number(m[1]) : 0;
        })
        .reduce((max, n) => Math.max(max, n), lawsRef.current.length) + 1;

    const newRuleId = existingSimulated
      ? existingSimulated.ruleId
      : `REG-UPD-${String(nextSeq).padStart(2, '0')}`;

    const ruleSubjectEn = isService
      ? 'Mandatory Cross-Border Service Tax & Origin Audit'
      : isAgriFood
      ? 'Mandatory Pre-Arrival Phytosanitary & Origin Audit'
      : profile.tradeDirection === 'TRANSIT'
      ? 'Mandatory Transit Seal & Origin Manifest Check'
      : `Mandatory Technical Pre-Declaration & Origin Audit (HS ${targetHsPrefix})`;
    const ruleSubjectAr = isService
      ? 'فحص مسبق إلزامي للإقرار الضريبي والمنشأ لفواتير الخدمات'
      : isAgriFood
      ? 'فحص مسبق إلزامي لشهادة المنشأ والحجر الزراعي والصحة النباتية'
      : profile.tradeDirection === 'TRANSIT'
      ? 'فحص الأختام الإلكترونية وبيان الترانزيت (معفى من ACID)'
      : `تدقيق مسبق إلزامي لشهادة المنشأ والإقرار الجمركي للبضائع الصناعية (بند ${targetHsPrefix})`;

    const originMeta = resolveRuleCountryAndAuthority({
      ruleId: newRuleId,
      jurisdiction:
        targetCountry === '*' ? 'International Port Mandate' : `${targetCountry} Customs Authority`,
      originCountries: activeShipment.fields.originCountry
        ? [activeShipment.fields.originCountry]
        : ['*'],
      destinationCountries: [targetCountry],
      titleEn: `Emergency Circular: ${ruleSubjectEn}`,
      updateSummaryEn: '',
    });

    const docsEn = requiredDocs.map((d) => DOCUMENT_CATALOG[d].nameEn).join(' and ');
    const docsAr = requiredDocs.map((d) => DOCUMENT_CATALOG[d].nameAr).join(' و');

    const newLaw: CustomsLawRule = {
      ruleId: newRuleId,
      jurisdiction: `${originMeta.countryEn} — ${originMeta.authorityEn}`,
      titleEn: `Emergency Circular (${newRuleId}): ${ruleSubjectEn}`,
      titleAr: `تعميم طارئ (${newRuleId}): ${ruleSubjectAr}`,
      hsPrefixes: [targetHsPrefix],
      cargoScope: isService ? 'service' : 'physical',
      destinationCountries: [targetCountry],
      effectiveDate: todayIso,
      validFrom: todayIso,
      lastUpdated: todayIso,
      isRecentUpdate: true,
      updateSummaryEn: `Issued by ${originMeta.authorityEn} (${originMeta.countryEn}): Rule ${newRuleId} requires verified ${docsEn} prior to arrival.${isAgriFood ? '' : ' Agricultural quarantine / phytosanitary certificates do NOT apply to non-agricultural industrial or service cargo.'}${profile.isAcidImportRequired ? '' : ' Egyptian import ACID is NOT required for this direction.'}`,
      updateSummaryAr: `صادر عن ${originMeta.authorityAr} (${originMeta.countryAr}): القاعدة ${newRuleId} تشترط التحقق من ${docsAr} قبل الوصول.${isAgriFood ? '' : ' لا يخضع هذا البند الصناعي/الخدمي للحجر الزراعي أو الشهادة الصحية النباتية.'}${profile.isAcidImportRequired ? '' : ' رقم ACID الخاص بالاستيراد المصري غير مطلوب لهذا الاتجاه.'}`,
      requiredDocs,
      actionGuidanceEn: `Attach and verify ${docsEn} immediately to prevent port hold in ${originMeta.countryEn}.`,
      actionGuidanceAr: `أرفق وتحقق فوراً من ${docsAr} لتفادي حجز الشحنة في ${originMeta.countryAr}.`,
      severity: 'critical',
    };

    const nextLaws = existingSimulated
      ? lawsRef.current.map((l) => (l.ruleId === newRuleId ? newLaw : l))
      : [newLaw, ...lawsRef.current];
    setLaws(nextLaws);
    persistLawsAndSyncMeta(nextLaws, syncStateRef.current);

    const lawAlert: AppAlert = {
      id: `live-law-${newRuleId}`,
      ruleId: newRuleId,
      countryEn: originMeta.countryEn,
      countryAr: originMeta.countryAr,
      authorityEn: originMeta.authorityEn,
      authorityAr: originMeta.authorityAr,
      group: 'LAW_UPDATE',
      severity: 'critical',
      shipmentId: activeShipment.id,
      shipmentRef: activeShipment.fields.shipmentRef,
      titleEn: existingSimulated
        ? `Law Update Refreshed: ${newRuleId}`
        : `New Law Update Applied: ${newRuleId}`,
      titleAr: existingSimulated
        ? `تحديث بيانات القرار القائم: ${newRuleId}`
        : `تطبيق تحديث قانوني جديد: ${newRuleId}`,
      descriptionEn: newLaw.updateSummaryEn,
      descriptionAr: newLaw.updateSummaryAr,
      timestamp: new Date().toISOString(),
      read: false,
    };
    setCustomLawAlerts((prev) => [
      lawAlert,
      ...prev.filter((a) => a.ruleId !== newRuleId && a.id !== lawAlert.id),
    ]);
    playOfflineAlertTone('law_update', soundMuted);
    appendAudit(
      activeShipment,
      activeEvaluation.verdict,
      'LAW_UPDATED',
      `${existingSimulated ? 'Refreshed' : 'Applied'} simulated regulatory update ${newRuleId} (${originMeta.countryEn} — ${originMeta.authorityEn}) to ${activeShipment.fields.shipmentRef}.`,
      `${existingSimulated ? 'تم تحديث' : 'تم تطبيق'} التعميم القانوني المحاكى ${newRuleId} (${originMeta.countryAr} — ${originMeta.authorityAr}) على الشحنة ${activeShipment.fields.shipmentRef}.`
    );
  };

  const handleSwitchWorkspaceMode = (nextMode: 'demo' | 'production') => {
    setWorkspaceMode(nextMode);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        window.localStorage.setItem('tradeflow_workspace_mode_v1', nextMode);
      } catch {
        // Ignore storage errors
      }
    }
    if (nextMode === 'production') {
      const blank = createBlankShipment();
      setShipments((prev) => [blank, ...prev.filter((s) => !s.id.startsWith('ship-demo-'))]);
      setActiveShipmentId(blank.id);
      setActiveTab('intake');
    } else {
      const demos = createDemoShipments();
      setShipments(demos);
      setActiveShipmentId(demos[0].id);
    }
  };

  const handleSyncSanctionsSource = async (source: 'UN_SC' | 'OFAC_SDN') => {
    setSanctionsSyncing(source);
    setSanctionsStatusMsg(null);
    try {
      const q = source === 'OFAC_SDN' ? 'ofac' : 'un';
      const resp = await fetch(`/api/sanctions/feed?source=${q}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const incoming = (await resp.json()) as SanctionsSnapshot;
      const merged = mergeSanctionsSnapshots(sanctionsSnapshot, incoming);
      setSanctionsSnapshot(merged);
      void saveSanctionsToVault(merged);
      setSanctionsStatusMsg(
        isAr
          ? `تم تحديث وحفظ ${incoming.totalEntries.toLocaleString()} كيان رسمي (${source === 'UN_SC' ? 'مجلس الأمن الدولي' : 'OFAC SDN'}) محلياً في المتصفح (بصمة ${merged.checksum}).`
          : `Cached ${incoming.totalEntries.toLocaleString()} official ${source} entries locally in IndexedDB (checksum ${merged.checksum}).`
      );
    } catch {
      setSanctionsStatusMsg(
        isAr
          ? 'تعذر تحميل القائمة حالياً. يمكنك استيراد ملف CSV/JSON محلياً والعمل أوفلاين.'
          : 'Unable to download sanctions list right now. You can import a local CSV/JSON file offline.'
      );
    } finally {
      setSanctionsSyncing(null);
    }
  };

  const handleImportSanctionsFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseUploadedSanctionsFile(text, file.name);
      const merged = mergeSanctionsSnapshots(sanctionsSnapshot, parsed);
      setSanctionsSnapshot(merged);
      void saveSanctionsToVault(merged);
      setSanctionsStatusMsg(
        isAr
          ? `تم استيراد ${parsed.totalEntries.toLocaleString()} كيان من "${file.name}" وحفظها محلياً (بصمة ${merged.checksum}).`
          : `Imported ${parsed.totalEntries.toLocaleString()} entries from "${file.name}" into IndexedDB (${merged.checksum}).`
      );
    } catch (err) {
      setSanctionsStatusMsg(
        isAr
          ? `تعذر قراءة الملف: ${err instanceof Error ? err.message : 'صيغة غير مدعومة'}`
          : `Import failed: ${err instanceof Error ? err.message : 'Unsupported format'}`
      );
    }
  };

  const handleExportSanctionsSnapshot = () => {
    if (!sanctionsSnapshot) return;
    const blob = new Blob([JSON.stringify(sanctionsSnapshot, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tradeflow-sanctions-${sanctionsSnapshot.downloadedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportLawsJson = (imported: CustomsLawRule[]) => {
    setLaws((prev) => {
      const { merged } = mergeRegulatoryLaws(prev, imported);
      persistLawsAndSyncMeta(merged, syncState);
      return merged;
    });
    const alert: AppAlert = {
      id: `imported-laws-${Date.now()}`,
      group: 'LAW_UPDATE',
      severity: 'warning',
      titleEn: `Imported ${imported.length} Local Regulatory Rule(s)`,
      titleAr: `تم استيراد ${imported.length} قاعدة تنظيمية محلياً`,
      descriptionEn: `Updated rules: ${imported.map((l) => l.ruleId).join(', ')}. All shipments re-evaluated.`,
      descriptionAr: `القواعد المحدّثة: ${imported.map((l) => l.ruleId).join('، ')}. تم إعادة تقييم جميع الشحنات.`,
      timestamp: new Date().toISOString(),
      read: false,
    };
    setCustomLawAlerts((prev) => [alert, ...prev]);
    playOfflineAlertTone('law_update', soundMuted);
    appendAudit(
      activeShipment,
      activeEvaluation.verdict,
      'LAW_UPDATED',
      `Imported ${imported.length} customs rule(s) from local JSON.`,
      `تم استيراد ${imported.length} قاعدة جمركية من ملف JSON محلي.`
    );
  };

  const handleChangeSyncInterval = (hours: 6 | 12 | 24) => {
    const nextState: RegulatorySyncState = {
      ...syncStateRef.current,
      intervalHours: hours,
      nextCheckAt: new Date(Date.now() + hours * 3_600_000).toISOString(),
    };
    setSyncState(nextState);
    persistLawsAndSyncMeta(lawsRef.current, nextState);
  };

  const handleToggleAutoSyncOnline = (enabled: boolean) => {
    const nextState: RegulatorySyncState = {
      ...syncStateRef.current,
      autoSyncOnlineEnabled: enabled,
    };
    setSyncState(nextState);
    persistLawsAndSyncMeta(lawsRef.current, nextState);
  };

  const handleChangeEngineMode = (mode: RegulatoryEngineMode) => {
    const nextState: RegulatorySyncState = {
      ...syncStateRef.current,
      engineMode: mode,
    };
    setSyncState(nextState);
    persistLawsAndSyncMeta(lawsRef.current, nextState);
  };

  const handleApplyVerifiedRule = (rule: CustomsLawRule) => {
    setLaws((prev) => {
      const { merged } = mergeRegulatoryLaws(prev, [rule]);
      persistLawsAndSyncMeta(merged, syncStateRef.current);
      return merged;
    });
    const alert: AppAlert = {
      id: `applied-verified-${rule.ruleId}-${Date.now()}`,
      group: 'LAW_UPDATE',
      severity: rule.severity,
      shipmentId: activeShipment.id,
      shipmentRef: activeShipment.fields.shipmentRef,
      titleEn: `Applied Verified Rule: ${rule.ruleId}`,
      titleAr: `تم اعتماد القاعدة الموثقة: ${rule.ruleId}`,
      descriptionEn: `${rule.titleEn} (${rule.sourceCount ?? 1} grounded source(s)).`,
      descriptionAr: `${rule.titleAr} (${rule.sourceCount ?? 1} مصدر موثق).`,
      timestamp: new Date().toISOString(),
      read: false,
    };
    setCustomLawAlerts((prev) => [alert, ...prev]);
    playOfflineAlertTone('law_update', soundMutedRef.current);
    appendAudit(
      activeShipment,
      activeEvaluation.verdict,
      'LAW_UPDATED',
      `Approved & applied source-verified rule ${rule.ruleId} (${rule.decisionRef || ''}; ${rule.sourceCount ?? 1} grounded source(s)).`,
      `تم اعتماد وتطبيق القاعدة الموثقة ${rule.ruleId} (${rule.decisionRef || ''}؛ ${rule.sourceCount ?? 1} مصدر موثق).`
    );
  };

  const handleStageVerifiedRulesAsDraft = (rules: CustomsLawRule[]) => {
    if (rules.length === 0) return;
    const nowIso = new Date().toISOString();
    const version = `VER-${nowIso.slice(0, 10).replace(/-/g, '')}-${rules.length}`;
    const draftDoc: DraftRulePackDocument = {
      id: `draft-gemini-${Date.now()}`,
      version,
      status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
      auto_activated: false,
      sourceType: 'Imported JSON Draft',
      fileName: `gemini-verified-${nowIso.slice(0, 10)}.json`,
      importedAt: nowIso,
      retrieved_at_utc: nowIso,
      effectiveDateRange: rules.map((r) => r.effectiveDate).sort()[0] || nowIso.slice(0, 10),
      compliance_disclaimer:
        'Verified via live Google Search grounding and cross-source background audit. Human compliance approval required before activation.',
      draft_rule_pack: rules.map((r) => ({
        rule_id: r.ruleId,
        jurisdiction_scope:
          r.jurisdictionRole === 'export'
            ? 'origin'
            : r.jurisdictionRole === 'import'
            ? 'destination'
            : 'international',
        country_or_bloc: r.jurisdiction,
        authority_name: r.jurisdiction,
        official_url: r.officialUrl || r.verifiedCitations?.[0]?.url || '',
        secondary_official_url: r.verifiedCitations?.[1]?.url,
        hs_codes: r.hsPrefixes,
        document_types: r.requiredDocs,
        effective_date: r.effectiveDate,
        retrieved_at_utc: r.auditedAt || nowIso,
        summary_of_change: r.updateSummaryEn,
        summary_of_change_ar: r.updateSummaryAr,
        indicative_label:
          r.verificationStatus === 'verified_multi_source'
            ? 'VERIFIED_MULTI_SOURCE'
            : 'VERIFIED_OFFICIAL_SOURCE',
        confidence_level:
          r.verificationStatus === 'verified_multi_source' ? 'high' : 'medium',
        checksum_or_source_hash: `grounded-${r.sourceCount ?? 1}-src`,
        hitl_review_flags: ['VERIFY_CORRIDOR_APPLICABILITY', 'CONFIRM_EFFECTIVE_DATE'],
      })),
      source_verification_log: rules.map((r) => ({
        jurisdiction: r.jurisdiction,
        authority: r.jurisdiction,
        canonical_urls: (r.verifiedCitations ?? []).map((c) => c.url),
        verification_status: r.verificationStatus || 'verified_official',
        notes: r.verificationNoteEn || 'Grounded search citation confirmed.',
      })),
      customRulesOverride: rules,
    };
    handleStageDraftPack(draftDoc, 'Gemini Verified Live Search', true);
    setActiveTab('settings');
  };

  const handleStageDraftPack = (
    draft: DraftRulePackDocument,
    sourceLabel: string,
    mergeExisting: boolean = false
  ) => {
    const nextState = stageDraftRulePack(rulePackStateRef.current, draft, mergeExisting);
    setRulePackState(nextState);
    appendAudit(
      activeShipment,
      activeEvaluation.verdict,
      'RULE_PACK_IMPORTED',
      `Staged inactive draft pack ${draft.version} (${draft.draft_rule_pack.length} rule(s)) from ${sourceLabel} as DRAFT_INACTIVE_PENDING_HITL_REVIEW.`,
      `تم استيراد حزمة القواعد المسودة ${draft.version} (${draft.draft_rule_pack.length} قاعدة) من ${sourceLabel} كمسودة غير مفعّلة بانتظار المراجعة البشرية.`
    );
  };

  const handleImportAdvisoryNotices = (notices: AdvisoryNotice[], fileName: string) => {
    const sid = activeShipment.id;
    setImportedAdvisoriesByShipment((prev) => {
      const existing = prev[sid] ?? [];
      const byId = new Map<string, AdvisoryNotice>();
      for (const n of existing) byId.set(n.id, n);
      for (const n of notices) byId.set(n.id, n);
      return { ...prev, [sid]: Array.from(byId.values()) };
    });
    appendAudit(
      activeShipment,
      activeEvaluation.verdict,
      'RULE_PACK_IMPORTED',
      `Imported ${notices.length} precautionary advisory notice(s) from "${fileName}" for pre-clearance review.`,
      `تم استيراد ${notices.length} إشعاراً احترازياً مرجعياً من "${fileName}" للمراجعة قبل التخليص.`
    );
  };

  const handleDecideAdvisoryNotice = (
    notice: AdvisoryNotice,
    action: AdvisoryDecisionAction,
    reviewer: string,
    reason?: string
  ) => {
    const sid = activeShipment.id;
    const nowUtc = new Date().toISOString();
    const record: AdvisoryDecisionRecord = {
      noticeId: notice.id,
      action,
      reviewer: reviewer.trim() || role,
      reason: reason?.trim(),
      decidedAtUtc: nowUtc,
    };
    setAdvisoryDecisionsByShipment((prev) => ({
      ...prev,
      [sid]: {
        ...(prev[sid] ?? {}),
        [notice.id]: record,
      },
    }));

    if (action === 'BYPASS_WITH_REASON') {
      appendAudit(
        activeShipment,
        activeEvaluation.verdict,
        'ADVISORY_BYPASSED',
        `Bypassed precautionary notice ${notice.id} (${notice.title}) by ${record.reviewer}: "${record.reason}".`,
        `تم تجاوز الإشعار الاحترازي ${notice.id} (${notice.title}) بواسطة ${record.reviewer}: "${record.reason}".`,
        record.reason
      );
    } else {
      appendAudit(
        activeShipment,
        activeEvaluation.verdict,
        'ADVISORY_APPLIED',
        `Applied precautionary advisory ${notice.id} (${notice.title}) into review by ${record.reviewer}.`,
        `تم تطبيق الإشعار الاحترازي ${notice.id} (${notice.title}) في المراجعة بواسطة ${record.reviewer}.`
      );
    }
    playOfflineAlertTone('chime', soundMutedRef.current);
  };

  const handleInspectHitlFlags = () => {
    const nextState = markDraftFlagsInspected(rulePackStateRef.current);
    setRulePackState(nextState);
  };

  const handleApproveAndActivateDraftPack = () => {
    const { nextState, activatedPack, addedOrUpdatedCount } = approveAndActivateDraftPack(
      rulePackStateRef.current,
      role
    );
    setRulePackState(nextState);
    setLaws(nextState.activeLaws);
    persistLawsAndSyncMeta(nextState.activeLaws, syncStateRef.current);

    const nextActiveEv = evaluateShipmentCompliance(activeShipment, nextState.activeLaws);
    const alert: AppAlert = {
      id: `rule-pack-activated-${Date.now()}`,
      group: 'LAW_UPDATE',
      severity: 'warning',
      titleEn: `Rule Pack Activated: ${activatedPack.version} (${addedOrUpdatedCount} rules)`,
      titleAr: `تم تفعيل حزمة القواعد: ${activatedPack.version} (${addedOrUpdatedCount} قاعدة)`,
      descriptionEn: `Approved by ${role}. Effective ${activatedPack.effectiveDateRange} (${activatedPack.sourceType}). All shipments re-evaluated.`,
      descriptionAr: `معتمدة بواسطة ${localizeRoleAr(role)}. السريان ${localizeDateRangeAr(activatedPack.effectiveDateRange)} (${localizeSourceTypeAr(activatedPack.sourceType)}). تم إعادة تقييم الشحنات.`,
      timestamp: new Date().toISOString(),
      read: false,
    };
    setCustomLawAlerts((prev) => [alert, ...prev]);
    playOfflineAlertTone('law_update', soundMutedRef.current);

    appendAudit(
      activeShipment,
      nextActiveEv.verdict,
      'RULE_PACK_ACTIVATED',
      `Approved and activated rule pack ${activatedPack.version} (${activatedPack.effectiveDateRange}, ${activatedPack.sourceType}; ${addedOrUpdatedCount} rules merged).`,
      `تم اعتماد وتفعيل حزمة القواعد ${activatedPack.version} (${localizeDateRangeAr(activatedPack.effectiveDateRange)}، ${localizeSourceTypeAr(activatedPack.sourceType)}؛ دمج ${addedOrUpdatedCount} قاعدة).`,
      undefined,
      activatedPack
    );
  };

  const handleRollbackRulePack = () => {
    const { nextState, restoredPack } = rollbackToPreviousPack(rulePackStateRef.current);
    setRulePackState(nextState);
    setLaws(nextState.activeLaws);
    persistLawsAndSyncMeta(nextState.activeLaws, syncStateRef.current);

    const nextActiveEv = evaluateShipmentCompliance(activeShipment, nextState.activeLaws);
    const alert: AppAlert = {
      id: `rule-pack-rollback-${Date.now()}`,
      group: 'LAW_UPDATE',
      severity: 'info',
      titleEn: `Rolled Back Rule Pack to ${restoredPack.version}`,
      titleAr: `تم الرجوع إلى حزمة القواعد ${restoredPack.version}`,
      descriptionEn: `Restored previous local pack (${restoredPack.effectiveDateRange} · ${restoredPack.sourceType}) and re-evaluated shipments.`,
      descriptionAr: `تمت استعادة الحزمة السابقة (${localizeDateRangeAr(restoredPack.effectiveDateRange)} · ${localizeSourceTypeAr(restoredPack.sourceType)}) وإعادة تقييم الشحنات.`,
      timestamp: new Date().toISOString(),
      read: false,
    };
    setCustomLawAlerts((prev) => [alert, ...prev]);
    playOfflineAlertTone('chime', soundMutedRef.current);

    appendAudit(
      activeShipment,
      nextActiveEv.verdict,
      'RULE_PACK_ROLLED_BACK',
      `Rolled back active rule pack to ${restoredPack.version} (${restoredPack.effectiveDateRange}, ${restoredPack.sourceType}).`,
      `تم الرجوع بحزمة القواعد النشطة إلى ${restoredPack.version} (${localizeDateRangeAr(restoredPack.effectiveDateRange)}، ${localizeSourceTypeAr(restoredPack.sourceType)}).`,
      undefined,
      restoredPack
    );
  };

  const handleApproveClearance = (overrideReason?: string) => {
    const nowIso = new Date().toISOString();
    updateActiveShipment(
      (prev) => ({
        ...prev,
        approvedByRole: role,
        approvedAt: nowIso,
        overrideReason,
      }),
      {
        action: 'CLEARANCE_APPROVED',
        en: overrideReason
          ? `Approved clearance for ${activeShipment.fields.shipmentRef} with Human Override.`
          : `Approved final clearance for ${activeShipment.fields.shipmentRef}.`,
        ar: overrideReason
          ? `تم اعتماد التخليص للشحنة ${activeShipment.fields.shipmentRef} باستثناء بشري موثق.`
          : `تم اعتماد التخليص الجمركي النهائي للشحنة ${activeShipment.fields.shipmentRef}.`,
        overrideReason,
      }
    );
    playOfflineAlertTone('chime', soundMuted);
  };

  const handleMarkAllAlertsRead = () => {
    const next: Record<string, boolean> = { ...readAlertIds };
    activeAlerts.forEach((a) => {
      next[a.id] = true;
    });
    setReadAlertIds(next);
  };

  const handleMarkAlertRead = (alertId: string) => {
    setReadAlertIds((prev) => ({ ...prev, [alertId]: true }));
  };

  const navTabs: Array<{ id: ActiveTab; labelEn: string; labelAr: string }> = [
    { id: 'intake', labelEn: 'Intake & Review', labelAr: 'الاستلام والمراجعة' },
    { id: 'laws', labelEn: 'Compliance & Laws', labelAr: 'القوانين والامتثال' },
    { id: 'timeline', labelEn: 'Timeline & Alerts', labelAr: 'الجدول والتنبيهات' },
    { id: 'audit', labelEn: 'Audit & Export', labelAr: 'التدقيق والتصدير' },
    { id: 'settings', labelEn: 'Settings', labelAr: 'الإعدادات' },
  ];

  const lawAlerts = activeAlerts.filter((a) => a.group === 'LAW_UPDATE');
  const deadlineAlerts = activeAlerts.filter((a) => a.group === 'DEADLINE_PROXIMITY');
  const errorAlerts = activeAlerts.filter((a) => a.group === 'UNFIXED_ERROR');

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900"
    >
      {/* Top Navigation & Controls */}
      <header className="no-print z-30 border-b border-slate-200 bg-white md:sticky md:top-0">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-4 sm:gap-6">
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              TradeFlow Agent Pro
            </span>

            {/* Zone 2: Primary Navigation Tabs */}
            <nav
              aria-label={isAr ? 'التنقل الرئيسي' : 'Primary Navigation'}
              className="flex max-w-full flex-wrap items-center gap-1"
            >
              {navTabs.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {isAr ? tab.labelAr : tab.labelEn}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Zone 3: Role Switcher, Language Toggle, Sound Controls, Bell */}
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <label htmlFor="operator-role-select" className="sr-only">
              {isAr ? 'دور المشغل' : 'Operator Role'}
            </label>
            <select
              id="operator-role-select"
              aria-label={isAr ? 'دور المشغل' : 'Operator Role'}
              value={role}
              onChange={(e) => setRole(e.target.value as OperatorRole)}
              className="max-w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="Operations Specialist">
                {isAr ? 'أخصائي عمليات' : 'Operations Specialist'}
              </option>
              <option value="Compliance Officer">
                {isAr ? 'مسؤول امتثال' : 'Compliance Officer'}
              </option>
              <option value="Customs Manager">
                {isAr ? 'مدير جمارك' : 'Customs Manager'}
              </option>
            </select>

            <button
              type="button"
              onClick={() => setLang(isAr ? 'en' : 'ar')}
              aria-label={isAr ? 'التبديل إلى الإنجليزية' : 'Switch language to Arabic'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Globe className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>{isAr ? 'EN (LTR)' : 'العربية (RTL)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSoundMuted((m) => !m)}
              aria-label={
                soundMuted
                  ? isAr
                    ? 'تشغيل أصوات التنبيه'
                    : 'Unmute alert sounds'
                  : isAr
                  ? 'كتم أصوات التنبيه'
                  : 'Mute alert sounds'
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                soundMuted
                  ? 'border-slate-300 bg-slate-100 text-slate-500'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              {soundMuted ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              )}
              <span>
                {soundMuted
                  ? isAr
                    ? 'صامت'
                    : 'Muted'
                  : isAr
                  ? 'الصوت مفعل'
                  : 'Sound On'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => playOfflineAlertTone('warning', false)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {isAr ? 'اختبار الصوت' : 'Test Sound'}
            </button>

            <button
              type="button"
              data-testid="pii-redaction-toggle"
              aria-pressed={piiRedactionMode}
              onClick={() => setPiiRedactionMode((m) => !m)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                piiRedactionMode
                  ? 'border-amber-600 bg-amber-50 text-amber-900'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {piiRedactionMode
                  ? isAr
                    ? 'إخفاء البيانات: مفعل'
                    : 'Demo PII Redaction: ON'
                  : isAr
                  ? 'إخفاء البيانات الشخصية'
                  : 'Demo PII Redaction'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label={
                isAr
                  ? `فتح لوحة التنبيهات (${unreadCount} غير مقروء)`
                  : `Open Alerts Panel (${unreadCount} unread)`
              }
              aria-expanded={drawerOpen}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Bell className="h-4 w-4 text-slate-800" aria-hidden="true" />
              <span>{isAr ? 'التنبيهات' : 'Alerts'}</span>
              {unreadCount > 0 && (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 font-mono-tabular text-[11px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Judging Panel Demo Mode Bar (hidden in clean Production Mode) */}
      {workspaceMode === 'demo' ? (
        <JudgeDemoBar
          lang={lang}
          shipments={shipments}
          activeShipmentId={activeShipment.id}
          verdictsByShipmentId={verdictsByShipmentId}
          onSelectShipment={handleSelectShipment}
          onTriggerLawUpdate={handleTriggerLawUpdate}
          onCreateBlankShipment={handleCreateBlankShipment}
          onSwitchToProduction={() => handleSwitchWorkspaceMode('production')}
        />
      ) : (
        <div
          data-testid="production-mode-banner"
          className="no-print border-b border-emerald-200 bg-emerald-50/70 px-4 py-2 sm:px-6"
        >
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-emerald-950">
              {isAr
                ? 'بيئة العمل الإنتاجية — معالجة سرية 100% محلياً (تم إخفاء بيانات العرض التجريبي)'
                : 'Production Workspace — 100% Local Confidential Processing (Demo scenarios hidden)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCreateBlankShipment}
                className="rounded-md bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
              >
                {isAr ? '+ شحنة جديدة' : '+ New Shipment'}
              </button>
              <button
                type="button"
                data-testid="switch-to-demo-btn"
                onClick={() => handleSwitchWorkspaceMode('demo')}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-50"
              >
                {isAr ? 'العودة لوضع العرض' : 'Demo Mode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alerts Slide-Over Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/30">
          <aside
            aria-label={isAr ? 'لوحة التنبيهات' : 'Alerts Drawer'}
            className="flex h-full w-full max-w-md flex-col border-s border-slate-200 bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {isAr ? 'التنبيهات التنظيمية والتشغيلية' : 'Compliance & Schedule Alerts'}
                </h2>
                <p className="text-xs text-slate-600">
                  {isAr
                    ? `${unreadCount} تنبيه غير مقروء للشحنة النشطة`
                    : `${unreadCount} unread alert(s) for active shipment`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkAllAlertsRead}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'قراءة الكل' : 'Mark Read'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={isAr ? 'إغلاق التنبيهات' : 'Close Alerts Panel'}
                  className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5">
              {[
                {
                  titleEn: '1. Law & Rule Updates',
                  titleAr: '١. تحديثات القوانين واللوائح',
                  items: lawAlerts,
                },
                {
                  titleEn: '2. Approaching Shipment / Arrival Dates',
                  titleAr: '٢. مواعيد الشحن والوصول الوشيكة',
                  items: deadlineAlerts,
                },
                {
                  titleEn: '3. Unfixed Errors & Documentary Gaps',
                  titleAr: '٣. الأخطاء والمستندات غير المحلولة',
                  items: errorAlerts,
                },
              ].map((group) => (
                <div key={group.titleEn} className="flex flex-col gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                    {isAr ? group.titleAr : group.titleEn} ({group.items.length})
                  </h3>
                  {group.items.length === 0 ? (
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      {isAr ? 'لا توجد تنبيهات.' : 'No active alerts.'}
                    </p>
                  ) : (
                    group.items.map((alert) => (
                      <div
                        key={alert.id}
                        className={`rounded-lg border p-3 text-xs ${
                          alert.severity === 'critical'
                            ? 'border-red-500 bg-red-50 text-red-900'
                            : alert.severity === 'warning'
                            ? 'border-amber-500 bg-amber-50 text-amber-900'
                            : 'border-slate-200 bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 font-semibold">
                          <span className="flex items-center gap-1.5">
                            {alert.severity === 'critical' ? (
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{isAr ? alert.titleAr : alert.titleEn}</span>
                          </span>
                          {!alert.read && (
                            <button
                              type="button"
                              onClick={() => handleMarkAlertRead(alert.id)}
                              className="shrink-0 underline"
                            >
                              {isAr ? 'تم' : 'Dismiss'}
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
                        <p className="mt-1.5 opacity-90 leading-relaxed">
                          {isAr ? alert.descriptionAr : alert.descriptionEn}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Container */}
      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
        {/* Clean Unboxed Active Shipment Context Strip (Zero-Pill Metadata) */}
        <div className="mb-6 flex flex-col gap-2 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="font-mono-tabular font-semibold text-slate-900">
                {activeShipment.fields.shipmentRef}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeShipment.fields.originPort || activeShipment.fields.originCountry || '—'}{' '}
                {isAr ? '←' : '→'}{' '}
                {activeShipment.fields.destinationPort ||
                  activeShipment.fields.destinationCountry ||
                  '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeShipment.fields.hsCode
                  ? `HS ${activeShipment.fields.hsCode}`
                  : activeShipment.fields.purposeCode
                  ? `Purpose ${activeShipment.fields.purposeCode}`
                  : 'HS —'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeShipment.fields.isServiceInvoice
                  ? isAr
                    ? 'فاتورة خدمات'
                    : 'Service Invoice'
                  : activeShipment.fields.incoterms || '—'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {activeShipment.fields.isServiceInvoice && activeShipment.fields.invoiceDate ? (
                  <>
                    Date{' '}
                    <span className="font-mono-tabular">
                      {activeShipment.fields.invoiceDate}
                    </span>
                  </>
                ) : (
                  <>
                    ETD{' '}
                    <span className="font-mono-tabular">
                      {activeShipment.fields.etdDate || '—'}
                    </span>{' '}
                    / ETA{' '}
                    <span className="font-mono-tabular">
                      {activeShipment.fields.etaDate || '—'}
                    </span>
                  </>
                )}
              </span>
            </div>
            <h1 className="mt-1 text-xl font-bold text-slate-900">
              {isAr
                ? activeShipment.fields.goodsDescriptionAr ||
                  activeShipment.fields.goodsDescriptionEn ||
                  activeShipment.labelAr
                : activeShipment.fields.goodsDescriptionEn || activeShipment.labelEn}
            </h1>
            <div
              data-testid="clearance-summary-rule-pack"
              className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600"
            >
              <span className="font-semibold text-slate-700">
                {isAr ? 'حزمة القواعد النشطة:' : 'Active Rule Pack:'}
              </span>
              <span className="font-mono-tabular font-semibold text-slate-900">
                {rulePackState.activePack.version}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {isAr
                  ? localizeDateRangeAr(rulePackState.activePack.effectiveDateRange)
                      .split(/(\d{4}-\d{2}-\d{2})/g)
                      .map((part, idx) =>
                        /^\d{4}-\d{2}-\d{2}$/.test(part) ? (
                          <span key={idx} dir="ltr" className="inline-block">
                            {part}
                          </span>
                        ) : (
                          part
                        )
                      )
                  : rulePackState.activePack.effectiveDateRange}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isAr
                  ? localizeSourceTypeAr(rulePackState.activePack.sourceType)
                  : rulePackState.activePack.sourceType}
              </span>
            </div>
          </div>

          <div
            data-testid="clearance-summary-verdict"
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 ${
              activeEvaluation.issues.some((i) => i.code === 'AWAITING_INTAKE')
                ? 'border-slate-300 bg-slate-50 text-slate-800'
                : activeEvaluation.verdict === 'READY'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                : activeEvaluation.verdict === 'INCOMPLETE'
                ? 'border-amber-500 bg-amber-50 text-amber-900'
                : 'border-red-500 bg-red-50 text-red-900'
            }`}
          >
            <span>
              {activeEvaluation.issues.some((i) => i.code === 'AWAITING_INTAKE')
                ? isAr
                  ? 'بانتظار الإدخال'
                  : 'AWAITING INTAKE'
                : isAr
                ? localizeVerdictAr(activeEvaluation.verdict)
                : activeEvaluation.verdict}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">
              {activeEvaluation.isNumericScoreBlocked
                ? isAr
                  ? 'محجوب'
                  : 'BLOCKED'
                : `${activeEvaluation.scorePercent}%`}
            </span>
          </div>
        </div>

        {/* Active View */}
        {activeTab === 'intake' && (
          <IntakeAndReviewView
            key={activeShipment.id}
            lang={lang}
            shipment={activeShipment}
            evaluation={activeEvaluation}
            piiRedactionMode={piiRedactionMode}
            onUpdateField={handleUpdateField}
            onToggleFieldVerification={handleToggleFieldVerification}
            onToggleDocPresence={handleToggleDocPresence}
            onToggleDocVerification={handleToggleDocVerification}
            onApplyExtractedData={handleApplyExtractedData}
            onAddUploadedFiles={handleAddUploadedFiles}
            onRemoveUploadedFile={handleRemoveUploadedFile}
            onClearUploadedFiles={handleClearUploadedFiles}
            onReprocessUploadedFile={handleReprocessUploadedFile}
            onViewMatchedLaws={() => setActiveTab('laws')}
            lcCheckerPanel={
              <LcDiscrepancyPanel
                lang={lang}
                fields={activeShipment.fields}
                terms={lcTermsByShipment[activeShipment.id] || createEmptyLcTerms()}
                report={evaluateLcCompliance(
                  lcTermsByShipment[activeShipment.id] || createEmptyLcTerms(),
                  activeShipment.fields
                )}
                onChangeTerms={(nextTerms) => {
                  setLcTermsByShipment((prev) => {
                    const updated = { ...prev, [activeShipment.id]: nextTerms };
                    try {
                      window.localStorage.setItem('tradeflow_lc_terms_v1', JSON.stringify(updated));
                    } catch {
                      // ignore storage quota errors
                    }
                    return updated;
                  });
                }}
              />
            }
            hsLookupPanel={
              <HsTariffLookupPanel
                lang={lang}
                currentHsCode={activeShipment.fields.hsCode}
                onApplyHsCode={(formattedHs, desc) => {
                  handleUpdateField('hsCode', formattedHs);
                  if (desc && !activeShipment.fields.goodsDescriptionEn.trim()) {
                    handleUpdateField('goodsDescriptionEn', desc);
                  }
                }}
              />
            }
          />
        )}

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-600">
              {lang === 'ar' ? 'جارٍ تحميل القسم...' : 'Loading section...'}
            </div>
          }
        >
          {activeTab === 'laws' && (
            <ComplianceAndLawsView
              lang={lang}
              shipment={activeShipment}
              evaluation={activeEvaluation}
              allLaws={laws}
              syncState={syncState}
              activeRulePack={rulePackState.activePack}
              stagedDraftPack={rulePackState.draftPack}
              onCheckOnlineUpdates={() => void runRegulatorySync(syncState.intervalHours, true)}
              onRunVerifiedGeminiSync={(forceRefresh) => void runVerifiedGeminiSync(forceRefresh)}
              onToggleAutoSyncOnline={handleToggleAutoSyncOnline}
              onChangeEngineMode={handleChangeEngineMode}
              onApplyVerifiedRule={handleApplyVerifiedRule}
              onStageVerifiedRulesAsDraft={handleStageVerifiedRulesAsDraft}
              onChangeSyncInterval={handleChangeSyncInterval}
              onSimulateLawUpdate={handleTriggerLawUpdate}
              onImportLawsJson={handleImportLawsJson}
              onStageDraftPack={handleStageDraftPack}
              onOpenRulePackSettings={() => setActiveTab('settings')}
              onBackToIntake={() => setActiveTab('intake')}
              sanctionsPanel={
                <SanctionsScreeningPanel
                  lang={lang}
                  snapshot={sanctionsSnapshot}
                  report={activeSanctionsReport}
                  syncingSource={sanctionsSyncing}
                  statusMessage={sanctionsStatusMsg}
                  onSyncSource={(src) => void handleSyncSanctionsSource(src)}
                  onImportFile={(f) => void handleImportSanctionsFile(f)}
                  onExportSnapshot={handleExportSanctionsSnapshot}
                />
              }
            />
          )}

          {activeTab === 'timeline' && (
            <TimelineAndAlertsView
              lang={lang}
              shipment={activeShipment}
              evaluation={activeEvaluation}
              alerts={activeAlerts}
              onMarkAllAlertsRead={handleMarkAllAlertsRead}
              onMarkAlertRead={handleMarkAlertRead}
              onGoToIntake={() => setActiveTab('intake')}
            />
          )}

          {activeTab === 'audit' && (
            <AuditAndExportView
              lang={lang}
              role={role}
              shipment={activeShipment}
              evaluation={activeEvaluation}
              auditTrail={auditTrail}
              activeRulePack={rulePackState.activePack}
              stagedDraftPack={rulePackState.draftPack}
              piiRedactionMode={piiRedactionMode}
              importedAdvisories={importedAdvisoriesByShipment[activeShipment.id] ?? []}
              advisoryDecisions={advisoryDecisionsByShipment[activeShipment.id] ?? {}}
              ocrManualCheckConfirmed={Boolean(ocrConfirmedByShipment[activeShipment.id])}
              onToggleOcrManualCheck={(confirmed) =>
                setOcrConfirmedByShipment((prev) => ({
                  ...prev,
                  [activeShipment.id]: confirmed,
                }))
              }
              onImportAdvisoryNotices={handleImportAdvisoryNotices}
              onDecideAdvisoryNotice={handleDecideAdvisoryNotice}
              onApproveClearance={handleApproveClearance}
              onRecordExport={(format) => {
                appendAudit(
                  activeShipment,
                  activeEvaluation.verdict,
                  'EXPORT_GENERATED',
                  `Exported ${format === 'DOCX' || format === 'PDF' ? `Unified Broker Clearance Report (${format})` : `clearance report (${format})`} for ${activeShipment.fields.shipmentRef}.`,
                  `تم تصدير ${format === 'DOCX' || format === 'PDF' ? `تقرير المخلص الجمركي والامتثال الموحد (${format})` : `تقرير التخليص (${format})`} للشحنة ${activeShipment.fields.shipmentRef}.`
                );
              }}
            />
          )}

          {activeTab === 'settings' && (
            <RulePackSettingsPanel
              lang={lang}
              role={role}
              rulePackState={rulePackState}
              onStageDraftPack={handleStageDraftPack}
              onInspectHitlFlags={handleInspectHitlFlags}
              onApproveAndActivate={handleApproveAndActivateDraftPack}
              onRollbackToPrevious={handleRollbackRulePack}
            />
          )}
        </Suspense>
      </main>
    </div>
  );
}
