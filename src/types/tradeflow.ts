export type Language = 'en' | 'ar';

export type OperatorRole =
  | 'Operations Specialist'
  | 'Compliance Officer'
  | 'Customs Manager';

export type VerdictStatus = 'READY' | 'INCOMPLETE' | 'UNVERIFIED_OR_CONFLICT';

export type UrgencyLevel = 'OVERDUE' | 'CRITICAL' | 'WARNING' | 'ON_TRACK';

export type VerificationState = 'pending' | 'verified' | 'flagged';

export type DocumentCategory =
  | 'commercial_invoice'
  | 'packing_list'
  | 'bill_of_lading'
  | 'certificate_of_origin'
  | 'saber_conformity'
  | 'eur1_rex_declaration'
  | 'phytosanitary_cert'
  | 'customs_declaration';

export interface DocumentChecklistItem {
  id: string;
  category: DocumentCategory;
  nameEn: string;
  nameAr: string;
  required: boolean;
  present: boolean;
  verification: VerificationState;
  fileName?: string;
  referenceNumber?: string;
  notesEn?: string;
  notesAr?: string;
}

export type TradeRegime =
  | 'COMMERCIAL_IMPORT'
  | 'COMMERCIAL_EXPORT'
  | 'FREE_ZONE_IMPORT'
  | 'SERVICE_EXPORT'
  | 'TRANSIT';

export type TradeDirection =
  | 'EXPORT_FROM_EGYPT'
  | 'IMPORT_TO_EGYPT'
  | 'FREE_ZONE'
  | 'TRANSIT'
  | 'SERVICE_CROSS_BORDER'
  | 'CROSS_BORDER_TRADE';

export type CargoClass =
  | 'SERVICE'
  | 'FREE_ZONE'
  | 'AGRICULTURAL_FOOD'
  | 'INDUSTRIAL_ELECTRICAL'
  | 'METALS_MINERALS'
  | 'CHEMICALS_PLASTICS'
  | 'TEXTILES_APPAREL'
  | 'GENERAL_CARGO';

export type TransportMode = 'SEA' | 'AIR' | 'LAND' | 'DIGITAL_SERVICE';

export interface ShipmentLegalProfile {
  tradeDirection: TradeDirection;
  cargoClass: CargoClass;
  transportMode: TransportMode;
  originCountryCode: string | null;
  destinationCountryCode: string | null;
  originCountryEn: string;
  originCountryAr: string;
  destinationCountryEn: string;
  destinationCountryAr: string;
  hsChapter: string;
  isAgriFood: boolean;
  isAcidImportRequired: boolean;
  isSaberRequired: boolean;
  isEur1RexRequired: boolean;
  directionLabelEn: string;
  directionLabelAr: string;
  cargoLabelEn: string;
  cargoLabelAr: string;
  transportLabelEn: string;
  transportLabelAr: string;
  originFilingEn: string;
  originFilingAr: string;
  destinationFilingEn: string;
  destinationFilingAr: string;
  exemptDocs: Array<{
    category: DocumentCategory;
    reasonEn: string;
    reasonAr: string;
  }>;
}

export type OcrGateStatus = 'READY_FOR_MATCH' | 'OCR_CORRUPTED_REPROCESS_REQUIRED';

export interface FieldProvenanceEntry {
  fileName: string;
  pageNumber: number;
}

export interface EntityDocsSummary {
  poa: boolean;
  commercial_registry: boolean;
  tax_card: boolean;
  national_id: boolean;
}

export interface ShipmentBlGroup {
  groupKey: string;
  blNumber?: string;
  vesselName?: string;
  segmentCount: number;
  pages: FieldProvenanceEntry[];
  grossWeightKg?: number;
  netWeightKg?: number;
  packagesCount?: number;
}

export interface ShipmentFields {
  shipmentRef: string;
  exporterName: string;
  importerName: string;
  originCountry: string;
  originPort: string;
  destinationCountry: string;
  destinationPort: string;
  incoterms: string;
  hsCode: string;
  purposeCode: string;
  isServiceInvoice: boolean;
  goodsDescriptionEn: string;
  goodsDescriptionAr: string;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceCurrency: string;
  invoiceTotal: number | null;
  packingListValue: number | null;
  grossWeightKg: number | null;
  netWeightKg: number | null;
  packagesCount: number | null;
  containerNumber: string;
  etdDate: string; // YYYY-MM-DD
  etaDate: string; // YYYY-MM-DD
  docCutoffDate: string; // YYYY-MM-DD
  blNumber?: string;
  vesselName?: string;
  acidOrLc?: string;
  freeZoneFormRef?: string;
  regime?: TradeRegime;
  entityDocs?: EntityDocsSummary;
}

