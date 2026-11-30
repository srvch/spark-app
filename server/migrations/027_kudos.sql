-- Kudos after a Spark: one "great to see you" from one person who came to another who came.
CREATE TABLE IF NOT EXISTS kudos (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  from_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, from_id, to_id),
  CHECK (from_id <> to_id)
);
