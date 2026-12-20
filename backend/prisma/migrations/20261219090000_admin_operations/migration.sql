ALTER TABLE appointments ADD COLUMN booked_minutes INTEGER;
UPDATE appointments a SET booked_minutes = COALESCE(
 (SELECT SUM(s.estimated_duration_minutes) FROM appointment_services x JOIN services s ON s.id=x.service_id WHERE x.appointment_id=a.id),
 (SELECT estimated_duration_minutes FROM services WHERE id=a.service_id)
);
CREATE INDEX audit_logs_created_at_id_idx ON audit_logs(created_at,id);
