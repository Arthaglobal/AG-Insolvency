## IBC Case Law Repository & Judicial Intelligence Engine

Artha Global Insolvency Resolution & Collaboration Platform (AGIRCP)

**AGIRCP–VIS–JIE–001 · Version 1.0 · 5 December 2026**

**Status** Proposed for sponsor, legal and engineering review

# 1. Product vision and investment decision

AGIRCP should build one shared legal intelligence engine for the entire insolvency lifecycle. It will make Indian insolvency judgments and orders discoverable, show the exact passages that support a conclusion, and carry reviewed authorities into the AGIRCP workspaces where decisions are made.

**Module-wise development is feasible.** Approve a first release built on a legally cleared, curated corpus, with stable interfaces for later modules. Collection, extraction and editorial classification can deliver a standalone library. Search and precedent analysis can then mature on the same record identifiers. Petition, resolution professional and creditor tools can integrate through those interfaces as their own workflows mature. A bulk feed is unnecessary for the pilot. Coverage and update commitments at scale depend on source access, licensed processing rights and editorial capacity.

**First release.** Deliver a searchable and traceable repository seeded with Supreme Court IBC judgments and substantive NCLAT decisions, plus selected NCLT orders relevant to Sections 7–9. Give users filters, an official-source viewer or link, pinpoints, coverage indicators and a way to flag errors.

**Product boundary.** The engine supplies authorities, relevant passages and review status. AGIRCP's matter and rules workflows own statutory checks, deadline calculations, evidence, approvals and filing actions. Counsel remains responsible for legal conclusions and filing-ready content.

**Document guide.** Section 2 maps the wider AGIRCP platform. Sections 3–4 define corpus and source strategy. Sections 5–6 set editorial, release and commercial priorities. The companion SSD specifies component contracts, controls and test gates.

# 2. How the engine serves AGIRCP

**Legal research and knowledge management.** Advocates and research teams find authority by provision, issue, court, bench, date and outcome. They compare passages, trace appeals and subsequent treatment, and save reviewed research bundles with an as-of date.

**Creditor initiation and petition management.** Financial creditors and counsel can research financial debt, default and limitation for Section 7. Operational creditors and counsel can research operational debt, pre-existing dispute, service and limitation for Sections 8–9. The matter workspace manages evidence, notice, response, drafting and advocate approvals. It records citations against the applicable version of a draft.

**CIRP administration and compliance.** Insolvency professionals and their teams can find authorities on admission, moratorium, claims, information sharing, withdrawals and reporting. Watchlists can flag new judgments and changes for professional triage. The professional confirms applicability to each engagement.

**Claims, creditors and Committee of Creditors (CoC).** Claims teams can assemble authorities around admission, verification and classification. Creditor and CoC users can attach authorized research to an agenda, voting record or decision memo. Access follows matter membership and role.

**Resolution plans and applicants.** Resolution applicants, counsel and process teams can research Section 29A eligibility, plan approval, commercial wisdom and treatment of stakeholders. Research goes into permitted diligence and plan review areas while bidder material remains within its authorized workspace.

**Liquidation, avoidance and appeals.** Liquidators and counsel can track authority on liquidation, distribution, avoidance transactions, appellate orders and remands. An appeal path links proceedings and decisions where supporting records exist and shows where status remains unresolved.

**Platform foundation.** Identity, access, subscriptions, audit and records management are shared AGIRCP services. Legal intelligence exposes stable case and pinpoint references. Matter evidence and counsel work product stay in authorized workspaces, with an explicit controlled process for any permitted public contribution.

# 3. Corpus and official source strategy

**Coverage commitment.** Build a measured corpus from 2016 onward. Prioritize Supreme Court IBC decisions and substantive NCLAT decisions, expand NCLT coverage bench by bench, then add relevant High Court decisions and selected pre-2016 authorities cited on related questions. Record separate coverage for judgments, daily and interim orders, missing PDFs, redactions and uncertain periods. Show observed collections by source, bench, year and document type. Report completeness percentages only against a defined, reproducible denominator.

