-- CreateEnum
CREATE TYPE "RaPlanStatus" AS ENUM ('DRAFT', 'SUBMITTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Audience" ADD VALUE 'APPLICANTS';
ALTER TYPE "Audience" ADD VALUE 'PRIVATE';

-- CreateTable
CREATE TABLE "ra_plans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "sections" JSONB NOT NULL,
    "plan_value" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "RaPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "submitted_on" DATE,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ra_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ra_plan_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "sections" JSONB NOT NULL,
    "plan_value" TEXT,
    "reason" TEXT NOT NULL,
    "reason_note" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ra_plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ra_deposits" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "due_on" DATE,
    "paid_on" DATE,
    "reference" TEXT,
    "bank" TEXT,
    "valid_till" DATE,
    "status" TEXT NOT NULL DEFAULT 'DUE',
    "notes" TEXT,
    "document_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ra_deposits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID,
    "party_id" UUID,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ra_plans_case_id_party_id_idx" ON "ra_plans"("case_id", "party_id");

-- CreateIndex
CREATE UNIQUE INDEX "ra_plan_versions_plan_id_version_key" ON "ra_plan_versions"("plan_id", "version");

-- CreateIndex
CREATE INDEX "ra_deposits_case_id_party_id_idx" ON "ra_deposits"("case_id", "party_id");

-- CreateIndex
CREATE INDEX "service_requests_user_id_idx" ON "service_requests"("user_id");

-- AddForeignKey
ALTER TABLE "ra_plan_versions" ADD CONSTRAINT "ra_plan_versions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "ra_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
