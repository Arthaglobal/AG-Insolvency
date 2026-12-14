-- Law library (AGI-045): instruments, the IBBI Legal Framework entries and their downloaded copies,
-- provisions, and the text of each provision for the period it was in force.

-- CreateTable
CREATE TABLE "law_instruments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "short_title" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "enacted_on" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "law_instruments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "law_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "section" TEXT NOT NULL,
    "listed_on" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "doc_kind" TEXT NOT NULL,
    "instrument_id" UUID,
    "as_amended_upto" DATE,
    "provision_refs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "language" TEXT NOT NULL DEFAULT 'en',
    "source_url" TEXT NOT NULL,
    "source_page" TEXT NOT NULL,
    "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storage_key" TEXT,
    "sha256" TEXT,
    "bytes" INTEGER,
    "fetched_at" TIMESTAMPTZ(3),
    "changed_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "law_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "law_files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "document_id" UUID NOT NULL,
    "sha256" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "storage_key" TEXT NOT NULL,
    "fetched_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "law_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "law_provisions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "instrument_id" UUID NOT NULL,
    "ref" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "heading" TEXT,
    "sort_key" INTEGER NOT NULL,

    CONSTRAINT "law_provisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "law_provision_texts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "provision_id" UUID NOT NULL,
    "in_force_from" DATE NOT NULL,
    "in_force_to" DATE,
    "heading" TEXT,
    "body" TEXT NOT NULL,
    "omitted" BOOLEAN NOT NULL DEFAULT false,
    "basis" TEXT NOT NULL,
    "source_document_id" UUID,
    "source_sha256" TEXT,
    "amending_document_id" UUID,
    "status" TEXT NOT NULL DEFAULT 'UNCONFIRMED',
    "confirmed_by" UUID,
    "confirmed_at" TIMESTAMPTZ(3),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "law_provision_texts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "law_instruments_key_key" ON "law_instruments"("key");

-- CreateIndex
CREATE UNIQUE INDEX "law_documents_source_url_key" ON "law_documents"("source_url");

-- CreateIndex
CREATE INDEX "law_documents_section_listed_on_idx" ON "law_documents"("section", "listed_on");

-- CreateIndex
CREATE INDEX "law_documents_instrument_id_idx" ON "law_documents"("instrument_id");

-- CreateIndex
CREATE UNIQUE INDEX "law_files_document_id_sha256_key" ON "law_files"("document_id", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "law_provisions_instrument_id_ref_key" ON "law_provisions"("instrument_id", "ref");

-- CreateIndex
CREATE UNIQUE INDEX "law_provision_texts_provision_id_in_force_from_key" ON "law_provision_texts"("provision_id", "in_force_from");

-- AddForeignKey
ALTER TABLE "law_documents" ADD CONSTRAINT "law_documents_instrument_id_fkey" FOREIGN KEY ("instrument_id") REFERENCES "law_instruments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "law_files" ADD CONSTRAINT "law_files_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "law_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "law_provisions" ADD CONSTRAINT "law_provisions_instrument_id_fkey" FOREIGN KEY ("instrument_id") REFERENCES "law_instruments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "law_provision_texts" ADD CONSTRAINT "law_provision_texts_provision_id_fkey" FOREIGN KEY ("provision_id") REFERENCES "law_provisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "law_provision_texts" ADD CONSTRAINT "law_provision_texts_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "law_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "law_provision_texts" ADD CONSTRAINT "law_provision_texts_amending_document_id_fkey" FOREIGN KEY ("amending_document_id") REFERENCES "law_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A period ends after it starts; the periods of one provision never overlap, so "the text as on a
-- date" has at most one answer.
ALTER TABLE "law_provision_texts" ADD CONSTRAINT "law_provision_texts_period_check" CHECK ("in_force_to" IS NULL OR "in_force_to" > "in_force_from");
ALTER TABLE "law_provision_texts" ADD CONSTRAINT "law_provision_texts_status_check" CHECK ("status" IN ('UNCONFIRMED', 'CONFIRMED'));
CREATE OR REPLACE FUNCTION agi_law_text_no_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM law_provision_texts t
    WHERE t.provision_id = NEW.provision_id AND t.id <> NEW.id
      AND daterange(t.in_force_from, t.in_force_to, '[)') && daterange(NEW.in_force_from, NEW.in_force_to, '[)')
  ) THEN
    RAISE EXCEPTION 'LAW_TEXT_OVERLAP: this provision already has a text in force for part of % to %.', NEW.in_force_from, COALESCE(NEW.in_force_to::text, 'today');
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER law_text_no_overlap BEFORE INSERT OR UPDATE ON "law_provision_texts" FOR EACH ROW EXECUTE FUNCTION agi_law_text_no_overlap();
CREATE INDEX "law_provision_texts_provision_period_idx" ON "law_provision_texts"("provision_id", "in_force_from", "in_force_to");

-- Like case law: the API role never deletes the law library (the role exists once protect.sql has run).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agi_app') THEN
    REVOKE DELETE ON law_instruments, law_documents, law_files, law_provisions, law_provision_texts FROM agi_app;
  END IF;
END $$;
