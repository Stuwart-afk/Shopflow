CREATE TABLE "service_categories" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "service_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "service_categories_name_key" ON "service_categories"("name");

INSERT INTO "service_categories" ("id", "name", "description", "is_active", "created_at", "updated_at")
VALUES (gen_random_uuid()::text, 'General Inspection', 'General vehicle condition and safety inspections.', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

ALTER TABLE "services" ADD COLUMN "category_id" TEXT;
ALTER TABLE "services" ADD COLUMN "labor_price" DECIMAL(12,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "services" ADD COLUMN "image_url" TEXT;

UPDATE "services"
SET "category_id" = (SELECT "id" FROM "service_categories" WHERE "name" = 'General Inspection')
WHERE "category_id" IS NULL;

UPDATE "services"
SET "labor_price" = CASE
  WHEN lower("name") LIKE '%oil%' THEN 800.00
  WHEN lower("name") LIKE '%brake%' THEN 500.00
  WHEN lower("name") LIKE '%maintenance%' THEN 1200.00
  ELSE 0.00
END
WHERE "labor_price" = 0.00;

ALTER TABLE "services" ALTER COLUMN "category_id" SET NOT NULL;
ALTER TABLE "services" ADD CONSTRAINT "services_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "service_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "services_category_id_idx" ON "services"("category_id");

CREATE TABLE "service_price_history" (
  "id" TEXT NOT NULL,
  "service_id" TEXT NOT NULL,
  "previous_price" DECIMAL(12,2) NOT NULL,
  "new_price" DECIMAL(12,2) NOT NULL,
  "changed_by" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "effective_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_price_history_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "service_price_history" ADD CONSTRAINT "service_price_history_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "service_price_history" ADD CONSTRAINT "service_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "service_price_history_service_id_created_at_idx" ON "service_price_history"("service_id", "created_at");

CREATE TABLE "parts" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "part_number" TEXT,
  "unit_price" DECIMAL(12,2) NOT NULL,
  "image_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "parts_name_key" ON "parts"("name");
CREATE UNIQUE INDEX "parts_part_number_key" ON "parts"("part_number");

CREATE TABLE "part_price_history" (
  "id" TEXT NOT NULL,
  "part_id" TEXT NOT NULL,
  "previous_price" DECIMAL(12,2) NOT NULL,
  "new_price" DECIMAL(12,2) NOT NULL,
  "changed_by" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "effective_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "part_price_history_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "part_price_history" ADD CONSTRAINT "part_price_history_part_id_fkey" FOREIGN KEY ("part_id") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "part_price_history" ADD CONSTRAINT "part_price_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "part_price_history_part_id_created_at_idx" ON "part_price_history"("part_id", "created_at");
