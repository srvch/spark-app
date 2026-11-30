-- Errors the phone app reports when it crashes or hits an unexpected error. Kept short; admins read them.
CREATE TABLE IF NOT EXISTS client_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(message) <= 500),
  stack text NOT NULL DEFAULT '' CHECK (char_length(stack) <= 4000),
  context text NOT NULL DEFAULT '' CHECK (char_length(context) <= 200),
  app_version text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_errors_created_idx ON client_errors (created_at DESC);
