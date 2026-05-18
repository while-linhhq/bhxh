import logging
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.pipeline.debug_preview import debug_preview

logger = logging.getLogger(__name__)
router = APIRouter(prefix='/cameras')

# Orchestrator is imported lazily to avoid circular imports
_orchestrator: Any = None


def set_orchestrator(orch: Any) -> None:
    global _orchestrator
    _orchestrator = orch


class CameraStartRequest(BaseModel):
    rtsp_url: str
    name: str = ''


class DebugPreviewRequest(BaseModel):
    enabled: bool


@router.post('/{camera_id}/start', summary='Start camera stream')
async def start_camera(camera_id: str, body: CameraStartRequest) -> dict:
    if _orchestrator is None:
        raise HTTPException(503, 'Orchestrator not initialized')
    try:
        _orchestrator.start_camera(camera_id, body.rtsp_url)
        return {'success': True, 'camera_id': camera_id}
    except Exception as exc:
        logger.error('Failed to start camera %s: %s', camera_id, exc)
        raise HTTPException(500, str(exc)) from exc


@router.post('/{camera_id}/stop', summary='Stop camera stream')
async def stop_camera(camera_id: str) -> dict:
    if _orchestrator is None:
        raise HTTPException(503, 'Orchestrator not initialized')
    try:
        _orchestrator.stop_camera(camera_id)
        return {'success': True, 'camera_id': camera_id}
    except Exception as exc:
        raise HTTPException(500, str(exc)) from exc


@router.get('/status', summary='List active cameras')
async def cameras_status() -> dict:
    if _orchestrator is None:
        return {'cameras': []}
    return {'cameras': _orchestrator.get_status()}


@router.post('/{camera_id}/debug-preview', summary='Enable/disable dashboard debug frame stream')
async def set_debug_preview(camera_id: str, body: DebugPreviewRequest) -> dict:
    debug_preview.set_enabled(camera_id, body.enabled)
    return {'success': True, 'camera_id': camera_id, 'enabled': body.enabled}
