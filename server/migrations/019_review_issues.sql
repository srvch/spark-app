-- Issue tags on a review. Private: shown only to the host of the Spark and to admins.
ALTER TABLE reviews ADD COLUMN IF NOT EXISTS issues text[] NOT NULL DEFAULT '{}';
