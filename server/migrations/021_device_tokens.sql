-- Native push tokens from the phone app (sent through Expo's push service to iPhones and Android phones).
CREATE TABLE IF NOT EXISTS device_tokens (
  token text PRIMARY KEY CHECK (char_length(token) <= 200),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS device_tokens_user_idx ON device_tokens (user_id);
