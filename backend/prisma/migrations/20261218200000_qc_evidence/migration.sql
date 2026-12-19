CREATE TABLE "quality_check_photos" (
 "check_id" TEXT NOT NULL REFERENCES "quality_inspection_checks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "position" INTEGER NOT NULL,
 "uri" TEXT NOT NULL,
 CONSTRAINT "quality_check_photos_pkey" PRIMARY KEY ("check_id","position")
);
