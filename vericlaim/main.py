import json
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import Depends, FastAPI, Form, HTTPException, UploadFile
from fastapi.responses import HTMLResponse
from pydantic import ValidationError

from .claims import MAX_ESTIMATE_BYTES, Analysis, Claim, ExtractedEvidence, build_evidence, decide, extract_evidence
from .policies import DATA, SYNTHETIC, load_clauses, load_policies
from .rag import PolicySupport, generate_policy_support

app = FastAPI(title="VeriClaim")
policies = load_policies()
clauses = load_clauses()
demo_claims = {
    row["claim_id"]: row for row in json.loads((SYNTHETIC / "claims.json").read_text())
}


class ClaimResult(Analysis):
    policy_id: str
    policy_support: PolicySupport


ClaimInput = tuple[Claim, tuple[str, bytes] | None]


def analyze(claim: Claim, attachment: tuple[str, bytes] | None) -> ClaimResult:
    if claim.policy_id not in policies:
        raise HTTPException(422, "Unknown synthetic policy.")
    store = build_evidence(claim, policies[claim.policy_id], clauses, attachment)
    policy_support = generate_policy_support(store)
    return ClaimResult(
        decision=decide(store), evidence_store=store, policy_id=claim.policy_id, policy_support=policy_support,
    )


@app.get("/", include_in_schema=False)
def index() -> HTMLResponse:
    return HTMLResponse(
        '<!doctype html><html lang="en"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<title>VeriClaim</title><body style="font:16px system-ui;max-width:560px;margin:12vh auto;padding:24px;color:#171717">'
        '<h1>VeriClaim demo</h1><p>Start the Next.js interface to use the claims workspace.</p>'
        '<p><a href="http://localhost:3000">Open the demo</a></p></body></html>'
    )


@app.get("/api/options")
def options() -> dict[str, list[str]]:
    return {"policy_ids": list(policies), "demo_ids": list(demo_claims)}


def demo_input(claim_id: str) -> ClaimInput:
    row = demo_claims.get(claim_id)
    if row is None:
        raise HTTPException(404, "Unknown demo claim.")
    attachment = None
    # These paths come from the bundled fixtures, never from an API caller.
    for reference in row["attachments"]:
        path = (SYNTHETIC / reference).resolve()
        if path.is_relative_to(DATA) and path.suffix in {".txt", ".pdf"} and path.is_file():
            attachment = (path.name, path.read_bytes())
            break
    return Claim.model_validate(row), attachment


@app.get("/api/demo/{claim_id}", response_model=ClaimResult)
def demo(claim_id: str) -> ClaimResult:
    return analyze(*demo_input(claim_id))


@app.get("/api/evidence/demo/{claim_id}", response_model=ExtractedEvidence)
def demo_evidence(claim_id: str) -> ExtractedEvidence:
    return extract_evidence(*demo_input(claim_id))


class ClaimForm(Claim):
    claim_id: str = "new"


def upload_input(
    policy_id: Annotated[str, Form()],
    incident_date: Annotated[str, Form()],
    incident_type: Annotated[str, Form()],
    description: Annotated[str, Form()],
    estimated_amount_eur: Annotated[str, Form()],
    estimate: UploadFile | None = None,
) -> ClaimInput:
    try:
        claim = ClaimForm.model_validate({
            "claim_id": uuid4().hex,
            "policy_id": policy_id,
            "incident": {"date": incident_date, "type": incident_type, "description": description},
            "estimated_amount_eur": estimated_amount_eur,
        })
    except ValidationError as error:
        raise HTTPException(422, error.errors(include_input=False, include_context=False)) from error
    attachment = None
    if estimate is not None:
        with estimate.file as file:
            attachment = (estimate.filename or "estimate", file.read(MAX_ESTIMATE_BYTES + 1))
    return claim, attachment


@app.post("/api/claims", response_model=ClaimResult)
def submit(inputs: Annotated[ClaimInput, Depends(upload_input)]) -> ClaimResult:
    return analyze(*inputs)


@app.post("/api/evidence", response_model=ExtractedEvidence)
def submit_evidence(inputs: Annotated[ClaimInput, Depends(upload_input)]) -> ExtractedEvidence:
    claim, attachment = inputs
    if claim.policy_id not in policies:
        raise HTTPException(422, "Unknown synthetic policy.")
    return extract_evidence(claim, attachment)
