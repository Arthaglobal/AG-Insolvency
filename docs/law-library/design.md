# Law library: design (AGI-045, plan `pm-law-texts`)

**Date:** 14 December 2026
**Status:** built on branch `claude/law-texts-87b58a`. The migration is not applied, and no PDF has been downloaded. Both wait for the owner.

## What it does

It brings the law itself into the case-law library, beside the 28,862 orders:

- the Insolvency and Bankruptcy Code, 2016, with every Amendment Act, Ordinance, corrigendum and consolidated version;
- the MCA rules, including the Application to Adjudicating Authority Rules, 2016 and their forms;
- all IBBI regulations, current and earlier versions;
- notifications, such as the Rs 1 crore threshold under section 4 (24 March 2020) and commencement notifications;
- IBBI circulars.

Each file is kept with its date, title, source address and SHA-256. If IBBI later changes a file, the change can be detected. The text of each section, rule or regulation can then be shown as it stood on a given date.

## Sources (official only)

The source is IBBI's Legal Framework pages on ibbi.gov.in. There are six listing pages, each paginated:

| Page | Address | What it lists |
| --- | --- | --- |
| Act | `/legal-framework/act` | The Code as enacted, Amendment Acts, Ordinances, Bills, corrigenda, consolidated versions ("Upto dd.mm.yyyy"), Removal of Difficulties Orders |
| Rules | `/legal-framework/rules` | MCA rules and their amendments and consolidations (AAA Rules up to 24-09-2020) |
| Regulations | `/legal-framework/updated` (IBBI calls it "Regulations") | The principal regulations and each "Amended upto" version |
| Notifications | `/legal-framework/notifications` | Notifications under the Code (ss. 1, 4, 5(15), 14(3)(a), 227 …), appointments |
| Circulars | `/legal-framework/circulars` | IBBI circulars |
| By other authorities | `/legal-framework/other-authorities` | RBI, SEBI, exchanges and the like (listed, low priority) |

**India Code was not added.** IBBI's latest consolidated Code is "Upto 12.08.2021". The IBC (Amendment) Act, 2026 (6 April 2026) and its commencement notification (25 May 2026) are on IBBI as separate documents. So the current text is the 2021 consolidation read with the 2026 Act. Every text in force today carries a note that says so. Taking India Code's current consolidation would be one deliberate request with the same 5-second pace. That is the owner's call (see question 3 below).

Only English PDFs are downloaded. Hindi copies are listed but not taken.

## How it fetches

- **One queue.** Every request goes through `IbbiService`'s polite queue (`apps/api/src/ibbi/ibbi.ts`): one request at a time, at least 5 seconds apart, ibbi.gov.in only (a redirect elsewhere is refused), and `IBBI_FETCH=off` stops it. The script builds its own `IbbiService`, so it never waits behind the running API, and it never stops it.
- **Files are checked.** Each one must be a real PDF (`downloadProblems`). The size limit is the library's, 150 MB.
- **Where files go.** Files are stored in `CASELAW_LIBRARY_DIR` (the Seagate) under `vault/law/<section>/<year>/<date>-<title>-<hash>.pdf`, which is backed up with the rest of the library.
- **Re-running is safe.** A run skips what is already held. A file that fails three times is given up and listed.

Command (from `apps/api`):

| Command | What it does |
| --- | --- |
| `pnpm law:texts` | Dry run. Reads the listing pages only and writes the list of what would be downloaded. |
| `pnpm law:texts -- --run --pilot` | Downloads what the Section 9 pilot needs first. |
| `pnpm law:texts -- --run` | Downloads everything else not yet held. |
| `pnpm law:texts -- --run --recheck` | Downloads held files again, to see whether IBBI changed them. |
| `pnpm law:texts -- --provisions` | Reads the pilot provisions from the PDFs held. |

## Tables (migration `20261214120000_law_library`, its own file; no existing table touched)

```
law_instruments        one law: ibc-2016, aaa-rules-2016, cirp-regulations-2016 …
  └ law_documents      one IBBI listing entry: kind (PRINCIPAL, CONSOLIDATED, AMENDMENT, ORDINANCE,
  │                    BILL, CORRIGENDUM, NOTIFICATION, CIRCULAR, ORDER, OTHER), listed date,
  │                    "amended up to" date, sections named in the title, source URL (unique),
  │                    latest storage key + SHA-256, changed_at, attempts/error
  │   └ law_files      every distinct copy ever downloaded (document, SHA-256): a changed file
  │                    keeps its earlier copy
  └ law_provisions     a section, rule, regulation or form (ref "9", "10A", "Form 5"; sort key)
      └ law_provision_texts   the words in force from in_force_from (inclusive) to in_force_to
                              (exclusive; empty = still in force); basis ORIGINAL / CONSOLIDATION /
                              AMENDMENT; the source document and file hash; the amending document;
                              status UNCONFIRMED / CONFIRMED, confirmed by whom and when; a note
```

