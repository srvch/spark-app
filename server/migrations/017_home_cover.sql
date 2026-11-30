-- Passport: the home area a free account is allowed to browse around. Set the first time the account looks at Sparks.
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_lat double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS home_lng double precision;

-- Host Pro: an optional cover picture for a Spark, stored as a small image data URL.
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS cover text;
