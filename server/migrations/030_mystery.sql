-- Mystery Spark: the one Spark picked for a person on a given day, and how many times they reshuffled it.
CREATE TABLE IF NOT EXISTS mystery_daily (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day date NOT NULL,
  spark_id uuid REFERENCES sparks(id) ON DELETE SET NULL,
  shuffles_used int NOT NULL DEFAULT 0 CHECK (shuffles_used BETWEEN 0 AND 1),
  PRIMARY KEY (user_id, day)
);
