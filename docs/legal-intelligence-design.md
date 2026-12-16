# Legal intelligence: design note

**Date:** 12 December 2026
**Status:** proposed. The owner asked for this note and for the stages in the project plan. Nothing is built yet. Five decisions are open (see the end).

## The aim

A user sets out a case with its facts and figures. The system then:
1. finds the legal issues;
2. brings up the relevant judgments, both for and against;
3. explains how each one applies to these facts;
4. helps draft the reply, the written submissions and the arguments.

Insolvency (IBC) comes first. The same engine is to serve other civil and criminal laws later, once judgments from those courts are downloaded.

**The governing rule:** AI may find, read and draft, but every point it makes must link to a paragraph that exists in a judgment held in our own library. No invented cases, no invented quotations. A qualified person (advocate or IP) approves anything before it is filed or argued.

## What already exists

- **Downloader and library.** IBBI order index (34,709 orders), PDF downloads into the case-law library (`CASELAW_LIBRARY_DIR`), and the tables `CaseLaw`, `CaseLawText` and `CaseLawCrawl`.
- **Text reading.** pdfjs text extraction (`apps/api/src/caselaw/library.ts`).
- **First issue list.** `apps/api/src/caselaw/issues.ts` has about 40 IBC points of law. Each has the sections it involves and the key words that suggest it (decision D33). A suggested tag stays "unverified" until someone in the practice confirms it. Open question 14 asks the owner to review this list.
- **IBC sections.** `apps/api/src/caselaw/ibc-sections.ts`.
- **Date and number rules in code.** Limitation, the s.10A window and the ₹1 crore threshold (`petitions/petition-rules.ts`, D34).

## How it works for the user