export type FieldVerificationMap = Partial<Record<keyof ShipmentFields, VerificationState>>;

export interface DocumentSegment {
  id: string;
  pageOrSectionLabel: string;
  pageNumber: number;
  category: DocumentCategory;
  titleEn: string;
  titleAr: string;
  confidence: 'high' | 'medium';
  textSnippet: string;
  extractedFields: Partial<ShipmentFields>;
  referenceNumber?: string;
  sourceFileId?: string;
  sourceFileName?: string;
  blNumber?: string;
  vesselName?: string;
  acidOrLc?: string;
  freeZoneFormRef?: string;
  contentHash?: string;
  ocrGateStatus?: OcrGateStatus;
  quarantinedAsPosReceipt?: boolean;
  noiseRatio?: number;
  isNonTransactional?: boolean;
  nonTransactionalReason?:
    | 'bl_terms_reverse'
    | 'power_of_attorney'
    | 'tax_card'
    | 'national_id'
    | 'commercial_registry';
}

export interface CrossDocumentComparisonItem {
  id: string;
  field: keyof ShipmentFields | 'route' | 'parties';
  labelEn: string;
  labelAr: string;
  status: 'MATCHED' | 'MISMATCH' | 'SINGLE_SOURCE';
  valuesByDoc: Array<{
    category: DocumentCategory;
    docNameEn: string;
    docNameAr: string;
    sectionLabel: string;
    value: string;
  }>;
  conflictDetailEn?: string;
  conflictDetailAr?: string;
  remediationEn?: string;
  remediationAr?: string;
}

export interface RoiCropSpec {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  rotationDeg?: 0 | 90 | 180 | 270;
}

export interface UploadedFileRecord {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  previewDataUrl?: string;
  qualityReport?: {
    luminance: number;
    contrast: number;
    status: 'GOOD' | 'LOW_CONTRAST' | 'DARK_SCAN' | 'NON_IMAGE';
    messageEn: string;
    messageAr: string;
  };
  extractedTextSnippet: string;
  detectedFields: Partial<ShipmentFields>;
  detectedCategory?: DocumentCategory | null;
  extractionStatus?: 'completed' | 'sparse' | 'failed';
  rawExtractedCount?: number;
  isImageDraftFallback?: boolean;
  ocrEngineUsed?: 'tesseract' | 'text_detector' | 'structured' | 'fallback';
  extractionDurationMs?: number;
  confidencePct?: number;
  retries?: number;
  contentHash?: string;
  ocrGateStatus?: OcrGateStatus;
  quarantinedAsPosReceipt?: boolean;
  quarantinedAsCorrupted?: boolean;
  noiseRatio?: number;
  deduplicatedCount?: number;
  rotationAppliedDeg?: number;
  manualRoiApplied?: boolean;
  appliedRoi?: RoiCropSpec;
  segments?: DocumentSegment[];
}

export type JurisdictionRole = 'export' | 'import' | 'cross_border';

export type ReadinessStatus = 'COMPLIANT' | 'ACTION_REQUIRED' | 'CONFLICT';

export interface CustomsLawRule {
  ruleId: string;
  jurisdiction: string;
  jurisdictionRole?: JurisdictionRole;
  decisionRef?: string;
  titleEn: string;
  titleAr: string;
  hsPrefixes: string[]; // e.g. ['85', '84'] or ['*']
  purposePrefixes?: string[]; // e.g. ['P08', 'P01'] for service purpose codes
  originCountries?: string[]; // optional origin country filter
  cargoScope?: 'physical' | 'service' | 'all';
  regimeScope?: TradeRegime | Array<TradeRegime | '*'>;
  destinationCountries: string[]; // e.g. ['KSA', 'Saudi Arabia'] or ['*']
  effectiveDate: string;
  validFrom?: string;
  validTo?: string;
  supersedesRuleId?: string;
  lastUpdated: string;
  isRecentUpdate: boolean;
  updateSummaryEn: string;
  updateSummaryAr: string;
  requiredDocs: DocumentCategory[];
  actionGuidanceEn: string;
  actionGuidanceAr: string;
  severity: 'critical' | 'warning' | 'info';
  officialUrl?: string;
  indicativeNotice?: string;
  requiresMinHsDigits?: number;
  verificationStatus?: RuleVerificationStatus;
  verifiedCitations?: VerifiedCitation[];
  sourceCount?: number;
  officialDomainCount?: number;
  verificationNoteEn?: string;
  verificationNoteAr?: string;
  auditedAt?: string;
  syncSource?: 'gemini_search_grounded' | 'keyless_official_feeds' | 'local_baseline' | 'offline_feed';
}

