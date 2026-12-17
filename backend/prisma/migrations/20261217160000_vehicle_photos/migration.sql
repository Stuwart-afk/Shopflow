ALTER TABLE "vehicles" ADD COLUMN "photo_version" TEXT, ADD COLUMN "odometer" DOUBLE PRECISION;
CREATE TABLE "vehicle_photos" (
 "vehicle_id" TEXT PRIMARY KEY REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "image" BYTEA NOT NULL
);
