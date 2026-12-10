"""Validate the evidence snapshot and reject decisions that cannot be traced to it."""

import json
from datetime import date
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from jsonschema import Draft202012Validator

from .claims import Decision, Estimate, EvidenceStore
from .policies import Policy, load_clauses, load_policies, select_policy_version


class DecisionValidationError(ValueError):
    pass


@lru_cache(maxsize=1)
def _validator() -> Draft202012Validator:
    path = Path(__file__).resolve().parents[1] / "contracts" / "evidence-store.schema.json"
    schema = json.loads(path.read_text())
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema)


def validate_store(store: EvidenceStore) -> None:
    errors = list(_validator().iter_errors(store.model_dump(mode="json")))
    if errors:
        raise DecisionValidationError(f"Invalid EvidenceStore: {errors[0].message}")
    by_id = {item.evidence_id: item for item in store.evidences}
    if not {"ev-form-incident", "ev-form-amount", "ev-policy-terms"}.issubset(by_id):
        raise DecisionValidationError("The decision snapshot lacks required form or policy evidence.")
    try:
        incident = by_id["ev-form-incident"].attributes
        if incident["type"] not in {"collision", "mechanical_failure"}:
            raise ValueError("Invalid incident type.")
        incident_date = date.fromisoformat(incident["date"])
        declared = Decimal(by_id["ev-form-amount"].attributes["amount_eur"])
        if not declared.is_finite() or declared < 0:
            raise ValueError("Invalid declared amount.")
        policy_terms = by_id["ev-policy-terms"]
        policy = Policy.model_validate(policy_terms.attributes)
        base_policy = load_policies()[policy.policy_id]
        if (
            policy_terms.source_type != "contract" or policy_terms.source_ref != policy.policy_id
            or incident.get("policy_id", policy.policy_id) != policy.policy_id
            or policy != select_policy_version(base_policy, incident_date)
        ):
            raise ValueError("Policy terms do not match the version effective on the incident date.")
        if "ev-estimate" in by_id:
            _ = Estimate.model_validate(by_id["ev-estimate"].attributes)
    except (KeyError, TypeError, ValueError) as error:
        raise DecisionValidationError("Decision-critical evidence attributes are invalid.") from error

    clauses = {clause.clause_id: clause for clause in load_clauses()}
    for item in store.evidences:
        clause_id = item.attributes.get("clause_id")
        if clause_id is not None:
            if not isinstance(clause_id, str):
                raise DecisionValidationError("A policy clause ID must be a string.")
            clause = clauses.get(clause_id)
            if (
                clause is None or item.source_type != "contract" or item.claim != clause.text
                or item.source_ref != clause.source_ref or item.evidence_id != f"ev-policy-{clause_id.lower()}"
                or (clause_id.startswith("A-") and clause_id != policy.amendment_clause_id)
            ):
                raise DecisionValidationError(f"Policy evidence {item.evidence_id} does not match an applicable clause.")


def validate_decision(store: EvidenceStore, decision: Decision) -> None:
    validate_store(store)
    by_id = {item.evidence_id: item for item in store.evidences}
    citations = set(decision.citations)
    if decision.claim_id != store.claim_id or not citations or len(citations) != len(decision.citations):
        raise DecisionValidationError("The decision claim ID or citation list is invalid.")
    if not citations.issubset(by_id):
        raise DecisionValidationError("The decision cites evidence missing from its snapshot.")
    expected_clauses = [by_id[key].attributes["clause_id"] for key in decision.citations if "clause_id" in by_id[key].attributes]
    if decision.policy_clauses != expected_clauses:
        raise DecisionValidationError("Decision clause labels do not match cited policy evidence.")
    if decision.fraud_score != store.fraud.score or decision.fraud_signals != store.fraud.signals:
        raise DecisionValidationError("Decision risk details differ from the validated snapshot.")
    if decision.needs_human_review != (decision.route != "automatic"):
        raise DecisionValidationError("Decision route and review flag disagree.")
    if not 0 <= decision.confidence <= 1 or not decision.explanation.strip():
        raise DecisionValidationError("Decision confidence or explanation is invalid.")

    if decision.decision == "covered":
        required = {"ev-form-incident", "ev-policy-terms", "ev-estimate", "ev-policy-c-01", "ev-policy-c-05"}
        if decision.route != "automatic" or not required.issubset(citations) or store.consistency.status != "consistent":
            raise DecisionValidationError("A covered decision lacks required support or has unresolved issues.")
        policy = Policy.model_validate(by_id["ev-policy-terms"].attributes)
        if policy.amendment_clause_id and f"ev-policy-{policy.amendment_clause_id.lower()}" not in citations:
            raise DecisionValidationError("The decision must cite the controlling deductible amendment.")
        estimate = Estimate.model_validate(by_id["ev-estimate"].attributes)
        incident = by_id["ev-form-incident"].attributes
        incident_date = date.fromisoformat(incident["date"])
        if incident["type"] != "collision" or "collision_damage" not in policy.coverage or not policy.effective_from <= incident_date <= policy.effective_to:
            raise DecisionValidationError("The cited policy does not cover this incident.")
        if decision.eligible_amount_eur != max(Decimal(0), estimate.amount_eur - policy.deductible_eur):
            raise DecisionValidationError("Eligible amount does not match the cited estimate and deductible.")
    elif decision.decision == "not_covered":
        incident = by_id["ev-form-incident"].attributes
        incident_type = incident["type"]
        clause_id = "ev-policy-c-02" if incident_type == "mechanical_failure" else "ev-policy-c-01"
        if decision.route != "automatic" or decision.eligible_amount_eur is not None or clause_id not in citations:
            raise DecisionValidationError("The exclusion decision lacks the supporting policy clause.")
        if incident_type == "collision":
            policy = Policy.model_validate(by_id["ev-policy-terms"].attributes)
            incident_date = date.fromisoformat(incident["date"])
            if store.consistency.status != "consistent" or (
                "collision_damage" in policy.coverage and policy.effective_from <= incident_date <= policy.effective_to
            ):
                raise DecisionValidationError("The cited policy does not support exclusion.")
    else:
        clause_id = "ev-policy-c-04" if decision.route == "fraud_review" else "ev-policy-c-03"
        if decision.route == "automatic" or decision.eligible_amount_eur is not None or clause_id not in citations:
            raise DecisionValidationError("The review decision lacks its supporting policy clause.")
        if decision.route == "fraud_review" and not store.fraud.signals:
            raise DecisionValidationError("Fraud review requires an explicit risk signal.")
        if decision.route == "human_review" and store.fraud.signals:
            raise DecisionValidationError("Material risk signals require fraud review.")
        if decision.route == "human_review" and not store.consistency.findings:
            raise DecisionValidationError("Human review requires an explicit consistency finding.")
        required = {item for finding in store.consistency.findings for item in finding.evidence_ids}
        if not required.issubset(citations):
            raise DecisionValidationError("Review decision does not cite the conflicting or missing evidence.")
