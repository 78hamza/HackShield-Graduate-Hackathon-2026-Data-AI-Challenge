# VeriClaim — project architecture

**Build one claim-review application.** A claimant submits a car insurance claim; the app returns a coverage decision or sends the claim to a reviewer. Every material conclusion points to the evidence and policy clauses behind it. Start with the intermediate workflow, then extend that same workflow to the advanced level.

This design follows the [root architecture](../ARCHITECTURE.md): a coordinator written in code, specialized agents that write structured findings, and an arbiter that only sees the EvidenceStore.

## 1. Draw the system

Paste this Mermaid block into a Mermaid editor, or recreate it on a whiteboard. Draw the main path left to right. Put **raw files above the EvidenceStore** and **decision-making below it**. The most important boundary is that there is no arrow from raw files to the arbiter.

```mermaid
flowchart LR
    UI["Next.js: submit claim / see result"] --> API["FastAPI: validate / create claim"]
    API --> Files[("Raw attachments")]
    API --> Job["Deterministic workflow"]
    Job --> Form["Read form fields"]
    Job --> Doc["Document agent: PDF / OCR"]
    Job --> Vision["Vision agent: advanced"]
    Job --> Audio["Audio agent: optional"]
    Files --> Doc
    Files --> Vision
    Files --> Audio

    Form --> Observations
    Doc --> Observations
    Vision --> Observations
    Audio --> Observations
    Observations["EvidenceStore: observations"] --> RAG["Policy agent: retrieve and interpret"]
    Corpus[("Versioned policy clauses")] --> RAG
    Observations --> Risk["Risk engine: score and signals"]
    RAG --> Audit["Consistency audit"]
    Risk --> Audit
    Observations --> Audit
    Audit --> Snapshot["EvidenceStore: validated decision snapshot"]
    Snapshot --> Arbiter["Arbiter: cited recommendation"]
    Arbiter --> Gate{"Citation and routing checks"}
    Snapshot --> Gate
    Gate -->|Valid and eligible for automation| Decision["Automatic result"]
    Gate -->|Uncertain, high risk, or invalid| Queue["Human review queue"]
    Queue --> Reviewer["Reviewer portal: advanced"]
    Files -.->|Authorized inspection| Reviewer
    Reviewer --> Outcome["Recorded human outcome"]
    Decision --> Report["Result and optional letter draft"]
    Outcome --> Report
    Report --> UI

    Job -.-> Metrics["Run traces and evaluation results"]
    Gate -.-> Metrics
    Reviewer -.-> Metrics
    Metrics --> Dashboard["Evaluation dashboard: advanced"]
```

The two EvidenceStore boxes are **two versions of the same record**: extracted observations first, then policy evidence, risk signals, and consistency findings. The gate validates a recommendation against the exact version the arbiter saw.

## 2. What runs where

| Layer | Intermediate | Advanced |
|---|---|---|
| **Web app** | Next.js/TypeScript: claim submission, status, decision and evidence views. | Add a protected review queue, file viewer, reviewer actions, and evaluation dashboard. |
| **Backend** | FastAPI with Pydantic models. Keep specialists as Python modules behind a fixed workflow. | Run the workflow in a durable background worker, with timeouts and bounded parallel execution. Keep the same API. |
| **Storage** | SQLite for claims and results if persistence is needed; local files for attachments; a versioned policy corpus. | PostgreSQL for claim, job, evidence, decision, and review records; object storage for raw files. Use a shared deployment only when needed. |
| **Models and search** | PDF text extraction plus structured model extraction where useful. Search policy sections with lexical retrieval and give the relevant passages to the model. | Add OCR for scans, a vision model for photos, and optional audio transcription. Add semantic search and reranking if retrieval tests justify them. |
| **Tracing and evaluation** | Structured logs and a pytest or CLI evaluation runner. Record metrics to a file or database. | Trace model calls and stage failures; display measured results across runs. Langfuse is an option, not a dependency. |

## 3. Follow one claim through the backend

