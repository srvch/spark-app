-- Guest accounts: a session with no phone number. Real accounts must still have one.
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE users ADD COLUMN is_guest boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD CONSTRAINT users_phone_or_guest CHECK (is_guest OR phone IS NOT NULL);
