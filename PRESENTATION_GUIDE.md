# VeriClaim presentation guide

**What we built.** VeriClaim helps an insurance reviewer decide a car claim. It reads the incident form, repair estimate, and damage photo, then shows the outcome and the evidence behind it. If the sources disagree or important information is missing, it creates a task for a human reviewer.

## Follow one claim through the app

```text
Next.js claim form → FastAPI → Python workflow
                                ├─ Form and estimate extraction
                                └─ Photo analysis              ← runs in parallel
                                         ↓
                             Consistency and fraud checks
                                         ↓
                           Policy retrieval → EvidenceStore
                                         ↓
                   Decision engine → Citation and payout checks
                                         ↓
                         Result screen or human review queue
```

1. **Intake.** Next.js sends the form and attachments to FastAPI. The API validates them and starts the review. The frontend displays the results returned by the backend.
2. **Specialists.** The document specialist reads text directly or uses Tesseract OCR for a scanned PDF. It records the amount, date, and repair parts with source references. The photo specialist runs in parallel. The first YOLO model draws damage boxes. The second finds parts such as the front bumper. We join the boxes when the overlap is strong and leave ambiguous matches unassigned.
3. **EvidenceStore.** Each finding becomes a structured record with an ID, source, and extracted fact. For example, `ev-estimate` links to an amount and page or line. The audit compares the form, estimate, and any usable photo evidence. A date or amount mismatch raises fraud risk. The score helps decide what to review and does not establish fraud.
4. **Policy and final decision.** The backend retrieves relevant clauses and selects the policy terms in effect on the incident date. An applicable amendment can override the base deductible. An optional LLM explains the retrieved policy text and must quote it accurately. The decision engine reads only the validated EvidenceStore. It applies the rules and returns a decision, routing, and an eligible amount where applicable. A separate validator checks the citations and payout.
5. **Human review.** FastAPI saves the run in SQLite. If it needs review, the reviewer can open the task, compare evidence, retrieve retained attachments, and record an outcome and reason. The original automated result stays available.

## What makes it advanced

The workflow combines several sources, runs specialists in parallel, and keeps original attachments outside the decision engine. The reviewer can verify a decision from its cited evidence. The policy amendment demo verifies that the correct clause depends on both the policy and the incident date. The evaluation dashboard shows measured results and fallback behavior, including what happens when a detector fails.

## A seven minute demo you can split between two people

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:45 | Landing page and claim form | “Reviewers spend time cross-checking documents, photos, and policy wording. VeriClaim brings those sources together and shows how it reached a decision.” |
| 0:45–1:45 | Sample `CLM-SYN-001` | “This collision qualifies. The €1,850 estimate minus the €300 deductible gives €1,550. Here are the cited estimate and policy clauses.” |
| 1:45–3:00 | **Before deductible amendment**, then **After deductible amendment** | “Only the incident date changes. June 30 uses the €300 deductible. July 1 uses €700. The payout falls from €1,550 to €1,150, and the decision cites amendment A-01.” |
| 3:00–5:00 | **Run multimodal case** and open the review queue | “The form says front bumper and the scanned estimate says rear bumper. Here are both sources and the photo. The reviewer must confirm the damaged part before an amount can be determined.” Save **Request more evidence** with a short reason. |
| 5:00–6:00 | Architecture and evidence | Point to the diagram, an evidence ID, and **Processing stages**. Explain what the specialist reads and what the decision engine receives. |
| 6:00–7:00 | `/evaluation` and limitations | Show the numbers below. Describe the false fraud referral and explain how a missing source or model failure is handled. |

The first presenter can cover the problem, architecture, and amendment. The second can run the reviewer flow and explain the scorecard.

## Numbers you can defend

- **17/17 decisions**, **16/17 routes**, and **79/79 citation IDs resolved** on the separate synthetic scorecard. The routing miss was a benign tax correction that the rules sent to fraud review.
- **3/3 correct policy versions and payouts**, all **7 required policy clauses retrieved**, and zero out-of-scope amendments in those three cases.
- **84.24 ms local API p95** in that recorded run. It includes processing and local persistence. The scorecard uses simulated model outputs and outages, so it does not represent live YOLO latency or accuracy. The live demo scan was also verified with real OCR.
- The base flow works locally without a paid model API. No real-world accuracy, production cost estimate, or held-out YOLO part accuracy has been measured.

## Questions judges may ask

- **What is predictable and what uses a model?** Python controls the sequence, policy dates, thresholds, routing rules, and payout. OCR and YOLO can misread inputs, and the optional LLM can generate a poor explanation. The LLM does not choose the outcome.
- **Can the decision engine see the PDF or photo?** No. `decide(store)` receives only structured evidence. We verified that it can replay a decision with raw file access disabled.
- **How do you catch an invented citation?** We validate the evidence ID, then check the clause against the trusted text and policy version. A covered decision that depends on an amendment must cite it. Exact quotes alone do not prove that every sentence in a generated explanation is supported.
- **What if the photo model fails?** The failed component is recorded. The backend can still evaluate usable form and estimate evidence. Missing or conflicting facts can send a claim to review.

## Before you submit

- Run `make setup`. On the vision machine use `make setup EXTRAS=vision` and configure the model weights. Run `make check-ocr`.
- Set a private `REVIEW_API_KEY` of at least 16 characters in the backend `.env`. Start `make backend` and `make frontend`. The app is at `http://localhost:3000`.
- Rehearse the multimodal submission, then open its saved task at `/reviews`. The bundled sample previews do not create queue tasks. If OCR is unavailable, use `CLM-SYN-002` to show the missing-evidence result and explain the fallback.
- Check the final submission against [SUBMISSION.md](SUBMISSION.md). Include run instructions, [the EvidenceStore schema](contracts/evidence-store.schema.json), reproducible demo cases, [the scorecard](web/data/evaluation.json), and known limits. Keep secrets and personal data out of the submission.

**Read the code in this order**  
[Claim form](web/app/claims/new/page.tsx) → [API entry point](vericlaim/main.py) → [workflow](vericlaim/workflow.py) → [decision engine](vericlaim/adjudication.py) → [validation](vericlaim/gate.py). Keep [API.md](API.md) open for endpoint details.
