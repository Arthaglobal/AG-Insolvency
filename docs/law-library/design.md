# Law library: design (AGI-045, plan `pm-law-texts`)

**Date:** 14 December 2026
**Status:** built on branch `claude/law-texts-87b58a`. The migration was applied and the first download was run on 14 December 2026, with the owner's go-ahead. The texts are not yet confirmed.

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

## First real run, 14 December 2026 (owner's go-ahead)

- **Migration applied.** `20261214120000_law_library` was applied to `agi` (`pnpm db:migrate`, protect.sql re-run). It was the only pending migration.
- **Pilot download.** The 39 pilot files came down with no failure, then the rest (see `run-2026-12-14.md`).
- **Provision texts (all UNCONFIRMED).**

| Instrument | Provisions | Period texts | Versions read |
| --- | --- | --- | --- |
| Code | ss. 3, 4, 5, 8, 9, 10A, 65 | 22 | 10 consolidations, 06.06.2018 to 12.08.2021 |
| AAA Rules | rules 1–10, Forms 1–6 | 33 | as made (30.11.2016), up to 19.03.2019, up to 24.09.2020 |

- **The Code as enacted.** The 2016 Gazette PDF prints section headings in the margin, so its text cannot be split reliably. It is left out, and the earliest Code text held is the consolidation up to 06.06.2018. Those first texts say so in their note.
- **Footnotes.** IBBI prints amendment footnotes, for example "Ins. by Act No. 26 of 2021, sec. 2 (w.e.f. 04-04-2021)". These are taken out of the words and kept in each text's note. Their "w.e.f." dates are the evidence for confirming in-force dates.
- **Dates are consolidation dates.** For example, IBBI's consolidation dates s.10A from 05.06.2020, though it applies to defaults from 25.03.2020. So "s.10A as on 1 April 2020" returns nothing until a person confirms or corrects the start date.
- **Some periods are differences between IBBI's own PDFs, not amendments.** Examples: "(1)" missing from s.4 in the 06.06.2018 consolidation, and a stray quoted line inside s.65 in the 12.08.2021 consolidation. Confirmation should merge or correct these.

## Confirmation screen (built 14 December 2026)

The screen is at `/law` ("The law" in the top bar, for the staff of an insolvency practice).

- **What it shows.** Each law's provisions, and for each provision one card per period with:
  - its dates and its source PDF (linked to IBBI), with the file's SHA-256;
  - its words, with the changes from the period before highlighted (added words green, removed words red);
  - the amendment footnotes, with their w.e.f. dates.
- **As on a date.** A date picker marks the text in force on that date.
- **What the practice's administrator can do** (every action goes to the audit trail):
  - **Confirm words and dates**, or **Reopen** a confirmed period.
  - **Correct the start date.** The period before then ends on the same day. A confirmed period, or one next to a confirmed period, cannot be moved.
  - **Start on the w.e.f. date.** Takes the start date from an amendment footnote in one click.
  - **Correct the words.** Only while the period is unconfirmed. A reason is required, and the earlier reading is kept in the audit trail.
  - **Add a reviewer's note.** It is kept beside the PDF footnotes, for example "same words; the PDFs differ only in spacing".
- **API.** `GET /api/law/instruments`, `GET /api/law/instruments/:key`, `GET /api/law/as-on?instrument=&ref=&date=`, and `POST /api/law/texts/:id/confirm|start|words|note`.
- **Same law as the period before: merge.** This is for two unconfirmed periods that hold the same law and differ only in how IBBI's PDFs printed it. The earlier period keeps its words and runs on to the later one's end, with a note. The removed period's words go to the audit trail.
  - It is done by the database function `agi_law_merge_period` (migration `20261214180000_law_merge_periods`, approved and applied on 14 Dec 2026).
  - The function checks that the two periods meet and that neither is confirmed.
  - The app role still cannot delete rows itself; protect.sql revokes DELETE as before.

## India Code (owner's go-ahead, 14 December 2026): not reachable yet

- **Fetcher.** `apps/api/src/law/india-code.ts` fetches only from indiacode.nic.in, one request at a time, 5 seconds apart. It lists the PDF files on an Act page and reads the "Last Update" date printed at the head of a consolidated PDF.
- **Not run yet.** On 14 Dec 2026, indiacode.nic.in (45.127.74.253) refused every secure connection from this laptop. The refusal was TLS alert 112, "unrecognized name", which came before any page was sent. It happened with Node, curl, openssl (with and without the server name) and the built-in browser alike, so the fault is on the site's side or in the network route to it. Nothing was downloaded.
- **What a web search shows.** The Code's page is handle 123456789/2154. The consolidated PDF listed there, `A2016-31.pdf`, is headed "Last Update 18-8-2021", only six days after IBBI's 12.08.2021 consolidation. If that is still the newest file, India Code will not show the IBC (Amendment) Act, 2026 either.
- **Plan once the site answers.** Fetch the handle page, take the newest consolidated PDF, store it under `vault/law/indiacode/...` with its SHA-256, check its "Last Update" date, and add a later period to the pilot sections only where the words differ from IBBI's 2021 text.

## MCA (www.mca.gov.in), checked at the owner's request on 14 December 2026

