-- CreateEnum
CREATE TYPE "PetitionStatus" AS ENUM ('FILED', 'NOTICE_ISSUED', 'RESERVED', 'ADMITTED', 'DISMISSED', 'WITHDRAWN', 'SETTLED');

-- CreateEnum
CREATE TYPE "MatterRole" AS ENUM ('APPLICANT_FC', 'APPLICANT_OC', 'CORPORATE_DEBTOR', 'COUNSEL_APPLICANT', 'COUNSEL_DEBTOR', 'OBSERVER_FC', 'PROPOSED_IRP');

-- CreateEnum
CREATE TYPE "PetitionEventKind" AS ENUM ('FILED', 'HEARING', 'ORDER', 'NOTE');

-- CreateEnum
CREATE TYPE "MatterItemKind" AS ENUM ('NOTE', 'TASK', 'DEADLINE');

-- AlterEnum
ALTER TYPE "OrgKind" ADD VALUE 'COMPANY';

-- CreateTable
CREATE TABLE "petitions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bench" TEXT NOT NULL,
    "cp_number" TEXT NOT NULL,
    "cp_key" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "applicant_name" TEXT NOT NULL,
    "debtor_name" TEXT NOT NULL,
    "debtor_cin" TEXT,
    "filed_on" DATE,
    "status" "PetitionStatus" NOT NULL DEFAULT 'FILED',
    "admitted_on" DATE,
    "case_id" UUID,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "petitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "petition_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "petition_id" UUID NOT NULL,
    "kind" "PetitionEventKind" NOT NULL,
    "event_on" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "sets_status" "PetitionStatus",
    "next_hearing" DATE,
    "source_url" TEXT,
    "recorded_by_org" UUID NOT NULL,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "petition_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matters" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "petition_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "role" "MatterRole" NOT NULL,
    "client_name" TEXT,
    "facts" JSONB NOT NULL DEFAULT '{}',
    "checklist" JSONB NOT NULL DEFAULT '{}',
    "issues" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matter_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matter_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "kind" "MatterItemKind" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "due_on" DATE,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matter_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "petitions_bench_cp_key_key" ON "petitions"("bench", "cp_key");

-- CreateIndex
CREATE INDEX "petition_events_petition_id_event_on_idx" ON "petition_events"("petition_id", "event_on");

-- CreateIndex
CREATE INDEX "matters_org_id_idx" ON "matters"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "matters_petition_id_org_id_role_key" ON "matters"("petition_id", "org_id", "role");

-- CreateIndex
CREATE INDEX "matter_items_matter_id_idx" ON "matter_items"("matter_id");

-- AddForeignKey
ALTER TABLE "petition_events" ADD CONSTRAINT "petition_events_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "petitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matters" ADD CONSTRAINT "matters_petition_id_fkey" FOREIGN KEY ("petition_id") REFERENCES "petitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matter_items" ADD CONSTRAINT "matter_items_matter_id_fkey" FOREIGN KEY ("matter_id") REFERENCES "matters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
