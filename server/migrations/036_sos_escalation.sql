-- When an open SOS was escalated to the host and admins (after 15 minutes with no "I'm safe").
ALTER TABLE sos_alerts ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
