-- Expo accepted these pushes. Their receipts are checked later, to find devices that have been unregistered.
CREATE TABLE IF NOT EXISTS push_tickets (
  id text PRIMARY KEY,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_tickets_created_idx ON push_tickets (created_at);
