-- CreateTable
CREATE TABLE "marketing_rounds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "form_g_issued_on" DATE NOT NULL,
    "eoi_last_date" DATE,
    "eoi_count" INTEGER,
    "provisional_list_on" DATE,
    "final_list_on" DATE,
    "rfrp_issued_on" DATE,
    "plans_due_on" DATE,
    "plans_due_history" JSONB NOT NULL DEFAULT '[]',
    "reason" TEXT,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "marketing_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "marketing_rounds_case_id_seq_key" ON "marketing_rounds"("case_id", "seq");

