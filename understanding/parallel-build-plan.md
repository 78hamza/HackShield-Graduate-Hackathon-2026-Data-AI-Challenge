# VeriClaim — parallel build plan and integration handoff

## Current baseline

The planning pass inspected local `BRANCH_NullRoot` at `f09ee4e`, aligned with the locally recorded `origin/BRANCH_NullRoot`. The latest commit contains the backend and dependencies; the previous commit changed `.gitignore`. The working tree was clean, and `understanding/` is ignored.

**The form + repair estimate already work as a two-input API demo.** `POST /api/claims` returned `200` with the text estimate. All four bundled `GET /api/demo/{claim_id}` requests returned `200`, with schema-valid EvidenceStores and the expected decisions, routing, and clauses. The optional model was disabled. The web root returned `500` because `vericlaim/index.html` is missing.

Start with `CLM-SYN-001` in [claims.json](../data/synthetic-dataset/claims.json). The standalone [sample claim](../data/sample-claim/claim.json) uses a different shape and does not validate as-is.

## Your side — claim validation and evidence extraction

Continue from [`vericlaim/main.py`](../vericlaim/main.py): `submit()`, `demo()`, and `analyze()`. In [`vericlaim/claims.py`](../vericlaim/claims.py), reuse `Claim`, `Incident`, `Estimate`, `read_estimate()`, and the extraction portion of `build_evidence()`.

**Handoff:** return validated evidence items and extraction issues. The extraction stage does not make a coverage decision, set fraud risk, or produce the final EvidenceStore. The existing `build_evidence()` mixes these responsibilities; split them so the two people can work in separate files.

| Evidence ID | Fact for `CLM-SYN-001` | `source_ref` |
|---|---|---|
| `ev-form-incident` | Collision on `2026-11-17`: lateral impact while parking. | `claims.json#/0/incident` for the fixture; `claim#/incident` for uploads |
| `ev-form-amount` | Customer declares €1,850. | `claims.json#/0/estimated_amount_eur` |
| `ev-estimate` | Garage estimate: €1,850 TTC, dated `2026-11-18`. The file also lists the front-left fender and door; the current parser extracts only total and date. | `repair-estimate.txt#lines=5-6`; include line 4 if extracting repair areas. For a PDF, record the page. |

Keep IDs stable and unique within each snapshot. Keep amounts and dates in typed `attributes`; the current declared amount lives only in display text. Use the `pdf` source tag for the text stand-in, as the repo example does. This verifies form + document ingestion, not OCR or vision.

- **Invalid claim:** keep the existing `422` behavior for malformed required fields or an unknown policy.
- **Missing or unusable estimate:** keep the valid form evidence and record `ev-estimate-status` with a typed reason such as `missing_document`, `low_quality`, or `extraction_failed`. For a missing file, point to the attachment list; for an unusable file, point to that file. Do not write a successful `ev-estimate` for a missing, ambiguous, or invalid total or date.
- **Photo later:** add an image specialist beside `read_estimate()` and run both under the coordinator. The specialist emits separate `image` evidence with an attachment and region reference. The JSON schema already allows `image`, but the Python `Evidence.source_type` does not. The demo loader skips SVGs, and uploads currently accept only an estimate.

## Teammate’s side — clause matching, fraud, decisions, and evaluation

1. **Match the policy.** Build on `load_policies()`, `load_clauses()`, and `retrieve_clause()` in [`vericlaim/policies.py`](../vericlaim/policies.py). Resolve the actual policy, then check dates and coverage against the matching clauses. Heading-based lexical retrieval is enough for the five supplied clauses. Store actual clause text, its source, and its `clause_id` as evidence. `ev-policy-c-01` is the citation ID; `C-01` is the displayed clause label. [`rag.py`](../vericlaim/rag.py) currently selects quotes after adjudication if a model is configured. If the model should interpret clauses before the decision, run that step upstream and validate its quotes against the source.
2. **Score risk and audit contradictions.** The risk engine populates `fraud.score` and `fraud.signals`. The current baseline adds `0.45` for an amount mismatch and `0.45` for an estimate dated before the incident, yielding `0.9` for `003`. Show the underlying form and estimate evidence for each signal. The consistency audit populates `consistency.status` and `consistency.issues`: missing required evidence is `ambiguous`; material conflicts are `inconsistent`. Risk is a reason for review, not a fraud finding.
3. **Validate before and after the arbiter.** Validate individual findings at each stage. The coordinator assembles the full EvidenceStore after policy, risk, and audit stages, then checks it against the [JSON schema](../contracts/evidence-store.schema.json), including unique IDs and the decision-critical attributes. `decide(store)` receives only this snapshot. Before publishing, check every cited ID exists in that snapshot and that the cited evidence supports the reason. Reject invalid output. Keep coverage separate from routing: `undetermined / human_review` for `002`, and `undetermined / fraud_review` for `003`.

