-- Invitation cards for a Spark. Anyone with the link can reply without an account; replies keep only a name.
CREATE TABLE IF NOT EXISTS spark_invites (
  token text PRIMARY KEY CHECK (char_length(token) = 48),
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS spark_rsvps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  answer text NOT NULL CHECK (answer IN ('going', 'maybe', 'no')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS spark_rsvps_spark_idx ON spark_rsvps (spark_id);
