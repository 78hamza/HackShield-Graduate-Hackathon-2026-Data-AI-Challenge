"""Policy specialist: select relevant clauses from the synthetic contract."""

from .claims import Consistency, Evidence, EvidenceStore, ExtractedEvidence, FraudRisk
from .policies import Clause, Policy, retrieve_clause


def assemble_evidence(
    extracted: ExtractedEvidence, policy: Policy, clauses: list[Clause],
    fraud: FraudRisk, consistency: Consistency,
) -> EvidenceStore:
    evidence = list(extracted.evidences)
    by_id = {item.evidence_id: item for item in evidence}
    incident = by_id["ev-form-incident"].attributes
    evidence.insert(2, Evidence(
        evidence_id="ev-policy-terms", source_type="contract", source_ref=policy.policy_id,
        claim=f"Coverage: {', '.join(policy.coverage)}. Deductible: €{policy.deductible_eur}.",
        confidence=1, attributes=policy.model_dump(mode="json"),
    ))

    queries = (
        ["mechanical failure"] if incident["type"] == "mechanical_failure"
        else ["collision damage", "deductible"]
    )
    if extracted.issues or any(finding.code == "photo_estimate_part_mismatch" for finding in consistency.findings):
        queries.append("evidence requirement")
    if fraud.signals:
        queries.append("fraud review")
    for query in queries:
        clause = retrieve_clause(clauses, query)
        evidence.append(Evidence(
            evidence_id=f"ev-policy-{clause.clause_id.lower()}", source_type="contract",
            source_ref=f"auto-policy-synthetic.md#{clause.clause_id}", claim=clause.text,
            confidence=1, attributes={"clause_id": clause.clause_id},
        ))
    return EvidenceStore(
        claim_id=extracted.claim_id, evidences=evidence,
        fraud=fraud, consistency=consistency,
    )
