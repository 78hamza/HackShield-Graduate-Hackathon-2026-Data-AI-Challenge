# VeriClaim backend: agent flow

The **coordinator is code**, not an autonomous agent. It fixes the stage order, runs independent specialists in parallel, validates their output, and records each stage's status and time. See `vericlaim/workflow.py`.

```mermaid
flowchart LR
    Claim[Claim form + attachments] --> Coordinator[Coordinator]
    Coordinator --> Document[Document specialist]
    Coordinator --> Vision[Vision specialist]
    Document --> Evidence[EvidenceStore]
    Vision --> Evidence
    Claim --> Form[Form reader] --> Evidence
    Evidence --> Audit[Consistency + risk audit]
    Audit --> Policy[Policy specialist]
    Policy --> Snapshot[Validated snapshot]
    Snapshot --> Arbiter[File-blind arbiter]
    Arbiter --> Gate[Citation + amount gate]
    Gate --> Result[Automatic result or review task]
```

| Agent or stage | Reads | Writes | Code |
| --- | --- | --- | --- |
| Form reader | Structured claim fields | Form evidence | `claims.py` |
| Document specialist | Text, searchable PDF, or scanned PDF with optional OCR | Total, date, repair items/parts and exact line/page references; typed failure if unreadable | `claims.py`, `ocr.py` |
| Vision specialist | JPEG/PNG photo | YOLO damage boxes; optional second model associates a car part by box overlap | `vision.py` |
| Consistency and risk audit | Validated form, document and photo findings | Evidence-linked contradictions and risk signals | `audit.py` |
| Policy specialist | Policy ID, incident and audit findings | Applicable clause text and IDs; optional cited interpretation | `policy_agent.py`, `rag.py` |
| Arbiter | **Only** the EvidenceStore | Coverage, route, eligible amount and citation IDs | `adjudication.py` |
| Gate | Snapshot and arbiter result | Accepted result or explicit `citation_invalid` failure | `gate.py` |

The document and vision specialists run concurrently. Their findings merge before the audit. Photo parts are compared with repair parts **only when a detector names a vehicle part**. A generic `dent` label gives no location, so it cannot establish agreement or conflict. `YOLO_PART_WEIGHTS` can supply a separate car-part detector; damage boxes are associated with part boxes only when at least half the damage box overlaps the part box. Vision evidence does not establish when or how damage happened.

The API returns `workflow.run_id`, state, stage statuses and timings. Submitted synthetic claims are saved in local SQLite; review tasks and aggregate run metrics are available at `GET /api/reviews` and `GET /api/metrics`. `GET /api/claims/{claim_id}` retrieves a saved result. Those read/review endpoints require `REVIEW_API_KEY` via the `X-Review-Key` header. A shared deployment still needs real reviewer identities and permissions.

To add another specialist, emit typed evidence with a stable `evidence_id`, a precise `source_ref`, and a typed failure state. Merge it in `workflow.py`, update the EvidenceStore contract, then teach `audit.py` what comparisons are actually supported. Keep raw files away from `adjudication.py`. Run the deterministic baseline with `uv run python -m scripts.evaluate_backend`; run vision validation on the dedicated vision machine.
