-- Weekly series carry the skill level and audience of their Sparks (see 006).
ALTER TABLE spark_series
  ADD COLUMN skill text NOT NULL DEFAULT 'any' CHECK (skill IN ('any','beginner','intermediate')),
  ADD COLUMN audience text NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone','verified'));