- **Automated requests are refused.** The site sits behind Akamai, which answers 403 to curl and to the web-fetch tool. It opens normally in the built-in browser. The law library's downloader therefore cannot use it, and getting around that block is not something we do.
- **The e-book lists the Code** (Acts & Rules › E-Book › Acts). The page kept sending the browser back to the home page, so its section-by-section timeline could not be read.
- **Two IBC PDFs answer in the browser.** One is the e-book copy of the Act (`/bin/ebook/dms/getdocument?doc=MzU0OTk%3D&docCategory=Acts`, 821 KB). The other is `/content/dam/mca/pdf/IBC-2016-20230118.pdf` (363 KB, uploaded 18 Jan 2023; a web search shows it headed "File No. 30/38/2021-Insolvency", so probably not the consolidated Code). Their text could not be read here.
- **No newer consolidation found.** A web search found an MCA copy "Amended Upto 11-08-2021" and nothing that includes the 2026 Amendment Act.

## Every section, and the 2026 Amendment Act (14 December 2026)

The owner's point: a judgment has to be read with the Code as it stood on the dates that mattered in that case. A later amendment does not make the judgment wrong.

- **Every section of the Code is now in the library.** `pnpm law:texts -- --provisions --all ibc-2016` read them from IBBI's nine consolidations (2018–2021): 279 provisions with 468 periods, all UNCONFIRMED.
  - Not read yet: sections 54-I and 54-O, whose numbers are printed with a hyphen.
  - **Section 239 added (15 December 2026).** IBBI's PDFs sometimes print a section number with a stray space ("2 39.", "11 6."). The splitter now reads such a number as one, as long as it comes in order. Otherwise it reads it as the second part ("2 39." after s.38 is s.39).
    - `pnpm law:texts -- --resplit ibc-2016 [--write]` reads the stored periods again from their own PDFs and puts right the unconfirmed ones.
    - **s.238A** held the whole of s.239 in all four of its periods. It now holds only its own words, and s.239 has its own periods from 2018.
    - The same fault had joined s.116 to s.115, s.182 to s.181, s.235 to s.234, s.253 to s.252 and s.255 to s.254, each in one version only. That left a gap in each later section's periods.
    - Each of those versions had the same words as the period before, so that period now runs on across the gap. No section of the Code now has a gap between its periods.
- **How the 2026 Act is applied.**
  - **The steps.** Each change the Act makes is written down in `apps/api/src/law/amendments/ibc-amendment-act-2026.ts`.
    - For a change of words: the words to find, and the new words copied from the Gazette.
    - For longer new words (a sub-section, proviso or Explanation) and for a substituted or inserted section: the first and last words of the passage. The code then quotes the passage from the Act's own text.
    - The Act's text is read with its marginal notes and page headers left out (`gazetteBodyText`).
    - A section the Act omits gets a period marked omitted.
    - A section the Act inserts becomes a new provision.
    - A new marginal heading is recorded on the new period and on the provision.
  - **The code** (`src/law/law-amend.ts`, `pnpm law:texts -- --amend ibc-2016`):
    - It places each step only where its words are found exactly once.
    - It refuses a whole section if any step cannot be placed, or if any new word is not in the Act verbatim.
    - It closes the open period on the commencement date and opens a new period with basis AMENDMENT, linked to the Act (`amending_document_id`).
    - Each new period is UNCONFIRMED and carries a note listing its changes.
- **Commencement.** S.O. 2625(E) of 22.05.2026 brought most of the Act into force on 26.05.2026, but not sections 7 (Code s.11), 40 (the new Chapter IV-A, creditor-initiated process), 42 (Chapter VA, group insolvency), 45, 47, 60, 67 or 71, nor parts of 34, 69 and 70. Changes made by those sections get a note on the open period, not a new period.
- **Applied (14–15 December 2026, all UNCONFIRMED).** 71 new periods from 26.05.2026.
  - **Pilot sections:** s.3 (Act s.2), s.5 (Act s.3) and s.9 (Act s.5). Sections 4, 8 and 10A are not amended by the 2026 Act.
  - **Amended:** s.239 (Act s.69(a), on 15.12.2026; 69(b) is not yet in force), and ss. 7, 10, 12A, 14, 16, 18, 19, 21, 22, 25, 26, 30, 31, 33, 34, 35, 36, 43, 46, 47, 49, 50, 52, 53, 54, 54A, 54C, 54F, 54L, 54N, 59, 61, 66, 96, 99, 106, 121, 124, 178, 196, 214, 215, 217, 218, 219, 220, 235A, 240 and 242.
  - **Omitted:** ss. 38–42, 55–58 (Chapter IV, fast track), 74 and 76.
  - **Inserted:** ss. 28A, 34A, 64A, 67B, 67C, 164A and 183A.
  - **Notes only (enacted, not yet in force):** ss. 11, 65, 67A, 208 and 224.
    - The not-yet-in-force parts of ss. 54A and 240 are named in the note on their new period.
  - **Not in the library, so not applied:**
    - The new Chapter IV-A (ss. 58A–58K), Chapter VA (s.59A) and ss. 240B and 240C, none of which is in force.
- **Known faults in IBBI's text that the amended text carries forward.**
  - Stray spaces inside words.
  - Footnote fragments in the body: s.10(4) holds the old words of (3)(a) and (3)(b).
  - In s.54N, the text of s.54-O is joined to the end.
  - These are for the person who confirms each period to correct.

## Questions for the owner

1. **India Code.** Approved on 14 Dec 2026 but not reachable that day (see above). Retry later, or have the PDF saved by hand from a browser that can open the site.

(The migration and the first download run were approved on 14 December 2026, the confirmation screen and the merge migration on the same day.)
