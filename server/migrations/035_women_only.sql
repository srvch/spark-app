-- Women-only Sparks: hosted by a woman, shown only to women, joined only with a profile photo.
ALTER TABLE sparks DROP CONSTRAINT IF EXISTS sparks_audience_check;
ALTER TABLE sparks ADD CONSTRAINT sparks_audience_check CHECK (audience IN ('everyone', 'verified', 'women_only'));
ALTER TABLE spark_series DROP CONSTRAINT IF EXISTS spark_series_audience_check;
ALTER TABLE spark_series ADD CONSTRAINT spark_series_audience_check CHECK (audience IN ('everyone', 'verified', 'women_only'));
