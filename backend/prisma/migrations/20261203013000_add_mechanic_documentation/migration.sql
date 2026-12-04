CREATE TABLE "repair_parts_used" (
  "id" TEXT NOT NULL,
  "repair_job_id" TEXT NOT NULL,
  "part_name" TEXT NOT NULL,
  "part_number" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "notes" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "repair_parts_used_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "repair_parts_used_repair_job_id_created_at_idx" ON "repair_parts_used"("repair_job_id", "created_at");
ALTER TABLE "repair_parts_used" ADD CONSTRAINT "repair_parts_used_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "repair_labor_entries" (
  "id" TEXT NOT NULL,
  "repair_job_id" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "minutes_worked" INTEGER NOT NULL,
  "notes" TEXT,
  "created_by" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "repair_labor_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "repair_labor_entries_repair_job_id_created_at_idx" ON "repair_labor_entries"("repair_job_id", "created_at");
ALTER TABLE "repair_labor_entries" ADD CONSTRAINT "repair_labor_entries_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
