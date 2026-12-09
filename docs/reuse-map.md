# AGCSCM reuse map (Package 01, REUSE-01 … REUSE-05)

Inventory made on 5 December 2026 from `Arthaglobal/AGCSCM` (main, zip download). Classification per Package 01 SSD §2: **direct reuse**, **shared abstraction**, **adaptation**, or **new build**. AGCSCM's legal rules (Companies Act, SS-1/SS-2) are never reused as AG Insolvency rules; only patterns, plumbing and tests.

## Foundation (M1) — done

| AGCSCM path | What it is | Class | AG Insolvency path |
| --- | --- | --- | --- |
| `apps/api/src/auth/token-verifier.ts` | Cognito access-token check | Direct reuse | `apps/api/src/auth/token-verifier.ts` |
| `apps/api/src/auth/cognito-admin.ts` | Create/disable Cognito logins | Direct reuse | `apps/api/src/auth/cognito-admin.ts` |
| `apps/api/src/auth/auth.guard.ts` | Identify user; load company membership | Adaptation | `auth/auth.guard.ts` — company membership → case assignment + chosen capacity |
| `apps/api/src/auth/actor.ts`, `rights.ts` | Actor on one company; maker/checker rights | Adaptation | `auth/actor.ts`, `access/capacities.ts` — capacity matrix, audiences |
| `apps/api/src/config/database-url.ts` | DB URLs for local/AWS | Direct reuse | same |
| `apps/api/src/prisma/prisma.service.ts` | RLS via `set_config('app.company_id')` | Adaptation | `withCases()` sets `app.case_ids` (several cases for portfolio views) |
| `apps/api/src/documents/storage.ts` | Quarantine → scan → vault; local and S3/GuardDuty | Direct reuse | same |
| `apps/api/src/common/db-error.filter.ts` | DB trigger errors → 409 | Adaptation | new codes |
| `apps/api/src/audit/audit.ts` | Audit row per change | Adaptation | `audit/audit.ts` + `audit/chain.ts` — per-case hash chain |
| `apps/web/lib/{auth,cognito,dev-auth,api}.ts`, `app/auth/*`, `middleware.ts` | Web sign-in, refresh, sign-out, dev sign-in | Direct reuse (cookie names changed) | same |
| `apps/web/components/SignIn.tsx`, `ui.tsx`, `app/globals.css` | Sign-in form, toast/drawer/fields, styles | Direct reuse / small adaptation | same |
| `infra/postgres/init.sql`, `docker-compose.yml` | Local DB and app role | Adaptation | `agi_app` role, port 5433 |

## Meetings (M2–M3) — next

| AGCSCM path (lines) | What it is | Class | Plan |
| --- | --- | --- | --- |
| `meetings/proceedings-rules.ts` — `toScaled`, `fromScaled` | Exact decimals as scaled bigint | Direct reuse | Voting shares and tallies |
| `meetings/proceedings-rules.ts` — `presentAt`, attendance model (`Attendance` with arrived/leftAt) | Who is present at a moment | Adaptation | Attendance intervals with reconnection = new interval (COC-03) |
| `meetings/proceedings-rules.ts` — quorum, s.114 results | Company-law quorum and majorities | **Not reused** | CoC quorum/thresholds come from the approved CoC rule pack |
| `meetings/meeting-rules.ts` — `addDays`, `clearDays`, `daysBetween` | IST calendar arithmetic | Direct reuse | Notice periods |
| `meetings/meetings.service.ts` (1,297), `meetings.controller.ts` | Meeting, agenda, notice pack, maker/checker, locked notice versions | Adaptation | company → case, body → CoC; notice versions pinned to bytes and recipients (COC-02) |
| `meetings/video.ts` (342) + `video-connections.ts` | Zoom/Teams/Meet/Webex: create meeting, read participants, `matchPeople` | Direct reuse behind a switch | Manual route first; provider adapter optional (P02) |
| `meetings/meeting-mail.ts` (326) | Notices by email, personal response links, inbound mail | Adaptation | Dispatch ledger: one intent per recipient, attempts and receipts (COC-02) |
| `meetings/minutes-rules.ts`, `minutes.service.ts` | Minutes clocks, draft from record, correction versions | Adaptation (pattern only) | CoC minutes route from rule pack; authenticated bytes pinned (COC-07) |
| `meetings/ai-minutes.ts` | AI draft minutes from transcript | Later | Package 01 excludes AI minutes from live recordings |
| `dcam/dcam-rules.ts` (357), `dcam.ts` | Decision → actions → evidence → action-taken report | Adaptation | CoC decisions → actions; dated Action Taken Report for the next pack (REUSE-04) |
| `billing/*` | Plans, seats, Razorpay | Later | Pilot uses manually configured entitlements |

## AG Books (Artha_Global_Books)

| Path | What it is | Plan |
| --- | --- | --- |
| `apps/api/src/integration/integration.controller.ts` | Read-only partner API, key per company (`agk_…`), used by AGCSCM | Link a case to the corporate debtor's books company; read CIRP costs and statements for CoC packs |
| `db/migrations/0001_foundation.sql` | Hash-chained audit, RLS | Pattern followed for AG Insolvency's audit chain |
