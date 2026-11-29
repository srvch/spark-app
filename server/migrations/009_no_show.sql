-- Hosts can mark a joined member who did not turn up after the Spark ends.
ALTER TABLE joins ADD COLUMN no_show_at timestamptz;