export type RuleVerificationStatus = 'verified_multi_source' | 'verified_official';
export type RegulatoryEngineMode = 'keyless' | 'auto' | 'gemini';

export interface VerifiedCitation {
  url: string;
  title: string;
  domain: string;
  isOfficialDomain: boolean;
}

export type PortalRegion = 'europe' | 'americas' | 'africa' | 'asia' | 'international';

export interface OfficialPortalCheck {
  id: string;
  nameEn: string;
  nameAr: string;
  url: string;
  domain: string;
  region?: PortalRegion;
  role: 'export' | 'import' | 'cross_border';
  reachable: boolean;
  httpStatus: number | null;
  checkedAt: string;
}

export interface VerifiedRegulatoryAuditSummary {
  corridorKey: string;
  auditedAt: string;
  cached: boolean;
  engineUsed?: 'gemini_search_grounded' | 'keyless_official_feeds';
  fallbackReason?: string;
  totalSearchedCandidates: number;
  verifiedCount: number;
  filteredOutCount: number;
  uniqueSources: VerifiedCitation[];
  portalChecks?: OfficialPortalCheck[];
  auditSummaryEn: string;
  auditSummaryAr: string;
  verifiedRules: CustomsLawRule[];
}

export type RulePackStatus =
  | 'ACTIVE'
  | 'DRAFT_INACTIVE_PENDING_HITL_REVIEW'
  | 'ROLLED_BACK';

export type RulePackSourceType =
  | 'Local Reference Baseline'
  | 'Approved Draft JSON'
  | 'Local PDF Draft'
  | 'Imported JSON Draft';

export interface DraftRuleEntry {
  rule_id: string;
  jurisdiction_scope: 'origin' | 'transit' | 'destination' | 'international';
  country_or_bloc: string;
  authority_name: string;
  official_url: string;
  secondary_official_url?: string;
  hs_codes: string[];
  document_types: string[];
  effective_date: string;
  retrieved_at_utc: string;
  summary_of_change: string;
  summary_of_change_ar?: string;
  indicative_label: string;
  confidence_level: 'high' | 'medium' | 'low';
  checksum_or_source_hash: string;
  hitl_review_flags: string[];
}

export interface SourceVerificationEntry {
  jurisdiction: string;
  authority: string;
  canonical_urls: string[];
  verification_status: string;
  notes: string;
}

export interface DraftRulePackDocument {
  id: string;
  version: string;
  status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW';
  auto_activated: false;
  sourceType: RulePackSourceType;
  fileName?: string;
  importedAt: string;
  retrieved_at_utc: string;
  effectiveDateRange: string;
  compliance_disclaimer: string;
  corridor_scope?: {
    origin_jurisdictions?: string[];
    transit_jurisdictions?: string[];
    destination_jurisdictions?: string[];
    international_baselines?: string[];
  };
  draft_rule_pack: DraftRuleEntry[];
  source_verification_log: SourceVerificationEntry[];
  customRulesOverride?: CustomsLawRule[];
}

export interface ActiveRulePackMetadata {
  packId: string;
  version: string;
  effectiveDateRange: string;
  sourceType: RulePackSourceType;
  activatedAt: string;
  activatedByRole: OperatorRole;
  ruleCount: number;
  checksumOrDigest: string;
}

export interface RulePackSnapshot {
  meta: ActiveRulePackMetadata;
  laws: CustomsLawRule[];
}

export interface RulePackManagerState {
  activePack: ActiveRulePackMetadata;
  activeLaws: CustomsLawRule[];
  draftPack: DraftRulePackDocument | null;
  rollbackHistory: RulePackSnapshot[];
  lastFlagsInspectedAt: string | null;
}

export interface RegulatorySyncState {
  status: 'idle' | 'checking' | 'synced' | 'offline' | 'error';
  intervalHours: 6 | 12 | 24;
  lastCheckedAt: string | null;
  lastSyncedAt: string | null;
  nextCheckAt: string | null;
  addedOrUpdatedCount: number;
  messageEn: string;
  messageAr: string;
  autoSyncOnlineEnabled?: boolean;
  engineMode?: RegulatoryEngineMode;
  syncStage?: 'idle' | 'searching' | 'auditing' | 'filtering' | 'done';
  lastCorridorKey?: string | null;
  verifiedAudit?: VerifiedRegulatoryAuditSummary | null;
  geminiStatus?: 'idle' | 'ready' | 'missing_key' | 'offline' | 'error';
}

