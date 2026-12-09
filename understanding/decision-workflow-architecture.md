# Workflow Architecture

```text
Claim Files
    ↓
Evidence Branch
    ↓
EvidenceStore
    ↓
Decision Branch
    ↓
Decision
    ↓
API Response
```

## Evidence Branch

**Input:** claim form and repair estimate

**Job:** read the files and extract facts

**Output:** `EvidenceStore`

Example evidence:

- Customer repair amount
- Garage repair amount
- Incident date
- Missing or unreadable files
- Policy facts

## EvidenceStore

The EvidenceStore is the information sent from evidence extraction to decision-making.

It contains:

- Claim information
- Found evidence
- Fraud warnings
- Consistency status

The decision branch does not read the original files.

## Decision Branch

**Input:** `EvidenceStore`

**Job:**

1. Check the policy
2. Check fraud warnings
3. Check missing or conflicting evidence
4. Calculate the eligible amount

**Output:** `Decision`

## Decision Results

```text
Covered + automatic
Not covered + automatic
Cannot decide + human review
Cannot decide + fraud review
```

## Amount

```text
Repair estimate - deductible = amount paid
```

Example:

```text
€1,850 - €300 = €1,550
```

## API

The API receives claim files, builds evidence, makes the decision, and returns the result.
