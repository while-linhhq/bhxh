"""Internal stranger reference maintenance (Qdrant)."""

from fastapi import APIRouter

from app.storage import vector_db

router = APIRouter()


@router.delete('/strangers/references/{reference_id}')
def delete_stranger_reference(reference_id: str) -> dict[str, bool]:
    vector_db.delete_stranger_reference_points(reference_id)
    return {'success': True}


@router.delete('/strangers/{stranger_id}')
def delete_stranger_vectors(stranger_id: str) -> dict[str, int | bool]:
    removed = vector_db.delete_stranger_vectors(stranger_id)
    return {'success': True, 'points_removed': removed}
