# AG Insolvency (AGIRCP)

Case workspace for Indian corporate insolvency proceedings — one account, a portfolio of the cases a person is assigned to, and a focused workspace for each case. Pilot practice: VRC Insolvency.

Built on the AGCSCM foundation (same technology, same Amazon Cognito sign-in, same document vault), as decided on 5 December 2026. See `docs/decisions.md` and `docs/reuse-map.md`.

## Where we are

| Milestone (Package 01) | Status |
| --- | --- |
| **M1 — Case slice**: sign-in, My Cases and Upcoming, case setup from a CIN with IBBI look-up, proceedings and parties, capacities, invitations and approvals, documents, case calendar, audit trail | Code written; rule tests pass; full build not yet run (see below) |
| **M2 — Meeting slice**: creditor register import, CoC meeting, agenda, notice pack (approved and issued), delivery records, attendance intervals, quorum, voting with exact decimals, confirmed outcomes | Code written; rule tests pass (84 in all); full build not yet run. Outcomes stay provisional until the CIRP rule pack is approved |
| **M3 — Follow-up**: minutes (draft from the record → review → circulated → authenticated → locked, corrections as new versions), actions from decisions, Action Taken Report | Code written; rule tests pass (91 in all); full build not yet run. Hearing notes and orders (TRB-02) next |

## What it does today (M1)

