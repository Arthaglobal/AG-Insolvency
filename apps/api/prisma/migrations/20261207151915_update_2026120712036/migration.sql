-- DropIndex
DROP INDEX "matters_petition_id_org_id_role_key";

-- AlterTable
ALTER TABLE "avoidance_transactions" ADD COLUMN     "concerns_party_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "shared_with_concerned" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "msme" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "coc_agenda_items" ADD COLUMN     "template_key" TEXT;

-- AlterTable
ALTER TABLE "matters" ADD COLUMN     "firm_client_id" UUID;

-- AlterTable
ALTER TABLE "resolution_plans" ADD COLUMN     "distribution" JSONB;

-- CreateTable
CREATE TABLE "director_defences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "transaction_id" UUID,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "director_defences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matter_seats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "matter_id" UUID NOT NULL,
    "owner_org_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "billable" BOOLEAN NOT NULL DEFAULT true,
    "added_by" UUID NOT NULL,
    "added_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_by" UUID,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "matter_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "firm_clients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "org_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "client_org_id" UUID,
    "advocate_user_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "started_on" DATE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_on" DATE,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "firm_clients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "director_defences_case_id_party_id_idx" ON "director_defences"("case_id", "party_id");

-- CreateIndex
CREATE INDEX "matter_seats_matter_id_idx" ON "matter_seats"("matter_id");

-- CreateIndex
CREATE INDEX "matter_seats_org_id_idx" ON "matter_seats"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "firm_clients_org_id_name_key" ON "firm_clients"("org_id", "name");

-- CreateIndex
CREATE INDEX "matters_petition_id_org_id_idx" ON "matters"("petition_id", "org_id");

-- AddForeignKey
ALTER TABLE "matter_seats" ADD CONSTRAINT "matter_seats_matter_id_fkey" FOREIGN KEY ("matter_id") REFERENCES "matters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
