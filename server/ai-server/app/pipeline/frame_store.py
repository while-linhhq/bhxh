"""Per-camera ring buffer for recent frames (shared by detect/face task queues)."""
from __future__ import annotations

import threading
from collections import OrderedDict
from typing import Any


class CameraFrameStore:
    """Bounded store keyed by frame_count; evicts oldest when over capacity."""

    def __init__(self, depth: int) -> None:
        self._depth = max(4, depth)
        self._slots: OrderedDict[int, dict[str, Any]] = OrderedDict()
        self._lock = threading.Lock()

    def put(self, item: dict[str, Any]) -> int:
        frame_count = int(item['frame_count'])
        with self._lock:
            self._slots[frame_count] = item
            while len(self._slots) > self._depth:
                self._slots.popitem(last=False)
        return frame_count

    def get(self, frame_count: int) -> dict[str, Any] | None:
        with self._lock:
            return self._slots.get(frame_count)

    def depth(self) -> int:
        with self._lock:
            return len(self._slots)
