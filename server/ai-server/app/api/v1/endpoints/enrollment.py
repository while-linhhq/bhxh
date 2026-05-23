import logging
from typing import List

import numpy as np
from fastapi import APIRouter, File, HTTPException, UploadFile

from app.core import app_settings_overrides as app_db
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
    min_upload = app_db.runtime_int(
        'enrollment_min_images', settings.enrollment_min_images, 1, 30,
    )
    min_emb = app_db.runtime_int(
        'enrollment_min_embeddings', settings.enrollment_min_embeddings, 1, 30,
    )
    min_emb = min(min_emb, min_upload)

    if len(files) < min_upload:
        raise HTTPException(
            400,
            f'Cần ít nhất {min_upload} ảnh (cấu hình hệ thống).',
        )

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

        try:
            import cv2

            # 1) Ảnh gốc upload — dùng khi đổi detector/model và cần tính lại embedding
            minio_client.put_object(
                settings.minio_bucket_enrollment,
                enrollment_original_key(employee_id, safe_name),
                raw,
                content_type=file.content_type or 'image/jpeg',
            )

            # 2) Crop từ mặt tốt nhất (heuristic quality) — dùng cho mean embedding hiện tại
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

    if len(embeddings) < min_emb:
        raise HTTPException(
            422,
            f'Chỉ có {len(embeddings)} ảnh nhận diện được khuôn mặt để tạo embedding (cần ≥ {min_emb}). '
            'Thử thêm ảnh hoặc góc/ánh sáng khác.',
        )

    # Mean embedding, re-normalize
    mean_emb = np.mean(np.array(embeddings, dtype=np.float32), axis=0)
    mean_emb /= np.linalg.norm(mean_emb) + 1e-8

    vector_db.upsert(employee_id, mean_emb.tolist())

    r = redis_client.get_sync_redis()
    r.delete('employee_embeddings')

    logger.info('Enrolled employee %s with %d embeddings', employee_id, len(embeddings))
    return {'success': True, 'embeddings_used': len(embeddings), 'images_saved': saved}


@router.post('/employees/{employee_id}/verify', summary='Kiểm tra ảnh vs ngưỡng pipeline (read-only)')
async def verify_enrollment(employee_id: str, files: List[UploadFile] = File(...)) -> dict:
    if not files:
        raise HTTPException(400, 'Cần ít nhất một ảnh')

    match_threshold = app_db.runtime_float(
        'face_match_threshold', settings.face_match_threshold, 0.0, 1.0,
    )
    enrolled = vector_db.get_enrolled_vector(employee_id)
    images_out: list[dict] = []

    for file in files:
        raw = await file.read()
        name = file.filename or 'image.jpg'
        frame = _decode_image(raw)
        if frame is None:
            images_out.append({'filename': name, 'ok': False, 'error': 'UNREADABLE_IMAGE'})
            continue

        detected = face_recognition.detect_and_embed(frame)
        if not detected:
            images_out.append({
                'filename': name,
                'ok': False,
                'error': 'NO_FACE',
                'facesDetected': 0,
            })
            continue

        best = max(detected, key=lambda f: f.quality)
        emb = best.embedding
        top5 = vector_db.search_top_k(emb, 5)

        sim_template: float | None = None
        if enrolled is not None:
            sim_template = float(
                np.dot(np.array(emb, dtype=np.float32), np.array(enrolled, dtype=np.float32)),
            )

        score_for_employee: float | None = sim_template
        similarity_source: str | None = 'enrolled_template' if sim_template is not None else None
        if score_for_employee is None:
            for iid, sc in top5:
                if iid == employee_id:
                    score_for_employee = float(sc)
                    similarity_source = 'qdrant_rank'
                    break

        is_employee_match = (
            score_for_employee is not None and score_for_employee >= match_threshold
        )

        top1_id = top5[0][0] if top5 else ''
        top1_score = float(top5[0][1]) if top5 else 0.0
        pipeline_identified_id: str | None = None
        if top1_id and top1_score >= match_threshold:
            pipeline_identified_id = top1_id

        images_out.append({
            'filename': name,
            'ok': True,
            'facesDetected': len(detected),
            'bestFaceQuality': float(best.quality),
            'bbox': best.bbox,
            'enrolledTemplatePresent': enrolled is not None,
            'similarityScore': score_for_employee,
            'similaritySource': similarity_source,
            'isEmployeeMatch': is_employee_match,
            'matchThreshold': match_threshold,
            'pipelineIdentifiedId': pipeline_identified_id,
            'pipelineBestMatch': (
                {'identityId': top1_id, 'score': top1_score} if top5 else None
            ),
            'qdrantTop5': [{'identityId': iid, 'score': sc} for iid, sc in top5],
        })

    return {
        'success': True,
        'employeeId': employee_id,
        'matchThreshold': match_threshold,
        'images': images_out,
    }