export interface ComplianceIssue {
  id: string;
  code: string;
  severity: 'error' | 'warning' | 'info';
  field?: keyof ShipmentFields;
  docCategory?: DocumentCategory;
  titleEn: string;
  titleAr: string;
  detailEn: string;
  detailAr: string;
  remediationEn: string;
  remediationAr: string;
}

export interface ScheduleUrgencyResult {
  etdDaysRemaining: number | null;
  etaDaysRemaining: number | null;
  cutoffDaysRemaining: number | null;
  urgency: UrgencyLevel;
  summaryEn: string;
  summaryAr: string;
  preventiveStepsEn: string[];
  preventiveStepsAr: string[];
}

export interface DualCountryComplianceSummary {
  exportRules: CustomsLawRule[];
  importRules: CustomsLawRule[];
  crossBorderRules: CustomsLawRule[];
  exportReadiness: ReadinessStatus;
  importReadiness: ReadinessStatus;
  crossBorderReadiness: ReadinessStatus;
  exportSummaryEn: string;
  exportSummaryAr: string;
  importSummaryEn: string;
  importSummaryAr: string;
  crossBorderSummaryEn: string;
  crossBorderSummaryAr: string;
}

export interface ComplianceEvaluation {
  verdict: VerdictStatus;
  scorePercent: number;
  isNumericScoreBlocked?: boolean;
  ocrGateStatus?: OcrGateStatus;
  quarantinedFiles?: string[];
  blGroups?: ShipmentBlGroup[];
  issues: ComplianceIssue[];
  matchedLaws: CustomsLawRule[];
  dualCountry: DualCountryComplianceSummary;
  crossDocComparisons: CrossDocumentComparisonItem[];
  missingRequiredDocs: DocumentChecklistItem[];
  unverifiedItemsCount: number;
  schedule: ScheduleUrgencyResult;
  canSpecialistApprove: boolean;
  requiresOverrideReason: boolean;
  shipmentProfile?: ShipmentLegalProfile;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  shipmentId: string;
  shipmentRef: string;
  actorRole: OperatorRole;
  actionType:
    | 'SCENARIO_LOADED'
    | 'DOCUMENT_UPLOADED'
    | 'OCR_SIMULATED'
    | 'OCR_REPROCESSED'
    | 'FIELD_UPDATED'
    | 'VERIFICATION_TOGGLED'
    | 'LAW_UPDATED'
    | 'RULE_PACK_IMPORTED'
    | 'RULE_PACK_ACTIVATED'
    | 'RULE_PACK_ROLLED_BACK'
    | 'ADVISORY_APPLIED'
    | 'ADVISORY_BYPASSED'
    | 'OCR_QUARANTINED'
    | 'CLEARANCE_APPROVED'
    | 'CLEARANCE_BLOCKED'
    | 'EXPORT_GENERATED';
  summaryEn: string;
  summaryAr: string;
  overrideReason?: string;
  verdictAtTime: VerdictStatus;
  rulePackVersion?: string;
  rulePackEffectiveDates?: string;
  rulePackSourceType?: RulePackSourceType;
}

export type AlertGroup = 'LAW_UPDATE' | 'DEADLINE_PROXIMITY' | 'UNFIXED_ERROR';

export interface AppAlert {
  id: string;
  group: AlertGroup;
  severity: 'critical' | 'warning' | 'info';
  shipmentId?: string;
  shipmentRef?: string;
  ruleId?: string;
  countryEn?: string;
  countryAr?: string;
  authorityEn?: string;
  authorityAr?: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  timestamp: string;
  read: boolean;
}

export interface ShipmentRecord {
  id: string;
  labelEn: string;
  labelAr: string;
  fields: ShipmentFields;
  fieldVerification: FieldVerificationMap;
  documents: DocumentChecklistItem[];
  uploadedFiles: UploadedFileRecord[];
  documentSegments?: DocumentSegment[];
  fieldSources?: Partial<Record<keyof ShipmentFields, string[]>>;
  fieldProvenance?: Partial<Record<keyof ShipmentFields, FieldProvenanceEntry[]>>;
  deduplicatedCount?: number;
  approvedByRole?: OperatorRole;
  approvedAt?: string;
  overrideReason?: string;
}

export type ActiveTab = 'intake' | 'laws' | 'timeline' | 'audit' | 'settings';
