-- Sparks can run up to 4 hours (the app offers Custom lengths in 15-minute steps).
ALTER TABLE sparks DROP CONSTRAINT IF EXISTS sparks_duration_min_check;
ALTER TABLE sparks ADD CONSTRAINT sparks_duration_min_check CHECK (duration_min BETWEEN 30 AND 240);
