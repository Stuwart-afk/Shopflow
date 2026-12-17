-- CreateTable
CREATE TABLE "additional_findings" (
    "id" TEXT NOT NULL,
    "repair_job_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "minutes" INTEGER NOT NULL,
    "severity" TEXT NOT NULL,
    "blocking" BOOLEAN NOT NULL,
    "photo" BYTEA,
    "has_photo" BOOLEAN NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_review',
    "reviewer_id" TEXT,
    "review_note" TEXT,
    "revision_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "additional_findings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "additional_findings_revision_id_key" ON "additional_findings"("revision_id");

-- CreateIndex
CREATE INDEX "additional_findings_repair_job_id_status_idx" ON "additional_findings"("repair_job_id", "status");

-- AddForeignKey
ALTER TABLE "additional_findings" ADD CONSTRAINT "additional_findings_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "additional_findings" ADD CONSTRAINT "additional_findings_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "estimate_revisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
