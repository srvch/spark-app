-- Icebreaker: the host's own opening question for a Spark (optional; the app falls back to a category list).
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS icebreaker text;

-- Group photo for the recap: one per Spark, uploaded by the host only.
CREATE TABLE IF NOT EXISTS spark_recap_photos (
  spark_id uuid PRIMARY KEY REFERENCES sparks(id) ON DELETE CASCADE,
  photo text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

-- Milestones the person has already been shown, so each celebration plays once.
CREATE TABLE IF NOT EXISTS milestones_seen (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milestone text NOT NULL,
  seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, milestone)
);
