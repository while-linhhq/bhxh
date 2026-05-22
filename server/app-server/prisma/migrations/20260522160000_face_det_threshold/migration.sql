INSERT INTO "app_settings" ("key", "value", "updated_at")
VALUES ('face_det_threshold', '0.5', now())
ON CONFLICT ("key") DO NOTHING;
