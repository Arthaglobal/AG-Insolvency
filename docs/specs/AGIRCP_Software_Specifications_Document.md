## IBC Case Law Repository & Judicial Intelligence Engine

Artha Global Insolvency Resolution & Collaboration Platform (AGIRCP)

**AGIRCP–SSD–JIE–001 · Version 1.0 · 5 December 2026**

**Status** Proposed engineering and legal baseline

# 1. Scope, release contract and terminology

This specification defines the shared case-law service for ingestion, evidence normalization, classification, precedent, research, AGIRCP integrations and updates. Requirements use “shall.” Thresholds and schedule ranges are proposed for pilot planning. Product, Legal and Engineering shall baseline them after sampling authorized sources.

**Minimum viable release.** L01–L03 plus basic L04 keyword and filtered search shall deliver a standalone law library. Launch with a defined selection of Supreme Court and NCLAT decisions and selected NCLT orders relevant to Sections 7–9. Represent gaps in coverage. Add full L04 and L05 next, then L06–L08 in stages. A manual operational update route exists from the first release.

**Boundary.** This service provides reference material and evidence for research. The petition module owns facts, evidence, static and versioned rules, limitation assessment, approvals, notice dispatch and filing. Claims, CIRP, CoC, resolution-plan and liquidation functions consume the service through scoped interfaces. Their workflow specifications are separate.

**Terms.** A proceeding is a docketed matter. A decision is one order or judgment, potentially addressing several proceedings. A document version represents a particular text or PDF revision. An authority assertion is a reviewed proposition or relationship with a pinpoint. A package contains approved citations and document versions for use in a matter.

**Reader guide.** Sections 2–5 specify architecture and modules. Sections 6–8 define data, workflow and API contracts. Sections 9–10 cover security and operation. Sections 11–12 define acceptance, dependencies and delivery.

# 2. Architecture and component boundaries

**ARC-01 — Deployable structure.** Begin with a modular API application and separately scalable background workers for acquisition, OCR, classification, indexing and notifications. Use an S3-compatible private object store for source files, PostgreSQL for authoritative records and relationship edges, and an OpenSearch-compatible index for lexical retrieval. Add vector search only for rights-cleared material after benchmarking. Revisit a separate graph database when measured traversal load or queries warrant it.

**ARC-02 — Logical flow.** Authorized source or curated import → quarantine and evidence registration → extraction → editorial review → canonical publication → indexes and research → AGIRCP adapters. An outbox written with the authoritative transaction shall emit versioned events for indexing and integrations. Search indexes, caches and graph projections may be rebuilt from permitted authoritative data.

**ARC-03 — Concurrency and failure.** Persist batch checkpoint and lease. Deduplicate source observations by source and external reference or canonical URL with version identity. Deduplicate exact bytes by SHA-256 within the applicable security boundary. Use transactional outbox, at-least-once delivery and consumer deduplication by event ID. Use bounded retry with backoff and jitter, a dead-letter queue and audited replay. Require optimistic version checks for competing editorial updates.

**ARC-04 — Trust zones.** Separate shared corpus, restricted source staging and tenant matter data by access policy, store or partition and service identity. Treat source PDFs and extracted text as untrusted inputs. Apply rights at ingestion, read, indexing, AI retrieval and export. A pending source policy permits only operations explicitly approved for that state.

**ARC-05 — Reusable contracts.** Each module owns its rules and write operations. Other modules consume versioned DTOs and events. Keep source transforms outside canonical case records and keep vendor-specific extraction and model clients behind interfaces. Provide sample files, test doubles and schemas so teams can develop through independent releases and feature flags.

**Deployment environments.** Maintain development, test, staging and production with distinct credentials and data access. Use synthetic or licensed fixtures outside production. Version schema, extractor, rules and taxonomy changes and test compatibility before rollout.

# 3. Collection, extraction and classification

**L01 — Collection and source operations.** Accept counsel-cleared manual files, manifest batches, registry exports and licensed feeds. Track listing window, expected count if known, retrieved count, excluded items and missing documents. Record original URL, listing reference, source and source-policy version, observation time, uploader or connector, hash, MIME and rights decision. Validate signatures and manifest content where supplied. Quarantine unsupported, malformed, unknown-rights and conflicting items. Match case identifiers with location and date and queue ambiguous candidates. Keep separate source sightings even when content is identical.

