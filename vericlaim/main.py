import json
from pathlib import Path
from typing import Annotated
from uuid import uuid4

from fastapi import FastAPI, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse

from .claims import MAX_ESTIMATE_BYTES, Analysis, Claim, build_evidence, decide
from .policies import DATA, SYNTHETIC, load_clauses, load_policies
from .rag import PolicySupport, generate_policy_support

app = FastAPI(title="VeriClaim")
policies = load_policies()
clauses = load_clauses()
demo_claims = {
    row["claim_id"]: row for row in json.loads((SYNTHETIC / "claims.json").read_text())
}


class ClaimResult(Analysis):
    policy_support: PolicySupport


def analyze(claim: Claim, attachment: tuple[str, bytes] | None) -> ClaimResult:
    if claim.policy_id not in policies:
        raise HTTPException(422, "Unknown synthetic policy.")
    store = build_evidence(claim, policies[claim.policy_id], clauses, attachment)
    analysis = Analysis(decision=decide(store), evidence_store=store)
    return ClaimResult(**analysis.model_dump(), policy_support=generate_policy_support(analysis))


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(Path(__file__).with_name("index.html"))


@app.get("/api/options")
def options() -> dict[str, list[str]]:
    return {"policy_ids": list(policies), "demo_ids": list(demo_claims)}


@app.get("/api/demo/{claim_id}", response_model=ClaimResult)
def demo(claim_id: str) -> ClaimResult:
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
    return analyze(Claim.model_validate(row), attachment)


class ClaimForm(Claim):
    claim_id: str = "new"


@app.post("/api/claims", response_model=ClaimResult)
def submit(
    policy_id: Annotated[str, Form()],
    incident_date: Annotated[str, Form()],
    incident_type: Annotated[str, Form()],
    description: Annotated[str, Form()],
    estimated_amount_eur: Annotated[str, Form()],
    estimate: UploadFile | None = None,
) -> ClaimResult:
    from pydantic import ValidationError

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
    return analyze(claim, attachment)