**Law as on a date.** The text in force on date D is the row with `in_force_from ≤ D < in_force_to` (or `in_force_to` empty). The database guarantees at most one answer: a check makes each period end after it starts, and a trigger refuses overlapping periods for the same provision. The same rule is in code (`textAsOn`, `overlaps` in `apps/api/src/law/law-rules.ts`).

**Notifications under a section** are linked by the sections named in their title (`provision_refs`). For example, the 24 March 2020 notification is linked to section 4 of `ibc-2016`.

As with case law, the API role cannot delete these rows. There is no row-level security, because the law is shared by the practice.

## How provision texts are filled, and what they can be trusted for

1. **Splitting.** The PDF text of the Code as enacted and of each consolidated version is split into numbered provisions. A provision starts at a line like "9. Application for … by operational creditor.—". Numbers must rise, so footnotes are not taken for sections.
2. **Periods.** Consecutive versions with the same words become one period. A period starts on the "upto" date of the version where the words first appear.
3. **Dates are approximate.** A consolidation's date is the date of its latest amendment, not necessarily the date the words came into force. For example, section 10A was inserted on 5 June 2020 and applies to defaults from 25 March 2020. So every text is stored **UNCONFIRMED**. A person checks the words and the in-force dates against the amending Act and its commencement notification, then marks it **CONFIRMED**.
4. **Model policy.** No model produces any of this. The words are read from the PDF by code. Dates and thresholds used in calculations stay in code (`petitions/petition-rules.ts`).
5. **First provisions.** Filling starts with what the Section 9 pilot needs: ss. 3, 4, 5, 8, 9, 10A and 65 of the Code, and all of the AAA Rules with Forms 1–6.

## Weekly Sunday update (AGI-042): a later step, not built now

The law becomes one more step of the weekly Sunday update, after the orders:

1. Read page 1 of each of the six Legal Framework pages (about six requests), and follow further pages only while they show entries not yet held.
2. Download the new English PDFs: new Amendment Acts, notifications, circulars and consolidations.
3. Once a month, download the latest consolidated version of each instrument again (`--recheck`), to catch a file IBBI replaced at the same address (`law_documents.changed_at`).
4. In the Monday note, list new amendments, notifications and circulars, and any changed file. A new amendment to a pilot provision is flagged so its text can be updated and confirmed.

## Dry run, 14 December 2026 (`dry-run-2026-12-14.md`)

- **What was read.** 26 listing pages on ibbi.gov.in, 5 seconds apart. No PDF was downloaded and nothing was written to the database.
- **What was found.** 495 entries: 424 English PDFs would be downloaded, and 71 Hindi copies would be left.
- **How much.** About 190 MB in all, estimated from the 192 entries that show a size. It takes about 35 minutes at 5 seconds a file.
- **By page.**

| Page | English PDFs | Main kinds |
| --- | --- | --- |
| Act | 37 | the Code (2016), 7 Amendment Acts, 5 Ordinances, 10 consolidations (latest up to 12.08.2021), 8 Bills, 2 corrigenda |
| Rules | 36 | AAA Rules 2016, its amendments of 2019 and 2020 and its consolidations of 19-03-2019 and 24-09-2020 |
| Regulations | 144 | 16 principal regulations and 128 "Amended upto" versions |
| Notifications | 66 | |
| Circulars | 114 | |
| By other authorities | 27 | |

- **Pilot set (39 files, downloaded first).**
  - the Code and its Amendment Acts, Ordinances, corrigenda and consolidations;
  - the AAA Rules (5 files);
  - the notifications under ss. 4 (24 March 2020 threshold; 9 April 2021 for Chapter III-A), 5(15) and 10A (24 September and 22 December 2020);
  - the commencement notification of the 2026 Amendment Act (25 May 2026);
  - 3 circulars on applications under ss. 7/9 and service under the AAA Rules.
- **Regulation amendments.** The Regulations page lists principal and consolidated versions only, not the separate amendment regulations. So the amendment history of a regulation is its run of "Amended upto" versions. The Gazette text of each amendment regulation is not on these pages.

## Questions for the owner

1. **The migration.** May the migration `20261214120000_law_library` be applied (`pnpm db:migrate`)? It only adds five new tables.
2. **The first run.** May the first real download run go ahead? See `dry-run-2026-12-14.md` for the list. The pilot set goes first, then the rest, all at 5 seconds a request.
3. **India Code.** Should the current consolidated Code be taken once from India Code, with the same 5-second pace? Without it, today's text is IBBI's 2021 consolidation plus the 2026 Amendment Act, read together by a person.