@router.post(
    '/employees/{employee_id}/augment',
    summary='Add camera-derived face embeddings to existing enrollment',
)
async def augment_employee_enrollment(
    employee_id: str,
    files: List[UploadFile] = File(...),
) -> dict:
    """Merge new face embeddings (e.g. stranger confirm) into the employee template."""
    if not files:
        raise HTTPException(400, 'Cần ít nhất một ảnh khuôn mặt')

    existing_weight = app_db.runtime_float(
        'enrollment_augment_existing_weight', settings.enrollment_augment_existing_weight, 0.0, 1.0,
    )

    new_embeddings: list[list[float]] = []
    saved = 0

    for file in files:
        raw = await file.read()
        safe_name = safe_upload_filename(file.filename or 'stranger_face.jpg')
        frame = _decode_image(raw)
        if frame is None:
            continue

        detected = face_recognition.detect_and_embed(frame)
        if not detected:
            continue

        best = max(detected, key=lambda f: f.quality)

        try:
            import cv2

            minio_client.put_object(
                settings.minio_bucket_enrollment,
                enrollment_original_key(employee_id, safe_name),
                raw,
                content_type=file.content_type or 'image/jpeg',
            )
            ok, buf = cv2.imencode('.jpg', best.crop, [cv2.IMWRITE_JPEG_QUALITY, 90])
            if ok:
                data = buf.tobytes()
                minio_client.put_object(
                    settings.minio_bucket_enrollment,
                    enrollment_processed_key(employee_id, safe_name),
                    data,
                )
                minio_client.put_object(
                    settings.minio_bucket_face_training,
                    training_enrollment_audit_key(employee_id, safe_name),
                    data,
                )
                saved += 1
        except Exception as exc:
            logger.warning('Augment save failed for %s: %s', employee_id, exc)

        new_embeddings.append(best.embedding)

    if not new_embeddings:
        raise HTTPException(
            422,
            'Không nhận diện được khuôn mặt trong ảnh người lạ. Thử ảnh đối chiếu có mặt rõ hơn.',
        )

    new_mean = np.mean(np.array(new_embeddings, dtype=np.float32), axis=0)
    new_mean /= np.linalg.norm(new_mean) + 1e-8

    old = vector_db.get_enrolled_vector(employee_id)
    if old is not None:
        old_arr = np.array(old, dtype=np.float32)
        merged = existing_weight * old_arr + (1.0 - existing_weight) * new_mean
        merged /= np.linalg.norm(merged) + 1e-8
        final = merged.tolist()
        had_prior = True
    else:
        final = new_mean.tolist()
        had_prior = False

    vector_db.upsert(employee_id, final)

    r = redis_client.get_sync_redis()
    r.delete('employee_embeddings')

    logger.info(
        'Augmented employee %s: %d new faces, prior_template=%s weight=%.2f',
        employee_id, len(new_embeddings), had_prior, existing_weight,
    )
    return {
        'success': True,
        'embeddings_added': len(new_embeddings),
        'images_saved': saved,
        'had_prior_template': had_prior,
        'existing_weight': existing_weight,
    }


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
