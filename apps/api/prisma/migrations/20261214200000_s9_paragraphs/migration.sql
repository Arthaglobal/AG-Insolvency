-- Legal intelligence, Section 9 pilot (li-pilot-s9): paragraphs of orders with suggested and confirmed
-- roles and issue points; settings for AI routes (model policy rule 3). Own tables only: nothing in
-- case_laws, case_law_texts or the law_* tables changes.

-- CreateTable
CREATE TABLE "case_law_paragraphs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_law_id" UUID NOT NULL,
    "seq" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "numbered" BOOLEAN NOT NULL,
    "start_offset" INTEGER NOT NULL,
    "end_offset" INTEGER NOT NULL,
    "page_from" INTEGER,
    "page_to" INTEGER,
    "page_method" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "machine_read" BOOLEAN NOT NULL DEFAULT false,
    "splitter_version" TEXT NOT NULL,
    "review_status" TEXT NOT NULL DEFAULT 'SUGGESTED',
    "role" TEXT,
    "issues" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "review_note" TEXT,
    "in_test_set" BOOLEAN,
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_law_paragraphs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_law_paragraph_suggestions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "paragraph_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "reasons" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "issues" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "issue_words" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "version" TEXT NOT NULL,
    "model_id" TEXT,
    "effort" TEXT,
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_law_paragraph_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_route_settings" (
    "route" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "effort" TEXT NOT NULL,
    "max_tokens" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "updated_by" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_route_settings_pkey" PRIMARY KEY ("route")
);

-- CreateTable
CREATE TABLE "ai_route_setting_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "route" TEXT NOT NULL,
    "model_id" TEXT NOT NULL,
    "effort" TEXT NOT NULL,
    "max_tokens" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "changed_by" TEXT NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_route_setting_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_law_paragraphs_issues_idx" ON "case_law_paragraphs" USING GIN ("issues");

-- CreateIndex
CREATE INDEX "case_law_paragraphs_role_idx" ON "case_law_paragraphs"("role");

-- CreateIndex
CREATE UNIQUE INDEX "case_law_paragraphs_case_law_id_seq_key" ON "case_law_paragraphs"("case_law_id", "seq");

-- CreateIndex
CREATE INDEX "case_law_paragraph_suggestions_paragraph_id_idx" ON "case_law_paragraph_suggestions"("paragraph_id");

-- CreateIndex
CREATE INDEX "ai_route_setting_changes_route_changed_at_idx" ON "ai_route_setting_changes"("route", "changed_at");

-- AddForeignKey
ALTER TABLE "case_law_paragraphs" ADD CONSTRAINT "case_law_paragraphs_case_law_id_fkey" FOREIGN KEY ("case_law_id") REFERENCES "case_laws"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_law_paragraph_suggestions" ADD CONSTRAINT "case_law_paragraph_suggestions_paragraph_id_fkey" FOREIGN KEY ("paragraph_id") REFERENCES "case_law_paragraphs"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The first AI route, switched off until the owner approves a paid run. Opus 5.5 is the policy default.
INSERT INTO "ai_route_settings" ("route", "model_id", "effort", "max_tokens", "enabled", "note", "updated_by")
VALUES ('caselaw.s9-paragraph-roles', 'claude-opus-5-5', 'medium', 16000, false,
        'Suggests role and issue points for paragraphs of Section 9 orders. Suggestions only; the reviewer confirms.', 'setup');
INSERT INTO "ai_route_setting_changes" ("route", "model_id", "effort", "max_tokens", "enabled", "reason", "changed_by")
VALUES ('caselaw.s9-paragraph-roles', 'claude-opus-5-5', 'medium', 16000, false, 'Route created (migration 20261214200000_s9_paragraphs).', 'setup');

-- The API role never deletes these, and never rewrites a suggestion or a settings change (history).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agi_app') THEN
    REVOKE DELETE ON case_law_paragraphs, case_law_paragraph_suggestions, ai_route_settings, ai_route_setting_changes FROM agi_app;
    REVOKE UPDATE ON case_law_paragraph_suggestions, ai_route_setting_changes FROM agi_app;
  END IF;
END $$;
