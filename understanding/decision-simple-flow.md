# Decision Branch — Simple Flow

This branch answers one question:

**Given the evidence, what decision should we make?**

## 1. Real Input: What Comes In

The evidence branch sends one object called an **EvidenceStore**.

Think of it as an evidence box containing everything the decision branch needs.

```text
EvidenceStore
├── claim_id
├── domain
├── evidences
├── fraud
└── consistency
```

It does not contain the original files. It contains facts extracted from those files.

### `claim_id`

This is the name of the claim.

Example:

```text
CLM-SYN-001
```

It identifies which claim the decision belongs to.

### `domain`

This says the claim belongs to the **auto insurance** area.

For this project, the value is:

```text
auto
```

### `evidences`

This is the main list of information found in the claim and policy.

Each evidence item has:

- An evidence name
- Where it came from
- What fact it contains
- How certain the extraction was
- Extra details when needed

Simple example:

```text
Evidence name: ev-form-amount
Where it came from: customer form
Fact: The customer reports €1,850
Confidence: 100%
```

Real kinds of evidence can include:

- Customer form information
- Garage repair estimate
- Policy coverage rules
- Policy deductible rules
- Missing or unreadable file information

### `fraud`

This is the risk information calculated by the evidence branch.

It contains:

- A score from 0 to 1
- A list of warning signs

Example:

```text
Score: 0
Warnings: none
```

A higher score means there are more reasons to review the claim carefully. It does not mean the person committed fraud.

### `consistency`

This says whether the different facts agree.

It has:

- A status: consistent, ambiguous, or inconsistent
- A list of issues

Simple examples:

```text
Status: consistent
Issues: none
```

```text
Status: inconsistent
Issues: The customer amount differs from the garage estimate
```

```text
Status: ambiguous
Issues: The repair estimate is missing
```

## Complete Example for One Claim

A simplified input for `CLM-SYN-001` could look like this:

```text
Claim: CLM-SYN-001
Domain: auto

Evidence:
1. The form reports a collision incident
2. The form reports a repair amount of €1,850
3. The garage estimate reports €1,850
4. The policy provides collision coverage
5. The policy deductible is €300

Fraud risk:
- Score: 0
- Warning signs: none

Consistency:
- Status: consistent
- Issues: none
```

## What the Decision Branch Can Use

The decision branch only uses the EvidenceStore. It does not receive:

- The original claim form file
- The original garage estimate file
- A PDF or text document to read again

For example, instead of opening a PDF to find €1,850, it receives evidence saying:

```text
The garage estimate is €1,850, dated 2026-11-18.
```

## Simple Meaning of the Input

```text
A claim has a name
+ facts found from documents
+ fraud risk information
+ consistency information
= EvidenceStore sent to the decision branch
```

## 2. Check the Evidence

### A. Check whether the policy applies

The branch finds the useful policy rules:

- Collision damage is covered
- The customer pays a €300 deductible

### B. Compare the information

The branch checks whether the amounts agree:

```text
Customer claim: €1,850
Garage estimate: €1,850
```

They agree, so the information is consistent.

### C. Decide the risk

The branch decides whether the claim is safe for an automatic decision or needs a person to review it.

For `001`:

- The information is complete
- The amounts agree
- There are no major warning signs
- The claim can be handled automatically

## 3. Make the Decision

The branch gives two separate answers:

1. **Is it covered?**
2. **Who should handle it?**

For `001`:

```text
Is it covered? Yes
Who should handle it? Automatically
Repair cost: €1,850
Deductible: €300
Amount paid: €1,550
```

The amount is calculated like this:

```text
€1,850 - €300 = €1,550
```

## 4. Output

The decision branch returns:

```text
Claim ID: CLM-SYN-001
Coverage: covered
Routing: automatic
Eligible amount: €1,550

Why:
- Collision coverage applies
- The deductible is €300
```

## Other Simple Examples

| Claim | Evidence | Result |
|---|---|---|
| `001` | Estimate exists and numbers agree | `covered / automatic / €1,550` |
| `002` | Required estimate is missing | `undetermined / human_review` |
| `003` | Information strongly conflicts | `undetermined / fraud_review` |
| `004` | Policy does not cover the damage | `not_covered / automatic` |

## One-Line Summary

```text
Input: claim evidence + policy evidence
Process: check policy + compare facts + check risk
Output: covered/not covered + who handles it
```

## Very Simple Version

Think of this branch as a helper that makes the final decision.

### 1. It receives

It receives the important information found in the claim:

- What the customer reported
- What the garage reported
- The repair cost
- The policy rules
- Any missing or unreadable information

It does not open the claim files again.

### 2. It checks

It asks only three simple questions:

1. Does the policy cover this damage?
2. Do the reported facts agree?
3. Should a person review this claim?

### 3. It calculates

If the claim is covered, it calculates the amount:

```text
Repair cost - customer deductible = amount paid
```

Example:

```text
€1,850 repair cost - €300 deductible = €1,550 paid
```

### 4. It gives the answer

The answer has two parts:

- **Decision:** covered, not covered, or cannot decide
- **Next step:** handle automatically or let a person review it

Examples:

- Everything is clear: **covered, handled automatically**
- An important document is missing: **cannot decide, a person reviews it**
- The information conflicts: **cannot decide, a fraud reviewer checks it**
- The damage is not covered: **not covered, handled automatically**

### Final Meaning

```text
Evidence comes in → facts are checked → decision goes out
```

## Master `decide()` in `vericlaim/claims.py`

The function is:

```python
def decide(store: EvidenceStore) -> Decision:
```

It has one input:

- `store`: the complete EvidenceStore

It has one output:

- `Decision`: whether the claim is covered and who handles it