**L01 dependencies and handoff.** Requires the source register and object quarantine. Emits a document version with source evidence and processing permissions. A dry run shall output expected additions, duplicates, conflicts and exclusions. Automated routes shall honor approved quotas and stop on access challenges, revoked terms or persistent denials.

**L02 — Extraction and indexing inputs.** Detect native text, image-only and mixed pages. Run OCR only where permitted, preserve page ordering and coordinates, and associate official paragraph labels with stable internal locators. Capture court, bench, coram, parties, docket numbers, hearing or decision dates, citations, disposition candidates and quoted authority candidates. Store language and confidence by field and page, extraction version and source hash. Retain original text, machine output and editor overrides separately. For unnumbered passages use page plus span, with an image or text anchor. Never fabricate paragraph numbers.

**L02 dependencies and handoff.** Consumes L01's cleared artifact. Emits page and paragraph units plus structured candidates. Corrupt, password-protected and low-confidence pages enter an exception queue. Re-extraction shall retain the earlier output and revalidate mapped pinpoints before publishing revised text.

**L03 — Classification and editorial review.** Version taxonomy for statute and provision, issue, procedure, jurisdiction, order type and outcome. Support multi-label tagging, negative labels, unknown and reviewer notes. Taxonomy starts with operational and financial debt, pre-existing dispute, limitation, service, admission, moratorium, claims, plan approval and appeals. Preserve historical provision IDs when taxonomy labels change. Machine suggestions remain identifiable and are editable. Record review state, rationale and evidence, then emit the approved publication projection.

**L03 dependencies and handoff.** Consumes L02 candidates and a Legal-owned taxonomy. Reviewers can work against gold fixtures while ingestion matures. Separate metadata approval from approval of a holding or legal treatment.

# 4. Research and precedent

**L04 — Research.** Provide keyword and exact citation search, filters for court, bench, proximity to date, provision, procedural stage, issue, decision type and review state, plus result highlighting and stable cursor pagination. Support aliases and normalized docket queries. Show access and provenance status, coverage date, decision and source dates, and index freshness. Basic search is part of the MVP. Later release adds permitted semantic retrieval, comparison, saved queries, research bundles and citations that reopen the versioned pinpoint.

**Grounded research.** Apply rights and tenant filters before retrieval. Combine lexical and permitted vector rankings, diversify the authorities, and run a claim-to-passage verification pass before returning a generated answer. Every material legal proposition shall carry a pinpoint and reference. Display contrary or unresolved authority when surfaced. For sparse evidence, fail the unsupported claim or abstain and surface source leads. Save model and prompt versions, cited passage IDs and corpus snapshot for authorized review. Do not send tenant matter files to an external model without an approved processing route.

**L05 — Precedent and appeal graph.** Maintain directed decision edges for cites, follows, distinguishes, discusses, doubts, disapproves and expressly overrules. Maintain procedural links for appeal-of, stays, affirms, reverses, remands and modifies. Keep an appeal filing and outcome as distinct facts with dates and evidence. Store issue scope, bench context, source paragraph, effect date and verification state per asserted edge. Support conflicting or disputed assertions and reviewer resolution.

**Treatment rules.** A mere citation, similar name or pending appeal shall not change a precedent status. Only lawyer-approved issue-specific assertions may produce treatment flags. Preserve chronology, jurisdiction, bench strength where available, and decision status. Display “no later treatment located in covered sources” when appropriate. Allow branch traversal with capped depth, a cycle guard and explicit unresolved endpoints. Counsel may record uncertainty and supporting reasons for a conflict.

**Dependencies and parallelization.** L04 and L05 consume published IDs and versioned pinpoints and can start from a curated fixture set. L05 depends on citation resolution and Legal approval. L04 can ship before graph availability, with incomplete treatment visibly marked. Later ranking may use approved treatment and authority signals.

# 5. Integrations and updates

