"""Measure localized part precision/recall on annotated photos using the installed YOLO models."""
import argparse
import json
import os
from pathlib import Path

from pydantic import BaseModel, Field

from vericlaim.claims import VehiclePart, normalize_repair_parts
from vericlaim.vision import Detection, analyze_photo


class Annotation(BaseModel):
    part: VehiclePart
    box_xyxy: tuple[float, float, float, float]


class PhotoCase(BaseModel):
    photo: str
    annotations: list[Annotation] = Field(default_factory=list)


def iou(a: tuple, b: tuple) -> float:
    intersection = max(0, min(a[2], b[2]) - max(a[0], b[0])) * max(0, min(a[3], b[3]) - max(a[1], b[1]))
    area = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1])
    return intersection / (area - intersection)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    if not os.getenv("YOLO_WEIGHTS"):
        parser.error("Set YOLO_WEIGHTS before running the vision evaluation.")
    cases = [PhotoCase.model_validate(row) for row in json.loads(args.manifest.read_text())]
    if not cases or not any(case.annotations for case in cases):
        parser.error("Provide at least one annotated damage region.")
    seen = set()
    for case in cases:
        if case.photo in seen:
            parser.error(f"Duplicate photo: {case.photo}")
        seen.add(case.photo)
        for annotation in case.annotations:
            x1, y1, x2, y2 = annotation.box_xyxy
            if not (0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1):
                parser.error(f"Invalid normalized box for {case.photo}")
    true_positives = predictions = annotations = generic = 0
    rows = []
    for case in cases:
        path = args.manifest.parent / case.photo
        result = analyze_photo((path.name, path.read_bytes()))
        if result.status != "analyzed" or result.part_status in {"unavailable", "rejected"} or result.evidence is None:
            parser.exit(2, f"{case.photo}: vision={result.status}, parts={result.part_status}\n")
        candidates = sorted(
            (Detection.model_validate(row) for row in result.evidence.attributes["detections"]),
            key=lambda item: item.confidence, reverse=True,
        )
        remaining = set(range(len(case.annotations)))
        hits = located = unlocated = 0
        for item in candidates:
            if item.confidence < 0.5 or (item.part_confidence is not None and item.part_confidence < 0.5):
                continue
            parts = normalize_repair_parts(item.part or item.label)
            if not parts:
                unlocated += 1
                continue
            located += 1
            matching = [(iou(item.box_xyxy, case.annotations[index].box_xyxy), index)
                        for index in remaining if case.annotations[index].part in parts]
            overlap, index = max(matching, default=(0, -1))
            if overlap >= 0.5:
                hits += 1
                remaining.remove(index)
        true_positives += hits
        predictions += located
        annotations += len(case.annotations)
        generic += unlocated
        rows.append({"photo": case.photo, "part_model": result.part_status, "matches": hits,
                     "part_predictions": located, "unlocated_detections": unlocated,
                     "expected_regions": len(case.annotations)})
    print(json.dumps({
        "protocol": "Same part label and at least 0.5 IoU, one match per annotation. Confidence >= 0.5.",
        "precision": true_positives / predictions if predictions else None,
        "recall": true_positives / annotations,
        "false_positive_regions": predictions - true_positives,
        "missed_regions": annotations - true_positives,
        "unlocated_detections": generic,
        "cases": rows,
    }, indent=2))


if __name__ == "__main__":
    main()
