import { INITIAL_CUSTOMS_LAWS } from './demoShipments';
import {
  ActiveRulePackMetadata,
  DraftRulePackDocument,
} from '../types/tradeflow';

export const BASELINE_RULE_PACK_META: ActiveRulePackMetadata = {
  packId: 'pack-baseline-2026-11',
  version: 'v2026.11-baseline',
  effectiveDateRange: '2026-01-01 to 2026-11-29',
  sourceType: 'Local Reference Baseline',
  activatedAt: '2026-11-29T00:00:00Z',
  activatedByRole: 'Compliance Officer',
  ruleCount: INITIAL_CUSTOMS_LAWS.length,
  checksumOrDigest: 'baseline-local-pack-v2026.11',
};

export const INITIAL_DRAFT_RULE_PACK: DraftRulePackDocument = {
  id: 'draft-pack-2026-12-hitl',
  version: 'v2026.12-regulatory-sync',
  status: 'DRAFT_INACTIVE_PENDING_HITL_REVIEW',
  auto_activated: false,
  sourceType: 'Approved Draft JSON',
  fileName: 'official-customs-draft-rule-pack-2026-12.json',
  importedAt: '2026-12-18T07:11:30Z',
  retrieved_at_utc: '2026-12-18T07:11:30Z',
  effectiveDateRange: '2025-08-01 to 2026-11-20',
  compliance_disclaimer:
    'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
  corridor_scope: {
    origin_jurisdictions: ['Egypt', 'India'],
    transit_jurisdictions: [
      'Egypt (Indirect Transit)',
      'UAE (Jebel Ali / Free Zone Transit)',
      'EU Member States (Road/Rail/Maritime Transit)',
    ],
    destination_jurisdictions: ['UAE', 'Saudi Arabia (KSA)', 'Germany / European Union'],
    international_baselines: [
      'WCO HS Nomenclature',
      'IPPC ISPM-12 / ePhyto',
      'UN Security Council Consolidated Sanctions',
      'WTO Customs Valuation & TFA',
    ],
  },
  draft_rule_pack: [
    {
      rule_id: 'DRAFT-EG-ECA-ACI-AIR-2026',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'Egypt',
      authority_name: 'Egyptian Customs Authority (ECA) & National Single Window (Nafeza)',
      official_url: 'https://www.nafeza.gov.eg',
      secondary_official_url: 'https://customs.gov.eg',
      hs_codes: ['ALL_PHYSICAL_GOODS', '8544.49', '8537.10', '8481.80', '07', '08', '61', '62', '76'],
      document_types: [
        'Commercial Invoice',
        'Air Waybill (AWB)',
        'Bill of Lading (B/L)',
        'Packing List',
        'Certificate of Origin',
        'Pre-Arrival Customs Declaration (ACI / ACID)',
      ],
      effective_date: '2026-01-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'Mandatory expansion of Advance Cargo Information (ACI) and 19-digit ACID pre-registration to physical commercial IMPORTS into Egypt by air freight effective 2026-01-01 (requiring ACID submission via CargoX >= 8 hours prior to aircraft departure, alongside existing >= 48-hour sea freight import mandate). Does NOT apply to Egyptian exports, Free Zone imports, or indirect transit.',
      summary_of_change_ar:
        'توسيع إلزامي لنظام التسجيل المسبق للشحنات (ACI) ورقم ACID من ١٩ رقماً للواردات التجارية الفعلية إلى مصر عبر الشحن الجوي اعتباراً من ٢٠٢٦-٠١-٠١ (قبل الإقلاع بـ ٨ ساعات عبر CargoX) بجانب مهلة ٤٨ ساعة للواردات البحرية. لا يُطبق على الصادرات المصرية أو المناطق الحرة أو الترانزيت غير المباشر.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash:
        'pending-live-source-snapshot-at-import (portal-rendered JS/login-gated workflows)',
      hitl_review_flags: [
        'Verify current air-freight express parcel de minimis threshold exemptions (e.g., <=50 kg / <=USD 2,000) directly against ECA Circulars before activating automated blocks.',
        'CargoX e-KYC and Nafeza filing portals require authenticated session access; deep circular PDFs could not be byte-hashed.',
      ],
    },
    {
      rule_id: 'DRAFT-EG-ECA-TRANSIT-CIRC19-2026',
      jurisdiction_scope: 'transit',
      country_or_bloc: 'Egypt',
      authority_name: 'Egyptian Customs Authority (ECA)',
      official_url: 'https://customs.gov.eg',
      secondary_official_url: 'https://www.nafeza.gov.eg',
      hs_codes: ['ALL_INDIRECT_TRANSIT'],
      document_types: ['Bill of Lading (B/L)', 'Transit Manifest', 'Non-Manipulation Certificate'],
      effective_date: '2026-01-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'ECA Circular No. 19 of 2026 extends the exemption from ACI/ACID registration for indirect transit shipments (where both trading parties are foreign entities and final destinations lie outside Egypt) through 2027-12-08, subject to electronic seals and non-manipulation verification.',
      summary_of_change_ar:
        'يمدد منشور الجمارك رقم ١٩ لسنة ٢٠٢٦ إعفاء شحنات الترانزيت غير المباشر من تسجيل ACID حتى ٢٠٢٧-١٢-٠٨ مع اشتراط الأختام الإلكترونية وشهادة عدم التلاعب.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'medium',
      checksum_or_source_hash:
        'pending-live-source-snapshot-at-import (reported via secondary trade notices; direct ECA PDF unverified)',
      hitl_review_flags: [
        'Primary Circular No. 19/2026 PDF on customs.gov.eg requires manual human retrieval and Arabic text verification prior to rule activation.',
      ],
    },
    {
      rule_id: 'DRAFT-IN-RBI-FEMA-SERVICE-2026',
      jurisdiction_scope: 'origin',
      country_or_bloc: 'India',
      authority_name:
        'Reserve Bank of India (RBI), DGFT & Central Board of Indirect Taxes and Customs (CBIC / ICEGATE)',
      official_url: 'https://www.rbi.org.in',
      secondary_official_url: 'https://www.icegate.gov.in',
      hs_codes: ['P0802', 'P0807', 'SAC_9983_IT_SERVICES'],
      document_types: [
        'Service Commercial Invoice',
        'Inward Remittance Message (IRM) / e-FIRC',
        'SOFTEX Form (if STPI/SEZ)',
        'GST LUT / Export Declaration',
      ],
      effective_date: '2025-04-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'Confirms RBI FEMA inward remittance Purpose Code P0802 (Software consultancy/implementation other than SOFTEX) for cross-border IT/software service invoices to generate valid IRM/e-FIRC and substantiate zero-rated GST export claims.',
      summary_of_change_ar:
        'تأكيد رمز الغرض RBI FEMA P0802 لاستشارات وتنفيذ البرمجيات غير المشمولة بنموذج SOFTEX لإصدار إشعار التحويل البنكي e-FIRC وإثبات تصدير الخدمات الخاضع لضريبة الصفر.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash:
        'pending-live-source-snapshot-at-import (master direction index verified via search)',
      hitl_review_flags: [
        'Human reviewer must confirm whether the exporter operates under STPI/SEZ (triggering mandatory SOFTEX instead of P0802) and verify current RBI FETERS purpose code circular revisions.',
      ],
    },
    {
      rule_id: 'DRAFT-AE-ICP-12DIGIT-HS-2025',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'United Arab Emirates (UAE)',
      authority_name:
        'Federal Authority for Identity, Citizenship, Customs and Port Security (ICP) & Dubai Customs',
      official_url: 'https://icp.gov.ae',
      secondary_official_url: 'https://www.dubaitrade.ae',
      hs_codes: ['8544.49', '8537.10', '8481.80', '07', '08', '61', '62', '76'],
      document_types: [
        'Commercial Invoice',
        'Packing List',
        'GCC/PAFTA Certificate of Origin',
        'Mirsal 2 / Customs Declaration',
      ],
      effective_date: '2025-08-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'UAE Cabinet Decision No. 119/2024 and Dubai Customs Notice No. 10/2025 expand the UAE/GCC Integrated Customs Tariff from 8-digit to 12-digit HS codes (~13,400 tariff lines); 6-to-8 digit HS prefixes (such as 8544.49) require 12-digit Mirsal 2 tariff mapping verification.',
      summary_of_change_ar:
        'قرار مجلس الوزراء الإماراتي ١١٩/٢٠٢٤ وإعلان جمارك دبي ١٠/٢٠٢٥ بتوسيع التعريفة الجمركية الموحدة من ٨ إلى ١٢ رقماً؛ يجب مطابقة الرموز المكونة من ٦ أو ٨ أرقام (مثل 8544.49) مع رمز ١٢ رقماً في مرسال ٢.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash:
        'pending-live-source-snapshot-at-import (tariff lookup interactive/portal-gated)',
      hitl_review_flags: [
        'Confirm end-of-transition cutoff for parallel 8-digit vs. mandatory 12-digit HS code enforcement on Mirsal 2 / Abu Dhabi Customs declarations.',
        'Map 6-digit/8-digit rule prefixes (e.g., 8544.49) to exact 12-digit UAE Integrated Tariff lines via human review before applying duty rates.',
      ],
    },
    {
      rule_id: 'DRAFT-SA-ZATCA-SABER-2026',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'Saudi Arabia (KSA)',
      authority_name:
        'Zakat, Tax and Customs Authority (ZATCA) & Saudi Standards, Metrology and Quality Organization (SASO / SABER)',
      official_url: 'https://zatca.gov.sa',
      secondary_official_url: 'https://saber.sa',
      hs_codes: ['8537.10', '8481.80', '8544.49', '84', '85', '76', '98.04'],
      document_types: [
        'Commercial Invoice',
        'Packing List',
        'Certificate of Origin',
        'SASO SABER PCoC (Product Certificate of Conformity)',
        'SASO SABER SCoC (Shipment Certificate of Conformity)',
        'FASAH Customs Declaration',
      ],
      effective_date: '2026-01-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'ZATCA Integrated Customs Tariff updates (MOF Decisions 1447-88-5 and 1447-88-7, HS 98.04) synchronize directly with SASO SABER and FASAH. Commitment letters are prohibited; active SABER SCoC matching exact invoice HS codes is required prior to declaration filing.',
      summary_of_change_ar:
        'تحديثات التعريفة الجمركية المتكاملة لـ ZATCA وربطها المباشر بمنصة سابر وفسح؛ يُمنع قبول خطابات التعهد ويُلزم وجود شهادة إرسالية SCoC مطابقة تماماً لرمز HS في الفاتورة.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash:
        'pending-live-source-snapshot-at-import (ZATCA/SABER portals require interactive query/login)',
      hitl_review_flags: [
        'Verify exact technical regulation mapping on saber.sa for each 8-digit/12-digit ZATCA HS subheading before blocking or approving regulated machinery/electrical shipments.',
        'Confirm Hijri/Gregorian effective dates for MOF Decisions 1447-88-5 and 1447-88-7 inside ZATCA Integrated Customs Tariff Inquiry.',
      ],
    },
    {
      rule_id: 'DRAFT-EU-DE-ICS2-R3-2026',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'European Union / Germany',
      authority_name: 'European Commission DG TAXUD & German Federal Customs (Zoll / ATLAS)',
      official_url: 'https://taxation-customs.ec.europa.eu/import-control-system-2-ics2_en',
      secondary_official_url: 'https://www.zoll.de',
      hs_codes: ['ALL_INBOUND_AND_TRANSIT_GOODS'],
      document_types: [
        'Entry Summary Declaration (ENS / ICS2)',
        'Commercial Invoice',
        'Packing List',
        'Transport Document (B/L / AWB / CMR / CIM)',
        'EORI Registration',
      ],
      effective_date: '2026-05-31',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'Full EU-wide enforcement of ICS2 Release 3 across maritime, air, road, and rail transport (derogations expired 2026-05-31). Requires EORI, minimum 6-digit HS codes on ENS filings, and rejects vague descriptions.',
      summary_of_change_ar:
        'تطبيق كامل لإصدار ICS2 R3 عبر النقل البحري والجوي والبري والسككي في الاتحاد الأوروبي وألمانيا، مع اشتراط رقم EORI ورمز HS من ٦ أرقام ووصف دقيق للبضاعة.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash: 'pending-live-source-snapshot-at-import',
      hitl_review_flags: [
        'Verify carrier/freight-forwarder ENS filing responsibility (multiple filing vs. single filing) for multimodal transit legs entering Germany.',
      ],
    },
    {
      rule_id: 'DRAFT-EU-DE-DUALUSE-2026-2288',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'European Union / Germany',
      authority_name:
        'European Commission (DG Trade) & German Federal Office for Economic Affairs and Export Control (BAFA)',
      official_url: 'https://www.bafa.de',
      secondary_official_url: 'https://www.sanctionsmap.eu',
      hs_codes: ['84', '85', '8537.10', '8481.80', '8544.49'],
      document_types: [
        'End-Use / End-User Undertaking',
        'Dual-Use Classification / ECCN Check',
        'Sanctions Screening Log',
        'TARIC Measure Check',
      ],
      effective_date: '2026-11-20',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'Commission Delegated Regulation (EU) 2026/2288 (effective 2026-11-20) replaces Annex I of Regulation (EU) 2021/821, updating EU dual-use control thresholds across industrial valves, electronics, computing, and manufacturing equipment under German BAFA/Zoll three-tier screening.',
      summary_of_change_ar:
        'اللائحة الأوروبية المفوضة 2026/2288 (سارية ٢٠٢٦-١١-٢٠) بتحديث الملحق الأول للسلع ذات الاستخدام المزدوج وفحص BAFA/Zoll ثلاثي المستويات للصمامات والمعدات الكهربائية.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash: 'pending-live-source-snapshot-at-import',
      hitl_review_flags: [
        'Requires human review of full technical parameters in Delegated Regulation (EU) 2026/2288 Annex I on EUR-Lex before mapping specific 8-digit CN/TARIC industrial valves or switchgear (8481/8537) to dual-use flags.',
      ],
    },
    {
      rule_id: 'DRAFT-EU-CBAM-DEFINITIVE-2026',
      jurisdiction_scope: 'destination',
      country_or_bloc: 'European Union / Germany',
      authority_name: 'European Commission DG TAXUD (CBAM Registry) & German Zoll',
      official_url: 'https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism_en',
      secondary_official_url:
        'https://taxation-customs.ec.europa.eu/online-services/online-services-and-databases-customs/eu-customs-tariff-taric_en',
      hs_codes: ['76', '72', '73', '2523', '31'],
      document_types: [
        'Authorised CBAM Declarant Registration',
        'Embedded Emissions Report',
        'Commercial Invoice',
        'TARIC / REX Origin Declaration',
      ],
      effective_date: '2026-01-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'Definitive Carbon Border Adjustment Mechanism (CBAM) regime effective 2026-01-01 for covered carbon-intensive goods (aluminium Chapter 76, iron/steel Chapters 72-73, cement, fertilisers, electricity, hydrogen), requiring Authorised CBAM Declarant status.',
      summary_of_change_ar:
        'النظام النهائي لآلية تعديل حدود الكربون (CBAM) سارٍ منذ ٢٠٢٦-٠١-٠١ لقطاعات الألمنيوم (٧٦) والحديد والصلب (٧٢-٧٣) مع اشتراط صفة المصرح المعتمد.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash: 'pending-live-source-snapshot-at-import (CBAM Registry AMM login-gated)',
      hitl_review_flags: [
        'Verify exact CN codes in CBAM Annex I and check applicable de minimis / threshold amendments enacted during 2025-2026 before triggering import holds on Chapter 76 aluminium shipments.',
      ],
    },
    {
      rule_id: 'DRAFT-INTL-WCO-IPPC-UN-2026',
      jurisdiction_scope: 'international',
      country_or_bloc: 'Global / Multilateral Baselines',
      authority_name:
        'World Customs Organization (WCO), International Plant Protection Convention (IPPC) & UN Security Council',
      official_url: 'https://www.wcoomd.org',
      secondary_official_url: 'https://www.ippc.int',
      hs_codes: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24'],
      document_types: [
        'Phytosanitary Certificate (ISPM-12 / ePhyto)',
        'UN Consolidated Sanctions Screening Record',
        'HS 2022/2027 Classification Reference',
      ],
      effective_date: '2026-01-01',
      retrieved_at_utc: '2026-12-18T07:11:30Z',
      summary_of_change:
        'International baseline alignment across WCO HS 2022/2027, IPPC ISPM-12 ePhyto Exchange Hub certificates for agricultural chapters (HS 07-24), and UN Security Council Consolidated Sanctions List counterparty screening.',
      summary_of_change_ar:
        'مواءمة المعايير الدولية لجدول النظام المنسق WCO وشهادات الصحة النباتية الإلكترونية ePhyto (ISPM-12) وقائمة العقوبات الموحدة للأمم المتحدة.',
      indicative_label:
        'Indicative — Pending Human Verification & Rule Pack Import (Not an official customs ruling)',
      confidence_level: 'high',
      checksum_or_source_hash: 'pending-live-source-snapshot-at-import',
      hitl_review_flags: [
        'Confirm national destination readiness for paperless IPPC ePhyto Hub vs. stamped original ISPM-12 paper certificates on Egypt-to-UAE/KSA/EU agricultural lanes.',
      ],
    },
  ],
  source_verification_log: [
    {
      jurisdiction: 'Egypt',
      authority: 'National Single Window (Nafeza) / Egyptian Customs Authority / GOEIC',
      canonical_urls: [
        'https://www.nafeza.gov.eg',
        'https://customs.gov.eg',
        'https://www.goeic.gov.eg',
      ],
      verification_status: 'verified_official_portal_and_gated_workflows',
      notes:
        'Confirmed 19-digit ACID, ocean (48h) and air (8h, effective 2026-01-01) CargoX submission requirements, and UCR export upgrades. CargoX portals require e-KYC login; Circular 19/2026 flagged for Arabic PDF check.',
    },
    {
      jurisdiction: 'India',
      authority: 'Reserve Bank of India (RBI) / DGFT / CBIC / ICEGATE',
      canonical_urls: [
        'https://www.rbi.org.in',
        'https://www.dgft.gov.in',
        'https://www.cbic.gov.in',
        'https://www.icegate.gov.in',
      ],
      verification_status: 'verified_official_portal',
      notes:
        'Confirmed RBI FEMA Purpose Code P0802, e-FIRC/IRM linkage, and distinction from physical ICEGATE/EDPMS shipping bills.',
    },
    {
      jurisdiction: 'United Arab Emirates (UAE)',
      authority: 'ICP / Dubai Trade & Dubai Customs / Abu Dhabi Customs / UAE Legislation',
      canonical_urls: [
        'https://icp.gov.ae',
        'https://www.dubaitrade.ae',
        'https://www.adcustoms.gov.ae',
        'https://uaelegislation.gov.ae',
      ],
      verification_status: 'verified_official_portal_and_interactive_tariff',
      notes:
        'Confirmed Cabinet Decision No. 119/2024 (in force 2025-01-01) and Dubai Customs Notice No. 10/2025 (rollout 2025-08-01) for 12-digit HS codes. Line-by-line Mirsal 2 lookup flagged for human verification.',
    },
    {
      jurisdiction: 'Saudi Arabia (KSA)',
      authority: 'ZATCA & SASO (SABER)',
      canonical_urls: ['https://zatca.gov.sa', 'https://saber.sa'],
      verification_status: 'verified_official_portal_and_login_gated_conformity',
      notes:
        'Confirmed ZATCA Integrated Customs Tariff updates (MOF Decisions 1447-88-5 / 1447-88-7, HS 98.04) and mandatory SASO SABER PCoC/SCoC linkage to FASAH.',
    },
    {
      jurisdiction: 'European Union / Germany',
      authority: 'European Commission DG TAXUD / EUR-Lex / EU Sanctions Map / German Zoll / BAFA',
      canonical_urls: [
        'https://taxation-customs.ec.europa.eu/import-control-system-2-ics2_en',
        'https://taxation-customs.ec.europa.eu/online-services/online-services-and-databases-customs/eu-customs-tariff-taric_en',
        'https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism_en',
        'https://www.sanctionsmap.eu',
        'https://eur-lex.europa.eu',
        'https://www.zoll.de',
        'https://www.bafa.de',
      ],
      verification_status: 'verified_official_portal',
      notes:
        'Confirmed ICS2 Release 3 full enforcement, CBAM definitive regime, TARIC daily database, REX self-certification, and Delegated Regulation (EU) 2026/2288 updating Dual-Use Annex I effective 2026-11-20.',
    },
    {
      jurisdiction: 'International',
      authority: 'WCO / IPPC / UN Security Council / WTO',
      canonical_urls: [
        'https://www.wcoomd.org',
        'https://www.ippc.int',
        'https://www.ephytoexchange.org',
        'https://www.un.org/securitycouncil/content/un-sc-consolidated-list',
        'https://www.wto.org',
      ],
      verification_status: 'verified_official_portal',
      notes:
        'Confirmed WCO HS Nomenclature governance, IPPC ISPM-12 / ePhyto framework, and UN Security Council Consolidated Sanctions List endpoint.',
    },
  ],
};
