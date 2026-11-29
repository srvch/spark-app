-- Spark address (shown to members), co-hosts (admins), and per-user hiding of notifications.
ALTER TABLE sparks ADD COLUMN address text;

CREATE TABLE spark_admins (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id)
);

ALTER TABLE notifications ADD COLUMN hidden_at timestamptz;
