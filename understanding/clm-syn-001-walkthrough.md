# Step 1 — Find the source

For `CLM-SYN-001`, the garage quoted **€1,850**.
That fact comes from line 5 of [repair-estimate.txt](../data/sample-claim/repair-estimate.txt), an attachment listed in the claim.
**Your turn:** Which words on line 5 label the total?

## Step 2 — Turn the document into evidence
[`read_estimate()`](../vericlaim/claims.py#L80) reads the garage’s €1,850 total and November 18 date.
[`build_evidence()`](../vericlaim/claims.py#L155) stores them under `ev-estimate`, with `repair-estimate.txt` as the source.
**Your turn:** If your teammate wants to cite the garage’s total, which ID should they use?

## Step 3 — Where the branches meet
Your side hands over `ev-estimate`: it says the garage quoted €1,850 and points to the source.
The current `decide()` already reads that evidence from the EvidenceStore and applies the €300 policy deductible: €1,550 eligible.
Moving the decision code to its own module is planned; the evidence handoff is the connection between the two branches.

## Step 4 — One task each
You: test that `ev-estimate` stores €1,850 with the garage document as its source, separate from the customer's €1,850.
Your teammate: test that the arbiter can cite `ev-estimate` and return €1,550 eligible using only the EvidenceStore.

## Where the AI and data engineering come in
The text estimate is a baseline. Replace it with a scanned estimate and a damage photo: document AI extracts the total and repair items; computer vision identifies visible damage; policy RAG retrieves the clauses and helps interpret them.
Data engineering makes those different outputs comparable: normalize dates, amounts, and part names; keep source references; flag missing or conflicting facts in the EvidenceStore.
The demo gets interesting when a photo shows left-door damage but the estimate lists a rear-bumper repair. The app should surface both sources and route the claim to review. Compare it with a matching case and measure whether extraction and routing were correct.
