# TradeFlow Agent — Submission Notes & Business Canvas (2026)

## 1. Disclosure Banner Text (Place inside App UI)
> **Demo Notice:** This build uses 100% synthetic shipment data (`TRF-2026-DEMO-101`). Live government customs portal and ERP integrations are not connected in this version. All checks, OCR, and Audit Logs run 100% locally on your device with zero external API keys.

## 2. Verified Testing Evidence vs. Estimates
- **Measured / Verified:**
  - Automated unit tests: `14 / 14 passing` (reconciliation, OCR rules, sync diffs).
  - TypeScript compilation & production build: `0 errors`.
  - Bug caught & retested: Fixed Arabic (`RTL`) document canvas alignment during headless Chromium verification.
  - External API token cost per task: `$0.00` (offline-first execution).
  - Audit coverage: `100%` of edits, overrides, approvals, and rule versions logged locally.
- **Estimates (Pending Live Pilot):**
  - Time saved per shipment pack and reduction in broker rework will be measured during the upcoming SME/broker pilot in Port Said & Dubai.

## 3. AI Agent Business Canvas (12 Sections for Submission Portal)
1. **Problem:** SMEs exporting across borders send mismatched invoices, packing lists, and missing certificates to customs brokers, causing costly holds, demurrage, and missed regulatory updates.
2. **Market Opportunity:** Global SME cross-border trade compliance (TAM), MENA–GCC & Egypt–UAE exporters and brokers (SAM), starting with Port Said ↔ Jebel Ali general cargo & textile SMEs (SOM).
3. **Solution:** An offline-first, human-in-the-loop compliance agent that pre-screens shipping files locally, catches discrepancies before shipment, and monitors regulatory diffs on reconnection.
4. **Current Solutions:** Manual Excel checklists (error-prone, no audit trail), generic AI chatbots (hallucinations, cloud data leaks), and heavy enterprise ERPs (costly for SMEs).
5. **Target Audience:** End users are export coordinators and broker assistants; paying customers are SME trading houses and customs brokerage firms; decision makers are Supply Chain Managers and Operations Directors.
6. **Ideal Customer Persona:** MENA/GCC SME managing 15–150 monthly shipments who needs faster pre-clearance checks without exposing supplier pricing to public cloud APIs.
7. **Key Differentiators:** 100% offline-first with zero external API keys, pluggable corridor/commodity Rule Packs, side-by-side Regulatory Diff alerts, and intentional Human-in-the-Loop governance.
8. **Competitors:** Manual spreadsheets/checklists, generic cloud chatbots, and enterprise trade platforms (e.g., Descartes, iCustoms).
9. **Go-to-Market Plan:** Months 1–3 direct pilot outreach in Port Said & Dubai; Months 4–6 trade chambers & Dubai Chamber Digital network; Months 7–12 convert pilot offices to shared Team Workspaces.
10. **Commercial Model:** Free Open-Source Core (current build); planned Team/Workspace subscription priced by seats & shared governance; Custom/Broker packs for dedicated rule packs & connectors.
11. **Operational & Agent Model:** React/TypeScript/Vite PWA, 6-stage local OCR, deterministic JSON rules, IndexedDB storage, mandatory HITL gate, verified with `14/14` passing unit tests.
12. **Key Partners & Scale:** Freight forwarders, licensed Dubai/Egypt customs brokers, and chambers of commerce; scaling via pluggable rule packs and native desktop/mobile packaging.
