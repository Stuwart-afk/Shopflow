BEGIN;
ALTER TABLE "repair_jobs" ADD COLUMN "eta_review" TEXT NOT NULL DEFAULT 'none',
 ADD COLUMN "eta_minutes" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "previous_eta" TIMESTAMP(3);
ALTER TABLE "additional_findings" ADD COLUMN "number" INTEGER, ADD COLUMN "request_key" TEXT,
 ADD COLUMN "photo2" BYTEA, ADD COLUMN "photo3" BYTEA, ADD COLUMN "photo_count" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "verification_note" TEXT;
WITH numbered AS (SELECT id, row_number() OVER (PARTITION BY repair_job_id ORDER BY created_at,id) AS n FROM additional_findings)
UPDATE additional_findings f SET number=n.n, photo_count=CASE WHEN f.has_photo THEN 1 ELSE 0 END FROM numbered n WHERE n.id=f.id;
ALTER TABLE additional_findings ALTER COLUMN number SET NOT NULL;
CREATE UNIQUE INDEX additional_findings_repair_job_id_number_key ON additional_findings(repair_job_id,number);
CREATE UNIQUE INDEX additional_findings_repair_job_id_request_key_key ON additional_findings(repair_job_id,request_key);
DROP INDEX additional_findings_revision_id_key;
CREATE INDEX additional_findings_revision_id_idx ON additional_findings(revision_id);
COMMIT;
