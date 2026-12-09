-- AlterTable
ALTER TABLE "case_laws" ADD COLUMN     "dms_doc_id" TEXT,
ADD COLUMN     "issues" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "issues_verified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "issues_verified_at" TIMESTAMPTZ(3),
ADD COLUMN     "issues_verified_by" UUID,
ADD COLUMN     "needs_ocr" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pdf_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pdf_bytes" INTEGER,
ADD COLUMN     "pdf_error" TEXT,
ADD COLUMN     "pdf_pages" INTEGER,
ADD COLUMN     "text_chars" INTEGER,
ADD COLUMN     "text_read_at" TIMESTAMPTZ(3),
ADD COLUMN     "text_sections" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "issues" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "case_law_texts" (
    "case_law_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_law_texts_pkey" PRIMARY KEY ("case_law_id")
);

-- CreateIndex
CREATE INDEX "case_laws_issues_idx" ON "case_laws" USING GIN ("issues");

-- CreateIndex
CREATE INDEX "case_laws_text_sections_idx" ON "case_laws" USING GIN ("text_sections");

-- AddForeignKey
ALTER TABLE "case_law_texts" ADD CONSTRAINT "case_law_texts_case_law_id_fkey" FOREIGN KEY ("case_law_id") REFERENCES "case_laws"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
