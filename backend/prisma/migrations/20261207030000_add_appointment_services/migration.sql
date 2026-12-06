CREATE TABLE "appointment_services" (
  "id" TEXT NOT NULL,
  "appointment_id" TEXT NOT NULL,
  "service_id" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "appointment_services_appointment_id_service_id_key" ON "appointment_services"("appointment_id", "service_id");
CREATE INDEX "appointment_services_service_id_idx" ON "appointment_services"("service_id");
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "appointment_services" ADD CONSTRAINT "appointment_services_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "appointment_services" ("id", "appointment_id", "service_id", "sort_order")
SELECT gen_random_uuid()::text, "id", "service_id", 0 FROM "appointments";
