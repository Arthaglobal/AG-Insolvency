/*
  Warnings:

  - A unique constraint covering the columns `[case_id,user_id]` on the table `case_contacts` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterEnum
ALTER TYPE "Audience" ADD VALUE 'DIRECTORS';

-- AlterEnum
ALTER TYPE "ContactFolder" ADD VALUE 'RP_OFFICE';

-- AlterTable
ALTER TABLE "case_contacts" ADD COLUMN     "shared" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "user_id" UUID;

-- CreateTable
CREATE TABLE "document_shares" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "shared_by" UUID NOT NULL,
    "message" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_shares_case_id_user_id_idx" ON "document_shares"("case_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "document_shares_document_id_user_id_key" ON "document_shares"("document_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "case_contacts_case_id_user_id_key" ON "case_contacts"("case_id", "user_id");

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
