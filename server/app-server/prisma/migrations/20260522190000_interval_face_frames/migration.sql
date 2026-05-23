-- interval_face: seconds → pipeline frame count (default 5 frames between face runs per track)
INSERT INTO app_settings (key, value, updated_at)
VALUES ('interval_face', '5', now())
ON CONFLICT (key) DO UPDATE SET value = '5', updated_at = now();
