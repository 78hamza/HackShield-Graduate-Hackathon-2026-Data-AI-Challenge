import os
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Literal

from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ValidationError, model_validator

from .claims import Evidence, normalize_repair_parts

MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_PHOTO_PIXELS = 20_000_000
DETECTION_THRESHOLD = 0.25
MAX_DETECTIONS = 20
predict_lock = Lock()


class Detection(BaseModel):
    label: str = Field(min_length=1, max_length=100)
    confidence: float = Field(ge=0, le=1)
    box_xyxy: tuple[float, float, float, float]
    part: str | None = None
    part_confidence: float | None = Field(default=None, ge=0, le=1)

    @model_validator(mode="after")
    def validate_box(self) -> "Detection":
        left, top, right, bottom = self.box_xyxy
        if not (0 <= left < right <= 1 and 0 <= top < bottom <= 1):
            raise ValueError("Bounding box must have positive area and normalized coordinates.")
        return self


class PhotoAnalysis(BaseModel):
    status: Literal["not_provided", "disabled", "invalid_image", "unavailable", "rejected", "analyzed"]
    evidence: Evidence | None = None
    part_status: Literal["not_configured", "unavailable", "rejected", "analyzed"] = "not_configured"


def prepare_photo(content: bytes) -> Image.Image:
    if not content or len(content) > MAX_PHOTO_BYTES:
        raise ValueError("Photo must be no larger than 5 MB.")
    with Image.open(BytesIO(content), formats=["JPEG", "PNG"]) as image:
        if image.width * image.height > MAX_PHOTO_PIXELS:
            raise ValueError("Photo has too many pixels.")
        normalized = ImageOps.exif_transpose(image).convert("RGB")
        normalized.thumbnail((1280, 1280))
        return normalized


@lru_cache(maxsize=2)
def load_detector(weights: Path):
    from ultralytics import YOLO

    detector = YOLO(str(weights))
    if detector.task not in {"detect", "segment"}:
        raise ValueError("Expected YOLO object detection and segment weights.")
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


def _damage_coverage(damage: Detection, part: Detection) -> float:
    left = max(damage.box_xyxy[0], part.box_xyxy[0])
    top = max(damage.box_xyxy[1], part.box_xyxy[1])
    right = min(damage.box_xyxy[2], part.box_xyxy[2])
    bottom = min(damage.box_xyxy[3], part.box_xyxy[3])
    intersection = max(0, right - left) * max(0, bottom - top)
    damage_area = (damage.box_xyxy[2] - damage.box_xyxy[0]) * (damage.box_xyxy[3] - damage.box_xyxy[1])
    return intersection / damage_area


def attach_vehicle_parts(damages: list[Detection], parts: list[Detection]) -> list[Detection]:
    located = []
    for damage in damages:
        candidates = [
            (part, normalized[0], _damage_coverage(damage, part))
            for part in parts
            if part.confidence >= 0.5
            if (normalized := normalize_repair_parts(part.label))
        ]
        match = max(candidates, key=lambda item: item[2], default=None)
        located.append(
            damage.model_copy(update={"part": match[1], "part_confidence": match[0].confidence})
            if match is not None and match[2] >= 0.5 else damage
        )
    return located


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

    part_status: Literal["not_configured", "unavailable", "rejected", "analyzed"] = "not_configured"
    part_model_name = None
    if part_weights_value := os.getenv("YOLO_PART_WEIGHTS"):
        part_weights = Path(part_weights_value).expanduser()
        if part_weights.suffix.lower() != ".pt" or not part_weights.is_file():
            part_status = "unavailable"
        else:
            try:
                parts = predict_detections(part_weights, photo)
                detections = attach_vehicle_parts(detections, parts)
                part_model_name = part_weights.name
                part_status = "analyzed"
            except ValidationError:
                part_status = "rejected"
            except (ImportError, OSError, RuntimeError, ValueError):
                part_status = "unavailable"

    if detections:
        labels = ", ".join(dict.fromkeys(item.label for item in detections))
        summary = f"YOLO detections: {labels}."
    else:
        summary = "YOLO found no detections above the threshold. This does not establish an absence of damage."
    return PhotoAnalysis(status="analyzed", part_status=part_status, evidence=Evidence(
        evidence_id="ev-photo-observation", source_type="image", source_ref=filename,
        claim=summary, confidence=max((item.confidence for item in detections), default=0),
        attributes={
            "model": weights.name,
            "part_model": part_model_name,
            "part_status": part_status,
            "confidence_threshold": DETECTION_THRESHOLD,
            "detections": [item.model_dump(mode="json", exclude_none=True) for item in detections],
        },
    ))
