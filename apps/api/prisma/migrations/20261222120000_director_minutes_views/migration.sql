-- CreateTable
CREATE TABLE "director_minutes_views" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "party_id" UUID NOT NULL,
    "meeting_id" UUID NOT NULL,
    "agenda_seq" INTEGER,
    "body" TEXT NOT NULL,
    "lodged_by" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LODGED',
    "minutes_version_id" UUID,
    "rp_note" TEXT,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "director_minutes_views_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "director_minutes_views_case_id_meeting_id_idx" ON "director_minutes_views"("case_id", "meeting_id");

