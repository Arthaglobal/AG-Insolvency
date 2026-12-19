# AG Insolvency: pending issues

**Review of 10 December 2026** (first review, by the Project Manager). Today's full report: `reports/2026-12-10.md`.

## Summary

41 open items.

Added since the review (owner's decisions): AGI-042 weekly case-law update (11 Dec), AGI-043 OCR for scanned orders and AGI-044 page-level highlighting (13 Dec). All three are Developer, P2. AGI-045, downloading the IBC, rules and regulations with amendment history, was added on 13 Dec (Developer, P2). The total is now **45** (Developer 22, P2 27). The tables below still show the 10 Dec counts.

**16–19 Dec 2026:** AGI-046 added (1,549 damaged NCLT PDFs, P1, waiting for the owner). Done or merged: AGI-018 web build, AGI-043 OCR, AGI-045 law texts (unconfirmed); partly: AGI-019 acceptance tests, AGI-021 test-switch guard. The total is now **46**.

| Priority | Owner table | Developer table | Risks | Total |
| --- | --- | --- | --- | --- |
| P1 (blocks the pilot or risks a wrong legal outcome) | 5 | 4 | 4 | **13** |
| P2 (needed for go-live or a paid package) | 10 | 9 | 4 | **23** |
| P3 (nice to have) | 1 | 4 | 0 | **5** |
| **Total** | 16 | 17 | 8 | **41** |

| Who acts next | Items |
| --- | --- |
| Owner (Venkat): decisions, legal confirmation, documents, disk | **22** |
| Developer (Claude session) | **18** |
| Outside party (IBBI) | **1** |

Health on 10 Dec: 175 rule tests pass (18 files). API typecheck clean; web typecheck fails (one error, `PeopleTab.tsx:103`). `pnpm build` not run. Git clean apart from this folder; HEAD equals GitHub `origin/main`; auto-push log is empty (no failed pushes). Latest backup 9 Dec 21:15 in OneDrive (under 2 days old); no Google Drive copy. **The C: drive has 4.1 GB free (99% full).** The case-law library folder on this laptop is empty: the 10,976 kept PDFs are still on the VRC computer.

Plan keys: items marked `pm-…` were added to `docs/project/plan.json` by this review (they show on the /project page).

---

## 1. Owner: decisions and inputs only you can give

| ID | Area | What is pending | Promised in | Status found | Who acts next | Priority |
| --- | --- | --- | --- | --- | --- | --- |
| AGI-001 | CoC meetings and voting | Check and approve the CIRP CoC rule pack; until then no CoC outcome can be confirmed. See legal list A. | Pkg 01 COC-05; D13; open question 4 · plan `pm-review-rulepack` | Built, waiting on owner (`coc/rulepack.ts`, status DRAFT, 9 figures TO VERIFY) | Owner | P1 |
| AGI-002 | CoC meetings and voting | Review the 16 draft CoC resolutions: wording and voting class (IRP cost ratification and RP fees built at 51%; sale of assets under reg. 29). | D36; open question 22 · plan `review-res-bank` | Built, waiting on owner (`coc/resolution-bank.ts`) | Owner | P1 |
| AGI-003 | Stakeholder portals | Review the suspended director's guide (rights, risks, defences). | D35(b); open question 21 · plan `review-director-guide` | Built, waiting on owner (`advice/director-guide.ts`) | Owner | P1 |
| AGI-004 | Statutory forms / Process plan and CIRP clock | Confirm the forms table and late fee, the clock wording, the cost rules and the RP's follow-up filings after confirmation. See legal list B. | D20, D21, D22, D35(a), D35(g), D37; open questions 9, 10 · plan `pm-review-filings-clock-costs` | Built, waiting on owner (`cases/filing-rules.ts`, `cases/timeline-rules.ts`, `accounts/cost-rules.ts`, `cases/lifecycle.ts:34`) | Owner | P1 |
| AGI-013 | Merge into AGCSCM / pilot | Choose the pilot: an anonymised or synthetic case, the pilot RP and one invitee per role. **Re-dated by the owner's decision of 15 Dec 2026:** the pilot (M5, was 10 Jan 2027) moves to AGCSCM after merge stage 2. No real CIRP case is to be entered in AG Insolvency. | Pkg 01 §1 "start inputs", §7, M3 · plan `pm-pilot-case` · AGCSCM `docs/ag-insolvency-merge-plan.md` (f0144dd) | Moved to AGCSCM, after stage 2 | Owner | P1 |
| AGI-005 | Process plan and CIRP clock | Confirm model-timeline days, PUFE look-back periods and the s.53 waterfall text. See legal list C. | D23; open question 11 · plan `pm-review-process-petition` | Built, waiting on owner (`process/process-rules.ts`, `process/process.ts:38`) | Owner | P2 |
| AGI-006 | Stakeholder portals | Confirm the pre-admission rules: limitation, s.10A, Rs 1 crore threshold, demand notice, checklists, "what admission means". See legal list D. | D34; open question 16 · plan `pm-review-process-petition` | Built, waiting on owner (`petitions/petition-rules.ts`) | Owner | P2 |
| AGI-008 | Case-law library | Go through the 40 points of law, merge or rename them, and name the landmark orders VRC relies on. 0 orders confirmed so far. | D33; open question 14 · plan `pm-review-process-petition` | Built, waiting on owner (`caselaw/issues.ts`) | Owner | P2 |
| AGI-009 | Cases and access | Answer open questions 1 (self-approval when an IP opens a case, D9), 2 (directors' default document audience), 3 (events operational creditors see) and 7 (more resolution classes). | decisions.md open questions 1, 2, 3, 7 · plan `pm-open-questions` | Built with Claude's defaults, waiting on owner | Owner | P2 |
| AGI-010 | Subscriptions and billing | Decide who pays and what each subscriber type gets (practice, CD, creditor, counsel, law firm, applicant, director). Plan marks it P1; the pilot can run on manual entitlements, so P2 here. | Platform SSD §2 "Entitlements"; open question 19 · plan `subscriptions` | Not started | Owner | P2 |
| AGI-011 | Documents / Case-law library | Get Vicisoft's answers on the ViciECM API (upload, multi-value fields, bulk import, search, outside access, cost, hosting). | D33; open question 15 · plan `vicisoft` | Blocked on owner's enquiry | Owner | P2 |
| AGI-012 | Stakeholder portals | Send the anonymised model plan (Magma bid, names and figures removed) and review the model-plan chapters. | plan `model-plan-upload`, `review-model-plan` | Waiting on owner | Owner | P2 |
| AGI-014 | Case-law library | Decide, with counsel, whether full PDFs may be kept, read, tagged and shown to outside subscribers. The Vision asks for this clearance before distribution. | Case-law Vision §4 (Copyright Act 1957 s.52(1)(q)(iv); IBBI terms); D5, D33 · plan `pm-caselaw-rights` | Built ahead of the clearance | Owner | P2 |
| AGI-015 | Merge into AGCSCM | **Decided 15 Dec 2026.** One app, "Artha Global"; AGCSCM becomes the Secretarial product; insolvency becomes the module "Artha Global Insolvency" at /insolvency, sold as its own package. Four stages: (1) one sign-in, subscriber types, package, AI settings table; (2) insolvency code moved into AGCSCM area by area; (3) data from agi moved with record-by-record reconciliation; (4) AG Insolvency retired, with the agi database and repository kept read-only for 8 years. AG Insolvency keeps running until stage 4. Stages 1 and 2 start now, in AGCSCM sessions. Also decided: case-law library for Insolvency package subscribers only; same email = one login; CoC meetings keep their own engine on AGCSCM's plumbing; both Project Managers continue until stage 4; AGI numbers kept; package price a placeholder until a market test; legal points L-1 to L-9 confirmed (see the plan). | Owner's decision of 15 Dec 2026 · plan `pm-merge-agcscm` · AGCSCM `docs/ag-insolvency-merge-plan.md` (f0144dd), "Owner's answers" | Decided | Owner | P2 |
| AGI-016 | CoC meetings and voting | Confirm how an authorised representative votes for a class (split by the class members' instructions). Developer item AGI-023 follows. | Pkg 01 COC-06; s.21(6A)(b), s.25A, reg. 16A · plan `pm-ar-class-voting` | Not started (an AR now votes as one creditor) | Owner | P2 |
| AGI-007 | Process plan and CIRP clock | Check the financial warning thresholds; correct the manufacturing playbook; dictate the real-estate and EPC playbooks. | D29, D31; open questions 12, 13 | Built, waiting on owner (`operations/operations-rules.ts`, `process/playbooks.ts`) | Owner | P3 |

### Legal points to tick (each with its provision)

**A. CoC rule pack (`apps/api/src/coc/rulepack.ts`, DRAFT_CIRP_PACK)**
- [ ] Notice at least 5 days; shorter notice with the CoC's approval, not under 24 hours: s.24(3), reg. 19.
- [ ] Quorum 33% of voting rights, present in person or by video: reg. 22.
- [ ] E-voting window at least 24 hours and at most 7 days: s.21(2) proviso, reg. 25, 26.
- [ ] Related-party financial creditors do not vote: s.21(2) first proviso.
- [ ] General decisions 51%: s.21(8).
- [ ] 66% for: prior approval under s.28(3); appointing or replacing the RP (s.22, s.27); extension (s.12(2)); resolution plan (s.30(4)); liquidation (s.33(2)).
- [ ] Withdrawal 90%: s.12A, reg. 30A.
- [ ] **Effective date.** The pack runs from 1 Dec 2016. The 66%/51% thresholds and the 5-day notice came in with the 2018 amendments. Set the right start date, or add an earlier pack for meetings before then.
- [ ] Denominator: voting share of all financial creditors entitled to vote; abstentions count as not in favour (D15, D35(f)). Confirm, then the pack can be marked APPROVED in your name.

**B. Forms, fees, clock, costs**
- [ ] CP-1 to CP-5 due on the 10th of the month after the event, CP-3B within 7 days of the AA's order: reg. 40B (from 1 Jun 2025), IBBI circular of 26 May 2025.
- [ ] Late fee Rs 500 per form per month of delay, levied for forms due on or before 31 Dec 2025 and filed after it: reg. 40B(4), circular of 18 Dec 2025.
- [ ] Form III within 7 days of demitting office: IBBI FAQ (CIRP and Liquidation).
- [ ] Clock: day 1 is the day after the ICD, day 180 = ICD + 180, outer limit ICD + 330 (s.12, s.12(3) proviso; General Clauses Act s.9). You answered this on 7 Dec (D35(g)); the code still says TO VERIFY. Confirm it can be cleared.
- [ ] CIRP costs, and IRP fees as costs only once the CoC ratifies them: s.5(13), reg. 31, reg. 33.
- [ ] RP's filings and timing after the CoC confirms the IRP as RP (`cases/lifecycle.ts:34`): s.22.

**C. Process plan**
- [ ] Model timeline days: IM on day 95 or day 54; reg. 35A days 75 / 115 / 135; submission to the AA on day 150 or 165: reg. 40A table, reg. 35A.
- [ ] PUFE look-backs: preferential 1 year (2 years for related parties): s.43(4). Undervalued: the code cites s.45 for its look-back; check against s.46. Extortionate 2 years: s.50.
- [ ] Waterfall text and the floor for operational and dissenting creditors: s.53, s.30(2)(b).

**D. Pre-admission**
- [ ] Limitation 3 years from default (Limitation Act Art. 137), with the Supreme Court's exclusion of 15 Mar 2020 to 28 Feb 2022 (MA 21/2022); the code takes 29 May 2022 as the last day of the 90-day balance.
- [ ] s.10A window (defaults from 25 Mar 2020 for one year).
- [ ] Rs 1 crore threshold for defaults from 24 Mar 2020: s.4 notification.
- [ ] Demand notice + 10 days before an operational creditor files: s.8, s.9(1). 14-day decision period: s.7(4), s.9(5).

**E. Others**
- [ ] Self-approval when an IP opens a case and records their own appointment (D9).
- [ ] Authorised representative votes for a class by the members' instructions: s.21(6A)(b), s.25A, reg. 16A.
- [ ] Right to keep and show full orders to subscribers: Copyright Act 1957 s.52(1)(q)(iv), IBBI website terms.

---

## 2. Developer: build work, in stages

Each stage needs your approval before a session starts.

- **Stage 1: safety (this week).** AGI-017 (with you), AGI-020, AGI-021, AGI-018.
- **Stage 2: proof.** AGI-019 (acceptance tests AT-01 to AT-06), AGI-022 (TRB-02 hearing follow-up).
- **Stage 3: CoC completeness, after your answers.** AGI-023, AGI-025, AGI-024.
- **Stage 4: case law.** AGI-026, then the NCLT downloads (plan `nclt-pdfs`) once AGI-017 is solved.
- **Later, best done inside AGCSCM.** AGI-028, AGI-029, AGI-032, AGI-027, AGI-030, AGI-031, AGI-033.

| ID | Area | What is pending | Promised in | Status found | Who acts next | Priority |
| --- | --- | --- | --- | --- | --- | --- |
| AGI-017 | Case-law library | The laptop's library folder (`Documents\AG Insolvency Library`) holds only a 62-byte resume file. The 10,976 PDFs the database marks as kept are on the VRC computer, so the order viewer has nothing to show here. NCLT downloads stopped on 9 Dec at 10:20 (4,922 of 22,826 kept). With 4.1 GB free, the library's own 5 GB floor stops any restart. Choose a disk, copy the PDFs across (pen drive or external disk), then set `CASELAW_LIBRARY_DIR`. | D33; plan `nclt-pdfs` (IN_PROGRESS) · plan `pm-library-move` | Blocked: files on the other computer, disk full | Owner (disk and copy), then Developer | P1 |
| AGI-019 | Platform and security | No automated acceptance tests. `tests/` is empty. AT-01 to AT-06 (case access, register and notices, attendance and votes, minutes, provider and tribunal, handover and restore) have never been run as tests. No unit tests for documents, auth, applicant, advice, corporate, mail, project or the petition service. | Pkg 01 §7, M1–M3 "demonstrate AT-…"; Platform SSD §5 · plan `pm-acceptance-tests` | Partly done 16 Dec 2026: AT-01 to AT-06 run on agi_test, 33 pass, 0 fail, 5 to do (case search, recusal, unresolved-denominator vote, meeting link, reassigning actions to a new RP); 319 unit tests; merged 4d8c7ce | Developer | P1 |
| AGI-020 | Hosting | Harden the backup as AGCSCM did on 9 Dec (commit e5dea99): keep `.env` files out of the cloud zip and back up secrets separately under a passphrase; add a restore drill; add a Google Drive copy (none exists); decide how the library PDFs are backed up (not in the zip). | Pkg 01 AT-06 "restore a test backup"; plan `backups` (BACKLOG; script built 9 Dec) | Partly built | Developer | P1 |
| AGI-021 | Platform and security | Before any real case: refuse to start with `DEV_AUTH`, `COC_SYNTHETIC_RULES` or `COC_ALLOW_TEST_CONFIRM` on unless the machine is marked as development (today only `NODE_ENV=production` guards them); configure Cognito; change the database passwords (see AGI-036). | Platform SSD §5 "separate development, test and production"; README "Things to know" · plan `pm-live-switches` | Guard built and merged 16 Dec 2026 (4d8c7ce); AGI_MACHINE=development set on this PC. Cognito and passwords still to do | Developer | P1 |
| AGI-018 | Platform and security | Web typecheck fails at `apps/web/components/case/PeopleTab.tsx:103` (`string \| undefined` given where `string` is needed). `pnpm build` has never been run on this laptop. | README "Checks"; Pkg 01 "developer handback" · plan `pm-web-build` | Done 16 Dec 2026 (merged, 4d8c7ce) | Developer | P2 |
| AGI-022 | Calendar | Hearing follow-up: advocate's hearing notes for the right party, attach an order with source and date, create tasks or the next event. Hearing entry (TRB-01) is built. | Pkg 01 TRB-02; README M3 "TRB-02 next" · plan `pm-trb02` | Not started | Developer | P2 |
| AGI-023 | CoC meetings and voting | Authorised representative voting for a class, split by the members' instructions, after AGI-016. | Pkg 01 COC-06; s.21(6A)(b), s.25A, reg. 16A · plan `pm-ar-class-voting` | Not started | Developer (after owner) | P2 |
| AGI-024 | Mail | Email and in-app alerts: papers pending review, meetings, deadlines. No notification code exists. | Platform SSD §3 "Tasks and notifications" · plan `notifications` | Not started | Developer | P2 |
| AGI-025 | CoC meetings and voting | Operational creditors attend when their dues are 10% or more of the debt. | s.24(3)(c) · plan `oc-attendance` | Not started | Developer | P2 |
| AGI-026 | Case-law library | About 1,020 NCLAT orders have no PDF link; Supreme Court and NCLAT orders should come first in each section's list; OCR for scanned orders (now **808** flagged, not ~300 as the plan says). | plan `nclat-missing`, `sc-first`, `ocr` | Not started | Developer | P2 |
| AGI-028 | Platform and security | Platform contract gaps: no OpenAPI schema, no outbox or events, idempotency keys only on ballots, no MFA for privileged accounts, no rate limiting. Most of these come free with the merge into AGCSCM (which has MFA). | Platform SSD §2, §4; Pkg 01 "versioned API schema" · plan `pm-platform-gaps` | Partly built | Developer | P2 |
| AGI-029 | Subscriptions and billing | Entitlements (feature, organisation or case coverage), invoices and payments for subscriptions and extra seats. No subscription table exists. Pkg 01 asked for test entitlements in M1. | Pkg 01 P01 "test subscription entitlements"; plan `billing` | Not started (waits for AGI-010) | Owner (AGI-010 first) | P2 |
| AGI-032 | Hosting | Hosting on AWS with Cognito. Best done on AGCSCM's AWS setup as part of the merge. | M6; plan `aws` | Not started | Developer | P2 |
| AGI-027 | Stakeholder portals | VRC's inbox for applicants' requests; test the data-room upload and the applicant's view with sample papers. | plan `vrc-requests`, `ra-data-room-seed` | Not started | Developer | P3 |
| AGI-030 | Platform and security | README "Getting started" still describes the VRC computer (Docker, port 5433, `adminvrc`). The laptop runs native PostgreSQL on 5432 through `Start-AG-Insolvency-Laptop.bat`. | README | Out of date | Developer | P3 |
| AGI-031 | Claims and creditor register | Claims intake and verification (Engine 5) and Liquidation (Engine 9) are not started; the register is a reviewed CSV import, as Pkg 01 allows. | Platform Vision §3–4; Pkg 01 "later packages" | Not started (later package) | Developer | P3 |
| AGI-042 | Case-law library | Weekly automatic update, every Sunday at 11 pm (owner's decision, 11 Dec 2026): read each forum's new orders from the newest page until it reaches orders already held, then download, read and tag them at the 5-second pace, and write a short Monday note. Today nothing is scheduled, and a "new orders" check reads only page 1, so it can miss orders. The index was last read on 6–7 Dec. | Owner's decision 11 Dec 2026 · plan `pm-caselaw-weekly` | Not started. No IBBI reading or download until the move of agi into AGCSCM (merge stage 3) is done | Developer (after the NCLT backlog) | P2 |
| AGI-043 | Case-law library | OCR for scanned orders (owner's decision, 13 Dec 2026). 6,985 kept orders (about 66,000 pages; NCLT 6,904, mostly 2019–2022; NCLAT 39, High Courts 18, Supreme Court 23) are scanned images with no text, so they cannot be searched or tagged. The app only flags them (`needs_ocr`); there is no OCR engine. Run a free OCR engine locally on the flagged orders only, newest years first; store the text beside the PDF (page by page) without changing the PDF; label it "machine-read (OCR)"; spot-check a sample before relying on it. About 2–3 days of laptop time. | Owner's decision 13 Dec 2026 · part of plan `li-l1-text` (legal-intelligence-design.md, stage L1; its first task, counting the PDFs without text, is now done) | Done 14 Dec 2026: 28,665 of 28,862 orders have text (99.3%); 197 without text, 26 garbled (owner: ignore) | Developer (owner commits) | P2 |
| AGI-044 | Case-law library | Page-level highlighting (owner's decision, 13 Dec 2026). A search or a topic (point of law) should show the order, the page number and a snippet with the matching words highlighted; opening it jumps to that page with the words highlighted on screen. Generate highlights when viewed; do not store highlighted copies. Needs page-by-page text (also for OCR'd orders, AGI-043). Confirm with the owner that "track" means topic or point of law. | Owner's decision 13 Dec 2026 · plan `pm-caselaw-highlight` (with `li-l3-search`) | Not started | Developer (after AGI-043 text store is designed) | P2 |
| AGI-045 | Case-law library | The law itself is not in the library: the app knows only short titles of the main IBC sections. Download the Code as amended with each Amendment Act and Ordinance, MCA rules (including the Application to Adjudicating Authority Rules 2016 and forms), all IBBI regulations with amendment history, notifications and circulars, so each provision can be shown as it stood on a given date (needed for the Section 9 pilot and for good-law checks). Owner's decision 13 Dec 2026: after the OCR run. | Owner's decision 13 Dec 2026 · plan `pm-law-texts` | Done 15 Dec 2026 (merged, dd75d51): 424 files, whole Code with the 2026 Amendment Act. Every text unconfirmed: owner to confirm at /law | Developer (after OCR) | P2 |
| AGI-046 | Case-law library | **1,549 NCLT order PDFs are damaged** on the Seagate and on Google Drive (found 16 Dec 2026). They have the right size and open, but usually only 70–88% of each order survives. Likely cause: the 11 Dec copy from the failing Innostor disk. The text already read into the database is intact. The 15 Dec PM check compared Drive with H:, not with agi's fingerprints, so missed it. | AGCSCM docs/insolvency-stage-3/library-pdf-check.md (1cb1d9a) · plan `pm-library-damaged` | Waiting for the owner: decision S3-5 (download the 1,549 again from IBBI) | Owner | P1 |
| AGI-033 | Process plan and CIRP clock | Case intelligence per stakeholder; Operations page with Artha Global Business, Tally and Zoho links; sector playbooks via AG Books. | plan `intelligence`, `operations`, `playbooks`; D30 | Not started | Developer | P3 |

---

## 3. Risks

| ID | Area | Risk | Evidence | Next step | Who acts next | Priority |
| --- | --- | --- | --- | --- | --- | --- |
| AGI-034 | Hosting | The laptop is the server and its C: drive is 99% full (4.1 GB free of 223 GB). PostgreSQL, the backups (staged in TEMP) and the app can fail when the disk fills. | `df` on 10 Dec | Free space or move data to another drive today; then AWS (M6). | Owner | P1 |
| AGI-035 | Hosting | The cloud backup zip carries `apps/api/.env`, `.env.vrc-original` and `apps/web/.env.local` (database passwords). There is only one cloud copy (no Google Drive), it has never been restored, and the library PDFs are not in it. | `AG-Insolvency-backup-2026-12-09_2115.zip` listing | AGI-020. | Developer | P1 |
| AGI-037 | Platform and security | Test switches are on: `DEV_AUTH=true`, `COC_SYNTHETIC_RULES=on`, `COC_ALLOW_TEST_CONFIRM=on` (`apps/api/.env` lines 17, 33, 34). Correct for development, but this laptop is the only server; a real case entered now would sit behind one-click test sign-ins and confirmable test rules. | `.env` setting names checked (values not copied) | AGI-021; no real case data until then. | Developer | P1 |
| AGI-038 | CoC meetings and voting | Every legal text is a draft: rule pack, resolution bank, director guide, model plan, forms, petition rules. Outcomes are provisional by design, but advice screens show draft text to stakeholders. | AGI-001 to AGI-008 | Legal review before M5. | Owner | P1 |
| AGI-036 | Platform and security | The live database passwords on this laptop are the same as those in the committed `apps/api/.env.example` (lines 4 and 7, on GitHub `Arthaglobal/AG-Insolvency`, private). | Compared without printing | Change both passwords locally; keep placeholders in the example. | Developer | P2 |
| AGI-039 | Documents | OneDrive holds live case papers under "VR Commodities (VRC)" and related notes. Not read in this review, by design: live case documents must stay out of coding and AI tools, the development database and fixtures. | Platform SSD §3 "Records handling"; README "Test data only" | Keep the pilot on an anonymised case (AGI-013). Confirm that "VRC Insolvency", the pilot practice, is kept separate from those papers. | Owner | P2 |
| AGI-040 | IBBI link | IBBI may change its pages or slow us down. That would stop the case look-up, section browsing and library downloads. | D5, D6, D25; plan risk `risk-ibbi` | Polite pace and resume are built; keep `ibbi:probe` for layout changes (developer only). | Outside party | P2 |
| AGI-041 | Merge into AGCSCM | Two copies of shared code (sign-in, meetings and minutes, documents, audit, mail, maker/checker) drift further apart each week. AGCSCM has since added MFA, DPDP notices, secrets-safe backups and pricing tiers that AG Insolvency lacks. | reuse-map.md; AGCSCM commits to 10 Dec | **Freeze in force from 15 Dec 2026:** no shared-platform work here (sign-in, billing, mail, notifications, hosting; AGI-024, 028, 029, 032 go to AGCSCM). Insolvency legal content (rule pack, case law, law library, Section 9 pilot) may continue here until its area moves. | Owner | P2 |

---

## Closed since last review

None. This is the first review.
