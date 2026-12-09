## Artha Global Insolvency Resolution & Collaboration Platform

**AGIRCP–VIS–PLT–001 · Version 1.0 · 5 December 2026**

**Audience** Sponsor, product owner, insolvency advisers and developers

**Status** Proposed baseline for approval and implementation planning

# 1. Product decision

AGIRCP gives people working on Indian corporate insolvency proceedings one account, a portfolio of their authorised cases and a focused workspace for the case they are handling. The first product workflow will take an IRP or RP from case setup through a Committee of Creditors (CoC) meeting, its decisions and follow-up, and access to an official tribunal hearing from the same case calendar.

The platform will support creditors and counsel before admission, professionals and stakeholders during the Corporate Insolvency Resolution Process (CIRP), and participants in resolution, liquidation and post-resolution work. One platform links this work through the case record, with permissions reflecting the user's role and appointing party.

**What the developer receives.** This Vision sets out the product and ten-engine roadmap. The Platform SSD defines the foundation and interfaces. The Development Package 01 SSD defines the first implementation assignment. The existing Case Law Vision and SSD provide the detailed scope of Engine 1 and can be developed in parallel after its integration contracts are agreed.

**Pilot outcome.** An RP can open an assigned case, approve a CoC notice and papers, hold the meeting, record proceedings, reconcile a vote, approve minutes, and assign actions. An authorised advocate can open the official hearing link and connect an order to the case timeline. A person assigned to multiple cases can move between them without exposing another party's work.

**Readership guide.** Section 2 describes the users and service model. Sections 3–4 give the complete engine roadmap. Section 5 gives the development sequence, reuse approach and pilot measures.

# 2. The user experience and service model

**One account and a case portfolio.** My Cases shows only assigned matters, with role, next event, pending action and case stage. Upcoming shows authorised tasks and events across cases. Opening a case shows the debtor, reference and active capacity throughout. A case switch preserves the previous draft within its original case.

**IRP and RP.** The appointed professional needs a case timeline, controlled stakeholder access, a creditor register, meeting governance, compliance tasks and an orderly handover. The portfolio highlights what is due across all authorised appointments.

**Financial and operational creditors.** Creditors need access to their claims or petitions, permitted updates and their appointed counsel. CoC participation and voting are case-specific. Operational creditors' access includes their own proceedings and permitted CoC materials where authorised.

**Suspended directors and advocates.** Directors receive material they are authorised to see and can work privately with their own counsel. An advocate's role is bound to the appointing RP, creditor or director. The same advocate may handle unrelated matters from one account, with distinct access in each.

**Resolution applicants and acquisition prospects.** Provide public or licensed opportunity discovery and alerts. After the required approval and confidentiality steps, grant a separate, limited data room for the opportunity. Keep bidder submissions and diligence material within the authorised audience.

