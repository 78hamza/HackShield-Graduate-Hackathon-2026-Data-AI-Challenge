from fastapi.testclient import TestClient
import pytest

from vericlaim.claims import Decision
from vericlaim.gate import DecisionValidationError, validate_decision
from vericlaim.main import app, demo


client = TestClient(app)
REVIEW_KEY = "synthetic-review-key-for-tests"
REVIEW_HEADERS = {"X-Review-Key": REVIEW_KEY}
CLAIM = {
    "policy_id": "POL-SYN-AUTO-001",
    "incident_date": "2026-11-17",
    "incident_type": "collision",
    "description": "Lateral impact while parking.",
    "estimated_amount_eur": "1850",
}


def test_gate_rejects_invented_citation_and_tampered_amount(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    result = demo("CLM-SYN-001")
    invented = result.decision.model_copy(update={"citations": [*result.decision.citations, "ev-invented"]})
    with pytest.raises(DecisionValidationError, match="missing"):
        validate_decision(result.evidence_store, invented)

    wrong_amount = Decision.model_validate({**result.decision.model_dump(), "eligible_amount_eur": "9999"})
    with pytest.raises(DecisionValidationError, match="Eligible amount"):
        validate_decision(result.evidence_store, wrong_amount)


def test_saved_claim_review_and_metrics(tmp_path, monkeypatch):
    monkeypatch.setenv("VERICLAIM_DB_PATH", str(tmp_path / "claims.sqlite3"))
    monkeypatch.setenv("REVIEW_API_KEY", REVIEW_KEY)
    monkeypatch.delenv("LLM_MODEL", raising=False)
    covered = client.post("/api/claims", data=CLAIM, files={
        "estimate": ("estimate.txt", b"Zone: front left door\nTotal: 1850 EUR\nDate: 2026-11-18"),
    })
    assert covered.status_code == 200
    covered_data = covered.json()
    assert covered_data["workflow"]["state"] == "completed"
    assert covered_data["evidence_store"]["consistency"]["findings"] == []
    claim_id = covered_data["decision"]["claim_id"]
    saved = client.get(f"/api/claims/{claim_id}", headers=REVIEW_HEADERS)
    assert saved.status_code == 200
    assert saved.json()["result"]["decision"]["eligible_amount_eur"] == "1550"

    missing = client.post("/api/claims", data=CLAIM)
    assert missing.status_code == 200
    missing_data = missing.json()
    assert missing_data["workflow"]["state"] == "needs_human_review"
    assert missing_data["workflow"]["stages"][0]["status"] == "missing_document"
    review_id = missing_data["decision"]["claim_id"]
    reviews = client.get("/api/reviews", headers=REVIEW_HEADERS).json()
    assert [item["claim_id"] for item in reviews] == [review_id]
    resolved = client.post(f"/api/reviews/{review_id}/resolve", headers=REVIEW_HEADERS, json={
        "reviewer": "demo-reviewer", "outcome": "request_more_evidence", "note": "Please provide the estimate.",
    })
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"
    assert client.get("/api/metrics", headers=REVIEW_HEADERS).json()["runs"] == 2
    assert client.get("/api/metrics", headers=REVIEW_HEADERS).json()["pending_reviews"] == 0


def test_unreadable_estimate_preserves_provenance_and_routes_to_review(tmp_path, monkeypatch):
    monkeypatch.setenv("VERICLAIM_DB_PATH", str(tmp_path / "claims.sqlite3"))
    monkeypatch.delenv("LLM_MODEL", raising=False)
    response = client.post("/api/claims", data=CLAIM, files={
        "estimate": ("broken.txt", b"not an estimate"),
    })
    assert response.status_code == 200
    payload = response.json()
    assert payload["decision"]["route"] == "human_review"
    assert payload["workflow"]["stages"][0]["status"] == "extraction_failed"
    assert "ev-estimate-status" in payload["decision"]["citations"]


def test_invalid_decision_is_rejected_and_failure_is_saved(tmp_path, monkeypatch):
    monkeypatch.setenv("VERICLAIM_DB_PATH", str(tmp_path / "claims.sqlite3"))
    monkeypatch.setenv("REVIEW_API_KEY", REVIEW_KEY)
    monkeypatch.delenv("LLM_MODEL", raising=False)
    from vericlaim import workflow

    original = workflow.decide

    def invalid(store):
        decision = original(store)
        return decision.model_copy(update={"citations": [*decision.citations, "ev-invented"]})

    monkeypatch.setattr(workflow, "decide", invalid)
    response = client.post("/api/claims", data=CLAIM, files={
        "estimate": ("estimate.txt", b"Total: 1850 EUR\nDate: 2026-11-18"),
    })
    assert response.status_code == 500
    assert response.json()["detail"]["code"] == "citation_invalid"
    claim_id = response.json()["detail"]["claim_id"]
    saved = client.get(f"/api/claims/{claim_id}", headers=REVIEW_HEADERS).json()
    assert saved["state"] == "failed"
    assert saved["result"] is None
    assert saved["workflow"]["stages"][-1]["status"] == "failed"


def test_review_api_requires_a_configured_key(monkeypatch):
    monkeypatch.delenv("REVIEW_API_KEY", raising=False)
    assert client.get("/api/reviews").status_code == 503
    monkeypatch.setenv("REVIEW_API_KEY", REVIEW_KEY)
    assert client.get("/api/reviews").status_code == 401
    assert client.get("/api/reviews", headers={"X-Review-Key": "wrong"}).status_code == 401
