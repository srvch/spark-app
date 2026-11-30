-- "On my way" time, saved Sparks, repeat-Spark subscriptions, and a private calendar link per account.
ALTER TABLE joins ADD COLUMN IF NOT EXISTS on_my_way_at timestamptz;
CREATE TABLE IF NOT EXISTS saved_sparks (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, spark_id)
);
CREATE TABLE IF NOT EXISTS series_subscriptions (
  series_id uuid NOT NULL REFERENCES spark_series(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (series_id, user_id)
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS calendar_token text;
CREATE UNIQUE INDEX IF NOT EXISTS users_calendar_token_idx ON users (calendar_token);
