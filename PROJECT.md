# VeriClaim

VeriClaim reviews synthetic car insurance claims. You submit an incident report, a repair estimate, and an optional damage photo. The app shows the coverage decision and the sources that support it.

## Run the app

1. Run `make setup`. Use `make setup EXTRAS=vision` on the machine running YOLO and set the damage and part weight paths in `.env`.
2. Run `make backend` and `make frontend` in separate terminals. Open `http://localhost:3000`.
3. In **New claim**, submit a form or open **Run a sample → Run multimodal case**. The demo sends a form, a scanned estimate, and a damage photo through the same upload endpoint.

## Follow a claim

- **Submit.** The Next.js form sends the files and incident details to FastAPI.
- **Extract evidence.** The backend reads the form and estimate, using OCR for scanned PDFs. YOLO can add damage boxes and vehicle part matches when the models are configured.
- **Decide.** The backend compares the evidence, finds relevant policy clauses, and returns a decision or sends the claim to review. The result links to the evidence used.
- **Review.** The reviewer opens the queue, compares the sources, and records an outcome and reason. Set a private `REVIEW_API_KEY` of at least 16 characters in the backend `.env` and enter it in the queue.
- **Evaluate.** `/evaluation` shows the results for the separate synthetic test cases. The review queue shows timings from saved runs.

The form lives in [web/app/claims/new/page.tsx](web/app/claims/new/page.tsx), the frontend API client in [web/lib/claim-api.ts](web/lib/claim-api.ts), and the claim processing stages in [vericlaim/workflow.py](vericlaim/workflow.py). See [API.md](API.md) for requests and responses.

## Show the policy amendment

Open **Run a sample** and compare **Before deductible amendment** with **After deductible amendment**. The same €1,850 estimate returns €1,550 eligible on June 30 and €1,150 on July 1. The second decision cites amendment A-01, which changes the deductible from €300 to €700. `/evaluation` reports which versions and clauses the backend retrieved and whether the payouts matched expectations.

The multimodal scorecard case simulates OCR and detector outputs to check that conflicting sources go to human review. Run `make evaluate-vision MANIFEST=...` on the vision machine to measure real YOLO part accuracy.
