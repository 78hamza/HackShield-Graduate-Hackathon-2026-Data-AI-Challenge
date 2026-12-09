"""Run this cross-modal contract check on the vision test machine."""

from pathlib import Path

from vericlaim.audit import assess
from vericlaim.claims import Claim, Evidence, extract_evidence
from vericlaim.adjudication import decide
from vericlaim.gate import validate_decision
from vericlaim.policy_agent import assemble_evidence
from vericlaim.policies import load_clauses, load_policies


def test_explicit_photo_part_conflict_routes_to_human_review():
    root = Path(__file__).resolve().parents[1]
    claim = Claim.model_validate({
        "claim_id": "CLM-PHOTO-TEST",
        "policy_id": "POL-SYN-AUTO-001",
        "incident": {"date": "2026-11-17", "type": "collision", "description": "Left door impact."},
        "estimated_amount_eur": "1850",
    })
    estimate = (root / "data/sample-claim/repair-estimate.txt").read_bytes()
    extracted = extract_evidence(claim, ("repair-estimate.txt", estimate))
    extracted.evidences.append(Evidence(
        evidence_id="ev-photo-observation", source_type="image", source_ref="test.png",
        claim="The photo model located front bumper damage.", confidence=0.9,
        attributes={"detections": [{"label": "dent", "part": "front_bumper", "confidence": 0.9}]},
    ))
    fraud, consistency = assess(extracted)
    assert fraud.score == 0
    assert [finding.code for finding in consistency.findings] == ["photo_estimate_part_mismatch"]
    store = assemble_evidence(extracted, load_policies()[claim.policy_id], load_clauses(), fraud, consistency)
    decision = decide(store)
    validate_decision(store, decision)
    assert (decision.decision, decision.route) == ("undetermined", "human_review")
    assert {"ev-photo-observation", "ev-estimate", "ev-policy-c-03"}.issubset(decision.citations)
