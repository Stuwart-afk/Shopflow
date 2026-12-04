CREATE TABLE "repair_jobs" (
  "id" TEXT NOT NULL,
  "job_number" TEXT NOT NULL,
  "appointment_id" TEXT NOT NULL,
  "vehicle_id" TEXT NOT NULL,
  "assigned_mechanic_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'received',
  "complaint" TEXT NOT NULL,
  "odometer_reading" INTEGER,
  "work_started_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "delivered_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "repair_jobs_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "job_notes" (
  "id" TEXT NOT NULL,
  "repair_job_id" TEXT NOT NULL,
  "author_id" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "visibility" TEXT NOT NULL DEFAULT 'customer',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_notes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "job_status_history" (
  "id" TEXT NOT NULL,
  "repair_job_id" TEXT NOT NULL,
  "old_status" TEXT,
  "new_status" TEXT NOT NULL,
  "changed_by" TEXT NOT NULL,
  "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "job_status_history_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "repair_jobs_job_number_key" ON "repair_jobs"("job_number");
CREATE UNIQUE INDEX "repair_jobs_appointment_id_key" ON "repair_jobs"("appointment_id");
CREATE INDEX "repair_jobs_vehicle_id_status_idx" ON "repair_jobs"("vehicle_id", "status");
CREATE INDEX "repair_jobs_assigned_mechanic_id_status_idx" ON "repair_jobs"("assigned_mechanic_id", "status");
CREATE INDEX "job_notes_repair_job_id_created_at_idx" ON "job_notes"("repair_job_id", "created_at");
CREATE INDEX "job_status_history_repair_job_id_changed_at_idx" ON "job_status_history"("repair_job_id", "changed_at");
ALTER TABLE "repair_jobs" ADD CONSTRAINT "repair_jobs_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repair_jobs" ADD CONSTRAINT "repair_jobs_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "repair_jobs" ADD CONSTRAINT "repair_jobs_assigned_mechanic_id_fkey" FOREIGN KEY ("assigned_mechanic_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "job_notes" ADD CONSTRAINT "job_notes_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_notes" ADD CONSTRAINT "job_notes_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "job_status_history" ADD CONSTRAINT "job_status_history_repair_job_id_fkey" FOREIGN KEY ("repair_job_id") REFERENCES "repair_jobs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
