# AG Insolvency — overnight report, 6 December 2026

Everything below is on the laptop in `C:\Users\AdminVRC\Documents\Projects\AG Insolvency`. It all comes up with **one** run of `Start-AG-Insolvency.bat` (close the two server windows first; the run takes a few minutes: it installs `@aws-sdk/client-sesv2`, migrates the new tables and tops up the test data).

## What was built, in the order you asked

| # | Request | Where to see it |
|---|---|---|
| 1 | Maker → checker → RP approval, AGCSCM pattern | Team tab (RP), Practice staff (top bar), Check / Approve buttons on register, notice, minutes, forms, costs |
| 2 | Accountant who spends for the CD; RP fee, office/staff charges, reimbursements | Costs tab; statement for the CoC with the ratification wording |
| 3 | IPE appointed through a partner; individual IP (VRC) | Appointment card on Overview |
| 4 | IRP not ratified by the CoC | Appointment outcomes: confirmed / deemed RP / replaced, hand-over list, Form III, IRP fee ratification |
| 5 | Forms filed by IRP/RP | Filings tab: CP‑1 … CP‑5, Form III, due dates, late fee |
| 6 | Countdown clock, new clock per extension | Top-right of the case; click for periods and orders |
| 7 | RP as de facto CEO | Process plan tab: five workstreams, reg. 40A model timeline, PUFE register, resolution-plan track |
| 8 | Corporate button with drop-down; RP adds sections | Corporate tab |
| 9 | Contacts in folders; emails from Contacts | Contacts tab; notices and invitations address from it |
| 10 | Different screens per stakeholder | Sign in as Bank A, Director, Counsel |
| 11 | Operations of the CD, separate page, Home button | Button beside the clock; Home in the top bar |
| 12 | Intelligence plan | Operations page: five-year financials → ratios → "what the numbers say" with levers; diagnosis; industry review; 13-week cash flow; weekly review; sector playbook (manufacturing draft) |
| 13 | Artha Global Business later | Design provision D30 |
| 14 | Case laws from 2016 | Case law page (top bar): index IBBI's orders politely, forum by forum; search; PDFs on demand; headnotes. Start it with "Keep reading to the end" per forum after the restart — NCLAT and the Supreme Court first, NCLT (the largest) last |

Also: IBBI section browsing (PDFs with dates), email through SES (local: `.eml` files in `apps\api\.mail-outbox`), start script hardened (waits for port 5433, uses 127.0.0.1, API retries, generous transaction limits).

## Test accounts (password `agi-local-test`)

rp@vrc.test · coordinator@vrc.test (maker) · checker@vrc.test · accountant@vrc.test · fc1@bank-a.test · fc2@bank-b.test · oc@supplier.test · director@debtor.test · counsel@lawfirm.test · outsider@nowhere.test

