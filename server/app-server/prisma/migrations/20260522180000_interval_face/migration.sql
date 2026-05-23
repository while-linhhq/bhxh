INSERT INTO app_settings (key, value, updated_at)
VALUES ('interval_face', '1.0', now())
ON CONFLICT (key) DO NOTHING;
