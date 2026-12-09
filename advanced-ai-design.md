# An ambitious VeriClaim prototype

Build an end-to-end car claim workflow where each AI component answers a different question.

**Level in the [brief](../BRIEF.md): intermediate with advanced features.** The plan covers multiple input types, the EvidenceStore, policy RAG with citations, and human review. Include an explicit fraud-risk score to meet the intermediate criteria. Parallel processing and a decision agent that reads only the EvidenceStore are advanced features. To aim for the full advanced level, also build a reviewer portal and an evaluation dashboard.

| Component | Question it answers | What it produces |
|---|---|---|
| Vision agent | What damage is visible? | Damaged part, damage type, image reference, and uncertainty. A photo alone can't establish when or how the damage occurred. |
| Document agent | What does the garage estimate say? | Repair items, date, total, and the page or text each came from. |
| Policy agent (RAG) | Which policy rules apply? | Relevant clauses and quoted text. Search first, then give the model the retrieved clauses to reason over. |
| Consistency and risk checks | Do the pieces agree? | Explainable signals, such as a mismatch between the declared amount and the estimate. |
| Decision agent | What should happen next? | A coverage recommendation or human review, with IDs for the evidence behind it. |

The vision and document agents can run in parallel. Their findings go into the **EvidenceStore** alongside form facts and policy evidence. The decision agent reads only that structured record. Code runs the workflow, checks IDs, handles missing inputs, and calculates amounts such as the deductible. Check that citations actually support the decision as part of evaluation.

## What would make the demo strong?

Show a claim where the photo supports damage to the left door, the estimate lists that repair, and the policy covers the collision. Then change the declared amount and show exactly why the same workflow now sends the claim for review. Show the photo finding, the extracted amount, and the quoted clause alongside the result.

Use the supplied SVGs to test the wiring. For a meaningful vision evaluation, use held-out annotated vehicle photos, such as [VehiDE](../data/vehide/README.md). Also test whether document fields are correct, whether the right clauses are retrieved, and whether the final decisions and review routes match the expected outcomes.

Build in this order: **form + estimate + policy retrieval → vision → consistency and review demo**. Add a draft letter or review dashboard after the evidence-to-decision flow works.
