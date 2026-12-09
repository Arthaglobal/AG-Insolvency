-- CreateTable
CREATE TABLE "project_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "milestone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "area" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'FEATURE',
    "priority" TEXT NOT NULL DEFAULT 'P2',
    "owner" TEXT NOT NULL DEFAULT 'CLAUDE',
    "detail" TEXT,
    "done_on" DATE,
    "file_rev" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_notes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_id" UUID NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "project_items_key_key" ON "project_items"("key");

-- CreateIndex
CREATE INDEX "project_items_status_idx" ON "project_items"("status");

-- CreateIndex
CREATE INDEX "project_notes_item_id_idx" ON "project_notes"("item_id");

-- AddForeignKey
ALTER TABLE "project_notes" ADD CONSTRAINT "project_notes_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "project_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