**L06 — Sections 7–9 petition support.** Receive a scoped request containing route, jurisdiction, issue codes, as-of date and a matter reference. Return authority candidates with IDs, version, pinpoint, supporting text where allowed, treatment status and review requirements. Support debtor-dispute, debt and default, service and limitation question sets. The caller owns dates, evidence, eligibility and notices and shall version them separately.

**Approval and refresh.** An advocate shall record accepted or rejected citations and rationale. Bind legal approval to the matter, the exact draft hash and a versioned citation package. Editing the draft or a material authority change creates a reapproval task and holds further release of the affected package until reviewed. For a previously filed or exported artifact, preserve the historical version and alert the responsible lawyer. An approved citation package is returned to the matter module for its own release controls.

**L07 — CIRP and wider AGIRCP.** Offer scoped bundles for claim assessment, insolvency professional compliance, CoC agenda and voting papers, resolution plan review, liquidation and appellate work. Accept permissioned matter alert subscriptions and docket watchlists. Routes for case association and sharing shall require explicit matter authorisation. Tenant materials and user notes shall remain isolated from the common corpus. Bulk export and cross-workspace share require separate entitlements.

**L08 — Updates and official instruments.** Begin with manual review of source queues. Approved connectors may later poll by source time window and cursor with an overlap period to catch late postings. Detect changed bytes at the same URL, corrections, replacements, removals and redactions. A disappearing listing shall trigger investigation. A confirmed restriction shall suppress access and trigger reindexing, cache purge and affected bundle notifications.

**Legislative currency.** Maintain versions of applicable IBC provisions, rules, regulations, forms and circulars with issuing source, publication date, commencement date and amendment relationships. An editor records a proposed change and counsel confirms operative text and effective dates before alert release. Emit a law-change event for the AGIRCP rules team to assess. This event shall carry the approved reference and shall leave statutory rule activation to its own release process.

**Alert delivery.** Scope, deduplicate and digest notices by tenant, watch and event version. Provide delivery status, retry and redrive. Measure receipt-to-publication and source publication-to-discovery separately and record source downtime or access limits.

# 6. Canonical data model

**Source and SourcePolicy.** source_id, organisation, domain, routes, acquisition modes and owner. Policy version holds permitted operation, audience, territory, attribution, rate limit, contract or terms evidence, approval date, expiry and reviewer. Each observation references one policy version, external ID, URL, observed_at and source-published_at if known.

**Proceeding, Party and Decision.** proceeding_id, court_id, bench_id, normalized docket type/number/year, raw docket and parent/related links. Party stores display name, alias and role through a join. Decision stores decision_id, coram, date, order type, disposition, jurisdiction, optional neutral citation and multiple linked proceedings. Docket keys use court, bench and normalized identity. An authorized merge preserves redirects and audit history. A subsequent distinct order receives a new decision_id.

**DocumentVersion, Extraction and Passage.** Each decision can have multiple files or versions, with source observation joins, hash, language, official-copy status, current flag, supersedes ID and restriction state. Extraction stores tool version and confidence. Passage uses document_version_id, page number, official paragraph number when present, sequence, coordinates or offsets and text hash. Version locators remain immutable. A supersession may map old passages to checked replacements.

**ProvisionVersion, Classification and Assertion.** Provision versions include instrument, section path, effective dates, authority and supersession. Classification joins a decision to a versioned taxonomy term with evidence and reviewer. Assertion records a proposition or graph edge, source and target, issue, evidence passage, assertion type, effective and recorded dates, state and approval. Unresolved citation targets retain raw text and resolution candidates.

**Coverage and tenant data.** CoverageRun records source, bench, date window, type, checkpoint, denominator provenance, observed counts and exceptions. Watch, MatterLink, CitationPackage and Approval reference tenant and matter scopes and content versions. AuditEvent captures actor, object, action, policy, reason, timestamp and correlation ID. OutboxEvent holds event ID, aggregate/version, time, payload schema and delivery state.

**Invariants.** Preserve stable IDs, unique version keys and referential integrity. Require a verified locator for published legal assertions. Use UTC for timestamps, Indian legal calendar dates for as-of filters and explicit date precision for uncertain records. Keep raw external strings and normalized representations together.

# 7. Editorial workflows and exceptions

