# Where to use AI in VeriClaim

Use AI where the input needs interpretation. Use normal code for checks and calculations with clear rules.

| Task | How to handle it |
|---|---|
| Read a claim form with named fields | Code reads the fields directly. |
| Read a repair estimate | AI can pull the date, total, and damaged parts out of a document whose layout varies. Your code saves the findings and where they came from. |
| Look at a damage photo | An image model can describe visible damage, such as a dent on the left door. |
| Check the policy | Search for relevant clauses. AI can help explain how they apply or propose a decision using the EvidenceStore. Code checks that the cited evidence IDs exist. |
| Compare dates and amounts or apply the deductible | Code can do this directly. Conflicting dates or amounts can trigger review. |

**Start small:** read the form with code and try AI on a realistic repair estimate. If the form says €9,800 and the estimate says €1,850, AI helps read the estimate; code spots the mismatch and sends the claim for review. The mismatch alone doesn't prove fraud.
