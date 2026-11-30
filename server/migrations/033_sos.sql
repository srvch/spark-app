-- An SOS from someone at a Spark. One open alert per person per Spark; it stays open until they say they are safe.
CREATE TABLE IF NOT EXISTS sos_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  lat double precision,
  lng double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS sos_one_open_per_spark ON sos_alerts (user_id, spark_id) WHERE resolved_at IS NULL;
