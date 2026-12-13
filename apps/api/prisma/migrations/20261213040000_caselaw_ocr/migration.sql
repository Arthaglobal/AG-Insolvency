-- OCR for scanned case-law orders (AGI-043): mark machine-read text and keep page offsets.
ALTER TABLE "case_laws" ADD COLUMN "ocr_at" TIMESTAMPTZ(3);
ALTER TABLE "case_laws" ADD COLUMN "ocr_error" TEXT;
ALTER TABLE "case_law_texts" ADD COLUMN "page_starts" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
