-- Interests chosen at sign-up, used to sort the feed; and host announcements in a Spark's chat.
ALTER TABLE users ADD COLUMN IF NOT EXISTS interests text[] NOT NULL DEFAULT '{}';
ALTER TABLE messages ADD COLUMN IF NOT EXISTS announcement boolean NOT NULL DEFAULT false;
