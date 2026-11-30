-- Access needs on a Spark, and keep-in-touch requests between people who came to the same Spark.
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS access_needs text[] NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS keep_in_touch (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  from_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, from_id, to_id),
  CHECK (from_id <> to_id)
);