## Shared handoff — `CLM-SYN-001`

The claim references `POL-SYN-AUTO-001`, `damage-left-side.svg`, and `repair-estimate.txt`. The SVG depicts front-left door damage, but the current run does not analyze it. The form and estimate agree on €1,850, and the repair areas are consistent with the reported lateral impact. The policy was active on November 17, includes collision coverage, and has a €300 deductible.

This fixture follows the schema and the current arbiter’s IDs and attributes. Extraction supplies the first three items; adjudication adds the contract evidence, `fraud`, and `consistency`.

```json
{
  "claim_id": "CLM-SYN-001",
  "domain": "auto",
  "evidences": [
    {
      "evidence_id": "ev-form-incident",
      "source_type": "form",
      "source_ref": "claims.json#/0/incident",
      "claim": "Collision on 2026-11-17: lateral impact while parking.",
      "confidence": 1,
      "attributes": {"type": "collision", "date": "2026-11-17"}
    },
    {
      "evidence_id": "ev-form-amount",
      "source_type": "form",
      "source_ref": "claims.json#/0/estimated_amount_eur",
      "claim": "The customer reports EUR 1850.",
      "confidence": 1,
      "attributes": {"amount_eur": "1850"}
    },
    {
      "evidence_id": "ev-estimate",
      "source_type": "pdf",
      "source_ref": "repair-estimate.txt#lines=5-6",
      "claim": "The repair estimate is EUR 1850 TTC, dated 2026-11-18.",
      "confidence": 1,
      "attributes": {"amount_eur": "1850", "date": "2026-11-18"}
    },
    {
      "evidence_id": "ev-policy-terms",
      "source_type": "contract",
      "source_ref": "policies.json#/0",
      "claim": "The policy includes collision damage with a EUR 300 deductible.",
      "confidence": 1,
      "attributes": {
        "policy_id": "POL-SYN-AUTO-001",
        "effective_from": "2026-01-01",
        "effective_to": "2026-12-31",
        "coverage": ["collision_damage", "theft", "glass"],
        "deductible_eur": 300
      }
    },
    {
      "evidence_id": "ev-policy-c-01",
      "source_type": "contract",
      "source_ref": "auto-policy-synthetic.md#C-01",
      "claim": "Collision damage is covered when the incident occurs between the policy effective dates and the reported damage is consistent with the declared event.",
      "confidence": 1,
      "attributes": {"clause_id": "C-01"}
    },
    {
      "evidence_id": "ev-policy-c-05",
      "source_type": "contract",
      "source_ref": "auto-policy-synthetic.md#C-05",
      "claim": "When a covered claim is accepted, the deductible stated in the policy is subtracted from the eligible repair amount.",
      "confidence": 1,
      "attributes": {"clause_id": "C-05"}
    }
  ],
  "fraud": {"score": 0, "signals": []},
  "consistency": {"status": "consistent", "issues": []}
}
```

**Expected result:** `covered / automatic`, with **€1,550 eligible**. Cite `ev-form-incident`, `ev-estimate`, `ev-policy-terms`, and `ev-policy-c-01` for coverage. Cite `ev-estimate`, `ev-policy-terms`, and `ev-policy-c-05` for the calculation. Use [expected-results.json](../data/synthetic-dataset/expected-results.json) only for assertions in tests. Runtime logic should never load it.