**Meetings and hearings.** One calendar brings together CoC meetings, tribunal hearings and deadlines. The RP hosts CoC meetings through an approved meeting service while AGIRCP records proceedings and outcomes. For NCLT and NCLAT hearings, AGIRCP presents the official link and instructions. The tribunal controls entry and the hearing itself. [<u>NCLT VC links</u>](https://nclt.gov.in/vc-links) · [<u>NCLAT VC procedures</u>](https://nclat.nic.in/downloads/sop-vc)

**Subscriptions.** Pilot with an RP practice or organisation sponsoring the case and authorised participants joining by invitation. Later evaluate professional, enterprise, legal-research and opportunity-discovery subscriptions. Separate billing entitlement from the user's authority on a case. Agree a grace period and a records-access process before live billing.

# 3. Engine roadmap — initiation through CoC governance

## 1. Case Law & Judicial Intelligence

Maintains a searchable repository of IBC authorities, official-source references, pinpoints, legal classification and reviewed precedent treatment. Later provides grounded research and updates for the other engines. The existing detailed SSD defines eight internal modules. A curated corpus can launch independently of approved automated acquisition.

## 2. Creditor Initiation & Petition Management

Supports Section 7 financial creditor applications and Sections 8–9 operational creditor workflows. Provides debt and evidence reconciliation, versioned statutory checks, drafting and lawyer approval, then filing preparation and acknowledgement tracking. Reuse the earlier Sections 8–9 functional requirements as the first detailed input.

## 3. Corporate Debtor Response

Provides a private workspace for authorised debtor representatives and their counsel to assess notices and petitions, assemble dispute and payment evidence, draft responses and track deadlines. Links the same public proceedings while keeping opposing parties' workspaces isolated.

## 4. CIRP Case Management & Compliance

Provides the IRP/RP workbench for appointments, case chronology, statutory tasks, evidence, regulatory reporting and handover. Displays time-sensitive work across assigned cases. The first implementation package includes the core case foundation and timeline that this engine will use.

## 5. Claims & Creditor Recovery

Supports claim intake, verification, reconciliation, creditor statements, controlled changes to the creditor register and recovery scenarios. It will become the authoritative source of approved creditor and voting-share snapshots. Package 01 starts with reviewed imports to allow an early CoC pilot.

## 6. CoC Governance & Voting

Runs notice, agenda, circulation, attendance, proceedings, authorised voting, minutes and follow-up. Reuses the AGCSCM governance design with case-specific permissions and reviewed CoC rules. This is the first engine workflow developed against the shared case foundation.

# 4. Engine roadmap — resolution through closure

## 7. Stressed Asset Discovery & Resolution Plans

Supports permitted opportunity discovery, alerts, applicant onboarding, approvals for diligence, controlled data rooms and plan submission and evaluation. Keeps applicant-specific materials within the authorised audience.

## 8. Transaction Review & Avoidance

Supports transaction review, evidence trails, legal assessment and progress tracking for avoidance-related proceedings. Uses restricted workspaces and preserves the professional review that supports each conclusion.

## 9. Liquidation & Distribution

Supports the liquidator's work on asset records, sale and auction evidence, claims and distribution workpapers, dispute tracking and closure. Approved calculations and payment evidence remain traceable to their inputs and review.

## 10. Turnaround & Post-Resolution Monitoring

Tracks going-concern measures, approved plan milestones, ownership, payments, obligations and exceptions after approval. Highlights defaults and unresolved actions for the persons authorised to follow them.

## Shared platform foundation

Identity, invitations, subscription entitlements, case and proceeding identifiers, permissions, document storage, audit, calendar, notifications and rule versioning are shared services. A shared platform avoids duplicate case setup and maintains one authoritative record for each decision, version and action.

**Authority and access.** The case record connects the engines. It is not a single audience for all documents. Each document, hearing note, meeting item, transcript and submission carries a visibility policy. Role switching and cross-case work preserve that policy.

**Independent delivery.** Engine numbers identify product scope. Development packages group the work required to deliver usable workflows. Package 01 combines part of the shared platform with the first CoC workflow. Specialist engines can start against fixtures and agreed interfaces as the common services mature.

# 5. Delivery sequence and proof of value

**Start now.** Confirm the package boundary, identify the available AGCSCM repository and component owners, select one anonymised pilot case, and nominate an RP and legal reviewer. Set up the development environment, design fixtures and test the roles while legal approves the rule fixtures and notices.

**Release 1 — Case workspace and CoC.** Build case switching, invitations, reviewed register import, the complete meeting record and hearing access. Pilot with one RP-led case. Support manual recovery for provider failures and a reviewed external voting result route where required.

**Parallel — Case law.** Progress a curated case-law library under the existing Engine 1 specifications. Agree decision IDs, versioned pinpoints and authority package interfaces before integrating with matters. Add automated acquisition only for approved official or licensed routes.

**Release 2 — Petition and response.** Add Sections 8–9 first, then Section 7 and debtor response. Validate authority handoffs and controlled transition after admission. Prioritise the claims-to-CoC snapshot integration to replace the pilot import.

**Later releases.** Expand resolution, transaction review, liquidation and monitoring according to pilot evidence and legal readiness. Agree each release's scope, dependencies and acceptance owner before coding.

**AGCSCM reuse.** Use its detailed governance requirements for notices, agenda versions, provider scheduling, proceedings, minutes, audit and actions. Engineering shall inspect available code and dependencies before committing to reuse. Use AGIRCP roles, identifiers and a distinct CoC ruleset. [<u>AGCSCM revised PRD</u>](https://docs.google.com/document/d/1cdUDZgiUrLnxoeZ41WSpOcP7eent6zVT/edit) · [<u>AGCSCM revised SRS</u>](https://docs.google.com/document/d/1eUW95woQonPw0Mf65m5KDjefkZxrqub5/edit)

**Pilot measures.** Observe time to prepare a meeting pack, completeness of notice and decision evidence, time from minutes to assigned actions, ability to recover a failed provider operation and permission test results. Agree quantitative thresholds after the pilot baseline. Require the RP, product owner, Legal and Engineering to sign off before broader release.
