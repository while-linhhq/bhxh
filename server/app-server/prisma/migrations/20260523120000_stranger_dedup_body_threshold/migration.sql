INSERT INTO app_settings (key, value, updated_at)
VALUES ('stranger_dedup_body_threshold', '0.55', now())
ON CONFLICT (key) DO NOTHING;
