"""Cross-camera Re-ID using OSNet (torchreid) appearance embeddings."""
import logging
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

_model: Optional[object] = None
_transform: Optional[object] = None


def load_model() -> None:
    global _model, _transform
    try:
        import torchreid
        import torch
        from torchvision import transforms

        _model = torchreid.models.build_model(
            name='osnet_x1_0',
            num_classes=1000,
            pretrained=True,
        )
        _model.eval()
        if torch.cuda.is_available():
            _model = _model.cuda()

        _transform = transforms.Compose([
            transforms.ToPILImage(),
            transforms.Resize((256, 128)),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
        ])
        logger.info('OSNet Re-ID model loaded')
    except ImportError:
        logger.warning('torchreid not installed — Re-ID disabled (will use new global ID for each appearance)')
    except Exception as exc:
        logger.error('Failed to load OSNet: %s', exc)


def extract_embedding(person_crop: np.ndarray) -> Optional[list[float]]:
    """Extract normalized OSNet appearance embedding from a person crop."""
    if _model is None or _transform is None:
        return None

    try:
        import torch

        tensor = _transform(person_crop).unsqueeze(0)
        if torch.cuda.is_available():
            tensor = tensor.cuda()

        with torch.no_grad():
            feat = _model(tensor)
            if isinstance(feat, (list, tuple)):
                feat = feat[0]
            feat = feat.squeeze()
            feat = feat / (feat.norm() + 1e-8)

        return feat.cpu().tolist()
    except Exception as exc:
        logger.error('OSNet extraction error: %s', exc)
        return None


def cosine_similarity(a: list[float], b: list[float]) -> float:
    va = np.array(a, dtype=np.float32)
    vb = np.array(b, dtype=np.float32)
    dot = np.dot(va, vb)
    norm = np.linalg.norm(va) * np.linalg.norm(vb)
    if norm < 1e-8:
        return 0.0
    return float(dot / norm)