**WF-01 — Source activation.** Source Operations proposes an acquisition route and coverage plan. Legal clears allowed uses and attribution. Operations configures a capped pilot and observes reconciliation. Enable only the approved capabilities. A proposed rights change freezes expansion and invokes reassessment.

**WF-02 — Intake to library.** An operator records or imports an item. Security scans and validates the artifact in quarantine. L01 resolves the document or queues a conflict. L02 extracts candidates. An editor compares key fields, source and pinpoints and approves or returns the item. Publish only permitted material, index asynchronously, and record publication and indexing separately. Reviewer queues shall show age, reason and priority.

**WF-03 — Legal enrichment.** Editors attach candidate authority propositions, citation targets and evidence. Counsel approves, qualifies or rejects material assertions. Second counsel review is required for claims of overruling, stays or reversals that change displayed treatment. A correction adds a replacement version with a reason and review signature.

**WF-04 — Research to matter.** A researcher filters the corpus and saves a bundle with sources and as-of date. The advocate checks the source passages and adverse treatment. The matter integration stores checked references and binds approvals to a draft. Report whether current authority differs from pinned research. Log the association using matter entitlements.

**WF-05 — Takedown and repair.** Accept a credible restriction report and mark the object suppressed immediately in the canonical read path. Invalidate caches and remove or replace all affected public or tenant-facing derivatives. Review source evidence, notify responsible matter users, and permit legal-authorized restoration after corrected data and index verification. Enforce restricted access to permissible records retained for audit or legal hold.

**Publication states.** Received → quarantined → validated → extracted → editorial review → published. Rejected and restricted can be reached where policy or quality requires. Superseded versions remain referenceable under policy. Provenance states distinguish court-source matched, copied from an intermediary, unknown or conflicting and separately certified where verified. Assertion states distinguish proposed, approved, disputed, rejected and superseded.

# 8. Interfaces and integration contracts

**API conventions.** HTTPS JSON under /v1, documented with OpenAPI. Require scoped OAuth 2.0 credentials and validate tenant and matter membership for every identified resource. Use an opaque cursor with stable order and filter binding. Support Idempotency-Key on writes and If-Match on editorial changes. Return structured problem responses with code, message and correlation ID. Use 404 for unauthorized object discovery, 409 for state conflict, 412 for version conflict, 422 for validation and 429 with retry instructions for quotas.

**Corpus endpoints.** POST /ingest-jobs accepts sourceId, manifestRef and requested mode, returns 202 and jobId. GET /ingest-jobs/{id} returns state, counters, exceptions and checkpoint. GET /cases/{id}/decisions returns authorised decisions. GET /decisions/{id} returns provenance, currentVersionId and verification. GET /versions/{id}/passages returns authorized text and locators. GET /decisions/{id}/treatments accepts issue and asOf and returns typed edges and coverage.

**Research endpoints.** POST /research/search accepts query, filters, asOf and cursor and returns ranked hits with pinpoints, coverage and nextCursor. POST /research/answers returns a job ID and allows polling via GET /research/answers/{id}. The completed result includes propositions, supporting passage references, review or abstention state and provenance. POST /matters/{id}/citation-packages accepts a draftHash and selected versioned passage IDs. POST /matters/{id}/citation-packages/{packageId}/approvals records decision, reviewedVersion and reason subject to the lawyer scope. POST /matters/{id}/watches creates permitted docket or topic alerts.

**Events.** Publish decision.published, document.superseded, document.restricted, treatment.approved and law.changed with eventId, schemaVersion, aggregateId, aggregateVersion, occurredAt and minimal visibility-safe data. Deliver matter notifications to authorized targets only. Authenticate outbound webhooks, timestamp and sign payloads, enforce replay windows, and deduplicate inbound events on eventId. Consumers shall handle delayed or out-of-order events by checking aggregate version and refetching authoritative state.

**Compatibility.** Add optional fields within v1. Require a new major version for breaking changes. Contract tests shall prove unknown fields are tolerated, idempotent requests replay safely, and a rights revocation blocks subsequent reads even during projection lag.

# 9. Permissions, security and privacy

