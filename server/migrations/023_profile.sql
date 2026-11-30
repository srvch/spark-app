-- Profile details collected after sign-in. The birthday is private; others see only an age band.
ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth date;
ALTER TABLE users ADD COLUMN IF NOT EXISTS gender text CHECK (gender IN ('man', 'woman', 'non_binary', 'prefer_not'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at timestamptz;
