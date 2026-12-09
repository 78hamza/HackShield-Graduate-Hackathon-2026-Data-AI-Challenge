"""Evaluate the deterministic backend on synthetic claims without running vision."""

import json
import os
from math import ceil
from statistics import mean

from vericlaim.claims import Claim
from vericlaim.gate import validate_decision
from vericlaim.policies import DATA, SYNTHETIC, load_clauses, load_policies
from vericlaim.workflow import run_claim


def main() -> None:
    # Keep this baseline reproducible and independent of optional model services.
    os.environ.pop("LLM_MODEL", None)
    policies = load_policies()
    clauses = load_clauses()
    claims = {row["claim_id"]: row for row in json.loads((SYNTHETIC / "claims.json").read_text())}
    expected = json.loads((SYNTHETIC / "expected-results.json").read_text())
    rows = []
    for target in expected:
        row = claims[target["claim_id"]]
        attachment = None
        for reference in row["attachments"]:
            path = (SYNTHETIC / reference).resolve()
            if path.is_relative_to(DATA) and path.suffix in {".txt", ".pdf"} and path.is_file():
                attachment = (path.name, path.read_bytes())
                break
        claim = Claim.model_validate(row)
        output = run_claim(claim, attachment, None, policies[claim.policy_id], clauses)
        validate_decision(output.evidence_store, output.decision)
        rows.append({
            "claim_id": claim.claim_id,
            "decision_correct": output.decision.decision == target["coverage_decision"],
            "route_correct": output.decision.route == target["route"],
            "required_clauses_cited": set(target["required_citations"]).issubset(output.decision.policy_clauses),
            "citation_ids_valid": True,
            "latency_ms": output.workflow.total_ms,
            "stage_statuses": {stage.name: stage.status for stage in output.workflow.stages},
        })

    damaged_claim = Claim.model_validate(claims["CLM-SYN-001"])
    damaged = run_claim(damaged_claim, ("unreadable.txt", b"not an estimate"), None, policies[damaged_claim.policy_id], clauses)
    durations = sorted(row["latency_ms"] for row in rows)
    report = {
        "protocol": "Four bundled synthetic cases plus one unreadable-estimate perturbation; no vision or LLM model.",
        "cases": rows,
        "decision_accuracy": sum(row["decision_correct"] for row in rows) / len(rows),
        "route_accuracy": sum(row["route_correct"] for row in rows) / len(rows),
        "required_clause_rate": sum(row["required_clauses_cited"] for row in rows) / len(rows),
        "citation_id_rate": sum(row["citation_ids_valid"] for row in rows) / len(rows),
        "mean_latency_ms": round(mean(durations), 2),
        "p95_latency_ms": durations[ceil(len(durations) * 0.95) - 1],
        "perturbation": {
            "decision": damaged.decision.decision,
            "route": damaged.decision.route,
            "extraction_status": damaged.workflow.stages[0].status,
        },
        "limitation": "The visible synthetic cases are development fixtures, not a held-out performance estimate.",
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
