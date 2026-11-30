-- Host Pro hosts can set up to 30 people. Free hosts are limited to 8 in the app layer.
ALTER TABLE sparks DROP CONSTRAINT IF EXISTS sparks_capacity_check;
ALTER TABLE sparks ADD CONSTRAINT sparks_capacity_check CHECK (capacity BETWEEN 2 AND 30);