**IBBI.** Its public orders listings support subject discovery and cross-checking. IBBI says it receives decisions from multiple sources and does not authenticate their contents. Its 9 May 2024 circular directs insolvency professionals to upload specified assignment-related orders and provides a useful coverage guide. A listed copy should be checked against the issuing court when available. The review confirmed an indexed Supreme Court category and the circular. Direct retrieval of the landing page was inconclusive. [<u>IBBI orders category</u>](https://ibbi.gov.in/orders/supreme-court/1000?page=11) · [<u>IBBI circular</u>](https://ibbi.gov.in/uploads/legalframwork/ef3fb678992457e435db462881bfd258.pdf#page=1)

**NCLT.** The official site provides orders and judgments, a case-wise archive and case history routes. Its case-number search displays CAPTCHA. Plan staff-assisted discovery, use verified issuing-bench copies and seek authorized batch access for a bench-by-bench backfill. Its copyright policy permits accurate reproduction subject to attribution, appropriate context and third-party exclusions. [<u>Case search</u>](https://nclt.gov.in/order-cp-wise) · [<u>Archive</u>](https://nclt.gov.in/archive/order-judgements) · [<u>Policy</u>](https://nclt.gov.in/copyright-policy)

**NCLAT.** Use current judgments and daily orders, the pre-31 May 2021 archive and the official e-filing portal route for case status, judgments and daily orders. Reconcile historic and current listings around the archive boundary. The portal copyright policy allows reproduction subject to accuracy, prominent attribution, appropriate context and third-party exclusions. [<u>Official sitemap</u>](https://nclat.nic.in/sitemap) · [<u>E-filing portal notice</u>](https://nclat.nic.in/popup-data/users-may-access-case-status-judgments-and-daily-orders-through-nclat-e-filing-portal) · [<u>Policy</u>](https://nclat.nic.in/copyright-policy)

**Supreme Court of India.** Use judgment-date search and eSCR/Supreme Court Reports, matching decision dates, case numbers and citations to the issuing record. The Supreme Court site and SCR publish separate reproduction conditions with attribution and third-party carve-outs. [<u>Judgment date search</u>](https://www.sci.gov.in/judgements-judgement-date/) · [<u>SCR search</u>](https://scr.sci.gov.in/scrsearch/) · [<u>Court website policies</u>](https://www.sci.gov.in/website-policies/) · [<u>SCR copyright notice</u>](https://scr.sci.gov.in/scrsearch/?escr_flag=&p=pdf_search%2Ffooterlinks%2Fcp)

# 4. Access, licensing and legal clearance

**Public access, reproduction and bulk acquisition are distinct permissions.** The official pages reviewed on 5 December 2026 establish public discovery and some conditional reproduction terms. No documented public bulk judgment download or reusable judgment API permission was verified for IBBI, NCLT, NCLAT or the Supreme Court in this review. A public PDF URL or technical endpoint provides no evidence of an API licence. Seek written clarification from the source owner or registry on approved batch methods, quotas, historical availability and update cadence before enabling automated connectors.

**Rights by activity.** Counsel should assess Copyright Act, 1957, section 52(1)(q)(iv), which addresses reproduction or publication of judicial decisions subject to a prohibition by the issuing authority. Confirm how the exception, site terms and any document-specific restrictions apply. Evaluate separately the rights to collect, cache, OCR, index, create embeddings, generate summaries, display, export, redistribute, expose through an API and use for model training. Exclude publisher headnotes and editorial enhancements unless licensed. Record attribution and privacy or redaction obligations per source and where needed per item. [<u>Copyright Act, section 52</u>](https://upload.indiacode.nic.in/showfile?actid=AC_CEN_9_30_00006_195714_1517807321712&filename=A1957-14.pdf&type=actfile#page=35)

**Practical acquisition routes.** Start with human-operated public discovery and counsel-cleared imports. Where storage or processing rights are unresolved, use rights-cleared links and minimal metadata. Pursue registry-approved feeds, approved exports or a licensed provider for scale. Compare offers on historical and bench coverage, official PDF provenance, update and correction obligations, permitted AI processing and redistribution, audit rights, and post-termination retention. Treat any provider's claims as contractual diligence items.

**Source register and operational enforcement.** Legal owns the allowed-use matrix. Source operations owns contact history, listing coverage, access methods, rate limits and rechecks. Engineering enforces allowed uses across intake, indexing, search, drafting and export. Capture the policy snapshot and legal decision before activation. Reassess on changed terms, contract expiry and reported restrictions. Pause affected processing until the rights position is resolved.

**Corrections and restricted material.** Offer a visible correction channel. Immediately suppress credible sealing, privacy or redaction incidents pending legal review, then propagate corrections to indexes and derived outputs. Preserve permissible audit evidence, notify affected users where appropriate and record the disposition.

# 5. Legal validation and user trust

**Document provenance.** Use the issuing court PDF as the preferred comparison source. Preserve case number, bench, decision date, source URL, capture date, document version and checksum. Label an IBBI or vendor copy by origin and verification state. A court-source match and a certified copy are distinct statuses. Where copies disagree, queue review and keep the conflict visible until adjudicated.

**Editorial standard.** A trained editor checks identity, decision type, statutory references, issue, disposition and pinpoint accuracy. Counsel approves interpretations of holdings, observations, issue-specific treatment and authority priority. Display authored summaries and official text as separate fields. Require the source passage for each material claim. Label translations and machine text so users can find and inspect the original.

**Precedent and currency.** Link appeal, stay, reversal, remand, review and citation treatment as separate, evidence-backed events. Preserve bench strength where known, court and territorial context, issue scope and date. Show competing authorities and unresolved appeal history. A judgment's silence and gaps in coverage cannot establish its current status. Maintain separate decision-time and knowledge-time records so users can reproduce what an earlier research bundle showed.

**Research and approvals.** Search can surface unreviewed leads with clear status. AI answers must expose every material proposition's authority and pinpoint, identify contrary material, and abstain where support is insufficient. A lawyer accepts authorities into a filing draft, with a final approval tied to the exact draft and reviewed citations. Corrections can reopen approval before filing and flag previously exported work for review.

**Illustrative use.** For a Section 9 matter, the lawyer searches the pre-existing dispute issue, checks the supporting paragraph in the source, reviews any later treatment and links an authority to the draft rationale. The matter module retains the demand notice, service proof, debtor response and limitation facts under matter permissions. The research engine records the authority version used and alerts the workspace to a later correction or material treatment.

# 6. Release plan, value and decisions

**Foundation and pilot.** Establish a source register, a case identity model, the initial editorial taxonomy and a rights-cleared acquisition route. Build collection, extraction and classification in parallel against sample fixtures. Launch a closed pilot after provenance, security and editorial gates pass. Track coverage gaps as part of the product.

**Research expansion.** Add structured search, saved research and citation trails, then lawyer-reviewed precedent treatment and evidence-based AI research. Search and precedent teams can work in parallel once the paragraph and citation interfaces stabilize. Conduct benchmark review before enabling generated answers for subscribers.

**AGIRCP integration and ongoing updates.** Add Sections 7–9 research handoffs first, followed by insolvency professional, CoC, creditor, plan and appeals use cases. Release monitoring incrementally as rights and source reliability permit. Keep an editorial alert route for sources without authorized batch access. Develop against versioned events so tenants can adopt the capabilities independently.

**Commercial proposition.** Test research subscriptions for advocates and insolvency professionals and bundled intelligence for enterprise AGIRCP workspaces. Evaluate curated research, applied alerts, collaboration and traceable drafting as value drivers. Price only after measuring source fees, per-document processing and review effort, and per-query operating cost. Any licensed corpus or export restrictions should flow through to the product entitlements.

**Success measures.** Establish baselines with pilot users for time to find a usable authority, verified coverage by bench and period, percentage of research outputs with valid pinpoints, review turnaround, source-to-publication delay and rate of unresolved citation or appeal matches. Use the SSD's proposed thresholds for pilot acceptance and monitor usage and correction volume after release.

**Sponsor decisions.** Approve the initial corpus boundary, appoint a legal/editorial owner and an engineering owner, and budget for a sample-based pilot before committing to commercial feeds. Require source clearance, coverage evidence, benchmark results and permission-isolation tests before increasing distribution. Baseline the applicable IBC provisions, rules, amendments and commencement dates from official instruments before implementing statutory guidance. [<u>IBC on India Code</u>](https://www.indiacode.nic.in/indiacode/handle/123456789/2154?view_type=browse) · [<u>IBBI legal framework</u>](https://ibbi.gov.in/legal-framework/act)
