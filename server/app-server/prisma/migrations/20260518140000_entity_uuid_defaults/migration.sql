-- UUID defaults for new rows (existing manual IDs unchanged).
ALTER TABLE "roles" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
ALTER TABLE "employees" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
ALTER TABLE "cameras" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
ALTER TABLE "strangers" ALTER COLUMN "id" SET DEFAULT gen_random_uuid();
