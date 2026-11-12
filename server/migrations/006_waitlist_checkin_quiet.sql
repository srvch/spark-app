-- Waitlist, skill level, verified-only Sparks, attendance check-in and quiet hours (see docs/design.md, part 3).
ALTER TABLE joins DROP CONSTRAINT IF EXISTS joins_status_check;
ALTER TABLE joins ADD CONSTRAINT joins_status_check
  CHECK (status IN ('requested','joined','declined','removed','left','waitlisted'));
ALTER TABLE joins ADD COLUMN checked_in_at timestamptz;

ALTER TABLE sparks
  ADD COLUMN skill text NOT NULL DEFAULT 'any' CHECK (skill IN ('any','beginner','intermediate')),
  ADD COLUMN audience text NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone','verified'));

ALTER TABLE users
  ADD COLUMN quiet_hours boolean NOT NULL DEFAULT true,
  ADD COLUMN timezone text NOT NULL DEFAULT 'Asia/Kolkata';