**Role assignments.** Reader searches entitled corpus content and manages personal research. Tenant researcher or matter contributor creates matter links within granted scopes. Reviewing advocate approves packages for assigned matters. Source operator imports and reconciles but cannot approve a new source's terms. Editor checks metadata and drafts assertions. Legal approver manages rights, publishes legal assertions and decides redactions. Tenant administrator manages membership within their tenant. Platform operations manages service health with time-limited audited privileged access. An audit reviewer reads authorized logs.

**Access enforcement.** Apply deny-by-default access, least privilege, MFA for privileged users, separation of legal approval from ingestion and two-person review for high-impact legal claims. Check role, tenant, matter, source rights and current restriction state on object views, queries, APIs, features, exports, cached responses and notifications. Use expiring, scoped artifact access and short-lived tokens. Prevent direct object store public access.

**Data security.** Encrypt transit and storage, segregate environments, use managed keys and secrets, rotate service credentials and restrict network egress. Quarantine PDFs, sandbox extraction without network access, limit size and execution resources, scan content and strip active features from display copies. Log privileged actions, review changes, publications and exports in tamper-evident storage. Exclude confidential text and credentials from routine application logs.

**AI and confidentiality.** Treat instructions within judgments as content. Do not give generated research tools the ability to publish, change rights or file documents. Filter access before retrieval and when rendering outputs, including caches. Require approved provider processing terms, access controls and retention settings. Keep matter files and notes outside shared search, embeddings and model training unless a documented program specifically authorizes a separate use.

**Retention and incident handling.** Legal and Security shall baseline retention, legal holds, data minimization and deletion for corpus objects, matter links, queries, audit and backups. Apply active restrictions after backup restoration before serving traffic. Verify suppression across source PDF, snippets, embeddings, generated bundles and subscriptions. Record severity, owner, containment evidence, notification assessment and closure.

# 10. Reliability, monitoring and runbooks

**Proposed service targets.** Search p95 at or below 2 seconds at 20 concurrent users for an assumed 50,000 published records. Measure warm and cold queries in staging, with verified read permissions applied. Target monthly availability of 99.5% for public research API during the controlled pilot, measured by synthetic probes and API telemetry. Establish query latency and generation latency separately. Size using sampled document lengths and OCR rates.

**Data recovery.** Aim for a recovery point objective of 24 hours and a recovery time objective of 8 hours for the pilot. Back up permitted records and configuration with scheduled snapshots and protected retention. Exercise point-in-time restoration, search rebuild, revocation reconciliation and outbox replay. Validate that tenant scope, citation pins and approved rights survive the restore. Record actual restore times.

**SLIs and alerts.** Dashboards shall show source success and staleness, checkpoint progress, expected versus observed coverage, duplicate or conflict rates, quarantine volume, OCR confidence, queue age, publication-to-index lag, index rights drift, response latency, alert delivery failures and legal corrections. Observe source publishing delay separately from AGIRCP processing. Use alerts for persistent denial, policy expiry, dead-letter spikes, broken official links and unauthorized-access anomalies.

**Operator actions.** Pause a source, resume from last validated checkpoint, retry selected records, return items to review, rebuild projections, mark sources degraded and reconcile coverage counts. All mutations are permissioned and audited. Provide a rollback or forward-fix route per migration and preserve published record references.

**Capacity and cost.** Track storage by original and derivative, ingestion cost by page and extractor, human review minutes by court and document type, and research cost per query. Use measured peak OCR load to size workers separately from the query API. Set import quotas and batch size from approved terms and controlled load tests.

# 11. Test and acceptance matrix

Apply the following proposed gates using a rights-cleared, frozen benchmark. Record fixture IDs, expected outputs, actual results and sign-off. Build a stratified set of at least 200 documents across available courts, years and native, scanned and mixed PDFs. Use separate fixtures for malformed files, unavailable links, redactions, restricted sources and model evaluations. Legal sets authoritative labels.

**AT-01 · L01 / ARC-03.** Re-run a manifest, interrupt a batch and resume it. Expect no duplicate versions for exact retries, full preservation of distinct sightings, 100% provenance completeness for published items and a blocked acquisition attempt for expired or disallowed routes. Similar dockets spanning courts must remain distinct.

