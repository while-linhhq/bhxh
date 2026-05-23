ALTER TABLE "stranger_references" ADD COLUMN "work_date" DATE;

UPDATE "stranger_references"
SET "work_date" = ("created_at" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
WHERE "work_date" IS NULL;

ALTER TABLE "stranger_references" ALTER COLUMN "work_date" SET NOT NULL;

CREATE INDEX "stranger_references_stranger_id_work_date_idx"
  ON "stranger_references"("stranger_id", "work_date");
