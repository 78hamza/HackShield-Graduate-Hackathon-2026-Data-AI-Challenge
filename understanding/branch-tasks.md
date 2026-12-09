# VeriClaim — who does what

**You turn claim files into evidence. Your teammate turns that evidence into a decision.**

Current checkout: `feat/evidence`, based on `BRANCH_NullRoot` at `6123312`. The decision branch is not visible in the local branch list or cached remote refs, so its tasks below are the agreed split, not a report of what is implemented there.

## Your branch — `feat/evidence`

1. **Validate and read the inputs.** Use the existing `Claim` model and `read_estimate()` in [`vericlaim/claims.py`](../vericlaim/claims.py). Start with the form and repair estimate for `CLM-SYN-001`.
2. **Return findings with sources.** For example, `ev-estimate` records the garage’s **€1,850** total and **2026-11-18** date, with `repair-estimate.txt#lines=5-6` as its `source_ref`. Keep the customer’s declared amount as a separate finding.
3. **Report missing or unreadable files.** For `CLM-SYN-002`, keep the form evidence and report the missing estimate. Do not invent a total or decide how to route the claim.

**Own:** `vericlaim/claims.py` (input and extraction), `vericlaim/main.py` (API wiring), and proposed `tests/test_extraction.py`. Add photo analysis later as a separate extractor that returns image findings through the same handoff.

## Your teammate’s branch — decision

1. **Match and cite the policy.** Use [`vericlaim/policies.py`](../vericlaim/policies.py) and [`vericlaim/rag.py`](../vericlaim/rag.py). For `001`, record collision clause `C-01` and deductible clause `C-05` as evidence with their own `evidence_id` values.
2. **Score risk and audit consistency.** Compare form and estimate facts. Populate the required `fraud` and `consistency` fields, then validate the complete EvidenceStore. A missing estimate calls for ordinary review; material contradictions can call for fraud review without proving fraud.
3. **Decide from the validated EvidenceStore only.** Every decision citation must resolve to an existing evidence ID. Keep coverage separate from routing. For `001`, the result is `covered / automatic`, with **€1,550 eligible** after the €300 deductible.

**Own:** `vericlaim/policies.py`, `vericlaim/rag.py`, and proposed `vericlaim/adjudication.py`, `tests/test_adjudication.py`, and `tests/fixtures/clm-syn-001-evidence.json`.

## Where the branches meet

Agree on the handoff first: **claim ID, policy ID, validated evidence items, and extraction issues**. Both stages follow the [shared EvidenceStore schema](../contracts/evidence-store.schema.json). The current `build_evidence()` and `decide()` share `claims.py`; to avoid simultaneous edits, the decision branch puts adjudication in its own module and the evidence branch owns the API wiring.

**First joint test:** Pass the `001` snapshot to the arbiter with the raw files unavailable. Assert `covered / automatic`, €1,550, and valid evidence citations for `C-01` and `C-05`. Then check `002` → `undetermined / human_review`, `003` → `undetermined / fraud_review`, and `004` → `not_covered / automatic`.

[Full handoff, sample fixture, and integration test](parallel-build-plan.md)
