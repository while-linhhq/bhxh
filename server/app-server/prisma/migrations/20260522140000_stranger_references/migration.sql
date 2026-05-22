CREATE TABLE "stranger_references" (
    "id" TEXT NOT NULL,
    "stranger_id" TEXT NOT NULL,
    "body_snapshot_path" TEXT NOT NULL,
    "face_snapshot_path" TEXT,
    "qdrant_face_point_id" BIGINT,
    "qdrant_body_point_id" BIGINT,
    "face_score" DOUBLE PRECISION,
    "body_score" DOUBLE PRECISION,
    "avg_score" DOUBLE PRECISION,
    "is_baseline" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stranger_references_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stranger_references_stranger_id_idx" ON "stranger_references"("stranger_id");
CREATE INDEX "stranger_references_stranger_id_is_baseline_idx" ON "stranger_references"("stranger_id", "is_baseline");

ALTER TABLE "stranger_references" ADD CONSTRAINT "stranger_references_stranger_id_fkey" FOREIGN KEY ("stranger_id") REFERENCES "strangers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
