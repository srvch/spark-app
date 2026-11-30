-- Two more push choices: updates to Sparks people are in, and invitations. Every notification still reaches the Inbox.
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_spark_updates boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_invites boolean NOT NULL DEFAULT true;
