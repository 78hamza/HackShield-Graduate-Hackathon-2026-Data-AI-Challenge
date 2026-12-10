import json
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import Depends, FastAPI, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field, ValidationError, field_validator

from .auth import require_review_access
from .claims import MAX_ESTIMATE_BYTES, Analysis, Claim, Decision, ExtractedEvidence, extract_evidence
from .policies import DATA, SYNTHETIC, load_clauses, load_policies
from .rag import PolicySupport
from .storage import get_run, get_source, list_reviews, resolve_review, run_metrics, save_run
from .vision import MAX_PHOTO_BYTES, PhotoAnalysis
from .workflow import WorkflowError, WorkflowTrace, run_claim

app = FastAPI(title="VeriClaim")
policies = load_policies()
clauses = load_clauses()
demo_claims = {
    row["claim_id"]: row for row in json.loads((SYNTHETIC / "claims.json").read_text())
}


class ClaimResult(Analysis):
    policy_id: str
    policy_support: PolicySupport
    photo_analysis: PhotoAnalysis
    workflow: WorkflowTrace


ReviewOutcome = Literal["covered", "not_covered", "request_more_evidence"]


class SavedClaim(BaseModel):
    claim_id: str
    state: Literal["completed", "needs_human_review", "failed"]
    result: ClaimResult | None
    workflow: WorkflowTrace
    created_at: str


class ReviewTask(BaseModel):
    claim_id: str
    status: Literal["pending", "resolved"]
    reviewer: str | None
    outcome: ReviewOutcome | None
    note: str | None
    updated_at: str
    decision: Decision | None


class StageMetrics(BaseModel):
    observations: int
    p95_ms: float
    statuses: dict[str, int]


class RunMetrics(BaseModel):
    runs: int
    completed: int
    needs_human_review: int
    failed: int
    pending_reviews: int
    average_ms: float | None
    p95_ms: float | None
    stage_failures: dict[str, int]
    stage_timings: dict[str, StageMetrics]


ClaimInput = tuple[Claim, tuple[str, bytes] | None]


def analyze(
    claim: Claim, attachment: tuple[str, bytes] | None, photo: tuple[str, bytes] | None = None,
    *, persist: bool = False,
) -> ClaimResult:
    if claim.policy_id not in policies:
        raise HTTPException(422, "Unknown synthetic policy.")
    try:
        output = run_claim(claim, attachment, photo, policies[claim.policy_id], clauses)
    except WorkflowError as error:
        if persist:
            save_run(claim.claim_id, error.trace)
        raise HTTPException(500, {
            "code": error.trace.error, "claim_id": claim.claim_id, "run_id": error.trace.run_id,
        }) from error
    result = ClaimResult(policy_id=claim.policy_id, **output.model_dump())
    if persist:
        # Save within the same transaction as the task. Retain bounded uploads for escalated cases.
        sources = {}
        if result.decision.needs_human_review:
            if attachment is not None and 0 < len(attachment[1]) <= MAX_ESTIMATE_BYTES:
                sources["estimate"] = attachment
            if photo is not None and 0 < len(photo[1]) <= MAX_PHOTO_BYTES:
                sources["photo"] = photo
        save_run(claim.claim_id, result.workflow, result.model_dump(mode="json"), sources=sources)
    return result


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(Path(__file__).with_name("index.html"))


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
    reported_part: Annotated[str | None, Form()] = None,
) -> ClaimInput:
    try:
        claim = ClaimForm.model_validate({
            "claim_id": uuid4().hex,
            "policy_id": policy_id,
            "incident": {"date": incident_date, "type": incident_type, "description": description, "reported_part": reported_part or None},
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
def submit(inputs: Annotated[ClaimInput, Depends(upload_input)], photo: UploadFile | None = None) -> ClaimResult:
    attachment = None
    if photo is not None:
        with photo.file as file:
            attachment = (photo.filename or "claim-photo", file.read(MAX_PHOTO_BYTES + 1))
    return analyze(*inputs, photo=attachment, persist=True)


@app.get("/api/claims/{claim_id}", response_model=SavedClaim, dependencies=[Depends(require_review_access)])
def saved_claim(claim_id: str) -> dict:
    record = get_run(claim_id)
    if record is None:
        raise HTTPException(404, "Unknown claim.")
    return record


@app.get("/api/claims/{claim_id}/sources/{kind}", dependencies=[Depends(require_review_access)])
def saved_source(claim_id: str, kind: Literal["estimate", "photo"]) -> Response:
    source = get_source(claim_id, kind)
    if source is None:
        raise HTTPException(404, "Original attachment unavailable.")
    filename, content = source
    return Response(content, media_type="application/octet-stream", headers={
        "Cache-Control": "private, no-store",
        "Content-Disposition": f"attachment; filename*=UTF-8''{quote(filename, safe='')}",
        "X-Content-Type-Options": "nosniff",
    })


@app.get("/api/reviews", response_model=list[ReviewTask], dependencies=[Depends(require_review_access)])
def reviews() -> list[dict]:
    return list_reviews()


class ReviewResolution(BaseModel):
    reviewer: str = Field(min_length=1, max_length=100)
    outcome: ReviewOutcome
    note: str = Field(min_length=1, max_length=2000)

    @field_validator("reviewer", "note", mode="before")
    @classmethod
    def trim_text(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


@app.post("/api/reviews/{claim_id}/resolve", response_model=ReviewTask, dependencies=[Depends(require_review_access)])
def resolve(claim_id: str, resolution: ReviewResolution) -> dict:
    record = resolve_review(claim_id, resolution.reviewer, resolution.outcome, resolution.note)
    if record is None:
        raise HTTPException(404, "No pending review for this claim.")
    return record


@app.get("/api/metrics", response_model=RunMetrics, dependencies=[Depends(require_review_access)])
def metrics() -> dict:
    return run_metrics()


@app.post("/api/evidence", response_model=ExtractedEvidence)
def submit_evidence(inputs: Annotated[ClaimInput, Depends(upload_input)]) -> ExtractedEvidence:
    claim, attachment = inputs
    if claim.policy_id not in policies:
        raise HTTPException(422, "Unknown synthetic policy.")
    return extract_evidence(claim, attachment)
