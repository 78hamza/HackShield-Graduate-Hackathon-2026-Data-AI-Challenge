# Step 1 — The job being automated

> **In one sentence:** VeriClaim reads a messy car-insurance claim and produces a decision you can verify.

## The normal business process

- You own a car and pay the insurer a fee every month. That fee is the **premium**.
- In exchange, the insurer promises: *if your car is damaged, we pay for the repair.*
- Then damage happens (a crash in a parking lot). You contact the insurer and send photos and a repair quote. That act is **filing a claim** (*déclaration de sinistre*).
- The insurer now has to answer three questions:
  1. **Do we pay?** Is this damage actually covered by this person's contract?
  2. **How much?** What does the repair cost, minus what the customer pays themselves?
  3. **Is it suspicious?** Did it happen the way they say?

## Where the money comes from

The garage's estimate says **€1,850**. The contract has a **deductible** (*franchise*) of **€300** — the first €300 the customer pays out of their own pocket.

```
1 850 € (repair cost)
-  300 € (deductible)
= 1 550 € (what the insurer owes)
```

## How it is done today

A human employee — the **claims handler** (*gestionnaire*) — opens the file, reads the form, looks at the photos, reads the quote, opens the contract PDF, and tries to connect all of it. It takes days per file, and two employees may reach different conclusions on similar cases.

## What the software does

It **reads** the bundle, **connects** the pieces, and **proposes** an answer:

- **covered** → pay (with the amount)
- **not covered** → refuse, citing the clause that excludes it
- **I don't know** → send to a human

It does not replace the human on hard cases. It makes the easy ones fast and gives the human a clean, checkable summary on the hard ones.

## Don't confuse it with "call an AI and let it decide"

That is the trap. The AI reads and extracts; **the rules and the structure are fixed in code**; and every statement must point to a piece of evidence that exists. We will come back to this in Step 5 — it is the real subject of this hackathon.

## Check yourself

The repair costs €1,850 and the deductible is €300. Why does the insurer pay €1,550 and not €1,850?
