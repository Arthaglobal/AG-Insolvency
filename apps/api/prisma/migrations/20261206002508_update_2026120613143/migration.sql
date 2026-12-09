-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "PufeKind" AS ENUM ('PREFERENTIAL', 'UNDERVALUED', 'FRAUDULENT', 'EXTORTIONATE');

-- CreateEnum
CREATE TYPE "PufeStatus" AS ENUM ('SUSPECTED', 'UNDER_REVIEW', 'DETERMINED', 'APPLICATION_FILED', 'ORDERED', 'DROPPED');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('RECEIVED', 'COMPLIANT', 'NON_COMPLIANT', 'PUT_TO_VOTE', 'APPROVED_BY_COC', 'REJECTED_BY_COC', 'SUBMITTED_TO_AA', 'APPROVED_BY_AA', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SectionAudience" AS ENUM ('TEAM', 'PARTICIPANTS', 'RESOLUTION_APPLICANTS');

-- CreateEnum
CREATE TYPE "ContactFolder" AS ENUM ('DIRECTORS', 'OPERATIONAL_CREDITORS', 'FINANCIAL_CREDITORS', 'ADVOCATES', 'RESOLUTION_APPLICANTS', 'OTHERS');

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "opening_cash" DECIMAL(18,2),
ADD COLUMN     "opening_cash_as_on" DATE,
ADD COLUMN     "sector" TEXT;

-- CreateTable
CREATE TABLE "case_milestones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "pack_version" INTEGER NOT NULL,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'PENDING',
    "due_on" DATE,
    "done_on" DATE,
    "owner_user_id" UUID,
    "owner_name" TEXT,
    "evidence" TEXT,
    "note" TEXT,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "avoidance_transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "kind" "PufeKind" NOT NULL,
    "counterparty" TEXT NOT NULL,
    "related_party" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(16,2),
    "transaction_on" DATE,
    "status" "PufeStatus" NOT NULL DEFAULT 'SUSPECTED',
    "auditor_name" TEXT,
    "opinion_on" DATE,
    "determination_on" DATE,
    "application_ref" TEXT,
    "application_on" DATE,
    "order_ref" TEXT,
    "order_on" DATE,
    "evidence_doc_ids" JSONB,
    "dropped_reason" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "avoidance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resolution_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "applicant_name" TEXT NOT NULL,
    "applicant_party_id" UUID,
    "received_on" DATE NOT NULL,
    "plan_value" DECIMAL(16,2),
    "status" "PlanStatus" NOT NULL DEFAULT 'RECEIVED',
    "compliance_note" TEXT,
    "decision_id" UUID,
    "order_ref" TEXT,
    "order_on" DATE,
    "document_id" UUID,
    "notes" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "resolution_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_sections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 100,
    "audience" "SectionAudience" NOT NULL DEFAULT 'TEAM',
    "body" TEXT NOT NULL DEFAULT '',
    "table" JSONB,
    "document_ids" JSONB,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporate_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "folder" "ContactFolder" NOT NULL,
    "name" TEXT NOT NULL,
    "organisation" TEXT,
    "designation" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "party_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_years" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "revenue" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "ebitda" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "pat" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "net_worth" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total_debt" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "finance_cost" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "receivables" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "inventory" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "payables" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "cash_and_bank" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "related_party_outflow" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "source" TEXT,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "financial_years_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cashflow_weeks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "week_start" DATE NOT NULL,
    "receipts" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "wages" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "power" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "statutory" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "critical_vendors" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "other_outflow" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "interim_finance_in" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cashflow_weeks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operations_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "week_ending" DATE NOT NULL,
    "production" TEXT,
    "sales" TEXT,
    "cash_position" TEXT,
    "headcount" INTEGER,
    "issues" TEXT,
    "decisions" TEXT,
    "author_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operations_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_laws" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "forum" TEXT NOT NULL,
    "order_date" DATE NOT NULL,
    "subject" TEXT NOT NULL,
    "parties" TEXT,
    "case_no" TEXT,
    "remarks" TEXT,
    "pdf_url" TEXT,
    "pdf_size_kb" INTEGER,
    "sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source_page" TEXT NOT NULL,
    "storage_key" TEXT,
    "sha256" TEXT,
    "fetched_at" TIMESTAMPTZ(3),
    "headnote" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "starred" BOOLEAN NOT NULL DEFAULT false,
    "noted_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_laws_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_law_crawls" (
    "forum" TEXT NOT NULL,
    "next_page" INTEGER NOT NULL DEFAULT 1,
    "complete" BOOLEAN NOT NULL DEFAULT false,
    "last_run_at" TIMESTAMPTZ(3),
    "last_run_pages" INTEGER NOT NULL DEFAULT 0,
    "last_run_new" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "total_indexed" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_law_crawls_pkey" PRIMARY KEY ("forum")
);

-- CreateIndex
CREATE UNIQUE INDEX "case_milestones_case_id_key_key" ON "case_milestones"("case_id", "key");

-- CreateIndex
CREATE INDEX "avoidance_transactions_case_id_status_idx" ON "avoidance_transactions"("case_id", "status");

-- CreateIndex
CREATE INDEX "resolution_plans_case_id_status_idx" ON "resolution_plans"("case_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_sections_case_id_key_key" ON "corporate_sections"("case_id", "key");

-- CreateIndex
CREATE INDEX "case_contacts_case_id_folder_idx" ON "case_contacts"("case_id", "folder");

-- CreateIndex
CREATE UNIQUE INDEX "financial_years_case_id_fy_key" ON "financial_years"("case_id", "fy");

-- CreateIndex
CREATE UNIQUE INDEX "cashflow_weeks_case_id_week_start_key" ON "cashflow_weeks"("case_id", "week_start");

-- CreateIndex
CREATE UNIQUE INDEX "operations_reviews_case_id_week_ending_key" ON "operations_reviews"("case_id", "week_ending");

-- CreateIndex
CREATE INDEX "case_laws_forum_order_date_idx" ON "case_laws"("forum", "order_date");

-- CreateIndex
CREATE INDEX "case_laws_pdf_url_idx" ON "case_laws"("pdf_url");

-- CreateIndex
CREATE UNIQUE INDEX "case_laws_forum_order_date_subject_key" ON "case_laws"("forum", "order_date", "subject");
