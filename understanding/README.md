# VeriClaim — explained from zero

## The 30-second version

An insurance company receives a claim (someone crashed their car and wants the repair paid for). To decide, an employee must compare a **claim form**, **photos**, a **repair estimate**, and the **insurance policy**, which all live in different formats and sometimes disagree.

VeriClaim is software that reads that bundle and answers: **covered**, **not covered**, or **send to a human** — plus a fraud-risk score — with an explanation that points to the exact evidence used. The hackathon asks teams to build that prototype, and to prove it works with numbers.

## The path

| # | Step | File |
|---|---|---|
| 1 | The job being automated | [step-01-the-job.md](step-01-the-job.md) ✅ |
| 2 | What is inside a claim file | [step-02-the-claim-file.md](step-02-the-claim-file.md) ✅ |
| 3 | Why the job is genuinely hard | [step-03-why-it-is-hard.md](step-03-why-it-is-hard.md) ✅ |
| 4 | The core idea: the EvidenceStore | [step-04-the-evidence-store.md](step-04-the-evidence-store.md) ✅ |
| 5 | From upload to decision | [step-05-the-application-flow.md](step-05-the-application-flow.md) |
| 6 | What to build and demo for points | [step-06-what-to-build.md](step-06-what-to-build.md) (draft) |

Practical questions: [Where to use AI](where-to-use-ai.md) · [An ambitious AI design](advanced-ai-design.md).

Build references: [Build map](build-map.md) · [Full project architecture and diagram](project-architecture.md).

## Vocabulary

| Term | Meaning |
|---|---|
| **claim** / *sinistre* | a request to be paid after damage |
| **policy** / *police* | the contract between customer and insurer |
| **coverage** / *garantie* | the list of situations the contract covers |
| **deductible** / *franchise* | the part the customer pays before the insurer pays |
| **premium** | what the customer pays every month |
| **clause** | one numbered rule inside the policy, e.g. `C-04` |
| **evidence** | one structured fact, with an ID, that a decision can cite |
| **human review** | sending a case to a person instead of deciding automatically |

## Where the official documents are

- [BRIEF.md](../BRIEF.md) — the subject and the three ambition levels
- [ARCHITECTURE.md](../ARCHITECTURE.md) — the target pipeline
- [contracts/evidence-store.schema.json](../contracts/evidence-store.schema.json) — the required data format
- [RESULTS_EXPECTATIONS.md](../RESULTS_EXPECTATIONS.md) — what outputs and metrics to produce
