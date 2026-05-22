INSERT INTO "app_settings" ("key", "value", "updated_at")
VALUES ('yolo_person_conf_threshold', '0.35', now())
ON CONFLICT ("key") DO NOTHING;
