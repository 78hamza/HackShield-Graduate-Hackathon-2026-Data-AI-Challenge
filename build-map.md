# VeriClaim build map

**First milestone: intermediate.** Build one web app that takes a car insurance claim, checks it against the policy, and shows a decision with evidence. Start with the **claim form and repair estimate**. Add computer vision once this path works.

## What the user sees

1. **Submit:** Enter the incident date, description, claimed amount, and policy ID. Attach a repair estimate and click **Analyze**.
2. **Result:** See **covered**, **not covered**, or **needs human review**, plus the reason, fraud-risk score, evidence, and relevant policy clauses. If covered, show the eligible amount after the deductible.

## What we build, in order

| Step | Component | What it does |
|---|---|---|
| 1 | Web app and API | A Next.js form sends the claim and estimate to a Python/FastAPI backend. Start with the supplied synthetic policies and cases. |
| 2 | Document agent | Read the estimate, extract its date and total, and keep a reference to the source. Report a missing or unreadable estimate explicitly. Code reads the structured form directly. |
| 3 | EvidenceStore | Put form facts, document findings, and policy evidence into one record. Every finding gets an ID the decision can cite. |
| 4 | Policy agent (RAG) | Search the correct policy for relevant clauses. Give the retrieved text to the model for interpretation and save the quoted clauses with their evidence IDs. |
| 5 | Risk checks and decision | Code compares dates and amounts, explains the signals behind the risk score, and routes ambiguous cases to a human. The decision agent reads only the EvidenceStore. Code verifies citations and calculates the deductible. |
| 6 | Results and evaluation | Display the decision and cited evidence. Test the four supplied cases and one deliberately broken input. Record decision and routing accuracy, citation validity, and processing time. |

**Keep the stack small:** one Next.js frontend, one FastAPI backend, and agents as Python modules. Use local files and a lightweight database if the demo needs saved claims. Start with section search over the supplied policy; add more elaborate search only if testing shows a need.

## When intermediate is ready

The app handles a **covered collision**, a **missing estimate**, **conflicting information**, and an **excluded mechanical failure**. A judge can follow the decision back to the form, the estimate, and the policy where relevant. A suspicious claim goes to review without being labeled fraud.

## How we scale to advanced

1. Add a **vision agent** that records visible damage from photos. Run it in parallel with the document agent and compare its findings with the estimate.
2. Add a **reviewer portal** where a person can open flagged claims, inspect evidence, and record a decision.
3. Add an **evaluation dashboard** for decision accuracy, citation quality, agent failures, and latency. Measure vision on held-out annotated photos.

[Official brief](../BRIEF.md) · [Expected results](../RESULTS_EXPECTATIONS.md)
