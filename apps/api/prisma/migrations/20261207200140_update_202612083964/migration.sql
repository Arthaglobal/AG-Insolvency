-- AlterTable
ALTER TABLE "case_laws" ADD COLUMN     "key_sections" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateIndex
CREATE INDEX "case_laws_key_sections_idx" ON "case_laws" USING GIN ("key_sections");

-- CreateIndex
CREATE INDEX "case_laws_sections_idx" ON "case_laws" USING GIN ("sections");
