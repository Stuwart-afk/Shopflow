-- Phase 7: customer item-level repair authorization and mechanic authorization references
ALTER TABLE "estimate_revision_items"
  ADD COLUMN "decision" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN "decision_at" TIMESTAMP(3);

CREATE TABLE "estimate_item_decisions" (
  "id" TEXT NOT NULL,
  "revision_item_id" TEXT NOT NULL,
  "decision" TEXT NOT NULL,
  "decided_by" TEXT NOT NULL,
  "decided_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "estimate_item_decisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "estimate_item_decisions_revision_item_id_decided_at_idx"
  ON "estimate_item_decisions"("revision_item_id", "decided_at");

ALTER TABLE "estimate_item_decisions"
  ADD CONSTRAINT "estimate_item_decisions_revision_item_id_fkey"
  FOREIGN KEY ("revision_item_id") REFERENCES "estimate_revision_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "estimate_item_decisions"
  ADD CONSTRAINT "estimate_item_decisions_decided_by_fkey"
  FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "repair_parts_used"
  ADD COLUMN "estimate_revision_item_id" TEXT;

ALTER TABLE "repair_labor_entries"
  ADD COLUMN "estimate_revision_item_id" TEXT;

CREATE INDEX "repair_parts_used_estimate_revision_item_id_idx"
  ON "repair_parts_used"("estimate_revision_item_id");
CREATE INDEX "repair_labor_entries_estimate_revision_item_id_idx"
  ON "repair_labor_entries"("estimate_revision_item_id");
