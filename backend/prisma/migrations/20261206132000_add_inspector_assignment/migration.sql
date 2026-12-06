-- Phase 4: Vehicle Inspector assignment
ALTER TABLE "repair_jobs" ADD COLUMN "assigned_inspector_id" TEXT;

CREATE INDEX "repair_jobs_assigned_inspector_id_status_idx"
  ON "repair_jobs"("assigned_inspector_id", "status");

ALTER TABLE "repair_jobs"
  ADD CONSTRAINT "repair_jobs_assigned_inspector_id_fkey"
  FOREIGN KEY ("assigned_inspector_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
