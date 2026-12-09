## Software specifications for shared case services and engine interfaces

**AGIRCP–SSD–PLT–001 · Version 1.0 · 5 December 2026**

**Status** Proposed implementation baseline

# 1. Scope and design rules

This SSD defines the platform contracts used by the ten engines in AGIRCP–VIS–PLT–001. AGIRCP–SSD–PKG–001 defines the first delivery against them. The separate Engine 1 SSD owns legal-corpus ingestion, classification, search and treatment. In each SSD, “shall” identifies a proposed implementation requirement.

**PLT-01 — One identity and active case context.** Authenticate once. The user shall see all permitted cases and upcoming items, then select one case and acting capacity for case work. Display debtor, case reference and capacity on every case screen. Persist each draft in its origin case. Links shall carry the explicit case reference and destination, with access checks at open time.

**PLT-02 — Clear ownership.** The platform owns identity, invitations, cases, proceedings, permissions, document versions, calendar entries, notifications, entitlements and audit. An engine owns its domain records. An engine consumes another engine's approved records through scoped commands, read contracts or events. Shared technical services cannot change legal authority.

**PLT-03 — Deployment baseline.** Prefer a modular application and independently scalable background workers. Use a relational system of record, private object storage and a durable queue fed by a transactional outbox. Reuse existing AGCSCM infrastructure only if the code review proves policy boundaries and deployment compatibility. Select the concrete stack during repository reconnaissance and record the reasons.

**PLT-04 — Evidence and rules.** Retain source, effective date, version and reviewer for a fact relied upon in a legal process. Keep evidence, derived calculations and professional approvals separately traceable. Send uncertain or unsupported legal cases to review. Rule administration shall be effective-dated, auditable and independent of everyday meeting administration.

**System flow.** User → authenticated interface → case and capacity policy → domain request → authoritative transaction and audit → durable event → calendar, notification and reporting projections.

# 2. Account, case and subscription model

**Identity.** User has user_id, verified contact, status and identity-provider subject. Organisation has organisation_id, name, status and billing account reference. OrganisationMembership records administrative capabilities and effective dates. Use MFA for privileged accounts and require an approved identity provider and recovery route before production.

**Case.** case_id is opaque and stable. The case record contains owner organisation, debtor reference, stage, internal reference, start date, status and provenance. Proceeding carries proceeding_id, linked case_id, forum, bench, docket raw and normalised, type, filing and decision dates where known, and related proceeding IDs. Multiple dockets or appeals may attach to the same case. Restrict merge and linking to an authorised review with audit and stable redirects where applicable.

**Access grant.** CaseAssignment stores case_id, user_id, role, represented_party_id where relevant, scope, authority evidence, effective start/end, approval and state. PartyLink identifies the debtor, creditor, professional or applicant context. Document audience grants can narrow or explicitly extend an authorised audience as permitted by case policy. Preserve the capacity claimed at the time of an action.

**Invitations and handover.** An authorised inviter proposes a scoped assignment. Bind a time-limited, single-use invitation to the verified intended identity. Accept atomically and log acceptance and grant. For handovers, verify the appointment evidence, end or revise predecessor rights, assign active tasks and preserve the historical record. Access changes shall apply to sessions, previews, search and downloads.

**Entitlements.** Subscription records payer, plan, lifecycle state and renewal date. Entitlement identifies feature, organisation or case coverage, effective dates and limits. Invitation and appointment remain authoritative for legal participation. Support active, grace, restricted and ended commercial states with a configured records-access route. Day-one pilot may use manually configured subscriptions. Later billing webhooks shall be authenticated and idempotent.

**Access evaluation.** Require authenticated identity, permitted case assignment and action capability, resource audience and applicable entitlement. Resolve acting capacity server-side. Deny access where authorisation is ambiguous, particularly for acting as counsel to different parties. Use response shapes that avoid exposing existence of restricted records.

# 3. Shared services and data contracts

**Documents.** Document records owner engine, case, audience and retention class. DocumentVersion stores artifact ID, hash, author, source, document state and supersedes ID. Scan new files and issue short-lived download access after a scope check. Approvals bind to immutable content and version. A draft change invalidates earlier approval for publication; sanctioned corrections add a version and preserve the issued artifact.

**Calendar.** CalendarEvent uses case_id, proceeding_id where relevant, type, stage, start/end, timezone, audience, schedule version and source. Types include COC_MEETING, TRIBUNAL_HEARING and DEADLINE. Record official link and provider link under separate fields and controls. Distinguish a proposed or unverified listing from a verified date. Record change, cancellation and adjournment without losing the earlier schedule.

**Tasks and notifications.** Action stores source object/version, owner, due date, completion evidence, status and optional reviewer. Inbox notifications and emails carry scope-safe metadata and link to the workspace. Recheck recipient permissions at dispatch and on opening. Deduplicate delivery by event, recipient and purpose. An approved action retains its source even when meeting or case ownership changes.

