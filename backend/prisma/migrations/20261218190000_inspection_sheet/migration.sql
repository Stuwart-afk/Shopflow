ALTER TABLE "inspection_reports" ADD COLUMN "no_issue_note" TEXT;
CREATE TABLE "inspection_photos" (
 "finding_id" TEXT NOT NULL REFERENCES "inspection_findings"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "position" INTEGER NOT NULL,
 "uri" TEXT NOT NULL,
 CONSTRAINT "inspection_photos_pkey" PRIMARY KEY ("finding_id","position")
);
