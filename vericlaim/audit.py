"""Deterministic cross-source checks. A signal prioritizes review; it is not a fraud finding."""

from datetime import date
from decimal import Decimal

from .claims import Consistency, ConsistencyFinding, Estimate, ExtractedEvidence, FraudRisk, normalize_repair_parts


def assess(extracted: ExtractedEvidence) -> tuple[FraudRisk, Consistency]:
    by_id = {item.evidence_id: item for item in extracted.evidences}
    incident = by_id["ev-form-incident"].attributes
    findings = [ConsistencyFinding(
        code=issue.code, message=issue.message, evidence_ids=[issue.evidence_id],
    ) for issue in extracted.issues]
    signals: list[str] = []
    score = 0.0
    estimate_evidence = by_id.get("ev-estimate")
    if estimate_evidence is not None and incident["type"] == "collision":
        estimate = Estimate.model_validate(estimate_evidence.attributes)
        declared = Decimal(by_id["ev-form-amount"].attributes["amount_eur"])
        incident_date = date.fromisoformat(incident["date"])
        if declared != estimate.amount_eur:
            message = f"Reported amount (€{declared}) differs from estimate (€{estimate.amount_eur})."
            signals.append(message)
            findings.append(ConsistencyFinding(
                code="amount_mismatch", message=message,
                evidence_ids=["ev-form-amount", "ev-estimate"],
            ))
            score += 0.45
        if estimate.date < incident_date:
            message = f"Estimate date ({estimate.date}) predates the incident ({incident_date})."
            signals.append(message)
            findings.append(ConsistencyFinding(
                code="estimate_predates_incident", message=message,
                evidence_ids=["ev-form-incident", "ev-estimate"],
            ))
            score += 0.45

        reported_part = incident.get("reported_part")
        if reported_part and estimate.repair_parts and reported_part not in estimate.repair_parts:
            findings.append(ConsistencyFinding(
                code="form_estimate_part_mismatch",
                message="The claim form and repair estimate list different vehicle parts. Confirm which part was damaged in this incident and ask for a corrected estimate if needed.",
                evidence_ids=["ev-form-incident", "ev-estimate"],
            ))

        photo_evidence = by_id.get("ev-photo-observation")
        if photo_evidence is not None and estimate.repair_parts:
            detections = photo_evidence.attributes.get("detections", [])
            photo_parts = {
                part
                for detection in detections
                if isinstance(detection, dict)
                if isinstance(detection.get("confidence"), (int, float)) and detection["confidence"] >= 0.5
                if detection.get("part_confidence") is None or (
                    isinstance(detection["part_confidence"], (int, float)) and detection["part_confidence"] >= 0.5
                )
                for part in normalize_repair_parts(
                    str(detection.get("part") or detection.get("label") or "")
                )
            }
            if photo_parts and photo_parts.isdisjoint(estimate.repair_parts):
                message = "The photo and repair estimate identify different vehicle parts. A reviewer must compare the sources."
                findings.append(ConsistencyFinding(
                    code="photo_estimate_part_mismatch", message=message,
                    evidence_ids=["ev-photo-observation", "ev-estimate"],
                ))

    status = "inconsistent" if findings and any(finding.code not in {"missing_document", "extraction_failed", "ocr_unavailable", "low_quality"} for finding in findings) else "ambiguous" if findings else "consistent"
    return (
        FraudRisk(score=score, signals=signals, assessment="not_assessed" if extracted.issues else "assessed"),
        Consistency(status=status, issues=[finding.message for finding in findings], findings=findings),
    )
