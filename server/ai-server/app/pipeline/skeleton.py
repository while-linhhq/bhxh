"""Confidence-weighted, camera-angle-robust body-proportion descriptor.

Problem context
---------------
Uniform wearers break appearance-based ReID (OSNet) because all crops look
similar in colour/texture.  Pure skeleton ratios also fail when the camera
angle changes: a shoulder-width ratio measured from 0° (front) is different
from the same measurement at 60° (oblique).

Strategy
--------
* VERTICAL features — torso/height, leg/height, torso:leg ratio — are
  invariant to horizontal rotation.  Weight 1.0 always.
* HORIZONTAL features — shoulder width, hip width — degrade with angle.
  They are included but weighted by their keypoint detection confidence
  so that a side-view descriptor (low shoulder conf) gracefully compares
  against a front-view one.

Descriptor layout (DESCRIPTOR_DIM = 9 floats)
----------------------------------------------
  [0] torso_ratio          torso_len / body_height   — angle-invariant
  [1] leg_ratio            leg_len   / body_height   — angle-invariant
  [2] torso_leg_ratio      torso_len / leg_len       — angle-invariant
  [3] shoulder_ratio       shoulder_w / body_height  — angle-sensitive
  [4] hip_ratio            hip_w      / body_height  — angle-sensitive
  [5] shoulder_conf        min(l_shoulder, r_shoulder) confidence
  [6] hip_conf             min(l_hip, r_hip) confidence
  [7] torso_conf           geometric-mean of shoulder+hip conf
  [8] leg_conf             geometric-mean of hip+ankle conf

Similarity
----------
Gaussian similarity  exp(-SCALE * Δ²) per feature, weighted by the lower
of the two feature confidences.  Vertical features use SCALE_V = 50
(tight), horizontal use SCALE_H = 20 (looser, tolerates angle variation).
"""
import logging
import math
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

# COCO 17-keypoint indices
_NOSE = 0
_L_SHOULDER, _R_SHOULDER = 5, 6
_L_HIP, _R_HIP = 11, 12
_L_ANKLE, _R_ANKLE = 15, 16

DESCRIPTOR_DIM = 9
_CONF_THRESHOLD = 0.30   # minimum keypoint confidence to trust a measurement
_SCALE_V = 50.0          # Gaussian scale for vertical (angle-invariant) features
_SCALE_H = 20.0          # Gaussian scale for horizontal (angle-sensitive) features


def extract(keypoints: np.ndarray, conf_threshold: float = _CONF_THRESHOLD) -> Optional[list[float]]:
    """Return a 9-float body-proportion descriptor, or None if data is insufficient.

    Parameters
    ----------
    keypoints : np.ndarray, shape (17, 3)
        COCO-format pose keypoints: columns = x, y, confidence.
    conf_threshold : float
        Minimum confidence for a keypoint pair to be considered visible.
    """
    if keypoints is None or keypoints.ndim != 2 or keypoints.shape[0] < 17:
        return None

    kp = keypoints.astype(np.float32)

    def pt(i: int) -> np.ndarray:
        return kp[i, :2]

    def pconf(i: int) -> float:
        return float(kp[i, 2])

    def pair_conf(i: int, j: int) -> float:
        return min(pconf(i), pconf(j))

    def mid(i: int, j: int) -> np.ndarray:
        return (pt(i) + pt(j)) * 0.5

    def dist(a: np.ndarray, b: np.ndarray) -> float:
        return float(np.linalg.norm(a - b))

    shoulder_mid = mid(_L_SHOULDER, _R_SHOULDER)
    hip_mid = mid(_L_HIP, _R_HIP)
    ankle_mid = mid(_L_ANKLE, _R_ANKLE)

    # Body height: nose → ankle midpoint (most stable vertical reference)
    body_h = dist(pt(_NOSE), ankle_mid)
    if body_h < 1.0:
        return None  # degenerate / partially off-frame

    # --- Vertical (angle-invariant) ---
    torso_len = dist(shoulder_mid, hip_mid)
    leg_len = dist(hip_mid, ankle_mid)
    torso_conf = math.sqrt(pair_conf(_L_SHOULDER, _R_SHOULDER) * pair_conf(_L_HIP, _R_HIP))
    leg_conf = math.sqrt(pair_conf(_L_HIP, _R_HIP) * pair_conf(_L_ANKLE, _R_ANKLE))

    # Require at least torso OR leg to be reliably visible
    if torso_conf < conf_threshold and leg_conf < conf_threshold:
        return None

    torso_ratio = torso_len / body_h
    leg_ratio = leg_len / body_h
    torso_leg_ratio = torso_len / (leg_len + 1e-6)

    # --- Horizontal (angle-sensitive) ---
    shoulder_w = dist(pt(_L_SHOULDER), pt(_R_SHOULDER))
    hip_w = dist(pt(_L_HIP), pt(_R_HIP))
    shoulder_conf = pair_conf(_L_SHOULDER, _R_SHOULDER)
    hip_conf = pair_conf(_L_HIP, _R_HIP)

    shoulder_ratio = shoulder_w / body_h
    hip_ratio = hip_w / body_h

    return [
        torso_ratio,       # [0] vertical — invariant
        leg_ratio,         # [1] vertical — invariant
        torso_leg_ratio,   # [2] vertical — invariant
        shoulder_ratio,    # [3] horizontal — angle-sensitive
        hip_ratio,         # [4] horizontal — angle-sensitive
        shoulder_conf,     # [5] weight for [3]
        hip_conf,          # [6] weight for [4]
        torso_conf,        # [7] weight for [0] and [1]
        leg_conf,          # [8] weight for [1]
    ]


def similarity(a: list[float], b: list[float]) -> float:
    """Confidence-weighted Gaussian similarity ∈ [0, 1] between two descriptors.

    Vertical features are always trusted (weight 1.0 × min keypoint conf).
    Horizontal features are weighted by min(conf_a, conf_b) so that a
    side-view (low shoulder confidence) gracefully matches a front-view.
    """
    if len(a) < DESCRIPTOR_DIM or len(b) < DESCRIPTOR_DIM:
        return 0.0

    def gauss(va: float, vb: float, scale: float) -> float:
        d = va - vb
        return math.exp(-scale * d * d)

    # (value_idx_a, value_idx_b, conf_a_idx, conf_b_idx, scale)
    features = [
        (0, 0, 7, 7, _SCALE_V),   # torso_ratio
        (1, 1, 8, 8, _SCALE_V),   # leg_ratio
        (2, 2, None, None, _SCALE_V),  # torso_leg_ratio — always weight 1
        (3, 3, 5, 5, _SCALE_H),   # shoulder_ratio
        (4, 4, 6, 6, _SCALE_H),   # hip_ratio
    ]

    total_w = 0.0
    score = 0.0

    for vi, vj, ci, cj, scale in features:
        w = 1.0 if ci is None else min(a[ci], b[cj])
        if w < _CONF_THRESHOLD:
            continue
        score += w * gauss(a[vi], b[vj], scale)
        total_w += w

    if total_w < 1e-6:
        return 0.0

    return score / total_w
