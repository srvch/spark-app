-- How far each person has read a Spark's chat. A message's read count is how many others have read up to it.
CREATE TABLE IF NOT EXISTS chat_reads (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_seq bigint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id)
);
