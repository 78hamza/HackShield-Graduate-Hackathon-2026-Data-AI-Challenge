# VeriClaim API

FastAPI runs on `http://127.0.0.1:9000` by default. Open `/docs` for interactive examples and `/openapi.json` for the live schema. The browser calls relative `/api/*` URLs. Next.js forwards them to FastAPI through `API_BASE_URL`.

| Endpoint | What it does | Review key |
| --- | --- | --- |
| `GET /api/options` | Returns policy IDs and demo claim IDs for the form. | — |
| `GET /api/demo/{claim_id}` | Returns a decision for a bundled sample. This preview does not create a saved claim. | — |
| `POST /api/claims` | Runs the full workflow and saves the result. Creates a queue task when the decision needs review. | — |
| `POST /api/evidence` | Extracts form and estimate evidence without making a decision. Uses the claim form fields and optional estimate. | — |
| `GET /api/evidence/demo/{claim_id}` | Returns the extracted form and estimate evidence for a bundled sample. | — |
| `GET /api/reviews` | Lists pending and resolved review tasks. | Yes |
| `GET /api/claims/{claim_id}` | Returns the saved decision, evidence, and stage timings. Failed runs can have a null result. | Yes |
| `GET /api/claims/{claim_id}/sources/{kind}` | Downloads a retained original. The kind is `estimate` or `photo`. | Yes |
| `POST /api/reviews/{claim_id}/resolve` | Records a reviewer's outcome and reason for a pending task. | Yes |
| `GET /api/metrics` | Returns saved run counts, pending reviews, and live stage metrics. | Yes |

## Submit a claim

Send `multipart/form-data`. Required fields are `policy_id`, `incident_date` (YYYY-MM-DD), `incident_type` (`collision` or `mechanical_failure`), `description`, and `estimated_amount_eur`. Optional fields are `reported_part` (for example `front_bumper`), `estimate` (PDF or TXT), and `photo` (JPEG or PNG). Each attachment is limited to 5 MB.

```bash
curl http://127.0.0.1:9000/api/claims \
  -F policy_id=POL-SYN-AUTO-001 \
  -F incident_date=2026-09-18 \
  -F incident_type=collision \
  -F 'description=Front bumper damage in a collision.' \
  -F estimated_amount_eur=1850 \
  -F reported_part=front_bumper \
  -F estimate=@web/public/demo/repair-estimate.pdf \
  -F photo=@web/public/demo/damage.jpg
```

The response contains `decision`, `evidence_store`, `photo_analysis`, `policy_support`, and `workflow`. Resolve citation IDs against `evidence_store.evidences`. The decision route is `automatic`, `human_review`, or `fraud_review`. The eligible amount can be null. Missing or unreadable evidence can return a successful response with a review route and a finding.

## Resolve a review

Protected calls send the `X-Review-Key` header. Send this JSON shape to the resolve endpoint. Supported outcomes are `covered`, `not_covered`, and `request_more_evidence`. The outcome is recorded alongside the original automated decision.

```json
{"reviewer":"Demo reviewer","outcome":"request_more_evidence","note":"Confirm the damaged part and request a corrected estimate."}
```

A missing or invalid review key returns `401`. An unconfigured backend review key returns `503`. Unknown records, unavailable originals, or an already resolved task return `404`. Invalid input returns `422`. A processing failure can return `500` with a run ID.