- **Sign-in** exactly as AGCSCM: email and password through Amazon Cognito, tokens kept in httpOnly cookies; a local development sign-in when Cognito is not configured.
- **My Cases** shows only assigned cases, with your capacity, process day and next event. **Upcoming** lists events across your cases, filterable by case and type.
- **Capacities.** One person can act in different capacities on different cases (or several on one case, such as counsel for two parties). The server decides what each capacity may do and see; when you hold more than one on a case, you must choose — it never guesses.
- **Open a case from a CIN.** AG Insolvency reads IBBI's public "Corporate Processes" page for the CIN (debtor name, professional, claims list versions, section links) and pre-fills the case. Every IBBI request is recorded; requests are spaced out and reused for 10 minutes.
- **Attach IBBI documents** (claims lists, public announcement and other PDFs on ibbi.gov.in) to the case. They are filed as "IBBI copy — not checked with the court", with the address, download time and SHA-256 hash.
- **Invitations** are single-use, expire after 7 days and work only for the email they were sent to. A coordinator's invitation needs the appointed professional's approval; nobody approves their own. New invitees get a Cognito login automatically.
- **Documents** carry an audience (RP's team, everyone on the case, or one party). Counsel can file only into their own party's workspace. Every version is kept, hashed, malware-scanned and never changed.
- **Calendar** for CoC meetings, tribunal hearings and deadlines. A listed date is "not yet verified" until someone records where they checked it. Hearings use only the tribunal's official link; Join opens the link and never records attendance. Rescheduling keeps the old date.
- **Audit trail**: every change is recorded with who, in which capacity, and when, hash-chained per case; the database refuses edits or deletions. The Audit tab checks the chain.
- **Isolation in the database**: row-level security means a request can only touch the cases it was opened for, even if a query is wrong.

## What M2 adds (CoC)

- **Creditor register** imported from CSV (sample: `docs/samples/creditor-register-TEST.csv`). Every line and the totals are checked before saving: duplicates, emails, clean numbers, voting shares adding to 100%, no vote for related-party financial creditors or operational creditors, shares cross-checked against admitted amounts. The appointed professional approves a version; earlier versions stay as they were for past meetings.
- **CoC meeting**: agenda items, each either for discussion or put to vote under a resolution class from the rule pack.
- **Notice pack**: the agenda wording, papers (by hash), recipients from the approved register and the rule pack are pinned under one hash. Someone other than the preparer approves it. Issuing checks the notice period at that moment (short notice only with the recorded approval), creates one delivery record per recipient (a retry creates no duplicates) and puts the meeting on the calendar. A change after issue needs a new version and recirculation.
- **Attendance** as intervals: a reconnection is a new interval for the same attendee. Quorum is computed by voting share at any moment.
- **Voting**: wording, register and threshold pinned when voting opens; one effective vote per creditor, corrections as new ballots, late or ineligible votes listed and not counted. Creditors vote for themselves; the RP's team records votes received by other routes with their evidence. The appointed professional confirms the outcome after the window closes.
- **CoC rule pack** (`apps/api/src/coc/rulepack.ts`): all legal parameters as data with sources. The CIRP pack is a **draft for the legal reviewer** — prepared from general knowledge, every figure marked "TO VERIFY". Until it is approved, outcomes are shown but cannot be confirmed. On a developer's PC, made-up test rules (`COC_SYNTHETIC_RULES=on`, `COC_ALLOW_TEST_CONFIRM=on`) let you see the whole flow.

## What M3 adds (follow-up)

- **Minutes**: a draft is built from the record (attendance with every interval, the issued agenda, confirmed outcomes, quorum at the start) for the RP's team to edit into a fair record. Someone other than the preparer approves circulation, which fixes the text's hash; authentication records its evidence (signed by the chair on …) and binds to that hash; then the minutes are locked. A correction is a new version with a reason; the database refuses edits to anything past draft.
- **Actions** follow a confirmed decision (or an order or other source), each with an owner, a due date and the evidence needed to close it. Overdue actions are flagged.
- **Action Taken Report** as on any date, saved as a document shared with everyone on the case, so it can be sent with the next meeting's notice.

## Technology (same as AGCSCM)

| Part | Folder | Built with |
| --- | --- | --- |
| API | `apps/api` | NestJS 11, Prisma 6, PostgreSQL 16, TypeScript |
| Web app | `apps/web` | Next.js 15, React 19 |
| Database roles and protections | `infra/postgres`, `apps/api/prisma/sql/protect.sql` | SQL |
| Specifications | `docs/specs` | The Vision and SSD documents (converted from Word) |

Ports are chosen so AG Insolvency runs beside AGCSCM: API 4100, web 3100, database 5433.

## Getting started (Windows, on adminvrc)

The tools (Node.js, Git, Docker Desktop) are installed by `Documents\Projects\Install-Dev-Tools.bat`.

```powershell
cd "$HOME\Documents\Projects\AG Insolvency"
corepack enable
pnpm install
```

```powershell
pnpm db:up
copy apps\api\.env.example apps\api\.env
copy apps\web\env.local.example apps\web\.env.local
```

Edit `apps\web\.env.local` and set `DEV_PASSWORD` to any local password. Then create the database tables, protections and test data:

```powershell
cd apps\api; npx prisma migrate dev --name init; pnpm db:protect; pnpm db:seed; cd ..\..
```

Run the API and the web app in two windows:

```powershell
pnpm dev:api
```

```powershell
pnpm dev:web
```

Open http://localhost:3100 and use a "Sign in as …" button (test accounts: RP, coordinator, Bank A, counsel, director, outsider). The test case has an approved register (Bank A 60%, Bank B 40%) and a draft 3rd CoC meeting: sign in as the coordinator to prepare the notice and as the RP to approve it.

### Checks

```powershell
pnpm test
pnpm typecheck
pnpm build
```

## Things to know

- **Test switches and `AGI_MACHINE`.** Three settings exist only to try the product out: `DEV_AUTH=true` (one-click test sign-in), `COC_SYNTHETIC_RULES=on` (made-up CoC rules) and `COC_ALLOW_TEST_CONFIRM=on` (confirming outcomes under them). They work only on a machine marked `AGI_MACHINE=development` (in `apps/api/.env`, and in `apps/web/.env.local` for the sign-in buttons). If any of them is on and the machine is not so marked, the API refuses to start and says which switch to turn off. On any machine that holds, or may hold, a real case, set `AGI_MACHINE=live` and turn all three off. `NODE_ENV=production` also turns them off, whatever the marker says. Code: `apps/api/src/config/machine.ts`.
- **Test data only.** The seed creates made-up companies, people and dockets. Do not put live case documents into a development database, a prompt or a log.
- **IBBI.** Look-ups are on demand, one case at a time, never bulk. IBBI's website policy page has no reuse terms under its copyright heading; IBBI says it does not authenticate the orders it lists. Set `IBBI_FETCH=off` to stop all requests. If IBBI changes its page layout, run `pnpm ibbi:probe <CIN>` to save a live page and adjust `src/ibbi/ibbi-rules.ts`.
- **Invitation emails** are not sent yet: the invitation link is shown once to the person who created it.
- **Legal rules** (CoC notice periods, quorum, voting thresholds) live only in the rule pack. The draft CIRP pack must be checked and approved by the legal reviewer (Venkat) before any live outcome is confirmed.

## Added 6 December 2026

- **Team tab** (RP): maker/checker rights per person and area, add staff from the practice, one-person setting. **Practice staff** page (administrator): seats.
- Register, notice and minutes now go maker → **Check** → RP **Approve**. The RP no longer sees "prepare" buttons.
- **Appointment** card on Overview: IRP → confirmed as RP / deemed RP / replaced, hand-over list, Form III reminder, IRP fee ratification. Individual IP or IPE.
- **Filings tab**: IBBI forms CP-1 … CP-5 and Form III with due dates, late fee, and the maker → checker → RP → filed trail.
- **CIRP clock** at the top-right of the case; click it for the periods, and to record an extension (30/60/90 or any days) or an excluded period.
- Test sign-ins added: `checker@vrc.test`, `accountant@vrc.test` (password `agi-local-test` locally).
- Run `Start-AG-Insolvency.bat` again: it now updates the tables from the schema and tops up the test data.
- **Process plan** tab: the model timeline by workstream (going concern, claims, PUFE, resolution, court), PUFE register, resolution-plan track; summary strip on Overview.
- **Costs** tab: the CIRP cost register (accountant → checker → RP → CoC ratification).
- **IBBI tab**: "browse" next to each section lists its PDFs (with dates) to attach as IBBI copies.
- **Email**: invitations and issued notices go by email; locally they land as .eml files in `apps/api/.mail-outbox`.
- **Corporate** tab (sections from a drop-down; RP adds more) and **Contacts** tab (folders; emails are addressed from here).
- **Screens per stakeholder**: sign in as Bank A, Director or Counsel to see their own tab sets.
- **Operations of the CD** (button beside the clock): five-year financials and what they say, diagnosis, industry review, 13-week cash flow, weekly reviews. **Home** button in the top bar.
- **Sector playbook**: set the kind of business on the Process plan; the manufacturing first-30-days steps appear under Running the company.
- Test data now includes five made-up financial years (falling revenue), a four-week cash flow, one operations review, corporate sections and contacts.
- **Case law** (top bar): IBBI's orders since 2016, indexed politely; search, open PDFs on demand, headnotes and tags. An administrator starts indexing from the page ("Keep reading to the end" runs in the background).
