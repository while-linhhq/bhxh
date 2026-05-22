-- Lower threshold for stranger face deduplication (separate from employee face_match).
-- Strangers lack multi-sample enrollment → same person from different angles needs
-- a more lenient cosine similarity threshold to avoid spam duplicates.
INSERT INTO app_settings (key, value, updated_at)
VALUES ('stranger_dedup_threshold', '0.55', now())
ON CONFLICT (key) DO NOTHING;
