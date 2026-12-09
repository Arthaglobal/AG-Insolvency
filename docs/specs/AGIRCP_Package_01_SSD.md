## Case Workspace and CoC Meetings

**AGIRCP–SSD–PKG–001 · Version 1.0 · 5 December 2026**

**Audience** Developers, product owner, pilot RP and Legal reviewer

**Status** Build brief for a controlled pilot

# 1. Assignment and implementation sequence

Build a vertical slice for one conventional CIRP case. The user signs in, chooses an assigned case, imports an approved creditor register, prepares and holds a CoC meeting, records its outcomes, circulates and authenticates minutes through the approved workflow, assigns follow-up actions and opens the official hearing route from the case calendar.

**P01 — Foundation.** Case switcher, invitations and acting capacities, restricted document storage, test subscription entitlements, audit and calendar. The portfolio accepts multiple assigned cases. Each editing workspace works on one case.

**P02 — Meeting preparation and proceedings.** Reviewed creditor snapshot, notice pack, versioned dispatch, in-person or approved remote coordination, attendance intervals, quorum checks and item-level records. Build a manual provider route first and add one tested meeting adapter where credentials and licences are available.

**P03 — Decisions, minutes and follow-up.** Capture votes in the approved mode, including reviewed import from an approved external route where required. Produce decision and minutes records, an Action Taken Report and case actions. Add tribunal hearing entry, official link handoff and order follow-up.

**Later packages.** Claims adjudication, filing submission, automated tribunal ingestion, advanced billing, new statutory e-voting infrastructure and AI minutes from live recordings are later capabilities. The pilot shall support only explicitly reviewed legal routes and policies. Approved manual inputs support end-to-end testing while provider integration work proceeds.

**Start inputs.** Obtain available AGCSCM repository and module references, a synthetic or anonymised case, an approved notice template or fixture, a voting snapshot and a practising RP/Legal reviewer. Use synthetic rules to exercise behaviour until the production rule pack is signed off. Use the companion platform SSD for access, audit, document and API conventions.

# 2. AGCSCM reuse map and developer instructions

**REUSE-01 — Meeting planner and agenda pack.** Reuse specification patterns for schedule, agenda item, attachments, maker/reviewer approval and locked notice versions. Map company to AGIRCP case and body to CoC, with active capacity and item-level case visibility. Verify existing templates and route every notice through the AGIRCP template.

**REUSE-02 — Communications and provider adapters.** Reuse dispatch ledger, change notifications, Teams or Zoom organiser connection, controlled join routing and retry/reconciliation patterns where available. Use the RP's authorised subscriber account. Prove licence, tenant authorization and least-privilege scopes for the selected pilot provider. Keep sensitive papers in the case vault and host credentials out of attendee views.

**REUSE-03 — Proceedings and approvals.** Reuse attendance intervals, reconnection handling, item review states, evidence attachments and minutes correction patterns. Replace AGCSCM corporate legal rules with a distinct effective-dated CoC ruleset. Use the creditor snapshot and separate participation from eligibility and voting weight.

**REUSE-04 — Decisions and action tracking.** Carry forward the AGCSCM pattern linking a decision to owners, deadlines, evidence and verification. Add case and visibility controls, evidence of decision authority and a dated Action Taken Report for the next approved pack.

**REUSE-05 — Audit and exports.** Reuse tests or infrastructure that prove immutable publication, version history and export access. Revalidate all access paths against role, case, represented party and item visibility. Keep AGCSCM and AGIRCP customer data separate.

**Repository task for Claude.** Inventory concrete modules, versions, owners, dependencies and tests before copying code. Classify each feature as direct reuse, shared abstraction, adaptation or new build. Record the relevant paths and acceptance evidence in the handoff. Reuse design and tests when code is unavailable. Confirm the integration can be disabled independently of the manual meeting workflow.

