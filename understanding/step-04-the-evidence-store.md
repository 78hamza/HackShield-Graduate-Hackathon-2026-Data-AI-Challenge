# Step 4 — The core idea: the EvidenceStore

Imagine the garage sends a repair estimate. The document reader opens it and writes one note for the person deciding the claim: **“The garage quoted €1,850. I found it on the total line. Here’s the ID for that note.”**

The **EvidenceStore** is the file of notes for one claim. Each reader turns what it sees in a form, photo, document, or contract into a note with the same structure.

## One real note from the demo

| Field | What it tells you |
|---|---|
| `evidence_id` | `ev-pdf-estimate-amount`: the ID the decision can cite |
| `source_type` | `pdf`: the document category used in this demo |
| `source_ref` | `repair-estimate.txt#Montant total TTC`: where the reader found the number |
| `claim` | The repair estimate says €1,850 including tax |
| `confidence` | `0.99`: how confident the reader is in that observation |
| `attributes` | `amount_eur: 1850`: the number in a format code can compare or calculate with |

See this note alongside the photo and contract notes in the [example EvidenceStore](../data/sample-claim/expected-evidence-store.json). The store also records the fraud-risk score and whether the evidence is consistent.

## Who reads what?

1. **Specialist readers** open the original files and write evidence notes. They keep separate observations separate: “the customer asks for €9,800” and “the garage quoted €1,850” can both be accurate descriptions of what the sources say.
2. **The final decision-maker** gets only the validated EvidenceStore. If it says “the garage quoted €1,850,” it must cite `ev-pdf-estimate-amount`. If it cites an ID that doesn't exist, the output is rejected.
3. **A human checking the decision** can follow that ID to the note, then use `source_ref` to find the original line.

An evidence note tells you **what a source says or shows**. A repair quote alone doesn't tell you what the insurer owes. Step 5 covers how the system combines the evidence with the policy to decide.

## Check yourself

If the form says €9,800 and the estimate says €1,850, should the readers pick one amount, or store both with separate IDs? Why?
