-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('PLATFORM_ADMIN');

-- CreateEnum
CREATE TYPE "OrgKind" AS ENUM ('IP_PRACTICE', 'CREDITOR', 'LAW_FIRM', 'OTHER');

-- CreateEnum
CREATE TYPE "ProcessRoute" AS ENUM ('CIRP', 'PPIRP', 'LIQUIDATION', 'VOLUNTARY_LIQUIDATION', 'PRE_ADMISSION');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('ACTIVE', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Forum" AS ENUM ('NCLT', 'NCLAT', 'SUPREME_COURT', 'HIGH_COURT', 'DRT', 'OTHER');

-- CreateEnum
CREATE TYPE "PartyKind" AS ENUM ('CORPORATE_DEBTOR', 'FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'RESOLUTION_APPLICANT', 'OTHER');

-- CreateEnum
CREATE TYPE "Capacity" AS ENUM ('IRP', 'RP', 'LIQUIDATOR', 'COORDINATOR', 'FINANCIAL_CREDITOR', 'OPERATIONAL_CREDITOR', 'SUSPENDED_DIRECTOR', 'COUNSEL', 'RESOLUTION_APPLICANT', 'SUPPORT');

-- CreateEnum
CREATE TYPE "AssignmentState" AS ENUM ('PROPOSED', 'ACTIVE', 'ENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "InvitationState" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Audience" AS ENUM ('TEAM', 'PARTICIPANTS', 'PARTY');

-- CreateEnum
CREATE TYPE "DocumentSource" AS ENUM ('UPLOAD', 'IBBI');

-- CreateEnum
CREATE TYPE "Verification" AS ENUM ('UNVERIFIED', 'IBBI_COPY', 'ISSUER_MATCHED');

-- CreateEnum
CREATE TYPE "ScanVerdict" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('COC_MEETING', 'TRIBUNAL_HEARING', 'DEADLINE', 'OTHER');

-- CreateEnum
CREATE TYPE "EventState" AS ENUM ('PROPOSED', 'VERIFIED', 'LINK_UNAVAILABLE', 'PHYSICAL_ONLY', 'CANCELLED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "RegisterStatus" AS ENUM ('DRAFT', 'APPROVED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'APPROVED_FOR_NOTICE', 'ISSUED', 'IN_SESSION', 'HELD', 'ADJOURNED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MeetingMode" AS ENUM ('IN_PERSON', 'VIDEO', 'HYBRID');

-- CreateEnum
CREATE TYPE "NoticeStatus" AS ENUM ('DRAFT', 'APPROVED', 'ISSUED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "DispatchStatus" AS ENUM ('INTENDED', 'SENT', 'FAILED', 'DELIVERED_MANUALLY');

-- CreateEnum
CREATE TYPE "ResolutionStatus" AS ENUM ('PREPARED', 'OPEN', 'CLOSED', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "BallotChoice" AS ENUM ('FOR', 'AGAINST', 'ABSTAIN');

-- CreateEnum
CREATE TYPE "MinutesStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CIRCULATED', 'AUTHENTICATED', 'LOCKED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ActionStatus" AS ENUM ('OPEN', 'DONE', 'DROPPED');

-- CreateTable
CREATE TABLE "app_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" TEXT NOT NULL,
    "cognito_sub" TEXT,
    "full_name" TEXT NOT NULL,
    "ibbi_reg_no" TEXT,
    "platform_role" "PlatformRole",
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organisations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "kind" "OrgKind" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_members" (
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "is_admin" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "org_members_pkey" PRIMARY KEY ("org_id","user_id")
);

-- CreateTable
CREATE TABLE "cases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_org_id" UUID NOT NULL,
    "debtor_name" TEXT NOT NULL,
    "debtor_cin" TEXT,
    "internal_ref" TEXT NOT NULL,
    "route" "ProcessRoute" NOT NULL,
    "status" "CaseStatus" NOT NULL DEFAULT 'ACTIVE',
    "commencement_date" DATE,
    "provenance" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proceedings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "forum" "Forum" NOT NULL,
    "bench" TEXT,
    "docket_raw" TEXT NOT NULL,
    "docket_normalised" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "filed_on" DATE,
    "decided_on" DATE,
    "parent_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proceedings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parties" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "kind" "PartyKind" NOT NULL,
    "name" TEXT NOT NULL,
    "identifier" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "capacity" "Capacity" NOT NULL,
    "represented_party_id" UUID,
    "authority_note" TEXT NOT NULL,
    "authority_doc_id" UUID,
    "effective_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "effective_to" TIMESTAMPTZ(3),
    "state" "AssignmentState" NOT NULL,
    "proposed_by" UUID NOT NULL,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "ended_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "capacity" "Capacity" NOT NULL,
    "represented_party_id" UUID,
    "authority_note" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "state" "InvitationState" NOT NULL DEFAULT 'PENDING',
    "invited_by" UUID NOT NULL,
    "pre_approved_by" UUID,
    "accepted_by" UUID,
    "accepted_at" TIMESTAMPTZ(3),
    "assignment_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "audience" "Audience" NOT NULL,
    "party_id" UUID,
    "source" "DocumentSource" NOT NULL,
    "source_url" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "scan_verdict" "ScanVerdict" NOT NULL DEFAULT 'PENDING',
    "verification" "Verification" NOT NULL,
    "source_fetched_at" TIMESTAMPTZ(3),
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendar_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "proceeding_id" UUID,
    "type" "EventType" NOT NULL,
    "title" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "audience" "Audience" NOT NULL,
    "party_id" UUID,
    "state" "EventState" NOT NULL,
    "official_url" TEXT,
    "provider_url" TEXT,
    "item_no" TEXT,
    "source" TEXT,
    "checked_by" UUID,
    "checked_at" TIMESTAMPTZ(3),
    "supersedes_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calendar_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ibbi_lookups" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cin" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "case_id" UUID,
    "requested_by" UUID NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "http_status" INTEGER NOT NULL,
    "page_sha256" TEXT,
    "summary" JSONB NOT NULL,

    CONSTRAINT "ibbi_lookups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID,
    "seq" INTEGER NOT NULL,
    "actor_id" UUID,
    "capacity" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "details" JSONB NOT NULL,
    "correlation_id" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "prev_hash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creditor_register_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "source_file_name" TEXT NOT NULL,
    "source_hash" TEXT NOT NULL,
    "status" "RegisterStatus" NOT NULL DEFAULT 'DRAFT',
    "effective_at" DATE NOT NULL,
    "totals" JSONB NOT NULL,
    "issues" JSONB NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creditor_register_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creditor_entitlements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "register_version_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "line" INTEGER NOT NULL,
    "party_ref" TEXT NOT NULL,
    "party_name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "related_party" BOOLEAN NOT NULL,
    "email" TEXT NOT NULL,
    "admitted_amount" DECIMAL(24,4),
    "voting_share" DECIMAL(9,4) NOT NULL,
    "votes" BOOLEAN NOT NULL,
    "evidence_ref" TEXT,

    CONSTRAINT "creditor_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coc_meetings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
    "mode" "MeetingMode" NOT NULL,
    "venue" TEXT,
    "provider_url" TEXT,
    "status" "MeetingStatus" NOT NULL DEFAULT 'DRAFT',
    "short_notice_approval" TEXT,
    "calendar_event_id" UUID,
    "adjourned_to_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coc_meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coc_agenda_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meeting_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "wording" TEXT NOT NULL,
    "resolution_class" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "coc_agenda_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notice_pack_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meeting_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "NoticeStatus" NOT NULL DEFAULT 'DRAFT',
    "register_version_id" UUID NOT NULL,
    "rule_pack_id" TEXT NOT NULL,
    "rule_pack_version" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "papers" JSONB NOT NULL,
    "recipients" JSONB NOT NULL,
    "notice_check" JSONB NOT NULL,
    "pack_hash" TEXT NOT NULL,
    "approved_by" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "issued_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notice_pack_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispatch_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "notice_version_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "party_ref" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" "DispatchStatus" NOT NULL,
    "receipt" TEXT,
    "error" TEXT,
    "recorded_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispatch_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_intervals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meeting_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "entitlement_id" UUID NOT NULL,
    "attendee_name" TEXT NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL,
    "left_at" TIMESTAMPTZ(3),
    "source" TEXT NOT NULL,
    "recorded_by" UUID NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_intervals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coc_resolutions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meeting_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "agenda_item_id" UUID NOT NULL,
    "wording" TEXT NOT NULL,
    "resolution_class" TEXT NOT NULL,
    "register_version_id" UUID NOT NULL,
    "rule_pack_id" TEXT NOT NULL,
    "rule_pack_version" INTEGER NOT NULL,
    "opens_at" TIMESTAMPTZ(3) NOT NULL,
    "closes_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "ResolutionStatus" NOT NULL DEFAULT 'PREPARED',
    "outcome" JSONB,
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coc_resolutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ballots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "resolution_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "entitlement_id" UUID NOT NULL,
    "choice" "BallotChoice" NOT NULL,
    "cast_at" TIMESTAMPTZ(3) NOT NULL,
    "replaces_id" UUID,
    "source" TEXT NOT NULL,
    "evidence" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "cast_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ballots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "minutes_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meeting_id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "MinutesStatus" NOT NULL DEFAULT 'DRAFT',
    "body" TEXT NOT NULL,
    "body_hash" TEXT,
    "supersedes_id" UUID,
    "correction_reason" TEXT,
    "prepared_by" UUID NOT NULL,
    "reviewed_by" UUID,
    "circulated_at" TIMESTAMPTZ(3),
    "authenticated_by" UUID,
    "authenticated_at" TIMESTAMPTZ(3),
    "authentication_evidence" TEXT,
    "locked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "minutes_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_actions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" UUID,
    "source_label" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "owner_name" TEXT NOT NULL,
    "owner_user_id" UUID,
    "due_on" DATE NOT NULL,
    "status" "ActionStatus" NOT NULL DEFAULT 'OPEN',
    "evidence_required" BOOLEAN NOT NULL DEFAULT true,
    "evidence" TEXT,
    "completed_on" DATE,
    "completed_by" UUID,
    "dropped_reason" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_users_email_key" ON "app_users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "app_users_cognito_sub_key" ON "app_users"("cognito_sub");

-- CreateIndex
CREATE INDEX "cases_debtor_cin_idx" ON "cases"("debtor_cin");

-- CreateIndex
CREATE UNIQUE INDEX "cases_owner_org_id_internal_ref_key" ON "cases"("owner_org_id", "internal_ref");

-- CreateIndex
CREATE UNIQUE INDEX "proceedings_case_id_forum_docket_normalised_key" ON "proceedings"("case_id", "forum", "docket_normalised");

-- CreateIndex
CREATE INDEX "case_assignments_user_id_state_idx" ON "case_assignments"("user_id", "state");

-- CreateIndex
CREATE INDEX "case_assignments_case_id_state_idx" ON "case_assignments"("case_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_token_hash_key" ON "invitations"("token_hash");

-- CreateIndex
CREATE INDEX "invitations_case_id_state_idx" ON "invitations"("case_id", "state");

-- CreateIndex
CREATE INDEX "documents_case_id_idx" ON "documents"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_version_no_key" ON "document_versions"("document_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "calendar_events_supersedes_id_key" ON "calendar_events"("supersedes_id");

-- CreateIndex
CREATE INDEX "calendar_events_case_id_starts_at_idx" ON "calendar_events"("case_id", "starts_at");

-- CreateIndex
CREATE INDEX "ibbi_lookups_cin_fetched_at_idx" ON "ibbi_lookups"("cin", "fetched_at");

-- CreateIndex
CREATE UNIQUE INDEX "audit_events_case_id_seq_key" ON "audit_events"("case_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "creditor_register_versions_case_id_version_no_key" ON "creditor_register_versions"("case_id", "version_no");

-- CreateIndex
CREATE INDEX "creditor_entitlements_case_id_email_idx" ON "creditor_entitlements"("case_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "creditor_entitlements_register_version_id_party_ref_email_key" ON "creditor_entitlements"("register_version_id", "party_ref", "email");

-- CreateIndex
CREATE UNIQUE INDEX "coc_meetings_adjourned_to_id_key" ON "coc_meetings"("adjourned_to_id");

-- CreateIndex
CREATE UNIQUE INDEX "coc_meetings_case_id_seq_key" ON "coc_meetings"("case_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "coc_agenda_items_meeting_id_seq_key" ON "coc_agenda_items"("meeting_id", "seq");

-- CreateIndex
CREATE UNIQUE INDEX "notice_pack_versions_meeting_id_version_no_key" ON "notice_pack_versions"("meeting_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_attempts_notice_version_id_party_ref_email_key" ON "dispatch_attempts"("notice_version_id", "party_ref", "email");

-- CreateIndex
CREATE INDEX "attendance_intervals_meeting_id_idx" ON "attendance_intervals"("meeting_id");

-- CreateIndex
CREATE UNIQUE INDEX "coc_resolutions_meeting_id_agenda_item_id_key" ON "coc_resolutions"("meeting_id", "agenda_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "ballots_replaces_id_key" ON "ballots"("replaces_id");

-- CreateIndex
CREATE UNIQUE INDEX "ballots_resolution_id_idempotency_key_key" ON "ballots"("resolution_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_versions_supersedes_id_key" ON "minutes_versions"("supersedes_id");

-- CreateIndex
CREATE UNIQUE INDEX "minutes_versions_meeting_id_version_no_key" ON "minutes_versions"("meeting_id", "version_no");

-- CreateIndex
CREATE INDEX "case_actions_case_id_status_idx" ON "case_actions"("case_id", "status");

-- AddForeignKey
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_owner_org_id_fkey" FOREIGN KEY ("owner_org_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proceedings" ADD CONSTRAINT "proceedings_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proceedings" ADD CONSTRAINT "proceedings_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "proceedings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parties" ADD CONSTRAINT "parties_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_proceeding_id_fkey" FOREIGN KEY ("proceeding_id") REFERENCES "proceedings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "calendar_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ibbi_lookups" ADD CONSTRAINT "ibbi_lookups_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creditor_entitlements" ADD CONSTRAINT "creditor_entitlements_register_version_id_fkey" FOREIGN KEY ("register_version_id") REFERENCES "creditor_register_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coc_meetings" ADD CONSTRAINT "coc_meetings_adjourned_to_id_fkey" FOREIGN KEY ("adjourned_to_id") REFERENCES "coc_meetings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coc_agenda_items" ADD CONSTRAINT "coc_agenda_items_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coc_meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notice_pack_versions" ADD CONSTRAINT "notice_pack_versions_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coc_meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispatch_attempts" ADD CONSTRAINT "dispatch_attempts_notice_version_id_fkey" FOREIGN KEY ("notice_version_id") REFERENCES "notice_pack_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_intervals" ADD CONSTRAINT "attendance_intervals_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coc_meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coc_resolutions" ADD CONSTRAINT "coc_resolutions_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "coc_meetings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_resolution_id_fkey" FOREIGN KEY ("resolution_id") REFERENCES "coc_resolutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "minutes_versions" ADD CONSTRAINT "minutes_versions_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "minutes_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
