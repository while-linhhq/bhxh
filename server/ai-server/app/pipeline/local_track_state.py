"""Per-camera local track state machine (TENTATIVE / CONFIRMED / LOST / REMOVED).

Wraps ByteTrack ``local_track_id`` — gates face, visit, and identity side effects until CONFIRMED.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

from app.core import app_settings_overrides as app_db

logger = logging.getLogger(__name__)


class TrackState(str, Enum):
    TENTATIVE = 'TENTATIVE'
    CONFIRMED = 'CONFIRMED'
    LOST = 'LOST'
    REMOVED = 'REMOVED'


@dataclass
class LocalTrackInfo:
    state: TrackState
    first_seen: float
    last_det_time: float
    lost_since: Optional[float] = None
    entered: bool = False
    last_bbox: list[float] = field(default_factory=list)


@dataclass
class LocalTrackUpdateResult:
    """Result of one frame state-machine tick."""

    states: dict[int, LocalTrackInfo]
    removed_ids: list[int]


class LocalTrackStateMachine:
    """One instance per camera."""

    def __init__(self, camera_id: str) -> None:
        self.camera_id = camera_id
        self._tracks: dict[int, LocalTrackInfo] = {}

    def reset(self) -> None:
        self._tracks.clear()

    def update(
        self,
        detected_ids: set[int],
        timestamp: float,
        bboxes: dict[int, list[float]],
    ) -> LocalTrackUpdateResult:
        cfg = app_db.runtime_local_track()
        removed: list[int] = []

        for tid, info in list(self._tracks.items()):
            if tid in detected_ids:
                continue
            if info.state == TrackState.REMOVED:
                continue

            gap = timestamp - info.last_det_time
            if info.state == TrackState.TENTATIVE:
                if gap >= cfg['max_tentative_sec']:
                    info.state = TrackState.REMOVED
                    removed.append(tid)
            elif info.state == TrackState.CONFIRMED:
                if gap >= cfg['max_convert_lost']:
                    info.state = TrackState.LOST
                    info.lost_since = timestamp
                    logger.debug(
                        'Track %s cam %s: CONFIRMED -> LOST (no det %.2fs)',
                        tid, self.camera_id, gap,
                    )
            elif info.state == TrackState.LOST:
                since_lost = timestamp - (info.lost_since or info.last_det_time)
                if since_lost >= cfg['max_lost_sec']:
                    info.state = TrackState.REMOVED
                    removed.append(tid)
                    logger.debug(
                        'Track %s cam %s: LOST -> REMOVED (%.2fs)',
                        tid, self.camera_id, since_lost,
                    )

        for tid in detected_ids:
            bbox = bboxes.get(tid, [])
            if tid not in self._tracks:
                self._tracks[tid] = LocalTrackInfo(
                    state=TrackState.TENTATIVE,
                    first_seen=timestamp,
                    last_det_time=timestamp,
                    last_bbox=list(bbox) if bbox else [],
                )
                continue

            info = self._tracks[tid]
            info.last_det_time = timestamp
            if bbox:
                info.last_bbox = list(bbox)

            if info.state == TrackState.TENTATIVE:
                if timestamp - info.first_seen >= cfg['min_confirm_sec']:
                    info.state = TrackState.CONFIRMED
                    info.lost_since = None
                    logger.debug(
                        'Track %s cam %s: TENTATIVE -> CONFIRMED',
                        tid, self.camera_id,
                    )
            elif info.state == TrackState.LOST:
                info.state = TrackState.CONFIRMED
                info.lost_since = None
                logger.debug(
                    'Track %s cam %s: LOST -> CONFIRMED (det back)',
                    tid, self.camera_id,
                )
            elif info.state == TrackState.CONFIRMED:
                info.lost_since = None

        for tid in removed:
            self._tracks.pop(tid, None)

        active = {
            tid: info
            for tid, info in self._tracks.items()
            if info.state != TrackState.REMOVED
        }
        return LocalTrackUpdateResult(states=active, removed_ids=removed)

    def mark_entered(self, local_track_id: int) -> None:
        info = self._tracks.get(local_track_id)
        if info is not None:
            info.entered = True

    def get_lost_for_overlay(self) -> dict[int, LocalTrackInfo]:
        """LOST tracks with last known bbox (for debug preview)."""
        return {
            tid: info
            for tid, info in self._tracks.items()
            if info.state == TrackState.LOST and info.last_bbox
        }