1. **Ingest.** `POST /claims` accepts the form and attachments. Validate types and size, resolve the policy ID, store the claim, and return a claim ID. The client reads status and results with `GET /claims/{id}`. For the hackathon, route all supported submissions to the auto workflow; reject unsupported domains explicitly.
2. **Extract.** Code reads structured form fields. The document agent extracts estimate date, total, and repair items with page references. At advanced level, the vision agent runs in parallel and records visible damage, part, location, and uncertainty with an image reference. It cannot establish when or how the damage happened from the photo alone. Each specialist returns typed findings or a typed failure; the coordinator validates and merges outputs.
3. **Retrieve policy.** Index by clause and preserve clause IDs, section hierarchy, cross-references, and amendments. Filter by the claim's policy and applicable version **before** searching. Retrieve relevant passages and linked exceptions, then have the model interpret them against the structured claim facts. Store exact quotes with policy version and clause ID; verify the quotes against the corpus. If the applicable rule cannot be established, flag the gap for review.
4. **Score risk and audit consistency.** Start with explicit, evidence-backed rules for signals like an estimate that predates the incident or an amount mismatch. Keep **coverage**, **fraud risk**, and **routing** separate. The score prioritizes review; it is not a probability unless calibrated. The audit combines extraction failures, contradictions, and policy findings into the decision snapshot. A trained fraud model is optional and needs suitable labels.
5. **Recommend and validate.** The arbiter gets only the validated EvidenceStore snapshot, with no file tools or raw attachment access. It returns a typed verdict, reasons with evidence IDs, confidence, and a proposed route. Code checks the schema, that IDs exist in the same snapshot, and that required evidence types are present for the proposed action. For policy citations, verify the quoted text and version; use evaluation and review to check whether the evidence actually supports the reason. Compute deductibles and eligible amounts in code. The coordinator owns the final routing rules.
6. **Publish or review.** Publish eligible, validated automatic results. Otherwise create a review task with the reason and the evidence used. A reviewer can inspect the original files, confirm or override the recommendation, and record who decided, when, and why. Keep the original recommendation. If included, the letter writer uses the approved decision and cited facts; present its output as a draft.

## 4. Data contracts and failure handling

- **EvidenceStore:** Keep the shape in the [repository schema](../contracts/evidence-store.schema.json): `claim_id`, `domain`, `evidences`, `fraud`, and `consistency`. Each finding has an `evidence_id`, `source_type`, `claim`, and `confidence`. Use `source_ref` for a page, image region, form field, or versioned clause. Use typed `attributes` for modality-specific fields. For example, `ev-policy-c05` is an evidence ID; `C-05` is the clause ID displayed to the user.
- **Decision:** Store `covered`, `not_covered`, or `undetermined` separately from `automatic`, `human_review`, or `fraud_review`. Save the snapshot version, cited reasons, risk signals, and any eligible amount. A missing estimate typically means `undetermined` plus `human_review`, not a denial.
- **Workflow:** Keep job state separate from coverage: `queued → processing → completed`, or `processing → needs_human_review / failed`. Record per-stage states such as `low_quality`, `extraction_failed`, and `citation_invalid`. Retry transient errors with a limit; an unreadable file needs replacement or review. Reject invalid citations, allow a bounded correction attempt, and route to review if validation still fails. A review notice can explain the failure without publishing the rejected verdict.
- **Repeatability and boundaries:** Use a claim ID plus run ID to make retries safe. Merge verified results by stage so retries do not duplicate evidence or review tasks. Keep raw files out of model traces and restrict their access to the relevant extractor and reviewer. Treat text from documents as data, not agent instructions. Use synthetic claim data.

## 5. Build and evaluate in two milestones

| Milestone | Demonstrate | Measure |
|---|---|---|
| **Intermediate** | Form + estimate → EvidenceStore → cited policy RAG → scored risk → decision or review. Run all four supplied claims plus a deliberately damaged input. | Extracted-field accuracy, correct clause retrieval, decision and routing accuracy, citation validity and support, latency, and estimated cost. |
| **Advanced** | Add parallel photo analysis and cross-check it against repair items. Demonstrate the file-blind arbiter, a reviewer completing a flagged case, and a dashboard comparing evaluation runs. | Vision performance on held-out annotated photos, citation support, review outcomes, per-agent failure rates, p95 latency, and fraud precision/recall only if there are usable labels. |

Use the visible fixtures to debug and a separate test split for reported performance. Trace a representative case from upload to final decision, and test that the arbiter still runs with raw attachments unavailable. See the [official brief](../BRIEF.md) and [expected results](../RESULTS_EXPECTATIONS.md).
