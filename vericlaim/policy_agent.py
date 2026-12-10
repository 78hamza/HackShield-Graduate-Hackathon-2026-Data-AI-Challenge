"""Policy specialist: select relevant clauses from the synthetic contract."""

from datetime import date

from .claims import Consistency, Evidence, EvidenceStore, ExtractedEvidence, FraudRisk
from .policies import Clause, Policy, retrieve_clause, select_policy_version


def assemble_evidence(
    extracted: ExtractedEvidence, policy: Policy, clauses: list[Clause],
    fraud: FraudRisk, consistency: Consistency,
) -> EvidenceStore:
    evidence = list(extracted.evidences)
    by_id = {item.evidence_id: item for item in evidence}
    incident = by_id["ev-form-incident"].attributes
    policy = select_policy_version(policy, date.fromisoformat(incident["date"]))
    evidence.insert(2, Evidence(
        evidence_id="ev-policy-terms", source_type="contract", source_ref=policy.policy_id,
        claim=f"Policy version {policy.version_id}. Coverage: {', '.join(policy.coverage)}. Deductible: €{policy.deductible_eur}.",
        confidence=1, attributes=policy.model_dump(mode="json"),
    ))

    queries = (
        ["mechanical failure"] if incident["type"] == "mechanical_failure"
        else ["collision damage", "deductible"]
    )
    if consistency.findings:
        queries.append("evidence requirement")
    if fraud.signals:
        queries.append("fraud review")
    selected = [retrieve_clause(clauses, query) for query in queries]
    # Follow the deductible clause to the active amendment in this policy version.
    if policy.amendment_clause_id and any(clause.clause_id == "C-05" for clause in selected):
        selected.append(next(clause for clause in clauses if clause.clause_id == policy.amendment_clause_id))
    for clause in selected:
        evidence.append(Evidence(
            evidence_id=f"ev-policy-{clause.clause_id.lower()}", source_type="contract",
            source_ref=clause.source_ref, claim=clause.text,
            confidence=1, attributes={"clause_id": clause.clause_id},
        ))
    return EvidenceStore(
        claim_id=extracted.claim_id, evidences=evidence,
        fraud=fraud, consistency=consistency,
    )
