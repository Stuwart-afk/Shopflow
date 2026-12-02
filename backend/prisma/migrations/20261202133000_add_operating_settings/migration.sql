CREATE TABLE "operating_hours" (
  "id" TEXT NOT NULL,
  "day_of_week" INTEGER NOT NULL,
  "open_time" TEXT NOT NULL,
  "close_time" TEXT NOT NULL,
  "is_closed" BOOLEAN NOT NULL DEFAULT false,
  "capacity" INTEGER NOT NULL DEFAULT 4,
  CONSTRAINT "operating_hours_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "operating_hours_day_of_week_key" ON "operating_hours"("day_of_week");
CREATE TABLE "closed_days" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "closed_days_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "closed_days_date_key" ON "closed_days"("date");
