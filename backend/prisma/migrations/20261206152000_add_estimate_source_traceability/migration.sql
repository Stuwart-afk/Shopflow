-- Phase 6: trace every proposed repair to a documented source and preserve decisions per revision
ALTER TABLE "estimate_items"
  ADD COLUMN "source_type" TEXT NOT NULL DEFAULT 'documented_requirement',
  ADD COLUMN "source_id" TEXT,
  ADD COLUMN "source_label" TEXT NOT NULL DEFAULT 'Legacy estimate item';

ALTER TABLE "estimate_revision_items"
  ADD COLUMN "source_type" TEXT NOT NULL DEFAULT 'documented_requirement',
  ADD COLUMN "source_id" TEXT,
  ADD COLUMN "source_label" TEXT NOT NULL DEFAULT 'Legacy estimate item';

ALTER TABLE "estimate_revisions"
  ADD COLUMN "customer_decision_at" TIMESTAMP(3);
