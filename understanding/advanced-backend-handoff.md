# Advanced backend handoff

VeriClaim accepts a vehicle claim, records the evidence behind its decision, and saves ambiguous or suspicious claims for human review. The backend is ready for frontend integration. The remaining validation is to measure the two YOLO models on held-out photos and exercise the integrated frontend against the API.

## Start the backend

Run `make setup EXTRAS=vision` on the vision machine. Setup uses Micromamba to install Tesseract and its language data under `.ocr-runtime/` when needed. It requires no administrator privileges. Set these values in a local `.env`:

```dotenv
YOLO_WEIGHTS=models/damage_best.pt
YOLO_PART_WEIGHTS=models/car_parts.pt
OCR_LANG=eng
REVIEW_API_KEY=
```

Fill in a private review key of at least 16 characters. Run `make backend`, then open `http://127.0.0.1:9000/docs` for the FastAPI request and response schemas. The frontend can use `make frontend` with the same API port. Use the actual backend URL as `API_BASE_URL` during a production frontend build.

## Read the code in this order

1. [main.py](../vericlaim/main.py) receives the multipart form in `submit()`. It validates the input, calls `analyze()`, and saves an escalated claim and its bounded original attachments together.
2. [workflow.py](../vericlaim/workflow.py) defines the order in `run_claim()`. Form and estimate extraction run concurrently with photo analysis. [claims.py](../vericlaim/claims.py) writes structured evidence and supports OCR page and line references for a scanned estimate.
3. [vision.py](../vericlaim/vision.py) runs the damage detector and the part model against the same prepared image. `attach_vehicle_parts()` links each damage box to a supported part when the part score is at least 0.5 and its box covers at least half of the damage box. If two different parts have qualifying overlaps within 10 percentage points, the damage stays unassigned. Duplicate detections of the same part are grouped before comparison. Segmentation checkpoints currently contribute bounding boxes.
4. [audit.py](../vericlaim/audit.py) uses `localized_part()` to identify usable photo evidence. For instance, a confident front bumper match can be compared with an estimate that names the rear bumper. A generic dent does not trigger a part mismatch. A form and estimate conflict can still trigger review on its own. The audit records the evidence IDs beside each finding.
5. [policy_agent.py](../vericlaim/policy_agent.py) adds relevant policy clauses. [adjudication.py](../vericlaim/adjudication.py) takes the validated EvidenceStore as its only input. It receives no original file bytes. [gate.py](../vericlaim/gate.py) checks the cited evidence, decision route and payout before returning the result.
6. [storage.py](../vericlaim/storage.py) keeps the automated decision, review task, and original attachments in SQLite. The review resolution records the reviewer, outcome and reason alongside the original automated decision.

## What changed in the handoff

**Photo results.** Read `photo_analysis.status` for the damage model and `photo_analysis.part_status` for the part model. A part run can succeed even if it cannot locate the damage. Read `photo_analysis.part_localization` for the claim-level result:

| Status | Meaning |
| --- | --- |
| `not_assessed` | Photo analysis did not complete |
| `no_detections` | Damage model returned zero detections |
| `unlocated` | Damage boxes exist and none have a usable part match |
| `partial` | Some damage boxes have a usable part match |
| `located` | All reported damage boxes have a usable part match |

The summary includes `total_detections`, `located_detections` and canonical `parts`. Use `photo_analysis.evidence.attributes.detections` for the normalized boxes. The same label and confidence rules now drive the summary, the audit, and the vision benchmark. The minimum damage score for using a part as evidence is 0.5. A zero detection result does not establish that the vehicle is undamaged.

**API contract.** The review routes now publish typed response schemas in OpenAPI. The existing response keys still work and the new fields are additive. For older saved claims, the photo summary is computed from the evidence already stored. Use the review access key only from an authorized reviewer client or trusted server. Keep it out of the frontend bundle.

| Call | What the frontend uses |
| --- | --- |
| `POST /api/claims` | `decision`, `evidence_store.consistency.findings`, `photo_analysis`, `workflow` |
| `GET /api/reviews` | Pending and resolved tasks |
| `GET /api/claims/{id}` | Saved claim result and stage trace |
| `GET /api/claims/{id}/sources/{kind}` | Original `estimate` or `photo` for retained uploads |
| `POST /api/reviews/{id}/resolve` | Send `reviewer`, `outcome` and `note` |
| `GET /api/metrics` | Run counts, pending count, failure counts, and live per-stage p95 and status counts |

The protected routes require `X-Review-Key`. Match each finding’s `evidence_ids` against `evidence_store.evidences[].evidence_id` to show its sources. A missing attachment returns 404, which can happen for older review records. `request_more_evidence` saves the current review outcome. It does not send a message. Live stage timing samples include whatever ran on each saved claim, including incomplete and degraded runs.

## Checks and remaining validation

The four bundled baseline fixtures and unreadable-estimate case were exercised without model inference. The separate synthetic scorecard is available in [evaluation.json](../web/data/evaluation.json). It is distinct from live operational metrics and does not establish real-world fraud or model accuracy.

On the vision machine, prepare an annotation manifest with normalized damage boxes and actual part labels, then run:

```bash
make evaluate-vision MANIFEST=/path/to/held-out-photos.json
```

Use fresh photos that were not used to train the models or choose their thresholds. Include clear front and rear damage, uncertain views, and undamaged cars. The script reports part precision and recall, misses and false positives. Example manifest format and setup are in [README.md](../README.md). Verify the complete integrated flow with one approved claim and one claim escalated for a conflict. Use the reviewer queue to resolve the escalated claim and inspect the saved outcome.
