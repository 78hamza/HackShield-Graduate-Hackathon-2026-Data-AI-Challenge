# Step 6 — What to build and show

> This is the destination. It is written now so you know where we are going; we will refine it after steps 3–5.

## Start with a small, complete prototype

The [brief](../BRIEF.md) describes a one-input-type base level. The [repository README](../README.md) asks for **at least two input types**, so start with **the claim form and the repair estimate**. The [demo claim](../data/sample-claim/claim.json) contains both; the estimate is a text file standing in for a PDF.

1. **Read the claim.** Check what was submitted and extract facts such as the incident date and the repair cost. Record what is missing or unreadable.
2. **Store the evidence.** Save each finding in the [EvidenceStore](../contracts/evidence-store.schema.json). Look up the relevant [policy clauses](../data/synthetic-dataset/contracts/auto-policy-synthetic.md) and record them next to the facts.
3. **Check for contradictions.** Explain each fraud-risk signal, such as a conflicting date or amount. Send ambiguous or high-risk cases to a human.
4. **Return a decision.** Show the decision, the next handler, the fraud-risk score, the confidence, and the evidence behind the explanation. Reject any decision that cites an evidence ID which does not exist.

Worked example, `CLM-SYN-001`: the collision is covered. The estimate is €1,850, the policy has a **€300 deductible**, so the eligible amount is **€1,550**. The explanation must cite the estimate and the clauses for collision coverage (`C-01`) and the deductible (`C-05`).

## What the demonstration must prove

Run the [four supplied cases](../data/synthetic-dataset/README.md): a covered collision, a missing document, contradictory information, and an excluded mechanical failure. Then break one on purpose — remove a file, change a date — and show how the prototype reacts.

For the **5–8 minute presentation**: show one normal claim and one that needs review. Walk from the inputs → the stored evidence → the final decision. Report how often the decision and the routing were correct, whether every citation existed and supported the conclusion, and the measured latency and estimated cost. Use synthetic data only, and keep a separate set of cases for the final measurements.

[Submission checklist](../SUBMISSION.md) · [Expected outputs and metrics](../RESULTS_EXPECTATIONS.md)
