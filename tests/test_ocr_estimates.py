from io import BytesIO

from pypdf import PdfWriter

from vericlaim.claims import Claim, extract_evidence, read_estimate
from vericlaim.ocr import OCRLowQualityError, OCRUnavailableError


def scanned_pdf() -> bytes:
    writer = PdfWriter()
    writer.add_blank_page(width=300, height=300)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def claim() -> Claim:
    return Claim.model_validate({
        "claim_id": "CLM-OCR-TEST", "policy_id": "POL-SYN-AUTO-001",
        "incident": {"date": "2026-11-17", "type": "collision", "description": "Left door impact."},
        "estimated_amount_eur": "1850",
    })


def test_scanned_estimate_uses_ocr_with_page_provenance(monkeypatch):
    monkeypatch.setattr("vericlaim.ocr.ocr_pdf_pages", lambda content: [
        "Zone: front left door\nTotal: 1850 EUR\nDate: 2026-11-18",
    ])
    estimate = read_estimate(scanned_pdf(), "scan.pdf")
    assert estimate.extraction_method == "ocr"
    assert estimate.repair_parts == ["front_left_door"]
    assert estimate.field_sources["amount_eur"] == "scan.pdf#page=1&ocr_line=2"
    evidence = extract_evidence(claim(), ("scan.pdf", scanned_pdf()))
    assert evidence.issues == []
    assert evidence.evidences[-1].confidence == 0.8


def test_ocr_failure_is_explicit_and_preserves_form_evidence(monkeypatch):
    def unavailable(content):
        raise OCRUnavailableError("OCR is not installed.")

    monkeypatch.setattr("vericlaim.ocr.ocr_pdf_pages", unavailable)
    extracted = extract_evidence(claim(), ("scan.pdf", scanned_pdf()))
    assert extracted.issues[0].code == "ocr_unavailable"
    assert {item.evidence_id for item in extracted.evidences} == {
        "ev-form-incident", "ev-form-amount", "ev-estimate-status",
    }

    def unreadable(content):
        raise OCRLowQualityError("OCR found no readable text.")

    monkeypatch.setattr("vericlaim.ocr.ocr_pdf_pages", unreadable)
    extracted = extract_evidence(claim(), ("scan.pdf", scanned_pdf()))
    assert extracted.issues[0].code == "low_quality"
