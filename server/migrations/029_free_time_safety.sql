-- When someone is usually free (for suggestions), and live location shared with a friend during a Spark.
ALTER TABLE users ADD COLUMN IF NOT EXISTS free_slots text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS safety_shares (
  token text PRIMARY KEY CHECK (char_length(token) = 48),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  lat double precision,
  lng double precision,
  updated_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
