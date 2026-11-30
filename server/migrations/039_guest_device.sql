-- A guest account remembers the device it was made on, so signing in again on that device reuses it.
ALTER TABLE users ADD COLUMN IF NOT EXISTS guest_device text;
CREATE UNIQUE INDEX IF NOT EXISTS users_guest_device_idx ON users (guest_device) WHERE is_guest AND deleted_at IS NULL AND guest_device IS NOT NULL;
