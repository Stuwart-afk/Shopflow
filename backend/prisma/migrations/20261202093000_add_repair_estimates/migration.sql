CREATE TABLE "repair_estimates" (
  "id" TEXT NOT NULL,
  "repair_job_id" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "labor_amount" INTEGER NOT NULL,
  "parts_amount" INTEGER NOT NULL,
  "total_amount" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'sent',
  "customer_decision_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "repair_estimates_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "repair_estimates_repair_job_id_key" ON "repair_estimates"("repair_job_id");
ALTER TABLE "repair_estimates" ADD CONSTRAINT "repair_estimates_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
