-- AlterTable
ALTER TABLE "proceedings" ADD COLUMN     "filed_by_name" TEXT,
ADD COLUMN     "filed_by_party_id" UUID,
ADD COLUMN     "next_hearing_on" DATE,
ADD COLUMN     "next_item_no" TEXT,
ADD COLUMN     "orders" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "prayer" TEXT,
ADD COLUMN     "relief_sections" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reply_due_on" DATE,
ADD COLUMN     "respondent_party_ids" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "updated_at" TIMESTAMPTZ(3);

