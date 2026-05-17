-- Unify body_track_fps / face_recog_fps into pipeline_fps (data migration).
INSERT INTO app_settings (key, value, updated_at)
SELECT 'pipeline_fps', b.value, NOW()
FROM app_settings b
WHERE b.key = 'body_track_fps'
  AND NOT EXISTS (SELECT 1 FROM app_settings p WHERE p.key = 'pipeline_fps');

DELETE FROM app_settings
WHERE key IN ('body_track_fps', 'face_recog_fps');
