-- Host Pro, featured Sparks, "I'm interested" signals, shared plans, and profile prompts.

ALTER TABLE users ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_until timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_used boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS prompts jsonb NOT NULL DEFAULT '[]';

-- A Spark can be featured for a while, so it shows first in its own row.
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS featured_until timestamptz;

-- People who tapped "I'm interested" in a Spark. The host can see and invite them.
CREATE TABLE IF NOT EXISTS interests (
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id)
);
CREATE INDEX IF NOT EXISTS interests_user_day ON interests (user_id, created_at);

-- Links a member creates so a friend can see their plans for a Spark.
CREATE TABLE IF NOT EXISTS plan_shares (
  token text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spark_id uuid NOT NULL REFERENCES sparks(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
