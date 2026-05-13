"""MinIO object layout & helpers.

Buckets (không đặt lifecycle auto-delete trên face-enrollment / face-training):

  face-enrollment — vĩnh viễn; xóa khi off-board / remove enrollment
    employees/{id}/original/{file}   — ảnh upload gốc (recalculate embedding)
    employees/{id}/processed/{file}   — crop dùng để nhúng

  face-training — vĩnh viễn; audit + retrain
    enrollment/employees/{id}/YYYY/MM/DD/{file}
    recognition/employees|strangers/{id}/YYYY/MM/DD/{camera}_{ts}.jpg

  snapshots — TTL trong minio_client (employees 365d, strangers 90d)
"""
from __future__ import annotations

import os
import re
from datetime import datetime


def safe_upload_filename(name: str) -> str:
    base = os.path.basename(name or '').strip() or 'upload.jpg'
    base = re.sub(r'[^\w.\-]', '_', base)
    if base in ('.', '..', '') or '..' in base:
        return 'upload.jpg'
    return base[:200]


def enrollment_original_key(employee_id: str, filename: str) -> str:
    return f'employees/{employee_id}/original/{safe_upload_filename(filename)}'


def enrollment_processed_key(employee_id: str, filename: str) -> str:
    return f'employees/{employee_id}/processed/{safe_upload_filename(filename)}'


def training_enrollment_audit_key(employee_id: str, filename: str, now: datetime | None = None) -> str:
    dt = now or datetime.now()
    date_path = dt.strftime('%Y/%m/%d')
    return f'enrollment/employees/{employee_id}/{date_path}/{safe_upload_filename(filename)}'


def training_recognition_key(
    *,
    identity_type: str,
    identity_id: str,
    camera_id: str,
    ts_compact: str,
    now: datetime | None = None,
) -> str:
    dt = now or datetime.now()
    date_path = dt.strftime('%Y/%m/%d')
    folder = 'employees' if identity_type == 'employee' else 'strangers'
    subject = (identity_id or 'unknown').strip()
    return f'recognition/{folder}/{subject}/{date_path}/{camera_id}_{ts_compact}.jpg'
