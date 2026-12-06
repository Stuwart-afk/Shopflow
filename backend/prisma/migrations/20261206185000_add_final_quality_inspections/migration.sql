CREATE TABLE "quality_inspection_attempts" (
    "id" TEXT NOT NULL,
    "repair_job_id" TEXT NOT NULL,
    "estimate_revision_id" TEXT NOT NULL,
    "inspector_id" TEXT NOT NULL,
    "submitted_by" TEXT,
    "attempt_number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "outcome" TEXT,
    "notes" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quality_inspection_attempts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "quality_inspection_checks" (
    "id" TEXT NOT NULL,
    "attempt_id" TEXT NOT NULL,
    "estimate_revision_item_id" TEXT,
    "label" TEXT NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "result" TEXT,
    "notes" TEXT,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quality_inspection_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "quality_inspection_attempts_repair_job_id_attempt_number_key"
    ON "quality_inspection_attempts"("repair_job_id", "attempt_number");
CREATE INDEX "quality_inspection_attempts_repair_job_id_status_attempt_number_idx"
    ON "quality_inspection_attempts"("repair_job_id", "status", "attempt_number");
CREATE INDEX "quality_inspection_attempts_inspector_id_created_at_idx"
    ON "quality_inspection_attempts"("inspector_id", "created_at");
CREATE INDEX "quality_inspection_checks_attempt_id_created_at_idx"
    ON "quality_inspection_checks"("attempt_id", "created_at");
CREATE INDEX "quality_inspection_checks_estimate_revision_item_id_idx"
    ON "quality_inspection_checks"("estimate_revision_item_id");

ALTER TABLE "quality_inspection_attempts"
    ADD CONSTRAINT "quality_inspection_attempts_repair_job_id_fkey"
    FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quality_inspection_attempts"
    ADD CONSTRAINT "quality_inspection_attempts_estimate_revision_id_fkey"
    FOREIGN KEY ("estimate_revision_id") REFERENCES "estimate_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quality_inspection_attempts"
    ADD CONSTRAINT "quality_inspection_attempts_inspector_id_fkey"
    FOREIGN KEY ("inspector_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "quality_inspection_attempts"
    ADD CONSTRAINT "quality_inspection_attempts_submitted_by_fkey"
    FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "quality_inspection_checks"
    ADD CONSTRAINT "quality_inspection_checks_attempt_id_fkey"
    FOREIGN KEY ("attempt_id") REFERENCES "quality_inspection_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "quality_inspection_checks"
    ADD CONSTRAINT "quality_inspection_checks_estimate_revision_item_id_fkey"
    FOREIGN KEY ("estimate_revision_item_id") REFERENCES "estimate_revision_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
