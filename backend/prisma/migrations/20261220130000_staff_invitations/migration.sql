BEGIN;
CREATE TABLE staff_profiles (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
 number SERIAL NOT NULL UNIQUE,
 first_name TEXT, middle_name TEXT, last_name TEXT, suffix TEXT, phone TEXT, photo TEXT,
 created_by TEXT REFERENCES users(id) ON DELETE SET NULL ON UPDATE CASCADE,
 last_login_at TIMESTAMP(3), invitation TEXT NOT NULL DEFAULT 'accepted',
 code_hash TEXT, expires_at TIMESTAMP(3), updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
UPDATE users SET email=lower(trim(email)) WHERE role<>'customer' AND email<>lower(trim(email));
CREATE UNIQUE INDEX users_normalized_email ON users(lower(trim(email)));
INSERT INTO staff_profiles(user_id) SELECT id FROM users WHERE role<>'customer' ORDER BY created_at,id;
CREATE FUNCTION provision_staff_profile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.role <> 'customer' THEN
  INSERT INTO staff_profiles(user_id) VALUES(NEW.id);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER provision_staff AFTER INSERT ON users FOR EACH ROW EXECUTE FUNCTION provision_staff_profile();
COMMIT;
