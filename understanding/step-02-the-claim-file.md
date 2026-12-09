# Step 2 — What is inside a claim file

## It is a bundle, not a document

A claim is **four kinds of things**, written by different people, in different formats:

| Piece | Written by | Format | Used for |
|---|---|---|---|
| Claim form | the customer | JSON / web form | dates, description, claimed amount |
| Photos | the customer's phone | images | where is the damage, how bad |
| Repair estimate | the garage | PDF / scan / text | how much it really costs |
| Policy | the insurer | contract text | what is covered, what to subtract |

## The demo file, line by line

`data/sample-claim/claim.json`:

```json
{
  "claim_id": "CLM-DEMO-001",
  "declared_at": "2026-11-18T09:30:00Z",
  "incident": {
    "date": "2026-11-17",
    "location": "Parking public - zone A",
    "description": "Choc lateral gauche lors d'une manoeuvre de stationnement.",
    "estimated_amount_eur": 1850
  },
  "policy": { "policy_id": "POL-SYN-001", "coverage": "dommages collision", "deductible_eur": 300 },
  "attachments": [
    { "type": "image", "path": "damage-left-side.svg" },
    { "type": "image", "path": "damage-front-bumper.svg" },
    { "type": "image", "path": "damage-rear-view.svg" },
    { "type": "pdf",   "path": "repair-estimate.txt" }
  ]
}
```

Read it like a human:

- **Declared 18 Nov, incident on 17 Nov** → crashed yesterday, reported today. Normal.
- **"choc latéral gauche"** → damage on the left side. The photos show the left side is damaged, and the front and rear views are clear. The story and the images agree.
- **`estimated_amount_eur: 1850`** → this is **the customer's number**, not proof. The garage's estimate says 1850 too, so the number is confirmed.
- **`deductible_eur: 300`** → the insurer owes 1 550, not 1 850.

## The key idea: a web of references

The form does **not contain** the photos or the contract. It only contains **paths** to them:

- `attachments[].path` → points to the images and the PDF
- `policy_id` → points to the policy, which lives in another file
- the policy → points to **clauses** like `C-01` or `C-05`

So before any reasoning can start, something has to **resolve every pointer and read every target**. A claim file is a web of references, not a single object.

## Four situations, identical format

From `data/synthetic-dataset/claims.json`:

| Case | Story | What is different |
|---|---|---|
| `CLM-SYN-001` | normal collision, €1,850 | complete: image + estimate, deductible €300 |
| `CLM-SYN-002` | front impact, **€4,200** | **no repair estimate** → the amount is unproven |
| `CLM-SYN-003` | "major damage overnight", **€9,800** | attached estimate says **€1,850 dated 18 Nov** → contradiction |
| `CLM-SYN-004` | **engine failure**, no collision | policy covers only `third_party_liability`, not collision |

The file format is the same every time. **Parsing the JSON is never the difficulty.** The difficulty is that the contents are missing, contradictory, or excluded by the contract.

## Check yourself

`CLM-SYN-003` claims **€9,800** for an incident on **25 Nov**, but the attached estimate says **€1,850** and is dated **18 Nov**. Why is that a *red flag for review* and not a proof of fraud?