### First integration test

When implementation resumes, save the JSON above as `tests/fixtures/clm-syn-001-evidence.json`. This example uses the current imports; update `decide`’s import when it moves. The equivalent check already passed in memory using the API-produced snapshot.

```python
import json
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

from jsonschema import Draft202012Validator

from vericlaim.claims import EvidenceStore, decide


def test_arbiter_decides_from_evidence_without_raw_files():
    root = Path(__file__).resolve().parents[1]
    schema = json.loads((root / "contracts/evidence-store.schema.json").read_text())
    payload = json.loads(
        (root / "tests/fixtures/clm-syn-001-evidence.json").read_text()
    )
    Draft202012Validator(schema).validate(payload)
    store = EvidenceStore.model_validate(payload)

    with (
        patch("builtins.open", side_effect=AssertionError("unexpected file access")),
        patch("io.open", side_effect=AssertionError("unexpected file access")),
    ):
        result = decide(store)

    by_id = {item.evidence_id: item for item in store.evidences}
    assert len(by_id) == len(store.evidences)
    assert (result.decision, result.route) == ("covered", "automatic")
    assert result.eligible_amount_eur == Decimal("1550")
    assert set(result.citations) <= by_id.keys()
    assert {"ev-form-incident", "ev-estimate", "ev-policy-terms"} <= set(result.citations)
    assert {
        by_id[key].attributes["clause_id"]
        for key in result.citations
        if "clause_id" in by_id[key].attributes
    } == {"C-01", "C-05"}
```

## Regression checks and fixture mismatches

| Case | Verified API behavior | Mismatch or follow-up |
|---|---|---|
| `002` | `undetermined / human_review`, cites `C-03`. | Expected risk is **unknown**, but the API returns `0.0` without an assessment status. Keep the required numeric field and distinguish *not assessed* from *low*. The front-view SVG depicts no notable damage despite the reported front impact. Test missing evidence on its own before enabling vision. |
| `003` | `undetermined / fraud_review`, score `0.9`, cites `C-01` and `C-04`. | The reused estimate says €1,850 on Nov 18 versus €9,800 for the Nov 25 incident. The contradictions support the review route, not a fraud finding. |
| `004` | `not_covered / automatic`, score `0.0`, cites `C-02`. | The attached estimate is for left-side bodywork, dated Nov 18 and worth €1,850. The claim describes an engine failure on Nov 28 for €3,100. The code skips collision risk checks for mechanical failure, which matches the expected low risk but leaves the unrelated document unflagged. Decide whether to replace it or record it as non-applicable evidence while retaining the exclusion. |

The standalone `CLM-DEMO-001` nests the policy and amount, lacks `incident.type`, and refers to `POL-SYN-001`, which does not exist in the policy dataset. Its example EvidenceStore uses different IDs. Normalize it explicitly if needed; use `CLM-SYN-001` for the shared test.

## Ownership and first joint run

| Owner | What already works | Next two tasks | Exact file ownership |
|---|---|---|---|
| **You** | Multipart upload, form validation, and date/total extraction work on the supplied text estimate. | 1. Split out the observations-only handoff. 2. Add precise provenance and tests for missing/unreadable estimates. | `vericlaim/main.py`, `vericlaim/claims.py`, new `tests/test_extraction.py`. You own removing the relocated decision code and updating the API wiring. |
| **Teammate** | All four demo API cases produced valid evidence and the expected decisions, routes, and clauses. | 1. Move policy enrichment, risk, audit, and `decide()` behind one callable. 2. Add regression tests and distinguish unknown risk from low. | `vericlaim/policies.py`, `vericlaim/rag.py`, new `vericlaim/adjudication.py`, `tests/test_adjudication.py`, and `tests/fixtures/clm-syn-001-evidence.json`. |
| **Together** | In-memory file-blind test passed. | **First test:** run the file-blind `001` test on the agreed handoff, then run `002`–`004` through both stages. | The [EvidenceStore schema](../contracts/evidence-store.schema.json) and supplied fixtures stay shared. Agree before editing the contract. |
