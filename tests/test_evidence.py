from fastapi.testclient import TestClient

from vericlaim.main import app

client = TestClient(app)
CLAIM = {
    "policy_id": "POL-SYN-AUTO-001",
    "incident_date": "2026-11-17",
    "incident_type": "collision",
    "description": "Lateral impact while parking.",
    "estimated_amount_eur": "1850",
}


def test_bundled_evidence_screen_and_handoff():
    assert client.get("/").status_code == 200
    response = client.get("/api/evidence/demo/CLM-SYN-001")
    assert response.status_code == 200
    result = response.json()
    assert set(result) == {"claim_id", "policy_id", "evidences", "issues"}
    assert result["claim_id"] == "CLM-SYN-001"
    evidence = {item["evidence_id"]: item for item in result["evidences"]}
    estimate = evidence["ev-estimate"]
    assert estimate["attributes"]["amount_eur"] == "1850"
    assert estimate["attributes"]["date"] == "2026-11-18"
    assert estimate["attributes"]["repair_parts"] == ["front_left_fender", "front_left_door"]
    assert estimate["attributes"]["field_sources"]["repair_items"] == "repair-estimate.txt#line=4"
    assert estimate["source_ref"] == "repair-estimate.txt#line=5"
    assert evidence["ev-form-amount"]["source_ref"] == "claim#/estimated_amount_eur"
    assert result["issues"] == []


def test_missing_estimate_keeps_the_form_evidence():
    response = client.get("/api/evidence/demo/CLM-SYN-002")
    assert response.status_code == 200
    result = response.json()
    assert result["issues"][0]["code"] == "missing_document"
    assert {item["evidence_id"] for item in result["evidences"]} == {
        "ev-form-incident", "ev-form-amount", "ev-estimate-status",
    }


def test_uploaded_estimate_is_parsed_and_bad_document_is_reported():
    response = client.post(
        "/api/evidence", data=CLAIM,
        files={"estimate": ("quote.txt", b"Total: 1800 EUR\nDate: 2026-11-18", "text/plain")},
    )
    assert response.status_code == 200
    estimate = next(item for item in response.json()["evidences"] if item["evidence_id"] == "ev-estimate")
    assert estimate["attributes"]["amount_eur"] == "1800"
    assert estimate["source_ref"] == "quote.txt#line=1"

    response = client.post(
        "/api/evidence", data=CLAIM,
        files={"estimate": ("quote.txt", b"Not an estimate", "text/plain")},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["issues"][0]["code"] == "extraction_failed"
    assert all(item["evidence_id"] != "ev-estimate" for item in result["evidences"])


def test_upload_validation_rejects_invalid_date():
    response = client.post("/api/evidence", data={**CLAIM, "incident_date": "not-a-date"})
    assert response.status_code == 422


def test_existing_decision_route_uses_extracted_evidence(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    response = client.get("/api/demo/CLM-SYN-001")
    assert response.status_code == 200
    decision = response.json()["decision"]
    assert decision["decision"] == "covered"
    assert decision["eligible_amount_eur"] == "1550"
    assert "ev-estimate" in decision["citations"]
