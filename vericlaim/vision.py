import logging
import os
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from threading import Lock
from typing import Literal

from PIL import Image, ImageOps
from pydantic import BaseModel, Field, ValidationError, computed_field, model_validator

from .claims import Evidence, normalize_repair_parts

MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_PHOTO_PIXELS = 20_000_000
DETECTION_THRESHOLD = 0.25
MAX_DETECTIONS = 20
PART_CONFIDENCE_THRESHOLD = 0.5
PART_COVERAGE_THRESHOLD = 0.5
PART_OVERLAP_MARGIN = 0.1
predict_lock = Lock()
logger = logging.getLogger(__name__)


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


def localized_part(detection: dict) -> str | None:
    """Use the same confidence and label rules for claim audit and evaluation."""
    confidence = detection.get("confidence")
    part_confidence = detection.get("part_confidence")
    if not isinstance(confidence, (float, int)) or confidence < PART_CONFIDENCE_THRESHOLD:
        return None
    if part_confidence is not None and (
        not isinstance(part_confidence, (float, int)) or part_confidence < PART_CONFIDENCE_THRESHOLD
    ):
        return None
    labels = normalize_repair_parts(str(detection.get("part") or detection.get("label") or ""))
    return labels[0] if len(labels) == 1 else None


class PartLocalization(BaseModel):
    status: Literal["not_assessed", "no_detections", "unlocated", "partial", "located"]
    total_detections: int = 0
    located_detections: int = 0
    parts: list[str] = Field(default_factory=list)


class PhotoAnalysis(BaseModel):
    status: Literal["not_provided", "disabled", "invalid_image", "unavailable", "rejected", "analyzed"]
    evidence: Evidence | None = None
    part_status: Literal["not_configured", "unavailable", "rejected", "analyzed"] = "not_configured"

    @computed_field
    @property
    def part_localization(self) -> PartLocalization:
        if self.status != "analyzed" or self.evidence is None:
            return PartLocalization(status="not_assessed")
        detections = self.evidence.attributes.get("detections", [])
        located = [part for item in detections if isinstance(item, dict) and (part := localized_part(item))]
        if not detections:
            status = "no_detections"
        elif not located:
            status = "unlocated"
        else:
            status = "located" if len(located) == len(detections) else "partial"
        return PartLocalization(
            status=status, total_detections=len(detections),
            located_detections=len(located), parts=list(dict.fromkeys(located)),
        )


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
        raise ValueError("Expected YOLO detection or segmentation weights.")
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
    eligible_parts = [
        (part, names[0]) for part in parts
        if part.confidence >= PART_CONFIDENCE_THRESHOLD
        if len(names := normalize_repair_parts(part.label)) == 1
    ]
    located = []
    for damage in damages:
        best_by_name: dict[str, tuple[float, float]] = {}
        for part, name in eligible_parts:
            coverage = _damage_coverage(damage, part)
            if coverage >= PART_COVERAGE_THRESHOLD:
                best_by_name[name] = max(best_by_name.get(name, (0, 0)), (coverage, part.confidence))
        candidates = sorted(best_by_name.items(), key=lambda item: item[1], reverse=True)
        if not candidates:
            located.append(damage)
            continue
        name, (coverage, confidence) = candidates[0]
        # Duplicate boxes for the same part agree. Different parts with similar overlap do not.
        if len(candidates) > 1 and coverage - candidates[1][1][0] < PART_OVERLAP_MARGIN:
            located.append(damage)
        else:
            located.append(damage.model_copy(update={"part": name, "part_confidence": confidence}))
    return located


def analyze_photo(attachment: tuple[str, bytes] | None) -> PhotoAnalysis:
    if attachment is None:
        return PhotoAnalysis(status="not_provided")
    filename, content = attachment
    try:
        photo = prepare_photo(content)
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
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
    except Exception:
        logger.exception("Damage detector failed. Proceeding with form and estimate evidence.")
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
            except Exception:
                logger.exception("Vehicle part detector failed. Keeping damage detections.")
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
