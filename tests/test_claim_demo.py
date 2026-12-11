import json
from decimal import Decimal
from io import StringIO
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator

from vericlaim.claims import EvidenceStore, decide
from vericlaim.main import app
from vericlaim.policies import SYNTHETIC

client = TestClient(app)
expectations = json.loads((SYNTHETIC / "expected-results.json").read_text())
schema_path = Path(__file__).resolve().parents[1] / "contracts" / "evidence-store.schema.json"
validator = Draft202012Validator(json.loads(schema_path.read_text()))


@pytest.mark.parametrize("expected", expectations, ids=lambda case: case["claim_id"])
def test_demo_verdict_route_and_cited_evidence(expected, monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    response = client.get(f"/api/demo/{expected['claim_id']}")
    assert response.status_code == 200
    result = response.json()
    store = result["evidence_store"]
    decision = result["decision"]
    validator.validate(store)
    assert (decision["decision"], decision["route"]) == (
        expected["coverage_decision"], expected["route"],
    )
    by_id = {item["evidence_id"]: item for item in store["evidences"]}
    assert set(decision["citations"]) <= by_id.keys()
    clauses = {by_id[key]["attributes"].get("clause_id") for key in decision["citations"]}
    assert set(expected["required_citations"]) <= clauses
    if expected["fraud_risk"] == "unknown":
        assert store["fraud"]["assessment"] == "not_assessed"
    elif expected["fraud_risk"] == "high":
        assert decision["fraud_score"] == 0.9
        assert len(decision["fraud_signals"]) == 2
    else:
        assert decision["fraud_score"] == 0


def test_arbiter_uses_only_the_validated_snapshot(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    snapshot = client.get("/api/demo/CLM-SYN-001").json()["evidence_store"]
    validator.validate(snapshot)
    store = EvidenceStore.model_validate(snapshot)
    with (
        patch("builtins.open", side_effect=AssertionError("unexpected file access")),
        patch("io.open", side_effect=AssertionError("unexpected file access")),
    ):
        decision = decide(store)
    assert decision.eligible_amount_eur == Decimal("1550")
    assert set(decision.citations) <= {item.evidence_id for item in store.evidences}


@pytest.mark.parametrize(
    ("evidence_id", "quote", "status"),
    [
        ("ev-policy-c-01", "Collision damage is covered", "generated"),
        ("ev-policy-c-01", "The customer will always be paid", "rejected"),
        ("ev-invented", "Collision damage is covered", "rejected"),
    ],
)
def test_model_interpretation_validates_quotes_without_overriding_decision(
    evidence_id, quote, status, monkeypatch,
):
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("LLM_MODEL", "test-model")

    def respond(request, timeout):
        payload = json.loads(request.data)
        context = json.loads(payload["messages"][1]["content"])
        assert "decision" not in context
        assert "ev-policy-c-01" in context["passages"]
        assert "ev-estimate" in context["facts"]
        answer = json.dumps({
            "interpretation": "The collision rule is relevant.",
            "quotes": [{"evidence_id": evidence_id, "quote": quote}],
        })
        return StringIO(json.dumps({"choices": [{"message": {"content": answer}}]}))

    monkeypatch.setattr("vericlaim.rag.urlopen", respond)
    response = client.get("/api/demo/CLM-SYN-001")
    assert response.status_code == 200
    result = response.json()
    assert result["policy_support"]["status"] == status
    assert result["decision"]["eligible_amount_eur"] == "1550"


@pytest.mark.parametrize(("ids", "reason", "expected"), [
    (["ev-policy-c-01", "ev-policy-a-01"], "stop", "generated"),
    (["ev-policy-c-01"], "stop", "rejected"),
    (["made-up", "ev-policy-a-01"], "stop", "rejected"),
    (["ev-policy-a-01"], "length", "rejected"),
])
def test_local_ollama_interpretation(monkeypatch, ids, reason, expected):
    monkeypatch.setenv("LLM_MODEL", "qwen3:0.6b")
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    monkeypatch.delenv("LLM_PROVIDER", raising=False)

    def respond(request, timeout):
        assert request.full_url == "http://127.0.0.1:11434/api/chat"
        payload = json.loads(request.data)
        assert payload["think"] is False and payload["stream"] is False
        offered = payload["format"]["properties"]["evidence_ids"]["items"]["enum"]
        assert "ev-policy-a-01" in offered and "made-up" not in offered
        assert timeout == 120
        content = json.dumps({"interpretation": "The new deductible applies.", "evidence_ids": ids})
        return StringIO(json.dumps({"done_reason": reason, "message": {"content": content}}))

    monkeypatch.setattr("vericlaim.rag.urlopen", respond)
    result = client.get("/api/demo/CLM-POLICY-AFTER").json()
    support = result["policy_support"]
    assert support["status"] == expected
    assert result["decision"]["eligible_amount_eur"] == "1150"
    if expected == "generated":
        evidence = {item["evidence_id"]: item["claim"] for item in result["evidence_store"]["evidences"]}
        assert support["quotes"] == [{"evidence_id": key, "quote": evidence[key]} for key in ids]
