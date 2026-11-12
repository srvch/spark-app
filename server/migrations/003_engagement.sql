-- Group chat, reminders, notification settings and onboarding (see docs/design.md).
CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_spark_seq_idx ON messages (spark_id, seq);

CREATE TABLE reminders_sent (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id, kind)
);

ALTER TABLE users
  ADD COLUMN notify_reminders boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_chat boolean NOT NULL DEFAULT true,
  ADD COLUMN onboarded_at timestamptz;
