-- Online Sparks: a video call instead of a place. The meeting link is shown only to people who have joined.
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'in_person' CHECK (format IN ('in_person', 'online'));
ALTER TABLE sparks ADD COLUMN IF NOT EXISTS meeting_url text;
ALTER TABLE spark_series ADD COLUMN IF NOT EXISTS format text NOT NULL DEFAULT 'in_person' CHECK (format IN ('in_person', 'online'));
ALTER TABLE spark_series ADD COLUMN IF NOT EXISTS meeting_url text;
