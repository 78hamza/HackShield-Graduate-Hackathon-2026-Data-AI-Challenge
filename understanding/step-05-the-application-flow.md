# Step 5 — From upload to decision

Build **one web app for reviewing car insurance claims**. People use it to submit a claim and see the result. The agents run behind the scenes as stages of the same backend.

| Step | What happens | Suggested technology |
|---|---|---|
| 1. Submit | The user fills in a form, uploads photos and a repair estimate, and clicks **Analyze**. The policy already lives in the system. | Next.js, TypeScript |
| 2. Receive | The server validates the submission, saves the files, creates a claim ID, and starts processing. | Python, FastAPI; local files and SQLite for the demo |
| 3. Read | Code reads the form fields. A vision model examines the photos while the document agent extracts repair items and totals. Each finding is stored with a source and an ID. | Vision model, PDF text extraction or OCR, language model, Pydantic for the EvidenceStore |
| 4. Find policy rules | The policy agent searches the correct policy for relevant clauses and uses those passages to explain what applies. It stores the cited clauses as evidence. This is RAG. | Search over policy clauses; language model |
| 5. Check and decide | Code checks dates, amounts, and other risk signals. The decision agent reads only the EvidenceStore and proposes a coverage decision or human review. Code rejects missing citation IDs and calculates any applicable deductible. | Python, structured model output |
| 6. Show the result | The results screen shows the decision, the reasons, and the cited evidence. If it needs review, a reviewer can see why and inspect the original files. | Next.js, FastAPI |

**Example:** The photo shows damage to the left door, the estimate lists a €1,850 repair, and the policy covers the collision with a €300 deductible. The app shows **Covered — €1,550 eligible**, with the evidence and clauses used. If the form instead claims €9,800 against the same estimate, the app shows **Needs review** and highlights the mismatch.

Start with a submit screen and a results screen. Keep the agents as Python modules in one backend; they do not each need their own server.
