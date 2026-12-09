"""Fixed, observable stage order. The document and vision specialists run concurrently."""

from concurrent.futures import ThreadPoolExecutor
from time import perf_counter
from typing import Callable, Literal, TypeVar
from uuid import uuid4

from pydantic import BaseModel

from .adjudication import decide
from .audit import assess
from .claims import Claim, Decision, EvidenceStore, extract_evidence
from .gate import DecisionValidationError, validate_decision, validate_store
from .policy_agent import assemble_evidence
from .policies import Clause, Policy
from .rag import PolicySupport, generate_policy_support
from .vision import PhotoAnalysis, analyze_photo

T = TypeVar("T")
_specialists = ThreadPoolExecutor(max_workers=4, thread_name_prefix="vericlaim-specialist")


class StageTrace(BaseModel):
    name: str
    status: str
    duration_ms: float


class WorkflowTrace(BaseModel):
    run_id: str
    state: Literal["completed", "needs_human_review", "failed"]
    stages: list[StageTrace]
    total_ms: float
    error: str | None = None


class WorkflowOutput(BaseModel):
    decision: Decision
    evidence_store: EvidenceStore
    policy_support: PolicySupport
    photo_analysis: PhotoAnalysis
    workflow: WorkflowTrace


class WorkflowError(Exception):
    def __init__(self, trace: WorkflowTrace):
        self.trace = trace
        super().__init__(trace.error)


def _timed(name: str, work: Callable[[], T], status: str = "completed") -> tuple[T, StageTrace]:
    started = perf_counter()
    result = work()
    return result, StageTrace(name=name, status=status, duration_ms=round((perf_counter() - started) * 1000, 2))


def run_claim(
    claim: Claim, estimate: tuple[str, bytes] | None, photo: tuple[str, bytes] | None,
    policy: Policy, clauses: list[Clause],
) -> WorkflowOutput:
    started = perf_counter()
    run_id = uuid4().hex
    stages: list[StageTrace] = []
    current_stage = "extraction"
    try:
        # These specialists read separate attachments and merge only validated findings.
        extraction_future = _specialists.submit(_timed, "document_extraction", lambda: extract_evidence(claim, estimate))
        vision_future = _specialists.submit(_timed, "vision", lambda: analyze_photo(photo))
        extracted, extraction_trace = extraction_future.result()
        extraction_trace.status = extracted.issues[0].code if extracted.issues else "completed"
        stages.append(extraction_trace)
        current_stage = "vision"
        photo_analysis, vision_trace = vision_future.result()
        vision_trace.status = photo_analysis.status
        stages.append(vision_trace)
        if photo_analysis.evidence is not None:
            extracted.evidences.append(photo_analysis.evidence)

        current_stage = "consistency_audit"
        (fraud, consistency), trace = _timed("consistency_audit", lambda: assess(extracted))
        stages.append(trace)

        current_stage = "policy_retrieval"
        store, trace = _timed(
            "policy_retrieval", lambda: assemble_evidence(extracted, policy, clauses, fraud, consistency),
        )
        stages.append(trace)

        current_stage = "snapshot_validation"
        _, trace = _timed("snapshot_validation", lambda: validate_store(store))
        stages.append(trace)

        current_stage = "policy_interpretation"
        support, trace = _timed("policy_interpretation", lambda: generate_policy_support(store))
        trace.status = support.status
        stages.append(trace)

        current_stage = "decision_gate"
        def adjudicate() -> Decision:
            decision = decide(store)
            validate_decision(store, decision)
            return decision

        decision, trace = _timed("decision_gate", adjudicate)
        stages.append(trace)
        state = "needs_human_review" if decision.needs_human_review else "completed"
        return WorkflowOutput(
            decision=decision, evidence_store=store, policy_support=support,
            photo_analysis=photo_analysis,
            workflow=WorkflowTrace(
                run_id=run_id, state=state, stages=stages,
                total_ms=round((perf_counter() - started) * 1000, 2),
            ),
        )
    except Exception as error:
        stages.append(StageTrace(name=current_stage, status="failed", duration_ms=0))
        code = (
            "invalid_evidence_store" if current_stage == "snapshot_validation"
            else "citation_invalid" if isinstance(error, DecisionValidationError)
            else "processing_failed"
        )
        raise WorkflowError(WorkflowTrace(
            run_id=run_id, state="failed", stages=stages,
            total_ms=round((perf_counter() - started) * 1000, 2), error=code,
        )) from error
