ALTER TABLE "estimate_items" ADD COLUMN "catalog_service_id" TEXT;
ALTER TABLE "estimate_items" ADD COLUMN "catalog_part_id" TEXT;
ALTER TABLE "estimate_revision_items" ADD COLUMN "catalog_service_id" TEXT;
ALTER TABLE "estimate_revision_items" ADD COLUMN "catalog_part_id" TEXT;

ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_catalog_service_id_fkey" FOREIGN KEY ("catalog_service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "estimate_items" ADD CONSTRAINT "estimate_items_catalog_part_id_fkey" FOREIGN KEY ("catalog_part_id") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "estimate_revision_items" ADD CONSTRAINT "estimate_revision_items_catalog_service_id_fkey" FOREIGN KEY ("catalog_service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "estimate_revision_items" ADD CONSTRAINT "estimate_revision_items_catalog_part_id_fkey" FOREIGN KEY ("catalog_part_id") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "estimate_items_catalog_service_id_idx" ON "estimate_items"("catalog_service_id");
CREATE INDEX "estimate_items_catalog_part_id_idx" ON "estimate_items"("catalog_part_id");
CREATE INDEX "estimate_revision_items_catalog_service_id_idx" ON "estimate_revision_items"("catalog_service_id");
CREATE INDEX "estimate_revision_items_catalog_part_id_idx" ON "estimate_revision_items"("catalog_part_id");
