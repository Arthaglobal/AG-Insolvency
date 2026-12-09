IBC has become effective from 2016 onwards . How to get all case laws

**AIRCP – Building a Complete IBC Case Law Library (2016–2026)**

Yes. Since the Insolvency and Bankruptcy Code was enacted in 2016, we should aim to collect **all publicly available IBC-related judgments and significant orders from 2016 onwards**, and continuously update the database.

For AIRCP, I would make this a separate, permanent module:

**AIRCP Legal Research, Case Law & Judicial Intelligence Engine (LRJIE).**

The good news is that a substantial part of the original judicial material is available free of charge from official websites.

However, there is no single official portal that I have verified as containing every IBC judgment and interlocutory order since 2016. We will need several sources and a method of reconciling them.

**1. Where we can obtain the judgments**

| **Source**                                                                                    | **What we should collect**                                                              | **Access**    |
|-----------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------|---------------|
| [IBBI – Judicial Orders](https://ibbi.gov.in/en/orders?utm_source=chatgpt.com)                | Important IBC orders of NCLT, NCLAT, Supreme Court and High Courts                      | Public        |
| [NCLT](https://nclt.gov.in/?utm_source=chatgpt.com)                                           | Admission, rejection, withdrawal, liquidation, resolution-plan and interlocutory orders | Public search |
| [NCLAT](https://nclat.nic.in/?utm_source=chatgpt.com)                                         | Appeals, judgments, interim orders and appellate interpretations                        | Public search |
| [Supreme Court Reports](https://scr.sci.gov.in/scrsearch/?utm_source=chatgpt.com)             | Supreme Court judgments interpreting IBC                                                | Public search |
| [eCourts Judgment Search](https://judgments.ecourts.gov.in/pdfsearch/?utm_source=chatgpt.com) | Relevant High Court and Supreme Court decisions                                         | Public search |
| [Indian Kanoon API](https://api.indiankanoon.org/?utm_source=chatgpt.com)                     | Supplemental case-law discovery, text and citations                                     | Paid API      |

The NCLAT portal specifically includes a historical archive for judgments issued before 31 May 2021, which is particularly useful for our initial collection.

<img src="media/image1.png" style="width:0.33333in;height:0.33333in" />

nclat.nic.in+3

**2. IBBI already provides an important starting point**

There is a useful IBBI circular dated **9 May 2024**, directing Insolvency Professionals to upload specified categories of judicial orders relating to their assignments.

These include admission, resolution-plan approval, withdrawal, stay, liquidation, dissolution and avoidance-transaction orders, as well as specified higher-court decisions.

ibbi.gov.in

This helps us in two ways.

First, AIRCP can harvest or index the publicly available orders, subject to permitted access.

Second, when an IP subscribes, our system can help the professional identify relevant orders, prepare uploads to IBBI and monitor compliance with applicable reporting obligations.

**One qualification:** IBBI expressly states that it does not authenticate all judicial orders appearing on its website. Therefore, our database should verify important judgments against the relevant court or tribunal's original records.

ibbi.gov.in

**3. How I propose building our case-law database**

I recommend developing an automated collection and indexing system in five stages.

1\. Collect Judgments

IBBI, NCLT, NCLAT, Supreme Court, High Courts

2\. Validate & Deduplicate

Verify documents, case numbers, parties and court sources

3\. AI Legal Classification

Identify IBC sections, legal questions and holdings

4\. Judicial Precedent Mapping

Link appeals, reversals, later treatment and authority

5\. AIRCP Legal Research Assistant

Search, explain, compare and draft with verified citations

**Stage 1 – Historical collection**

We should undertake a one-time collection covering **2016 through November 2026**, using official judicial sources as the primary records.

We can divide it into three priorities:

- **Priority A:** All available Supreme Court IBC judgments and substantive NCLAT decisions.

- **Priority B:** NCLT orders across all benches, including important interim orders.

- **Priority C:** High Court judgments, related constitutional and procedural cases, and IBBI disciplinary decisions.

For future updates, a daily monitoring service could detect and process newly published orders.

An important technical limitation is that publicly searchable documents are not necessarily licensed for unrestricted automated bulk downloading. We must check access terms, robots restrictions and API availability for each portal. If necessary, we should seek permission or arrange authorised data access.

**Stage 2 – Extract structured legal information**

A PDF alone is of limited value to our intended users. Each judgment should be converted into a structured database record.

| **Field**            | **Example**                                       |
|----------------------|---------------------------------------------------|
| Case name            | ABC Ltd. v. XYZ Bank                              |
| Court                | NCLAT, New Delhi                                  |
| Judgment date        | 15 September 2024                                 |
| Case number          | Company Appeal (AT) (Ins.) …                      |
| IBC sections         | 7, 9, 14, 29A, etc.                               |
| Legal issue          | Whether a pre-existing dispute prevents admission |
| Facts                | Concise summary                                   |
| Decision             | Allowed / dismissed / remanded                    |
| Ratio decidendi      | Principle supporting the decision                 |
| Relevant paragraphs  | Exact paragraph references                        |
| Subsequent treatment | Followed / distinguished / overruled / uncertain  |
| Primary document     | Official PDF and source URL                       |

Illustrative schema; not an actual case record.

The database must distinguish the binding legal holding from observations and factual findings.

We should never let AI declare that a precedent has been overruled merely because a later judgment disagrees with some part of its reasoning. Such conclusions should be evidence-backed and reviewed.

**4. Section-wise judicial research**

This is where AIRCP could become genuinely useful to advocates.

Consider the Section 9 petition-preparation module we have just specified.

Instead of an advocate searching manually for cases, the system could retrieve relevant judgments and produce a legal research memorandum.

For example, an OC proposes a Section 9 petition against a company with outstanding invoices and a disputed limitation position.

AIRCP should automatically identify relevant authorities on:

- Operational debt and default.

- Minimum default threshold.

- Pre-existing disputes.

- Limitation and acknowledgements.

- Statutory demand notice and service.

- Grounds for admission or rejection.

The program should present supporting as well as adverse authorities.

**The objective is not simply to find judgments supporting our client's position. It is to tell the advocate what could defeat the case.**

That would be a meaningful differentiator.

**5. We should consider a licensed API as well**

One practical option is the Indian Kanoon API.

Its documentation confirms that it provides programmatic searching, document retrieval and citation information, including lists of judgments cited by and citing another document.

<img src="media/image2.png" style="width:0.16667in;height:0.16667in" />

Documentation+1

The API pricing page currently indicates:

**Indian Kanoon API – Indicative usage charges**

| Search request     | ₹0.50 |
|--------------------|-------|
| Document retrieval | ₹0.20 |
| Document fragment  | ₹0.05 |
| Development credit | ₹500  |

Usage pricing is subject to the provider's current terms and changes.

Pricing+1

However, I would **not automatically assume that paying API usage charges gives AIRCP permission to download, permanently store and redistribute an entire commercial judgment database**.

Before subscribing for production, we should obtain written clarity on commercial storage, caching, display, redistribution, AI processing and permitted usage limits.

My preference is to retain our own verified source-linked legal metadata and use a licensed API as a supplementary discovery and citation service.

**6. A further innovation: The Judicial Precedent Intelligence Engine**

I suggest incorporating an additional function that answers not just *what a judgment says*, but *whether it remains authoritative*.

Illustrative case-law relationship

**Supreme Court Decision**

Binding interpretation of a statutory provision

**NCLAT Decision**

Applied or distinguished

**Later Supreme Court Decision**

Clarified or reconsidered

**AIRCP Legal Research Result**

Current legal position with supporting decisions, qualifications and verification status

The engine should track appeals, stays, subsequent judgments and statutory amendments.

This matters because **a judgment correctly decided under an earlier version of the IBC may no longer describe the law applicable to a new proceeding**.

We should therefore store two dates independently: the judgment date and the relevant statutory provision's effective date.

**7. My recommendation for development**

I propose creating **AIRCP Module L01 – IBC Case Law Repository & Judicial Intelligence**, with this implementation sequence:

| **Release** | **Scope**                                                         |
|-------------|-------------------------------------------------------------------|
| L01.0       | Import, search, deduplicate and archive judgments                 |
| L01.1       | Classify by IBC sections and legal issues                         |
| L01.2       | AI legal research with source-paragraph citations                 |
| L01.3       | Judicial precedent and appeal-status tracking                     |
| L01.4       | Integrate research into Section 7/9 petitions and CIRP workspaces |
| L01.5       | Daily updates and legal-change alerts                             |

A good pilot would use 100–200 carefully reviewed, influential decisions across the main IBC topics before expanding to the full historical corpus.

We should measure collection completeness by court, year and document type, rather than claim to have collected *all* case law until the coverage has actually been verified.
