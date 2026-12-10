"""File-blind arbiter: decide only from a validated EvidenceStore."""

from datetime import date
from decimal import Decimal

from .claims import Decision, Estimate, EvidenceStore
from .gate import DecisionValidationError
from .policies import Policy


def decide(store: EvidenceStore) -> Decision:
    evidence = {item.evidence_id: item for item in store.evidences}
    incident = evidence["ev-form-incident"].attributes
    policy = Policy.model_validate(evidence["ev-policy-terms"].attributes)
    incident_date = date.fromisoformat(incident["date"])
    route = "automatic"
    verdict = "not_covered"
    eligible = None
    citations = ["ev-form-incident", "ev-policy-terms"]

    if incident["type"] == "mechanical_failure":
        explanation = "Mechanical failure without an insured collision is excluded."
        citations.append("ev-policy-c-02")
    elif store.fraud.signals:
        verdict, route = "undetermined", "fraud_review"
        explanation = "The claim and estimate conflict. A reviewer should investigate; this does not establish fraud."
        citations.extend(["ev-form-amount", "ev-estimate", "ev-policy-c-01", "ev-policy-c-04"])
        citations.extend(
            evidence_id for finding in store.consistency.findings for evidence_id in finding.evidence_ids
        )
    elif store.consistency.findings:
        verdict, route = "undetermined", "human_review"
        explanation = f"{store.consistency.findings[0].message} A reviewer needs to check the claim."
        citations.extend(dict.fromkeys(
            evidence_id for finding in store.consistency.findings for evidence_id in finding.evidence_ids
        ))
        citations.append("ev-policy-c-03")
    elif "collision_damage" not in policy.coverage or not policy.effective_from <= incident_date <= policy.effective_to:
        explanation = "The policy does not provide active collision coverage for this incident."
        citations.append("ev-policy-c-01")
    else:
        verdict = "covered"
        estimate = Estimate.model_validate(evidence["ev-estimate"].attributes)
        eligible = max(Decimal(0), estimate.amount_eur - policy.deductible_eur)
        explanation = f"Collision covered. The €{estimate.amount_eur} estimate less the €{policy.deductible_eur} deductible leaves €{eligible} eligible."
        citations.extend(["ev-estimate", "ev-policy-c-01", "ev-policy-c-05"])
        if policy.amendment_clause_id:
            explanation += f" Amendment {policy.amendment_clause_id} sets the deductible for this incident date."
            citations.append(f"ev-policy-{policy.amendment_clause_id.lower()}")

    citations = list(dict.fromkeys(citations))
    if len(evidence) != len(store.evidences) or not set(citations).issubset(evidence):
        raise DecisionValidationError("The decision contains an invalid evidence reference.")
    clauses = [evidence[key].attributes["clause_id"] for key in citations if "clause_id" in evidence[key].attributes]
    return Decision(
        claim_id=store.claim_id, decision=verdict, route=route, fraud_score=store.fraud.score,
        fraud_signals=store.fraud.signals, eligible_amount_eur=eligible, citations=citations,
        policy_clauses=clauses, confidence=0.5 if route != "automatic" else 0.9,
        needs_human_review=route != "automatic", explanation=explanation,
    )
