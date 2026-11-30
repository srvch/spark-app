-- Host Pro travel mode: one trip at a time, a city and the days the account will be there.
ALTER TABLE users ADD COLUMN IF NOT EXISTS travel_label text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS travel_lat double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS travel_lng double precision;
ALTER TABLE users ADD COLUMN IF NOT EXISTS travel_from date;
ALTER TABLE users ADD COLUMN IF NOT EXISTS travel_until date;