**Audit.** AuditEvent includes actor, acting capacity, case, target, action, event time, request correlation ID, reason and relevant old/new version or hash. Restrict audit exports. Prevent ordinary application roles from changing audit history. Record publishing, approval, denied privileged attempts, rights changes, exports and sensitive document actions under an approved policy.

**Rules.** RuleSetVersion holds process route, instrument and provision reference, source evidence, effective bounds, transition conditions, parameter schema and Legal approval. A RuleEvaluation records fact snapshot, time, applied version, result and explanation. Support satisfied, unsatisfied, review required and unsupported results. Persist separate facts for attendance, voting eligibility, vote weight and outcome.

**Records handling.** Keep recordings and working transcripts under separate access and retention classes. Apply a legal hold before deletion. Restrict exports and prohibit unapproved transfer of live case documents to coding or AI tools. An optional AI feature shall use approved inputs and preserve the source and reviewer of accepted text.

# 4. APIs, events and engine connections

**API design.** Use authenticated JSON over HTTPS under /v1 with OpenAPI contracts. Derive the actor and case grant server-side. Use explicit acting capacity references for case writes. Provide scoped cursor pagination. Use idempotency keys on create and dispatch, and If-Match for competing edits. Return structured errors with stable code and correlation ID. Log meaningful effects once.

**Foundation routes.** GET /v1/me/cases and GET /v1/me/upcoming return scoped portfolio views. POST /v1/cases creates an authorised case. POST /v1/cases/{caseId}/invitations proposes grants. POST /v1/invitations/{token}/accept resolves a verified invitation through a protected route. GET /v1/cases/{caseId}/calendar returns visible events. Case records, document access and audit have distinct capabilities.

**Events.** Publish case.assignment.changed, proceeding.updated, document.version.issued, calendar.event.changed, coc.decision.recorded, action.assigned and entitlement.changed. Include eventId, schemaVersion, aggregateId/version, event time and routing scope. Avoid sending private content in event payloads. Support at-least-once delivery, consumer deduplication, retry, dead-letter and controlled replay.

**Integration ownership.** Engines 2 and 3 use the case link and respective party workspaces for pre-admission activity. Engine 4 manages CIRP operations. Engine 5 owns approved creditor and voting-share snapshots once available. Engine 6 consumes a specific snapshot version and owns meeting, proceedings and decision records. Engine 7 owns applicant diligence and submissions. Engines 8–10 consume approved references and publish their transaction, liquidation or monitoring state in their own domains.

**Engine 1 interface.** Consume stable decision and passage IDs, source provenance and reviewed treatment. Attach a versioned citation package to a matter or pleading. Keep tenant matter material in the matter workspace. Approval and reapproval rules for filing remain the responsibility of the petition and response workflows.

**Provider boundaries.** Meeting provider owns video connectivity and supplies artefact evidence. AGIRCP owns proceedings, notices and minutes. A licensed voting provider, if used, supplies verifiable vote evidence. The tribunal owns hearing entry and its official orders. Integrations have an approved manual route, explicit failure state and reconciliation before the record is treated as complete.

# 5. Security, operation and release gates

**Isolation and confidentiality.** Enforce scoped queries before filtering results into lists, counts, exports, notification digests or search. Keep confidential recordings private and apply the most restrictive item audience where needed. Derive policy for signed links from current assignment. Rotate secrets and use separate development, test and production accounts and environments. Keep live data out of developer prompts and fixtures.

**Operational checks.** Observe error rate, latency, queue lag, failed delivery, stale hearing checks, pending rule reviews, provider reconnection and access anomalies. Establish measurable availability and recovery objectives before live deployment. Run a recovery test that proves permissions, document versions and audit references are intact. Document runbooks for wrong-party sharing, missing vote evidence, provider outage, failed notice dispatch and corrected minutes.

**Interoperability and change.** Take schema changes through forward migration and a rollback or repair plan. Maintain stable IDs and versioned events. Ship behind feature switches per organisation or case where practical. Review code for effects on other engines and confirm release-state changes with the product owner.

**Platform acceptance.** The same user sees the appropriate cases and capacities, while a second tenant cannot discover them by listing or direct URL. Invitations expire, cannot be replayed and cannot be accepted by a different identity. A case switch cannot move or expose a draft. Revoked access is denied across views, searches, notifications and downloads within the documented access design. Audit links all approval and publication events. Replaying a request or callback creates no duplicate effective record.

**Handoff and release owners.** Product owns scope and workflow acceptance. Legal and the pilot RP own rule and operational validation. Engineering owns security implementation, migrations, API contract and tests. Security approves isolation and recovery evidence. Deliver a runnable test setup, migrations, synthetic fixtures, contract examples, acceptance results and operating instructions with each package.

**Document precedence.** Use the Vision for scope, this SSD for shared contracts and Package 01 for the assigned workflows and tests. Record conflicts and agreed amendments in the repository decision log. Treat the AGCSCM requirements as reuse references rather than AGIRCP legal rules. [<u>AGCSCM revised SRS</u>](https://docs.google.com/document/d/1eUW95woQonPw0Mf65m5KDjefkZxrqub5/edit)
