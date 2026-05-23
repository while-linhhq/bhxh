INSERT INTO app_settings (key, value, updated_at)
VALUES ('stranger_face_weak_below', '0.4', now())
ON CONFLICT (key) DO NOTHING;