**Reference documents.** Use the earlier Meetings Module Specification for workflow lineage and the revised PRD/SRS v2.0 as the principal reuse reference. [<u>Meetings specification</u>](https://docs.google.com/document/d/1noQZObu3Sb9Hn3HCmgU0QbhJ4AGmyuAg/edit) · [<u>AGCSCM PRD v2.0</u>](https://docs.google.com/document/d/1cdUDZgiUrLnxoeZ41WSpOcP7eent6zVT/edit) · [<u>AGCSCM SRS v2.0</u>](https://docs.google.com/document/d/1eUW95woQonPw0Mf65m5KDjefkZxrqub5/edit)

# 3. Screens, capacities and case setup

**SC-01 — Sign-in and My Cases.** Show assigned cases, active role, next authorised event and task summary. Add Upcoming, with filters for case and event type. On opening or switching a case, show the debtor, internal reference, proceeding and acting capacity. Preserve an unfinished draft in its original case. Expired or inaccessible links return a safe status with a way back to My Cases.

**SC-02 — Case setup and access.** The case administrator enters debtor, process stage, appointment details, docket and bench, with source evidence and effective dates. The appointed RP or designated grant reviewer approves case invitations. Case access and subscription entitlement have distinct displays. A handover retains historical actions and revokes obsolete grants.

**SC-03 — Register and capabilities.** Import a CSV or editable tabular manifest through a preview. Show duplicates, invalid formats, missing evidence and mismatched totals under the approved policy. The RP confirms the version used for an agenda or vote. Grant item-specific attendance, paper access and voting separately. Cases without a valid approved snapshot can be drafted but cannot finalise a dependent result.

**SC-04 — Case calendar.** List CoC and tribunal events distinctly. Show prior schedule versions, source and verification status, local timezone, join action and relevant due dates. Separate notice issuance, scheduling and provider provisioning states so a working link cannot imply lawful notice.

**SC-05 — Meeting console.** Provide Overview, Notice and Papers, Proceedings, Voting, Minutes, and Actions. Show per-item audience and pending validation. Make defects and exceptions visible to the RP. Give invitees a limited view of their authorised material and actions.

**Access matrix.** RP/IRP acts within verified authority and approves register, notices and proceedings where authorised. Case coordinator prepares drafts and records delivery. A financial creditor or representative sees entitled materials and votes only under the approved eligibility snapshot. Operational creditors and suspended directors see and attend where authorised, with privileges granted separately. Counsel sees the appointing party's authorised workspace and can act for that party only where authorised. Product support gets time-limited, audited support access. A billing administrator does not acquire case authority through payment.

# 4. Meeting preparation and proceedings

**COC-01 — Register import.** Save original file hash, upload and reviewer, line-level results, source or authority and effective date. Use stable party and representation references and fixed-precision decimal weights. Validate totals and permitted rounding under the active rule pack. Approving a new version shall not alter a past vote snapshot.

**COC-02 — Schedule and issue.** Capture case, meeting series, sitting, convenor, mode, date/time, venue, agenda and pack. Compute the notice route from the approved rules and record explanation. A reviewed exception requires authority and evidence. Approval pins the pack bytes, recipient list and version. Dispatch writes one intent per recipient and records each attempt, result and fallback evidence. A material change after issue creates a new version and review of recirculation.

**COC-03 — Join and attendance.** Allow manual verified venue/link and an approved provider route. Confirm authorised user identity and capacity, record join/leave intervals and reconcile provider observations. Reconnection adds an interval, not another attendee. Capture item restrictions and attendance evidence. An ambiguous identity enters review. A joining or voting restriction on one agenda item is applied to the item's interface and exports.

**COC-04 — Quorum and sittings.** Evaluate attendance and quorum at the required decision points under the approved rule pack, including relevant departures or interruptions. If prerequisites fail, record the event and require adjudication or an authorised continuation before finalising an affected decision. Keep a linked sitting record for adjournment with its own schedule, notice, proceedings and results.

**COC-05 — Rule pack release.** Legal verifies the operative Code, applicable CIRP regulations, amendments and effective dates, plus any relevant case order. Create an explicit matrix for call and notice, recipients, attendance, quorum, representational capacity, voting denominators and thresholds, windows and extensions, minutes and circulation. Attach source, effective date, supported scenarios and tests to each rule. Select the version by process route and governing date. An unknown or unsupported route remains review-required. [<u>IBC legal framework</u>](https://ibbi.gov.in/legal-framework/act) · [<u>IBBI regulations</u>](https://ibbi.gov.in/legal-framework/regulations)

# 5. Voting, minutes and tribunal handoff

**COC-06 — Vote and outcome.** Pin resolution wording, eligible voters, representational authority, weights, denominator, policy and timing. Store affirmative, negative, abstained, absent, invalid and pending separately as applicable. Separate live proceedings from subsequent approved voting windows. Enforce authoritative cutoff, clock, permitted corrections and one effective vote per entitlement and resolution under the approved route. An authorised result import records provider or original evidence, integrity checks and reviewer. Incomplete evidence, weight conflicts or unsupported calculations hold outcome in review.

**COC-07 — Minutes and actions.** Draft, review, circulate and authenticate in the sequence prescribed by the selected route. Keep timestamps, approver, authority and signing evidence. Support a circulation artifact and a later reviewed result where timing requires them. Pin signed or authenticated bytes. Corrections append a reviewed addendum or replacement version with linkage and reason. Record each approved decision, accountable owner, due date and evidence requirement. The Action Taken Report is an as-of snapshot linked to the next approved pack.

**TRB-01 — Official hearing entry.** An authorised coordinator enters forum, bench, case number, listing date/time, item number, mode, official source URL and verified joining instructions. Where available link to the cause list and any supplementary notice. Record checked by/at. If rescheduled, supersede the old event and notify affected users. The join action opens the verified external route. Keep unverified, link-unavailable and physical-only states actionable.

**TRB-02 — Hearing follow-up.** An authorised advocate records hearing notes with the correct party audience, attaches an order with source and date, and creates tasks or a further event. Keep the advocate's note separate from the official order. Opening a hearing link shall never mark an appearance or hearing as completed. [<u>NCLT VC links</u>](https://nclt.gov.in/vc-links) · [<u>NCLAT VC instructions</u>](https://nclat.nic.in/downloads/sop-vc)

**Failure handling.** Retry delivery or provider provisioning through safe reconciliation. Preserve evidence if the external service is unavailable and keep the RP able to proceed through an authorised manual method. Restrict recordings and transcripts by policy, with no automatic recording or import in the pilot by default.

# 6. Domain data, state and APIs

**Core records.** CreditorRegisterVersion includes case_id, source_hash, effective_at, approved_by/at and status. CreditorEntitlement links party, representation evidence, capacity, meeting access, vote eligibility, weight and version. MeetingSeries and Sitting capture CoC identifier, mode, schedule, timezone, provider reference and supersession. AgendaItemVersion holds wording, purpose, restricted audience, sources and selected rule context.

**Evidence records.** NoticePackVersion pins sitting, item versions, artifact hashes, recipients and approval. DispatchAttempt stores channel, time, provider receipt and result. AttendanceInterval stores identity/capacity, start/end, item scope and reconciler. RuleEvaluation stores facts, version and outcome. Ballot and VoteResult store eligible snapshot, route, timing, imported evidence where relevant and reviewed aggregates.

**Decisions and hearing records.** Decision references the sitting, resolution wording, rule and final evidence. MinutesVersion records state, approval, version and artifact references. HearingVersion records proceeding, item number, official source, instructions and verification. Action links the decision or order version, scope, owner and deadline.

**State machines.** Meeting draft → review → approved for notice → issued → in session → held, adjourned or cancelled. Minutes and voting progress independently: minutes draft → review → circulated/authenticated as applicable → locked. Vote prepared → authorised window or reviewed import → reconciled → confirmed. A permissioned correction supersedes the published version while preserving earlier evidence. Do not equate a closed video call with a closed proceeding.

**Routes under /v1/cases/{caseId}.** POST /creditor-registers/import stages a manifest. POST /creditor-registers/{id}/approve seals a version. POST /meetings creates a series and first sitting. POST /meetings/{id}/notice-versions/{versionId}/issue dispatches the pinned pack. POST /sittings/{id}/attendance records evidence. POST /sittings/{id}/items/{itemId}/votes supports approved input. POST /sittings/{id}/minutes/{versionId}/authenticate binds authority to bytes. POST /hearings creates a versioned hearing.

**Write controls.** Use platform authentication, role and audience checks, idempotency keys and optimistic concurrency. Return job IDs for asynchronous dispatch and visible error states with repair actions. Never finalise by selecting only the latest register or latest document when an earlier approved version is pinned.

# 7. Pilot fixtures and acceptance tests

**Fixture.** Use two fictitious cases. In the primary case assign one RP, a coordinator, two eligible creditor representatives, an invited suspended director, an operational creditor participant and counsel for different appointing parties. Include a separate case and a non-member. For automated tests, use illustrative weights of 60 and 40 and explicitly synthetic rule parameters. Label these fixtures as test data.

**AT-01 · Case access.** Log in as a multi-case advocate. Switch between permitted cases and capacities. Attempt another party's draft, URL, attachment, search entry and calendar notification. Expect correct scoped results and denied discovery. A switched case shall not receive the prior case's draft.

**AT-02 · Register and notices.** Reject malformed or duplicate import rows. Approve a corrected snapshot and issue a pack. Replay dispatch and simulate a transient failure. Expect one effective issue record and traceable attempts. Change agenda wording and confirm a new approval and controlled recirculation with the original pack retrievable.

**AT-03 · Attendance and votes.** Permit the invited director to view authorised papers without a vote in the fixture. A reconnect records a new interval for the same capacity. Simulate departure and recusal, and recalculate the applicable quorum. Confirm an ineligible vote is rejected, a replay cannot double-count, and an unresolved denominator blocks finalisation. Verify fixed-precision tally against the synthetic rule data.

**AT-04 · Decisions and minutes.** Record an authorised decision and resolve any late result. Authenticate, lock and attempt an unauthorised edit. Expect immutable bytes and an approved correction path. Generate an Action Taken Report with sources, open actions and an as-of date.

**AT-05 · Provider and tribunal.** Simulate failed meeting provisioning after a timeout and reconcile without duplicate meetings. Test verified manual fallback. Update an official hearing listing and ensure authorised recipients receive the corrected link. Clicking Join shall never assert appearance.

**AT-06 · Handover and recovery.** Change RP and revoke an obsolete grant. Verify denial across direct and indirect paths, preserve historic approvals, and reassign open actions. Restore a test backup and verify roles, document hashes, audit links and replay evidence. Product, Legal, the pilot RP and Engineering review results and unresolved exceptions before enabling live case use.

# 8. Developer milestones and completion evidence

**M0 — Inspect and agree.** Record repository structure, existing AGCSCM code candidates and approval owners. Baseline screen map, data model, rule fixtures, acceptance data and manual fallback. Agree provider choice, pilot environment and initial security and recovery targets. Scope decisions go in the repository decision log.

**M1 — Case slice.** Deliver sign-in, case and proceedings, role visibility, invitations, document vault, calendar and minimum entitlement. Demonstrate cross-case workflow and AT-01. Keep case fixtures repeatable and review isolation before adding live data.

**M2 — Meeting slice.** Add register validation, notice/pack approval and dispatch, attendance and decisions. Demonstrate AT-02 and AT-03 with synthetic rules, then replay them with approved pilot rules. Reconcile one disconnect scenario and one adjourned sitting.

**M3 — Follow-up and pilot.** Add minutes authentication, actions and tribunal handoff, then the selected provider adapter if ready. Demonstrate AT-04 through AT-06. Run the full pilot with the RP and one permitted invitee from each relevant role. Track the availability of manual or authorised integration routes as an explicit release decision.

**Developer handback.** Provide readable source, migrations, configuration instructions, versioned API schema and sample requests, seeded test accounts, test results and provider/runbook notes. Show where AGCSCM source was reused or adapted, including relevant paths and licence or account dependencies. List unresolved decisions, tests skipped and any limitations affecting pilot use.

**Instructions for Claude.** Read the platform Vision, Platform SSD and this package before changing code. Inspect the repository and reuse proven existing components. Implement in milestone order with small reviewable changes. Use approved fixtures and avoid live case material in prompts or logs. Keep legal rule fixtures versioned and separate from reusable meeting components. Record implementation decisions and test every package through its normal entry points.

**Definition of done.** The pilot RP completes the end-to-end case scenario. Applicable acceptance tests pass with review evidence. Every material decision is linked to its authority, inputs and approver. The chosen meeting and voting paths are authorised. Restricted material stays within its permitted audience during normal use, retries, handovers and recovery.