The one-click buttons for Checker and Accountant appear once `DEV_QUICK_USERS` in `apps\web\.env.local` is replaced with the line from `apps\web\env.local.example` (I can't write `.env` files remotely).

## Verified live (03:30–03:50)

Maker/checker chain on costs and forms; RP refused from preparing; 90‑day extension opened a second clock; filings and appointments served; API compiled with 0 errors. Everything after 04:00 (process plan, Corporate, Contacts, Operations, email, IBBI browsing, playbooks) passed the rule tests (138) and syntax/stand-in type checks but has not yet run on the laptop — it will on the next start.

## For your review as legal reviewer (`docs/decisions.md`)

8. Deemed RP reading and Form III · 9. CP forms table · 10. Clock day-count · 11. Model-timeline days (IM 95/54, reg. 35A 75/115/135, submission 150/165) and PUFE look-backs · 12. Financial warning thresholds · 13. Manufacturing playbook; dictate real estate and EPC.

## Known gaps

- AG Books partner API has no expense/cash scope yet; the cost register and cash flow are typed in until it does.
- Invitation acceptance, uploads and the stakeholder screens still need a browser walk-through with you.
- Email sending is file-only until SES credentials and a verified domain are set in `apps\api\.env`.

## Evening, 6 Dec (case-law indexing)
- API started by `Start-API-only.bat`; all new screens verified in the browser as the RP.
- Supreme Court index complete: 869 orders (Feb 2017 – Nov 2026). NCLAT complete: 5,612 orders (Feb 2017 – Nov 2026); one IBBI timeout mid-run, resumed from the saved page.
- Fixes: IBBI slugs are `high-courts` and `drts` (plural); High Courts spells months in full ("04 November, 2026"), so `parseOrderDate` now accepts any month word; a forum wrongly marked complete at page 1 now reads on; import result carries a `diag` line when a page yields no rows.
- High Courts (634 records, 32 pages) and NCLT started in the background at 00:20 IST.

## Early 7 Dec (case-law library, D33)
- Built: full-PDF library (`caselaw/library.ts`), text reading (pdf-parse 1.1.1), sections read from text (`text-rules.ts`), draft list of 40 points of law with keyword suggestions (`issues.ts`), full-text search inside orders with highlighted snippets, issue filter, "Confirm points of law" per order, and a Case law tab on each case (team only) driven by the case's live points of law.
- Fixes found on the live run: NCLAT/High Courts/NCLT rows carried no PDF link (their link is not a plain href) → parser takes any .pdf address in the row, lists re-read from page 1 (`POST /caselaw/import/reread`); PDF check now accepts bytes before the %PDF- header and reports what was received.
- Nest CLI on Windows crashed once after the start script (tree-kill race on first rebuild); `Start-API-only.bat` brought it up cleanly.
- Verified live: Twinstar Technologies v. Bank of Maharashtra (SC) kept (537 KB), 95,266 characters read, sections 30, 31, 30(2)(b), 61 found, issues suggested.
- Running at 03:12 IST: re-reads of NCLAT, High Courts, NCLT; library filling Supreme Court first. 141 GB free; stops below 5 GB. All share one polite queue (one IBBI request every 5 s), so the whole library needs roughly 2–3 days of continuous running.
- Known: the web proxy drops very long single requests (manual "Read next pages" with many pages) — use the background buttons.

## 7 Dec, 03:25–04:10 IST (Venkat asleep; built without reference to him)
**Pre-admission stage (D34)** — built, deployed and checked live as each test subscriber.
- Model: `Petition` (bench + CP number, section, parties, status) and `PetitionEvent` (hearings, orders; append-only) are the shared public record; `Matter` + `MatterItem` are each subscriber organisation's private file, walled by row-level security on organisation ids (`agi_org_ids`, `PrismaService.withOrgs`).
- Roles: FC/OC applicant, corporate debtor, counsel for either side (law firms), FC following, proposed IRP (practices). One organisation cannot act on both sides; a proposed IRP's practice acts for no party.
- Rules (`petitions/petition-rules.ts`, DRAFT, 14 tests): checklists per side; limitation (Art. 137 with the suo motu exclusion), s.10A, ₹1 crore threshold, demand notice + 10 days, pre-existing dispute vs notice dates, the 14-day decision period; "what admission means" per side.
- Screens: home page by subscriber (company: "Petitions against your company"; counsel: cause list + "Your briefs"; applicants: "Your petitions"; observers: "Petitions you follow"; practice: CIRP cases first, then petitions). Matter page with five tabs named per role (e.g. company: Where it stands / Defences / Hearings and orders / Notes and deadlines / Case law). Follow-a-petition form; the same petition typed differently is matched.
- Admission hand-over: the proposed IRP records the admission order → "Open the CIRP case" opens the new-case form filled from the petition (CIN, name, commencement date, IRP, authority, source) and links the case to the petition.
- Verified live: company cannot read or write Bank A's matter (404); company's hearing entry appears to Bank A as "another subscriber"; a hearing cannot admit; Bank A refused when it tried to act for the company too (CP number typed differently); counsel home shows the cause list; IRP prefill complete.
- Also: opening a CIRP case is now limited to insolvency practices; "Case law" link shown only to practices; any subscriber may open an order's PDF.
- Test data: CP (IB) No. 321/7/HDB/2026 (Bank A v. Example Foods, s.7) followed by Bank A, the company, Law Firm X, Bank B, VRC; CP (IB) No. 358/9/HDB/2026 (Supplier C, s.9) followed by the supplier and the company; CP (IB) No. 900/7/HDB/2026 (VRC as proposed IRP, recorded admitted on 5 Dec, case not opened). New test sign-ins: md@examplefoods.test, advocate@lawfirm-x.test (and fc1@bank-a.test, fc2@bank-b.test, oc@supplier.test now belong to their organisations).

**Case-law library hardening**
- Runs now resume by themselves after any API restart or laptop reboot (`caselaw/resume.ts`, file `.keep-running.json` in the library folder); an IBBI timeout makes an index read wait 10 minutes and carry on (gives up after six in a row); the library comes back for forums whose lists are still being read.
- Tagging rules v3: sections tied to another Act anywhere in the order are dropped (SARFAESI 13(4), NI Act 138, EPF where named); no "sections of the Code" for orders that never name the Code; a year is not a sub-section; settlement and set-off tags no longer fire on "well settled" or "adjustment". Orders already read are re-tagged automatically when the rules version changes.
- Status at 04:05 IST: Supreme Court 58 of 869 kept and read (1 scanned); NCLAT and NCLT lists still being re-read for PDF links; High Courts links complete (593). ~141 GB free.

## 7 Dec, 05:45–07:45 IST (check-ins)
- 05:45: all running (Supreme Court 283 kept). 53 orders flagged "scanned" — found that 49 were not scanned: pdf-parse's bundled pdf.js (2018) fails on recent PDFs with "bad XRef entry". Added pdf.js 3.11 (`pdfjs-dist`), installed via the start script.
- ~06:10: the laptop dropped off the remote connection (sleep or Windows Update) during the restart; it came back by itself later. While it was away the library stopped on a database error (connection lost while asleep) and the NCLT read gave up after repeated IBBI timeouts.
- 07:15–07:45 fixes:
  - Library and index reads now ride out sleep/outages: a database or network error waits a minute and carries on (library: up to ~6 h; index reads: up to ~12 h of IBBI timeouts), and a run that ends for any reason other than "finished" or an administrator's stop stays marked to resume on the next start.
  - The old pdf.js inside pdf-parse throws an unhandled promise rejection on some files, which made Node shut the API down (seen at 07:3x). Now pdf.js 3.11 reads first, pdf-parse is only a fallback, and `main.ts` logs stray rejections instead of exiting.
  - Admin actions: `POST /api/caselaw/:id/reread-text` and `POST /api/caselaw/library/reread-failed`; library status shows whether pdf.js is active.
- Result at 07:45: Supreme Court 351 of 869 kept, 346 read, only 5 truly scanned (need OCR). NCLAT list re-read at page ~251 of ~280, NCLT at ~226; High Courts links complete. Library continues Supreme Court → NCLAT → High Courts → NCLT. ~133 GB free (8 GB less than at 04:00 — not the library, which is 0.1 GB; probably Windows Update downloads).
- Harmless warnings in the API window: "Cannot polyfill DOMMatrix/Path2D … canvas.node" — pdf.js's optional drawing module did not build; text reading does not need it.

## Morning status (7 Dec, 08:05 IST)
- API and web up; library and NCLT list read running (both resume by themselves after any restart).
- Library: Supreme Court 402 of 869 kept, 395 read, 7 scanned (need OCR), 0 failed; 0.1 GB so far. Next: NCLAT (4,599 orders with PDFs), High Courts (593), NCLT (4,861 with PDFs so far).
- Order lists: Supreme Court, High Courts and NCLAT complete (NCLAT 5,619 orders; about 1,000 are listed without a PDF link — to look into); NCLT re-read at page 251 (8,584 orders indexed).
- Free disk: 133 GB.
