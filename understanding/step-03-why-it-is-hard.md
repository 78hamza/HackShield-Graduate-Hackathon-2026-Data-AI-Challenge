# Step 3 — Why the job is genuinely hard

Parsing a JSON form is trivial. The difficulty is entirely in the **content**: what is missing, what contradicts what, what the contract really says, and what a "suspicious" score is allowed to mean.

## 1. Pieces are missing

`CLM-SYN-002`: a €4,200 front impact, one photo, and **no repair estimate** inside the bundle.

The incident description suggests collision coverage applies. But nobody can verify the amount. The honest answer is not "not covered" and it is **not** "covered for €4,200". It is: *I cannot decide, a human must look*. The policy says exactly that in clause `C-03`: missing evidence does not prove fraud, it requires human review.

## 2. Pieces contradict each other

`CLM-SYN-003`: the claim asks for **€9,800** for an incident on **25 Nov**, but the attached estimate says **€1,850** and is dated **18 Nov**.

Two readings are possible: a data-entry error, or an inflated claim. The system cannot tell which. So it flags the contradiction, lowers its confidence, and routes to **fraud review** — it does **not** write "fraud confirmed". Clause `C-04` is explicit: *a fraud signal is not, by itself, proof of fraud.*

## 3. The contract says no, quietly

`CLM-SYN-004`: an engine failure with no collision, on a policy that covers only `third_party_liability`.

Here the answer *is* automatic and negative: **not covered**, citing the exclusion `C-02`. Same word ("no"), completely different reason from case 2. This is why a decision needs the clause ID and not just a verdict.

Insurance contracts make this harder than the examples:
- the meaning lives in **cross-references** ("subject to clause 4.2");
- **negations** flip a sentence ("this exclusion does not apply where…");
- **endorsements/amendments** silently cancel a main clause;
- the same concept has **different names in different files** — the demo form says `"dommages collision"`, the policy file says `"collision_damage"`.

## 4. Inputs fail in different ways

A blurry photo is not a missing photo, and a rate-limited model is not a corrupt PDF. Each failure needs its own state (`low_quality`, `extraction_failed`, `invalid_input`) and its own response: retry, degrade, or ask the customer for a new file. A system that treats them all as "error" loses the whole claim.

## 5. There is no perfect answer to compare against

For "is this fraud?", no dataset contains the truth for every case. Even two human experts disagree on ambiguous files. So you cannot evaluate by comparing to a single correct label. This is why the project relies on synthetic perturbations, per-modality metrics, and a test set never used to tune prompts.

---

## The trap

All five difficulties tempt you into the same shortcut: **collapse everything into one answer**.

- Everything is `not_covered` → you are right on case 4 and wrong on cases 1 and 2.
- Everything is `needs_human_review` → you never automate anything, and you score zero on the prototype criterion.
- The model invents the missing estimate "to be helpful" → silent, undetectable false decisions.

The correct behaviour is to keep the causes apart:

| What you observe | What it means | Correct answer |
|---|---|---|
| a piece is missing | amount or damage unverifiable | human review, cite the evidence clause |
| pieces contradict | error **or** fraud | fraud review, no accusation |
| damage type excluded | contract says no | not covered, cite the exclusion |
| file unreadable | extraction impossible | explicit error state, retry or ask again |

## Check yourself

`CLM-SYN-002` and `CLM-SYN-003` are both "do not decide automatically". Why must they be routed to **different** places, and why does it matter that neither one is called fraud?
