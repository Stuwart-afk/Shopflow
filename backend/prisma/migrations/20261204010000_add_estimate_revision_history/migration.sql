CREATE TABLE "estimate_revisions" (
    "id" TEXT NOT NULL,
    "estimate_id" TEXT NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "labor_amount" INTEGER NOT NULL,
    "parts_amount" INTEGER NOT NULL,
    "total_amount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "estimate_revisions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "estimate_revision_items" (
    "id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" INTEGER NOT NULL,
    "item_type" TEXT NOT NULL,

    CONSTRAINT "estimate_revision_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "estimate_revisions_estimate_id_revision_number_key" ON "estimate_revisions"("estimate_id", "revision_number");
CREATE INDEX "estimate_revisions_estimate_id_created_at_idx" ON "estimate_revisions"("estimate_id", "created_at");
CREATE INDEX "estimate_revision_items_revision_id_idx" ON "estimate_revision_items"("revision_id");

ALTER TABLE "estimate_revisions" ADD CONSTRAINT "estimate_revisions_estimate_id_fkey" FOREIGN KEY ("estimate_id") REFERENCES "repair_estimates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "estimate_revision_items" ADD CONSTRAINT "estimate_revision_items_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "estimate_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
