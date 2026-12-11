"""Evaluate damage boxes independently of part naming, on the same vision manifest."""
import argparse
import json
import os
from pathlib import Path

from scripts.evaluate_vision_parts import PhotoCase, iou
from vericlaim.vision import PART_CONFIDENCE_THRESHOLD, analyze_photo


def evaluate(manifest: Path) -> list[dict]:
    rows = []
    for case in (PhotoCase.model_validate(row) for row in json.loads(manifest.read_text())):
        path = manifest.parent / case.photo
        analysis = analyze_photo((path.name, path.read_bytes()))
        if analysis.status != "analyzed" or analysis.part_status != "analyzed" or analysis.evidence is None:
            raise RuntimeError(f"{case.photo}: vision={analysis.status}, parts={analysis.part_status}")
        detections = analysis.evidence.attributes["detections"]
        remaining = [label.box_xyxy for label in case.annotations]
        matches = false_positives = 0
        for item in sorted(detections, key=lambda row: row["confidence"], reverse=True):
            if item["confidence"] < PART_CONFIDENCE_THRESHOLD:
                continue
            overlaps = [iou(item["box_xyxy"], expected) for expected in remaining]
            if overlaps and max(overlaps) >= 0.5:
                remaining.pop(overlaps.index(max(overlaps)))
                matches += 1
            else:
                false_positives += 1
        rows.append({
            "photo": case.photo,
            "damage_class_agnostic": {"tp": matches, "fp": false_positives, "fn": len(remaining)},
            "detections": detections,
        })
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    if not all(os.getenv(name) for name in ("YOLO_WEIGHTS", "YOLO_PART_WEIGHTS")):
        parser.error("Configure YOLO_WEIGHTS and YOLO_PART_WEIGHTS.")
    print(json.dumps(evaluate(args.manifest), indent=2))
