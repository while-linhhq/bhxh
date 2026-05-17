-- Seed 11 new AI/tracking pipeline settings with their .env defaults.
-- ON CONFLICT DO NOTHING preserves any admin-edited values already in the table.

INSERT INTO app_settings (key, value, updated_at) VALUES
  ('combined_reid_threshold',    '0.50', now()),
  ('skeleton_weight',            '0.60', now()),
  ('handoff_skeleton_threshold', '0.45', now()),
  ('face_quality_threshold',     '0.50', now()),
  ('max_reid_persons',           '3',    now()),
  ('skeleton_conf_threshold',    '0.30', now()),
  ('bytetrack_high_thresh',      '0.25', now()),
  ('bytetrack_low_thresh',       '0.10', now()),
  ('bytetrack_new_track_thresh', '0.25', now()),
  ('bytetrack_buffer',           '30',   now()),
  ('bytetrack_match_thresh',     '0.80', now())
ON CONFLICT (key) DO NOTHING;
