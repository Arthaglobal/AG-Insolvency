-- CreateEnum
CREATE TYPE "WorkDuty" AS ENUM ('MAKER', 'CHECKER', 'BOTH', 'NONE');

-- CreateEnum
CREATE TYPE "AppointmentRole" AS ENUM ('IRP', 'RP', 'LIQUIDATOR');

-- CreateEnum
CREATE TYPE "AppointeeType" AS ENUM ('INDIVIDUAL', 'IPE');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('IN_OFFICE', 'DEEMED_RP', 'CONFIRMED_AS_RP', 'REPLACED', 'ENDED');

-- CreateEnum
CREATE TYPE "TimelineKind" AS ENUM ('EXTENSION', 'EXCLUSION');

-- CreateEnum
CREATE TYPE "FilingStatus" AS ENUM ('PREPARED', 'CHECKED', 'APPROVED', 'FILED');

-- CreateEnum
CREATE TYPE "CostCategory" AS ENUM ('RP_FEE', 'OFFICE_STAFF', 'REIMBURSEMENT', 'PROFESSIONAL_FEES', 'GOING_CONCERN', 'INTERIM_FINANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "CostStatus" AS ENUM ('PREPARED', 'CHECKED', 'APPROVED', 'RATIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "case_assignments" ADD COLUMN     "rights" JSONB;

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "rp_may_check" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "creditor_register_versions" ADD COLUMN     "checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "checked_by" UUID;

-- AlterTable
ALTER TABLE "notice_pack_versions" ADD COLUMN     "checked_at" TIMESTAMPTZ(3),
ADD COLUMN     "checked_by" UUID;

-- AlterTable
ALTER TABLE "org_members" ADD COLUMN     "duty" "WorkDuty" NOT NULL DEFAULT 'MAKER',
ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "role" "AppointmentRole" NOT NULL,
    "appointee_type" "AppointeeType" NOT NULL,
    "user_id" UUID NOT NULL,
    "ip_name" TEXT NOT NULL,
    "ip_reg_no" TEXT NOT NULL,
    "afa_ref" TEXT,
    "ipe_name" TEXT,
    "ipe_reg_no" TEXT,
    "ipe_org_id" UUID,
    "order_ref" TEXT NOT NULL,
    "order_date" DATE NOT NULL,
    "status" "AppointmentStatus" NOT NULL DEFAULT 'IN_OFFICE',
    "decision_id" UUID,
    "end_order_ref" TEXT,
    "ended_on" DATE,
    "form_three_filed_on" DATE,
    "handover" JSONB,
    "fee_ratification" JSONB,
    "notes" TEXT,
    "previous_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cirp_timeline_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "kind" "TimelineKind" NOT NULL,
    "days" INTEGER NOT NULL,
    "order_ref" TEXT NOT NULL,
    "order_date" DATE NOT NULL,
    "decision_id" UUID,
    "document_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cirp_timeline_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "statutory_filings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "form_code" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "event_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "status" "FilingStatus" NOT NULL DEFAULT 'PREPARED',
    "prepared_by" UUID NOT NULL,
    "checked_by" UUID,
    "approved_by" UUID,
    "filed_on" DATE,
    "ack_ref" TEXT,
    "ack_document_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "statutory_filings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "category" "CostCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "payee" TEXT NOT NULL,
    "period" TEXT,
    "spent_on" DATE NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "gst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "voucher_doc_id" UUID,
    "voucher_ref" TEXT,
    "paid_by_cd" BOOLEAN NOT NULL DEFAULT true,
    "status" "CostStatus" NOT NULL DEFAULT 'PREPARED',
    "prepared_by" UUID NOT NULL,
    "checked_by" UUID,
    "approved_by" UUID,
    "decision_id" UUID,
    "rejected_reason" TEXT,
    "ag_books_ref" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "cost_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appointments_case_id_status_idx" ON "appointments"("case_id", "status");

-- CreateIndex
CREATE INDEX "cirp_timeline_entries_case_id_idx" ON "cirp_timeline_entries"("case_id");

-- CreateIndex
CREATE INDEX "statutory_filings_case_id_status_idx" ON "statutory_filings"("case_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "statutory_filings_case_id_form_code_period_key" ON "statutory_filings"("case_id", "form_code", "period");

-- CreateIndex
CREATE INDEX "cost_entries_case_id_status_idx" ON "cost_entries"("case_id", "status");

-- CreateIndex
CREATE INDEX "cost_entries_case_id_period_idx" ON "cost_entries"("case_id", "period");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