The function never reads claim files or contacts the API. It uses only `store`.

### 1. Convert the evidence list into a dictionary

```python
evidence = {item.evidence_id: item for item in store.evidences}
```

This makes evidence easy to find by its evidence name.

```text
Before:
[evidence 1, evidence 2, evidence 3]

After:
{
  "ev-form-incident": evidence 1,
  "ev-form-amount": evidence 2,
  "ev-estimate": evidence 3
}
```

The function can now write:

```python
evidence["ev-estimate"]
```

### 2. Read the incident and policy evidence

```python
incident = evidence["ev-form-incident"].attributes
policy = Policy.model_validate(evidence["ev-policy-terms"].attributes)
incident_date = date.fromisoformat(incident["date"])
```

This extracts:

- `incident["type"]`: collision or mechanical failure
- `incident["date"]`: date of the incident
- `policy.coverage`: things the policy covers
- `policy.deductible_eur`: the customer deductible
- `policy.effective_from` and `policy.effective_to`: coverage dates

### 3. Set safe starting values

```python
route = "automatic"
verdict = "not_covered"
eligible = None
citations = ["ev-form-incident", "ev-policy-terms"]
```

This means:

- Start with automatic routing
- Start with not covered
- Start with no eligible amount
- Start with two evidence references

Later checks change these values when needed.

### 4. Check cases in priority order

The function handles one case at a time, from highest priority to lowest priority:

```text
1. Mechanical failure
2. Fraud warning signs
3. Missing or unreadable information
4. Policy not covering the incident
5. Valid collision claim
```

This order matters because only the first matching case is used.

## Case 1: Mechanical Failure

```python
if incident["type"] == "mechanical_failure":
```

If the incident is a mechanical failure:

```text
Decision: undetermined
Route: automatic
Eligible amount: none
```

Wait: the code sets the route to automatic and does not change the starting verdict. It therefore returns:

```text
not_covered / automatic
```

It also adds the mechanical-failure policy evidence reference.

Plain meaning:

> Mechanical failures are excluded. The policy does not cover this incident.

## Case 2: Fraud Warning Signs

```python
elif store.fraud.signals:
```

This runs when there is at least one warning sign.

Typical warning:

```text
Reported amount differs from the estimate
```

The function changes the result to:

```text
Decision: undetermined
Route: fraud_review
Eligible amount: none
```

It does not say fraud happened. It asks a reviewer to investigate.

## Case 3: Missing or Unclear Information

```python
elif store.consistency.issues:
```

This runs when:

- An estimate is missing
- A file is unreadable
- Another evidence issue exists

The result is:

```text
Decision: undetermined
Route: human_review
Eligible amount: none
```

A person must review the claim.

## Case 4: Policy Does Not Cover the Incident

```python
elif "collision_damage" not in policy.coverage or not policy.effective_from <= incident_date <= policy.effective_to:
```

This means one of two things:

- The policy does not cover collision damage
- The incident happened outside the policy date period

The result remains:

```text
Decision: not_covered
Route: automatic
Eligible amount: none
```

## Case 5: Valid Collision Claim

```python
else:
```

This final path runs when:

- The incident is a collision
- No fraud warning signs exist
- No missing or inconsistent information exists
- Collision coverage is active

The function marks the claim covered:

```python
verdict = "covered"
```

It reads the estimate:

```python
estimate = Estimate.model_validate(evidence["ev-estimate"].attributes)
```

It calculates the amount:

```python
eligible = max(Decimal(0), estimate.amount_eur - policy.deductible_eur)
```

Example:

```text
Repair estimate: €1,850
Deductible: €300
Eligible amount: €1,550
```

It also calculates zero if the deductible is greater than the estimate:

```text
Estimate: €200
Deductible: €300
Eligible amount: €0
```

### 5. Check the evidence references

```python
if len(evidence) != len(store.evidences) or not set(citations).issubset(evidence):
    raise ValueError("The decision contains an invalid evidence reference.")
```

First check:

- Are all evidence items still usable?

Second check:

- Every evidence name used by the decision must exist

This prevents the final answer from referring to evidence that is absent.

### 6. Get the policy clause names

```python
clauses = [
    evidence[key].attributes["clause_id"]
    for key in citations
    if "clause_id" in evidence[key].attributes
]
```

This collects clause names referenced in the decision.

Example:

```text
C-01
C-05
```

### 7. Build the final `Decision`

```python
return Decision(...)
```

The output contains:

- `claim_id`: which claim was decided
- `decision`: covered, not covered, or cannot decide
- `route`: automatic, person review, or fraud review
- `fraud_score`: numerical fraud risk
- `fraud_signals`: warning signs
- `eligible_amount_eur`: amount to pay, or null
- `citations`: evidence used to support the decision
- `policy_clauses`: policy clauses used
- `confidence`: 0.9 for automatic, 0.5 for review
- `needs_human_review`: whether a person is needed
- `explanation`: short reason for the decision

## Decision Examples

| Situation | Decision | Route | Eligible amount |
|---|---|---|---|
| Normal covered collision | covered | automatic | Repair cost minus deductible |
| Mechanical failure | not_covered | automatic | None |
| Estimate missing | undetermined | human_review | None |
| Reported amount conflicts with estimate | undetermined | fraud_review | None |
| Collision not covered or policy expired | not_covered | automatic | None |

## Complete Function in Simple Words

```text
1. Find all evidence by evidence name
2. Read the incident and policy
3. Start with an automatic not-covered result
4. Check mechanical failure
5. Check fraud warning signs
6. Check missing or unclear information
7. Check whether the policy covers the incident
8. If everything is valid, calculate the covered amount
9. Verify every evidence reference
10. Return the final Decision
```
