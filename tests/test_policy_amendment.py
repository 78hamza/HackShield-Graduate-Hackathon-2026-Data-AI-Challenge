from decimal import Decimal

import pytest

from vericlaim.gate import DecisionValidationError, validate_decision, validate_store
from vericlaim.main import demo


def test_deductible_changes_on_the_effective_date_and_cites_the_amendment(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    before = demo("CLM-POLICY-BEFORE")
    after = demo("CLM-POLICY-AFTER")
    assert before.decision.eligible_amount_eur == Decimal("1550")
    assert after.decision.eligible_amount_eur == Decimal("1150")
    assert "A-01" not in before.decision.policy_clauses
    assert "A-01" in after.decision.policy_clauses

    missing_citation = after.decision.model_copy(update={
        "citations": [item for item in after.decision.citations if item != "ev-policy-a-01"],
        "policy_clauses": [item for item in after.decision.policy_clauses if item != "A-01"],
    })
    with pytest.raises(DecisionValidationError, match="cite the controlling deductible amendment"):
        validate_decision(after.evidence_store, missing_citation)


def test_gate_rejects_a_policy_snapshot_using_the_wrong_version(monkeypatch):
    monkeypatch.delenv("LLM_MODEL", raising=False)
    before = demo("CLM-POLICY-BEFORE").evidence_store
    after = demo("CLM-POLICY-AFTER").evidence_store
    old_terms = next(item for item in before.evidences if item.evidence_id == "ev-policy-terms")
    tampered = after.model_copy(update={
        "evidences": [old_terms if item.evidence_id == old_terms.evidence_id else item for item in after.evidences],
    })
    with pytest.raises(DecisionValidationError):
        validate_store(tampered)

    amendment = next(item for item in after.evidences if item.evidence_id == "ev-policy-a-01")
    before_with_amendment = before.model_copy(update={"evidences": [*before.evidences, amendment]})
    with pytest.raises(DecisionValidationError, match="does not match an applicable clause"):
        validate_store(before_with_amendment)