1. **Fact sheet.** The user describes the case: parties, kind of debt, dates (disbursal, default, demand notice, reply, application), amounts and documents. Free text is fine; AI fills the fact sheet and the user confirms each field.
2. **Code works out every number and date.** This covers limitation (with the Supreme Court's COVID exclusion), the ₹1 crore threshold, the s.10A period and days elapsed. No model computes these (model policy, 11 December 2026, rule 1).
3. **Issue map.** The confirmed facts are matched against the issue map (below). Example: "Limitation: default in 2019, application in 2023; the 2021 balance-sheet acknowledgement may extend the period (s.18, Limitation Act)."
4. **Authorities for each issue.** The system shows:
   - judgments **for** the user and **against** (both, always);
   - the paragraph that matters in each;
   - whether the judgment is still good law and whether it binds the forum.
5. **Research note for each issue:**
   - the legal test;
   - the leading authorities with pinpoint paragraphs;
   - how the facts meet or miss each ingredient;
   - how to distinguish the adverse authorities;
   - the risks and what evidence is still needed.
6. **Drafting on request:** reply or objections, written submissions, synopsis and list of dates, list of authorities. Output is in Word, marked as a draft for the advocate or IP to approve.

## The four building blocks

### 1. A map of each law (statute → sections → issues → ingredients or tests)

This structure is what makes the system both accurate and reusable.
- **Example, s.9:**
  - an operational debt (s.5(21));
  - a default of at least ₹1 crore (s.4);
  - a demand notice delivered (s.8);
  - no pre-existing dispute (*Mobilox*);
  - the application within limitation.
- **Every issue lists:** its ingredients, the evidence that proves each, and the leading authorities.
- **Who confirms it:** the map is a legal text, so a professional confirms it item by item, as was done for the LODR rules. The existing `issues.ts` list is the first draft for IBC.
- **Other laws use the same shape:**
  - criminal: ingredients of each offence under BNS (IPC for older cases);
  - s.138 NI Act: cheque, presentation, notice within 30 days, failure to pay within 15 days;
  - civil: readiness and willingness for specific performance, the grounds under s.241/242 for oppression and mismanagement.

### 2. Judgments as numbered paragraphs, with details

- **Paragraphs.** Each judgment is stored paragraph by paragraph, so citations can point to a paragraph.
- **Details stored with it:**
  - court and bench;
  - date and parties;
  - outcome: allowed, dismissed or remanded;
  - sections cited and cases cited;
  - issues: suggested by rule or AI, confirmed by a person.
- **OCR.** Scanned PDFs need OCR (reading text from page images). The first task in L1 is to count how many library PDFs have no text layer.

### 3. Citation graph and binding force

- **Citation graph.** From the cases each judgment cites, build who-cites-whom, labelled followed, relied on, distinguished, doubted or overruled. AI suggests the label; a reviewer confirms it for leading cases.
- **Court hierarchy:**
  - the Supreme Court binds every court and tribunal;
  - NCLAT binds the NCLT benches;
  - a High Court binds within its state;
  - larger benches bind smaller ones.
- **What the user sees:** warnings such as "overruled by …", "doubted in …" or "not binding on this forum (persuasive only)".

### 4. Search that combines three methods

1. **Exact words.** PostgreSQL full-text search for section numbers, case names and phrases.
2. **Meaning.** Search by meaning finds similar facts even when the words differ. Each paragraph gets an "embedding", a numeric fingerprint, stored with pgvector in the same PostgreSQL database.
3. **Filters.** Forum, date range, issue, outcome, bench.

Claude then re-reads the best matches and keeps only the paragraphs that truly bear on the facts. Each kept paragraph comes with a one-line reason.

## Safeguards

| Risk | Safeguard |
| --- | --- |
| Invented or wrong case | A citation can only point to a judgment in our library. Before anything is shown, code checks that every quotation appears word for word in the source paragraph. Anything that fails is removed and flagged. |
| One-sided research | Every issue shows adverse authorities as well, as the duty of candour to the court requires. |
| Bad law | Good-law and binding-force warnings from the citation graph. |
| AI accountability | Every AI suggestion is logged with model ID, time, inputs and who accepted or changed it (model policy rule 2). Each AI route reads its model and effort from a settings table (rule 3). |
| Client confidentiality | Client facts go only to models under zero data retention: Opus 5.5, Sonnet 5.5 or Haiku 5.5, not Fable 5.2 (rule 5). Fingerprints of client facts can be made locally (decision 3). |
| Copyright | Judgments may be reproduced (s.52(1)(q), Copyright Act, 1957). Headnotes and editorial additions in law reports are protected (*Eastern Book Co. v. D.B. Modak*, SC 2008). So use our own downloaded judgment texts, never reporters' headnotes or paragraph numbering. The open plan item on case-law rights (pm-caselaw-rights) covers the sources. |
| Quality drift | A test set of 30–50 past matters with known correct authorities. Measure how many the system finds and whether its citations are accurate. Re-run the test before any model change (model policy rule 4). |

## Using it beyond insolvency: law packs

Each area of law is a **law pack** with:
- its judgment sources and downloader;
- its court hierarchy;
- its issue and ingredient map;
- its date and number rules in code;
- its drafting templates.

The engine stays the same: paragraph store, citation graph, search, research notes, quote checker, drafting.

| Pack | Contents | Note |
| --- | --- | --- |
| 1. Insolvency | IBC, CIRP and liquidation regulations | Library being downloaded now |
| 2. Companies Act | Oppression and mismanagement (s.241/242), compounding, ROC/RD matters | Fits AGCSCM directly |
| 3. Civil | CPC, Contract Act, Specific Relief Act, Limitation Act, Arbitration Act | High Court and Supreme Court judgments |
| 4. Criminal | BNS, BNSS, BSA; s.138 NI Act | Needs an **old-to-new section table** (IPC→BNS, CrPC→BNSS, Evidence Act→BSA), because older judgments cite the old codes |

AG Insolvency is to merge into AGCSCM (pm-merge-agcscm). So this engine is built as one shared service with its own module boundary, and both products call it.

## Stages

| Stage | Delivers | Depends on |
| --- | --- | --- |
| **L1** Text and structure | OCR for scanned PDFs; every judgment split into numbered paragraphs; details extracted (court, bench, date, parties, outcome, sections and cases cited) | Library downloads complete |
| **L2** Citation graph | Who cites whom; treatment labels; court hierarchy; good-law and binding-force warnings | L1 |
| **L3** Ask the library | Search by question or by facts; full-text plus meaning search; answers cited to paragraphs; quote checker | L1; decisions 2 and 3 |
| **L4** Case analysis | Fact sheet → code-computed dates and figures → issue map → research note with authorities for and against | L2, L3; confirmed issue map (decision 1) |
| **L5** Drafting | Reply or objections, written submissions, synopsis and list of dates, list of authorities; Word output | L4 |
| **L6** Measure, then extend | Test set and quality measures; then law pack 2 (Companies Act) | L4; decisions 4 and 5 |

## Decisions for the owner

1. **Who confirms the IBC issue and ingredient map:** the owner, an advocate or an IP. This continues open question 14 on `issues.ts`.
2. **Where it runs.** The laptop has 8 GB of memory and a small C: drive. A meaning-search index over about 30,000 judgments, at paragraph level, belongs on a server, for example AWS Mumbai (milestone M6).
3. **Who makes the fingerprints:** a paid service (Voyage AI, which Anthropic recommends; judgments are public, but client facts would leave our servers) or an open model run on our own server.
4. **A pilot matter:** a real past CIRP whose correct authorities are known, for the test set.
5. **Next courts and laws to download, and the sources.** This goes with the open point on our rights to use downloaded case law.

## Review of the owner's guide (13 December 2026)

The owner shared "IBC Legal Intelligence Complete Guide" (a Gemini conversation, 13 prompts). The Project Manager's review, discussed with the owner:

- **It confirms this design.** Paragraph-level text with roles, the citation graph, hybrid search with filters first, authorities for and against, placeholders, a test set and a narrow pilot.
- **Worth adopting:**
  - a locked argument table, with verbatim quotes checked against the stored text, before any drafting;
  - a check that each cited paragraph actually supports the sentence citing it (counsel's argument cited as the ruling, passing remark as holding, overbroad rule, reversed rule);
  - the guide's 17 test cases, after a lawyer checks them;
  - a pass for the other side's authorities and the cases that distinguished them;
  - case briefs and bench comparison tables;
  - user flags on bad citations.
- **Not adopted as written:**
  - Python and a separate set of tables (build in this codebase instead);
  - automatic "overruled" marks by AI (a reviewer confirms every one);
  - dates, limitation, thresholds and Section 10A left to a model (code computes them);
  - Gemini or an unapproved embedding service (model policy, client confidentiality).
- **Note:** the guide's launch checklist shows items as "Done"; that is only the template's example. Nothing in it is built here.

**Decision 6 (owner, 13 Dec 2026): pilot area = reply to a Section 9 application.** Defending an operational creditor's petition (pre-existing dispute under Section 9(5)(ii)(d) and Section 8(2), existence of operational debt and default, the demand notice, threshold, limitation). The test set, the issue map and the first outputs start here.

**Decision 7 (owner, 13 Dec 2026): the owner reviews the pilot himself** (a Chartered Accountant with working knowledge of the IBC). He confirms the test orders, the test cases, the issue map for Section 9 and any "overruled" marks.

**Decision 8 (owner, 13 Dec 2026): Supreme Court decisions come first.** They are final and bind every court and tribunal (Article 141). In practice:
- the pilot's test set and first paragraph tagging start with the Supreme Court orders on Section 9 (75 in the library, 14 tagged "pre-existing dispute");
- search and research notes rank Supreme Court authority first, then NCLAT, High Courts and NCLT;
- where a tribunal order departs from a Supreme Court ruling, it is flagged.

A Supreme Court ruling can still be overruled or explained by a larger bench of the Supreme Court, or overtaken by an amendment (for example the Rs 1 crore threshold, Section 10A). So the good-law check applies to Supreme Court decisions too.

**Decision 9 (owner, 13 Dec 2026): the first output is a research note, not a draft reply.** For a Section 9 matter the note lists, issue by issue:
- the authorities for and against, with the Supreme Court first;
- each one cited to the paragraph (and page), with the exact quote checked against the stored text;
- its good-law status;
- gaps marked "no authority found".

The full draft reply in Word (stage L5) is built on the note later.

**Meaning search (decision 3) deferred by the owner, 13 Dec 2026:** decide after the pilot's first research note. The pilot uses keyword, section and issue search only.

### Section 9 pilot: steps (13 December 2026)

1. **Issue map for Section 9.** The points a corporate debtor raises:
   - pre-existing dispute (Sections 8(2), 9(5)(ii)(d));
   - existence of operational debt;
   - default;
   - demand notice (form, service, who may sign);
   - threshold (Rs 1 lakh, then Rs 1 crore from 24 March 2020);
   - limitation;
   - the Section 10A period;
   - abuse of process (Section 65).

   Each point gets its tests or ingredients and the key words that find it. The owner confirms the map.
2. **Paragraphs for the 75 Supreme Court Section 9 orders.** Split each into numbered paragraphs with page numbers. Tag each paragraph as holding, passing remark, counsel's argument, facts, quoted law or operative order: AI suggests, rules check. Map each paragraph to the issue points.
3. **Test set.** The owner confirms about 30 Supreme Court paragraphs, with their issue point and role, and the guide's Section 9 test cases.
4. **Citations among them.** Which Supreme Court Section 9 rulings cite, follow or explain each other. The owner confirms anything marked overruled or explained.
5. **First research note**, on a sample (anonymised) Section 9 matter: authorities for and against per issue, quotes checked word for word, good-law status, gaps marked. The model ID and time are recorded.
6. **Then:** NCLAT next (955 Section 9 orders), then NCLT; the meaning-search decision; the draft reply (L5).

### Section 9 pilot: steps 1-3 built (14 December 2026)

Branch `claude/s9-pilot-de911b`. Code in `apps/api/src/caselaw/s9/`; scripts in `apps/api/scripts/s9-*.ts`.

- **Issue map** (`issue-map.ts`): the eight points, each with its question, ingredients (with the provision), plain key words, and the leading Supreme Court cases to check. All UNVERIFIED until the owner confirms. Paragraph-level tagging: one strong key word, or two different weak ones.
- **Dates and amounts by code** (`dates.ts`), never by a model: threshold (shown both by date of filing and date of default, because which governs is for the authorities); the s.10A period; the 10-day wait after the demand notice; limitation under Article 137 with s.18 acknowledgements and the Supreme Court's COVID exclusion (15.03.2020 to 28.02.2022, at least 90 days from 01.03.2022). Each result carries its working. All unverified.
- **Paragraphs** (`paragraphs.ts`): the order's own numbering is followed ("12.", "12.1", "12)", "(12)", bare "12", and letter-spaced "1 2 ."), choosing the best-scoring run of numbers so that quoted statute headings, date lines and footnotes are not taken for paragraphs. Cause title = "head", signatures = "tail", unnumbered orders get U1, U2 .... Offsets point into the stored text, so every quote can be checked word for word.
  - Result on the 75 orders: 3,279 paragraphs; 70 orders follow the court's numbering (5 short orders have none); 7 orders skip one number each (to look at).
  - Pages: none of the 75 had page offsets recorded. 50 got exact pages by reading the PDF again page by page; 22 by matching each page's opening words (the stored text differs only in spacing); 3 have no page numbers.
- **Roles by rules** (`roles.ts`): holding, passing remark, counsel's argument, facts, quoted law, quoted earlier judgment (added: citing a quoted extract as this court's ruling is the commonest citation error), operative order, other, unclear. A passing remark is never more than "low" confidence. On the 75 orders about 38% of paragraphs come out "unclear": the rules say so rather than guess.
- **AI route** (`ai-tagger.ts`, `scripts/s9-ai.ts`): model and effort from `ai_route_settings` (seeded `claude-opus-5-5`, effort medium, **switched off**); every answer stored as a suggestion with the model that answered, effort, tokens and time; answers checked by code (every paragraph answered once, no dates or amounts) and compared with the rules. Not run. Estimate (no API call): about USD 0.50 for 3 orders, USD 14 for all 75 on Opus 5.5. Server-side fallback to another model is deliberately not enabled: the route must use the model in the settings table.
- **Tables** (migration `20261214200000_s9_paragraphs`, not yet applied): `case_law_paragraphs`, `case_law_paragraph_suggestions` (history; rules and AI), `ai_route_settings`, `ai_route_setting_changes`. No change to `case_laws`, `case_law_texts` or the `law_*` tables. The API role cannot delete them or rewrite a suggestion.
- **Review pack** (`pnpm s9:review-pack`): one HTML page with the issue map to confirm and 30 paragraphs from 15 orders (Supreme Court leading cases first; a mix of roles), each with its text, pages, a link to the PDF page, and the suggested role and issue points to confirm or correct, and "use in the test set?". Answers are saved in the browser and downloaded as a file; `pnpm s9:review-import -- <file> --write` stores them.
