ALTER TABLE customers ADD COLUMN archived_at TIMESTAMP(3), ADD COLUMN archive_request TEXT, ADD COLUMN archive_requested_by TEXT, ADD COLUMN walk_in BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN activation_pending BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE vehicles ADD COLUMN archived_at TIMESTAMP(3), ADD COLUMN archive_request TEXT, ADD COLUMN archive_requested_by TEXT;
UPDATE customers SET walk_in=true WHERE id IN (SELECT entity_id FROM audit_logs WHERE action='walk_in_customer_created');
