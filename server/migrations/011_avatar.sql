-- Profile photo, stored as a small JPEG or PNG data URL chosen on the phone.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar text;
