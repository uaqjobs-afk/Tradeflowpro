import { describe, expect, it } from 'vitest';
import {
  AGENT_BOUNDARIES,
  AGENT_JOURNEY_STEPS,
  BEHAVIOR_TESTS,
  BUSINESS_CANVAS_SECTIONS,
  COMPETITOR_MATRIX,
  CONCEPT_CARD_FIELDS,
  CORRIDOR_REGIONS,
  DECK_SLIDES,
  EVIDENCE_RECONCILIATION_ROWS,
  PRICING_TIERS,
  REVENUE_SCENARIOS,
  VERIFIED_METRICS,
} from './presentationDeck';

describe('Presentation Deck, MD Alignment & Workshop Safety Integrity', () => {
  it('contains 14 official qualification slides plus 1 quarantined pricing appendix slide', () => {
    expect(DECK_SLIDES).toHaveLength(15);
    const official = DECK_SLIDES.filter((s) => !s.isAppendix);
    const appendix = DECK_SLIDES.filter((s) => s.isAppendix);
    expect(official).toHaveLength(14);
    expect(appendix).toHaveLength(1);
    expect(appendix[0].id).toBe('appendix-pricing');
    for (const [idx, slide] of DECK_SLIDES.entries()) {
      expect(slide.number).toBe(String(idx + 1).padStart(2, '0'));
      expect(slide.labelEn.trim().length).toBeGreaterThan(0);
      expect(slide.labelAr).toMatch(/[\u0600-\u06FF]/);
      expect(slide.chapterAr).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('includes all 12 Business Canvas sections aligned to SUBMISSION_NOTES without unapproved prices', () => {
    expect(BUSINESS_CANVAS_SECTIONS).toHaveLength(12);
    const joinedEn = BUSINESS_CANVAS_SECTIONS.map((s) => s.bodyEn).join(' ');
    expect(joinedEn).toContain('Port Said');
    expect(joinedEn).toContain('Jebel Ali');
    expect(joinedEn).toContain('Descartes');
    expect(joinedEn).toContain('iCustoms');
    expect(joinedEn).toContain('Dubai Chamber Digital');
    expect(joinedEn).toContain('14/14');
    expect(joinedEn).toContain('67/67');
    expect(joinedEn).not.toContain('$65');
    expect(joinedEn).not.toContain('$250');
    for (const sec of BUSINESS_CANVAS_SECTIONS) {
      expect(sec.titleAr).toMatch(/[\u0600-\u06FF]/);
      expect(sec.bodyAr).toMatch(/[\u0600-\u06FF]/);
    }
  });

  it('tracks verified repo metrics and explicit reconciliation rows (MD baseline vs live Vitest & PWA)', () => {
    expect(VERIFIED_METRICS.liveCoreTests + VERIFIED_METRICS.liveDeckTests).toBe(
      VERIFIED_METRICS.liveTotalTests
    );
    expect(VERIFIED_METRICS.activeCustomsLaws + VERIFIED_METRICS.stagedDraftRules).toBe(
      VERIFIED_METRICS.totalRuleEntries
    );
    expect(EVIDENCE_RECONCILIATION_ROWS.length).toBeGreaterThanOrEqual(7);
    const keys = EVIDENCE_RECONCILIATION_ROWS.map((r) => r.itemEn).join(' ');
    expect(keys).toContain('Automated Unit Tests');
    expect(keys).toContain('PWA Packaging Status');
    expect(keys).toContain('Pricing & Revenue Numbers');
  });

  it('includes Concept Card, Agent Sheet (5-step journey + Never List + Stop Rule), and 3 Behavior Tests', () => {
    expect(CONCEPT_CARD_FIELDS).toHaveLength(6);
    expect(AGENT_JOURNEY_STEPS).toHaveLength(5);
    expect(AGENT_BOUNDARIES.canDoEn).toHaveLength(5);
    expect(AGENT_BOUNDARIES.neverListEn).toHaveLength(5);
    expect(AGENT_BOUNDARIES.stopRuleAr).toMatch(/[\u0600-\u06FF]/);
    expect(BEHAVIOR_TESTS.map((t) => t.id)).toEqual(['normal', 'incomplete', 'out-of-scope']);
    expect(BEHAVIOR_TESTS.map((t) => t.shipmentRef)).toEqual([
      'TF-EG-UAE-2026-001',
      'TF-EG-KSA-2026-002',
      'TF-EG-EU-2026-003',
    ]);
  });

  it('tracks competitive advantages and East/South Asia, Eurasia, MENA/GCC, EU/UK & Americas corridors', () => {
    expect(COMPETITOR_MATRIX.length).toBeGreaterThanOrEqual(8);
    for (const row of COMPETITOR_MATRIX) {
      expect(row.tradeflow).toBe('yes');
      expect(row.criterionAr).toMatch(/[\u0600-\u06FF]/);
    }
    const joined = CORRIDOR_REGIONS.map((c) => `${c.authoritiesEn} ${c.authoritiesAr}`).join(' ');
    expect(joined).toContain('China');
    expect(joined).toContain('India');
    expect(joined).toContain('Korea');
    expect(joined).toContain('Russia');
    expect(joined).toContain('NAFEZA');
    expect(joined).toContain('TARIC');
  });

  it('keeps quarantined appendix pricing scenarios arithmetically consistent', () => {
    expect(PRICING_TIERS).toHaveLength(3);
    expect(REVENUE_SCENARIOS).toHaveLength(3);
    for (const s of REVENUE_SCENARIOS) {
      const expectedMrr = s.teamWorkspaces * s.teamMonthlyUsd + s.brokerPacks * s.brokerMonthlyUsd;
      expect(s.mrrUsd).toBe(expectedMrr);
      expect(s.arrUsd).toBe(expectedMrr * 12);
      expect(s.labelAr).toMatch(/[\u0600-\u06FF]/);
    }
  });
});