**AT-02 · L02.** Check court, case number and decision date at ≥98% exact agreement for native and ≥95% for scanned documents before editorial correction, reported by cohort. Confirm ≥98% pinpoint-link accuracy across a stratified sample of 200 links. Low-confidence items enter review and published citation packages have zero unresolved required pinpoints.

**AT-03 · L03.** Achieve macro F1 ≥0.85 across agreed priority issue labels on a held-out benchmark with sufficient cases per label. Record rare labels separately. All released material legal assertions have an approved reviewer and evidence locator.

**AT-04 · L04/L05.** For at least 50 lawyer-authored research tasks, find a lawyer-accepted authority within the first five results in ≥85% of answerable tasks. In the accepted research benchmark, require evidence for every output proposition and zero invented citations. Force abstention for unsupported test questions. Verify appeal direction, issue-scoped treatment, effective dates and zero false “overruled” flags in the adverse-treatment fixtures.

**AT-05 · L06/L07.** Exercise a Section 9 draft with a disputed fact, later treatment and draft mutation. Expect mapped authority evidence, preserved approval history and reapproval enforced. Test role denial and zero cross-tenant leaks across API, search caches, exports and alerts.

**AT-06 · L08 / security and recovery.** Publish a correction and simulate a revocation. Expect immediate read denial, purge of affected searchable derivatives within 15 minutes in staging, one deduplicated alert per subscription and a traceable replacement. Demonstrate backup restore targets, event replay and latency target under the stated load. Release requires Product, Legal, Engineering and Security sign-off on applicable gates.

# 12. Roadmap, dependencies and release ownership

**Phase 0 · Foundation · 2–3 weeks.** Product confirms pilot boundaries. Legal and Source Operations register routes, record allowed uses, request clearance where required, and supply fixtures. Engineering sets canonical IDs, policy model, object quarantine, identity contract and event schemas. Exit with adequate cleared data, owners and acceptance benchmark plan.

**Phase 1 · Library MVP · 6–9 weeks.** Build L01–L03 and basic L04. Ingest the defined corpus, expose coverage and official pinpoints, and launch a closed research pilot. Collection and extraction can develop concurrently using manifests and fixtures. Editorial taxonomy and review tooling can start as soon as record identities and passage schema are agreed. Exit on AT-01 to AT-03, baseline search and security tests.

**Phase 2 · Research and precedent · 6–9 weeks.** Build advanced L04 and L05 against agreed query and graph contracts. Establish appeal reconciliation, adverse-treatment review, evidence verification and answer abstention. Release graph features and generated research behind separate flags after AT-04.

**Phase 3 · AGIRCP integration and monitoring · 6–10 weeks.** Deliver L06 first, then L07 adapters according to workspace readiness. Expand L08 source by source once approval and reliability permit. Independently release manual and authorized automated update channels. Exit on AT-05 and AT-06 for enabled capabilities.

**Dependencies and sequencing.** L01 requires an authorized source route and policy register. L02 requires cleared bytes or test fixtures. L03 and L05 require Legal reviewers. L04 and L05 require stable passage IDs to launch. L06 and L07 require consumer workspace identity, access and approval contracts. L08 requires source agreements for automation and approved treatment rules for alerts. Select licensed data if official bulk access is unavailable and terms meet product needs.

**Estimate and governance.** Ranges are indicative elapsed engineering estimates with dedicated leads and reviewer capacity. Phases can overlap where interfaces stabilize. Feed negotiations, source gaps and legal review may change the calendar. Track cost and decision evidence at each gate. Legal owns rights and interpretation, Product owns release scope, Engineering owns delivery, and Security owns security acceptance.

**Source baseline.** Official portals and policies are linked in the companion Vision Document. Verify each acquisition route at enablement. Configure IBBI as discovery, official issuing sources as preferred verification, and restricted or unknown uses as blocked by default. [<u>IBBI orders</u>](https://ibbi.gov.in/orders/supreme-court/1000?page=11) · [<u>NCLT search</u>](https://nclt.gov.in/order-cp-wise) · [<u>NCLAT routes</u>](https://nclat.nic.in/sitemap) · [<u>Supreme Court search</u>](https://www.sci.gov.in/judgements-judgement-date/)
