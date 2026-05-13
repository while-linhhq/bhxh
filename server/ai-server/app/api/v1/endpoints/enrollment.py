import logging
from typing import List

import numpy as np
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.core.config import settings
from app.pipeline import face_recognition
from app.storage import minio_client, redis_client, vector_db
from app.storage.minio_layout import (
    enrollment_original_key,
    enrollment_processed_key,
    safe_upload_filename,
    training_enrollment_audit_key,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/enrollment')

# face-enrollment: ảnh gốc + crop để nhúng lại (vĩnh viễn, xóa khi off-board).
# face-training: bản audit theo từng lần upload (vĩnh viễn, audit + retrain).


@router.post('/employees/{employee_id}', summary='Enroll employee face')
async def enroll_employee(
    employee_id: str,
    files: List[UploadFile] = File(...),
) -> dict:
    if len(files) < 5:
        raise HTTPException(400, 'Minimum 5 images required for reliable recognition')

    embeddings: list[list[float]] = []
    saved = 0

    for file in files:
        raw = await file.read()
        safe_name = safe_upload_filename(file.filename or 'upload.jpg')
        frame = _decode_image(raw)
        if frame is None:
            continue

        detected = face_recognition.detect_and_embed(frame)
        if not detected:
            continue

        best = max(detected, key=lambda f: f.quality)
        if best.quality < 0.5:
            continue

        try:
            import cv2

            # 1) Ảnh gốc upload — dùng khi đổi detector/model và cần tính lại embedding
            minio_client.put_object(
                settings.minio_bucket_enrollment,
                enrollment_original_key(employee_id, safe_name),
                raw,
                content_type=file.content_type or 'image/jpeg',
            )

            # 2) Crop chất lượng — dùng cho mean embedding hiện tại
            ok, buf = cv2.imencode('.jpg', best.crop, [cv2.IMWRITE_JPEG_QUALITY, 90])
            if ok:
                data = buf.tobytes()
                minio_client.put_object(
                    settings.minio_bucket_enrollment,
                    enrollment_processed_key(employee_id, safe_name),
                    data,
                )
                # 3) Audit / dataset retrain (bản ghi bất biến theo ngày)
                minio_client.put_object(
                    settings.minio_bucket_face_training,
                    training_enrollment_audit_key(employee_id, safe_name),
                    data,
                )
                saved += 1
        except Exception as exc:
            logger.warning('Failed to save enrollment objects for %s: %s', employee_id, exc)

        embeddings.append(best.embedding)

    if len(embeddings) < 3:
        raise HTTPException(
            422,
            f'Only {len(embeddings)} quality images found (need ≥3). '
            'Use clearer photos with different angles and lighting.',
        )

    # Mean embedding, re-normalize
    mean_emb = np.mean(np.array(embeddings, dtype=np.float32), axis=0)
    mean_emb /= np.linalg.norm(mean_emb) + 1e-8

    vector_db.upsert(employee_id, mean_emb.tolist())

    r = redis_client.get_sync_redis()
    r.delete('employee_embeddings')

    logger.info('Enrolled employee %s with %d embeddings', employee_id, len(embeddings))
    return {'success': True, 'embeddings_used': len(embeddings), 'images_saved': saved}


@router.delete('/employees/{employee_id}', summary='Remove employee enrollment (off-board face data)')
async def remove_employee(employee_id: str) -> dict:
    vector_db.delete(employee_id)

    b_enroll = settings.minio_bucket_enrollment
    b_train = settings.minio_bucket_face_training

    try:
        minio_client.remove_objects_with_prefix(b_enroll, f'employees/{employee_id}/')
    except Exception as exc:
        logger.warning('MinIO enrollment cleanup failed for %s: %s', employee_id, exc)

    try:
        minio_client.remove_objects_with_prefix(b_train, f'enrollment/employees/{employee_id}/')
        minio_client.remove_objects_with_prefix(b_train, f'recognition/employees/{employee_id}/')
    except Exception as exc:
        logger.warning('MinIO face-training cleanup failed for %s: %s', employee_id, exc)

    r = redis_client.get_sync_redis()
    r.delete('employee_embeddings')
    r.delete(f'employee:{employee_id}')

    logger.info('Removed enrollment + training audit for employee %s', employee_id)
    return {'success': True}


def _decode_image(raw: bytes):
    try:
        import cv2
        import numpy as _np
        arr = _np.frombuffer(raw, dtype=_np.uint8)
        return cv2.imdecode(arr, cv2.IMREAD_COLOR)
    except Exception:
        return None
