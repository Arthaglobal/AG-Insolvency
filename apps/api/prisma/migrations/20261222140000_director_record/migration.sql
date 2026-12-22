-- CreateTable
CREATE TABLE "director_records" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "tenure_from" DATE NOT NULL,
    "tenure_to" DATE,
    "designation" TEXT,
    "din" TEXT,
    "source" TEXT,
    "updated_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "director_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "director_handover_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "item" TEXT NOT NULL,
    "handed_over_on" DATE,
    "not_handed_reason" TEXT,
    "document_id" UUID,
    "recorded_by" UUID NOT NULL,
    "rp_acknowledged_on" DATE,
    "rp_ack_by" UUID,
    "rp_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "director_handover_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "director_queries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "asked_on" DATE NOT NULL,
    "asked_by" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer_by" DATE,
    "raised_by" UUID NOT NULL,
    "answer" TEXT,
    "answered_on" DATE,
    "answered_by" UUID,
    "document_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "director_queries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "director_records_case_id_party_id_key" ON "director_records"("case_id", "party_id");

-- CreateIndex
CREATE INDEX "director_handover_items_case_id_party_id_idx" ON "director_handover_items"("case_id", "party_id");

-- CreateIndex
CREATE INDEX "director_queries_case_id_party_id_idx" ON "director_queries"("case_id", "party_id");

