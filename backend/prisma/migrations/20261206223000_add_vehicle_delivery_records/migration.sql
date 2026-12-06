CREATE TABLE "vehicle_deliveries" (
    "id" TEXT NOT NULL,
    "repair_job_id" TEXT NOT NULL,
    "recipient_type" TEXT NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "recipient_relationship" TEXT,
    "identity_verification_method" TEXT NOT NULL,
    "identity_verified" BOOLEAN NOT NULL,
    "delivered_by_id" TEXT NOT NULL,
    "delivered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_deliveries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vehicle_deliveries_repair_job_id_key"
    ON "vehicle_deliveries"("repair_job_id");
CREATE INDEX "vehicle_deliveries_delivered_by_id_delivered_at_idx"
    ON "vehicle_deliveries"("delivered_by_id", "delivered_at");

ALTER TABLE "vehicle_deliveries"
    ADD CONSTRAINT "vehicle_deliveries_repair_job_id_fkey"
    FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vehicle_deliveries"
    ADD CONSTRAINT "vehicle_deliveries_delivered_by_id_fkey"
    FOREIGN KEY ("delivered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
