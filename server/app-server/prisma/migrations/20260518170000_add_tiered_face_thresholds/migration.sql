-- Tiered face confirmation thresholds (runtime-tunable via admin UI).
-- face_instant_threshold: confirm employee with 1 vote if score is very high.
-- face_fast_threshold: confirm with 2 votes at a lower score.
INSERT INTO app_settings (key, value, updated_at)
VALUES
  ('face_instant_threshold', '0.88', now()),
  ('face_fast_threshold',    '0.80', now())
ON CONFLICT (key) DO NOTHING;

-- Reduce stranger_mark_min_votes from 5 → 3 so strangers passing quickly
-- are still captured (at 10 FPS, 3 failed votes ≈ 0.3 s of face exposure).
UPDATE app_settings
SET value = '3', updated_at = now()
WHERE key = 'stranger_mark_min_votes' AND value = '5';
