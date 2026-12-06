-- Phase 5: one initial inspection report per repair job
CREATE TABLE
  "inspection_reports" (
    "id" TEXT NOT NULL,
    "repair_job_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "submitted_at" TIMESTAMP(3),
    "submitted_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "inspection_reports_pkey" PRIMARY KEY ("id")
  );

CREATE TABLE
  "inspection_findings" (
    "id" TEXT NOT NULL,
    "inspection_report_id" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "inspection_findings_pkey" PRIMARY KEY ("id")
  );

CREATE UNIQUE INDEX "inspection_reports_repair_job_id_key" ON "inspection_reports" ("repair_job_id");

CREATE INDEX "inspection_reports_status_updated_at_idx" ON "inspection_reports" ("status", "updated_at");

CREATE INDEX "inspection_findings_inspection_report_id_created_at_idx" ON "inspection_findings" ("inspection_report_id", "created_at");

ALTER TABLE "inspection_reports" ADD CONSTRAINT "inspection_reports_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "inspection_reports" ADD CONSTRAINT "inspection_reports_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "inspection_findings" ADD CONSTRAINT "inspection_findings_inspection_report_id_fkey" FOREIGN KEY ("inspection_report_id") REFERENCES "inspection_reports" ("id") ON DELETE CASCADE ON UPDATE CASCADE;