import os
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Literal

from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ValidationError, model_validator

from .claims import Evidence

MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_PHOTO_PIXELS = 20_000_000
DETECTION_THRESHOLD = 0.25
MAX_DETECTIONS = 20
predict_lock = Lock()


class Detection(BaseModel):
    label: str = Field(min_length=1, max_length=100)
    confidence: float = Field(ge=0, le=1)
    box_xyxy: tuple[float, float, float, float]

    @model_validator(mode="after")
    def validate_box(self) -> "Detection":
        left, top, right, bottom = self.box_xyxy
        if not (0 <= left < right <= 1 and 0 <= top < bottom <= 1):
            raise ValueError("Bounding box must have positive area and normalized coordinates.")
        return self


class PhotoAnalysis(BaseModel):
    status: Literal["not_provided", "disabled", "invalid_image", "unavailable", "rejected", "analyzed"]
    evidence: Evidence | None = None


def prepare_photo(content: bytes) -> Image.Image:
    if not content or len(content) > MAX_PHOTO_BYTES:
        raise ValueError("Photo must be no larger than 5 MB.")
    with Image.open(BytesIO(content), formats=["JPEG", "PNG"]) as image:
        if image.width * image.height > MAX_PHOTO_PIXELS:
            raise ValueError("Photo has too many pixels.")
        normalized = ImageOps.exif_transpose(image).convert("RGB")
        normalized.thumbnail((1280, 1280))
        return normalized


@lru_cache(maxsize=1)
def load_detector(weights: Path):
    from ultralytics import YOLO

    detector = YOLO(str(weights))
    if detector.task != "detect":
        raise ValueError("Expected YOLO object detection weights.")
    return detector


def predict_detections(weights: Path, photo: Image.Image) -> list[Detection]:
    # The cached predictor can be shared by simultaneous FastAPI requests.
    with predict_lock:
        result, = load_detector(weights).predict(
            source=photo, imgsz=640, conf=DETECTION_THRESHOLD, max_det=MAX_DETECTIONS, verbose=False,
        )
        class_ids = result.boxes.cls.tolist()
        scores = result.boxes.conf.tolist()
        coordinates = result.boxes.xyxyn.tolist()

    return [
        Detection(label=result.names[int(class_id)], confidence=score, box_xyxy=box)
        for class_id, score, box in zip(class_ids, scores, coordinates, strict=True)
    ]


def analyze_photo(attachment: tuple[str, bytes] | None) -> PhotoAnalysis:
    if attachment is None:
        return PhotoAnalysis(status="not_provided")
    filename, content = attachment
    try:
        photo = prepare_photo(content)
    except (OSError, ValueError, Image.DecompressionBombError):
        return PhotoAnalysis(status="invalid_image")

    configured_weights = os.getenv("YOLO_WEIGHTS")
    if not configured_weights:
        return PhotoAnalysis(status="disabled")
    weights = Path(configured_weights).expanduser()
    if weights.suffix.lower() != ".pt" or not weights.is_file():
        return PhotoAnalysis(status="unavailable")

    try:
        detections = predict_detections(weights, photo)
    except ValidationError:
        return PhotoAnalysis(status="rejected")
    except (ImportError, OSError, RuntimeError, ValueError):
        return PhotoAnalysis(status="unavailable")

    if detections:
        labels = ", ".join(dict.fromkeys(item.label for item in detections))
        summary = f"YOLO detections: {labels}."
    else:
        summary = "YOLO found no detections above the threshold. This does not establish an absence of damage."
    return PhotoAnalysis(status="analyzed", evidence=Evidence(
        evidence_id="ev-photo-observation", source_type="image", source_ref=filename,
        claim=summary, confidence=max((item.confidence for item in detections), default=0),
        attributes={
            "model": weights.name,
            "confidence_threshold": DETECTION_THRESHOLD,
            "detections": [item.model_dump(mode="json") for item in detections],
        },
    ))
