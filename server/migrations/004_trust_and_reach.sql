-- Host profiles, recurring Sparks, follows and moderation (see docs/design.md, part 2).
ALTER TABLE users
  ADD COLUMN bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN notify_follows boolean NOT NULL DEFAULT true;

CREATE TABLE spark_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL,
  exact_point geography(Point, 4326),
  fuzzed_point geography(Point, 4326) NOT NULL,
  area_label text NOT NULL,
  venue_text text,
  duration_min int NOT NULL,
  capacity int NOT NULL,
  join_mode text NOT NULL,
  next_starts_at timestamptz NOT NULL,
  remaining int,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ended')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX spark_series_due_idx ON spark_series (next_starts_at) WHERE status = 'active';

ALTER TABLE sparks ADD COLUMN series_id uuid REFERENCES spark_series(id) ON DELETE SET NULL;
CREATE INDEX sparks_series_idx ON sparks (series_id);

CREATE TABLE follows (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('host','category')),
  target text NOT NULL,
  lat double precision,
  lng double precision,
  radius_km int,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, kind, target)
);
CREATE INDEX follows_target_idx ON follows (kind, target);

ALTER TABLE reports ADD COLUMN reason_code text;
ALTER TABLE reports DROP CONSTRAINT reports_target_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_target_type_check CHECK (target_type IN ('spark','user','message'));
CREATE UNIQUE INDEX reports_one_open_per_target ON reports (reporter_id, target_type, target_id) WHERE status = 'open';

ALTER TABLE messages ADD COLUMN hidden_at timestamptz;
