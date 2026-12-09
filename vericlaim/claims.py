import re
from datetime import date
from decimal import Decimal
from io import BytesIO
from typing import Literal

from pydantic import BaseModel, Field
from pypdf import PdfReader
from pypdf.errors import PyPdfError

from .policies import Clause, Policy, retrieve_clause

MAX_ESTIMATE_BYTES = 5 * 1024 * 1024


class Incident(BaseModel):
    date: date
    type: Literal["collision", "mechanical_failure"]
    description: str = Field(min_length=1, max_length=2000)


class Claim(BaseModel):
    claim_id: str = Field(min_length=1, max_length=80)
    policy_id: str
    incident: Incident
    estimated_amount_eur: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class Estimate(BaseModel):
    amount_eur: Decimal
    date: date


class Evidence(BaseModel):
    evidence_id: str = Field(pattern=r"^ev-[a-z0-9-]+$")
    source_type: Literal["form", "pdf", "image", "contract"]
    source_ref: str
    claim: str
    confidence: float = Field(ge=0, le=1)
    attributes: dict = Field(default_factory=dict)


class ExtractionIssue(BaseModel):
    code: Literal["missing_document", "extraction_failed"]
    evidence_id: str
    message: str


class ExtractedEvidence(BaseModel):
    claim_id: str
    policy_id: str
    evidences: list[Evidence]
    issues: list[ExtractionIssue]


class FraudRisk(BaseModel):
    score: float = Field(ge=0, le=1)
    signals: list[str]
    assessment: Literal["assessed", "not_assessed"] = "assessed"


class Consistency(BaseModel):
    status: Literal["consistent", "ambiguous", "inconsistent"]
    issues: list[str]


class EvidenceStore(BaseModel):
    claim_id: str
    domain: Literal["auto"] = "auto"
    evidences: list[Evidence]
    fraud: FraudRisk
    consistency: Consistency


class Decision(BaseModel):
    claim_id: str
    decision: Literal["covered", "not_covered", "undetermined"]
    route: Literal["automatic", "human_review", "fraud_review"]
    fraud_score: float
    fraud_signals: list[str]
    eligible_amount_eur: Decimal | None = None
    citations: list[str]
    policy_clauses: list[str]
    confidence: float
    needs_human_review: bool
    explanation: str


class Analysis(BaseModel):
    decision: Decision
    evidence_store: EvidenceStore


def read_estimate(content: bytes, filename: str) -> Estimate:
    if not content or len(content) > MAX_ESTIMATE_BYTES:
        raise ValueError("The estimate is empty or exceeds 5 MB.")
    if filename.lower().endswith(".pdf"):
        try:
            reader = PdfReader(BytesIO(content))
            if len(reader.pages) > 10:
                raise ValueError("Estimates must have at most 10 pages.")
            text = "\n".join(page.extract_text() for page in reader.pages)
        except (PyPdfError, OSError, ValueError) as error:
            raise ValueError("Could not read the PDF estimate.") from error
    elif filename.lower().endswith(".txt"):
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError as error:
            raise ValueError("The text estimate must be UTF-8.") from error
    else:
        raise ValueError("Upload a text-based PDF or a UTF-8 text estimate.")

    totals = re.findall(
        r"^\s*(?:Montant total TTC|Total(?: TTC)?)\s*:\s*(\d+(?:[.,]\d{1,2})?)\s*(?:EUR|€)\s*$",
        text, re.MULTILINE | re.IGNORECASE,
    )
    dates = re.findall(
        r"^\s*(?:Date du devis|Estimate date|Date)\s*:\s*(\d{4}-\d{2}-\d{2})\s*$",
        text, re.MULTILINE | re.IGNORECASE,
    )
    if len(totals) != 1 or len(dates) != 1:
        raise ValueError("Could not identify one estimate total in EUR and one estimate date.")
    return Estimate(amount_eur=Decimal(totals[0].replace(",", ".")), date=date.fromisoformat(dates[0]))


def extract_evidence(claim: Claim, attachment: tuple[str, bytes] | None) -> ExtractedEvidence:
    evidence = [
        Evidence(
            evidence_id="ev-form-incident", source_type="form", source_ref="claim#/incident",
            claim=f"Reported {claim.incident.type} on {claim.incident.date}: {claim.incident.description}",
            confidence=1, attributes={"type": claim.incident.type, "date": claim.incident.date.isoformat()},
        ),
        Evidence(
            evidence_id="ev-form-amount", source_type="form", source_ref="claim#/estimated_amount_eur",
            claim=f"Customer reports €{claim.estimated_amount_eur}.", confidence=1,
            attributes={"amount_eur": str(claim.estimated_amount_eur)},
        ),
    ]
    issues = []
    status_id = "ev-estimate-status"
    if attachment is None:
        message = "The repair estimate is missing."
        issues.append(ExtractionIssue(code="missing_document", evidence_id=status_id, message=message))
        evidence.append(Evidence(
            evidence_id=status_id, source_type="form", source_ref="claim#/attachments",
            claim=message, confidence=1,
        ))
    else:
        name, content = attachment
        try:
            estimate = read_estimate(content, name)
        except ValueError as error:
            message = str(error)
            issues.append(ExtractionIssue(code="extraction_failed", evidence_id=status_id, message=message))
            evidence.append(Evidence(
                evidence_id=status_id, source_type="pdf", source_ref=name,
                claim=message, confidence=1,
            ))
        else:
            evidence.append(Evidence(
                evidence_id="ev-estimate", source_type="pdf", source_ref=name,
                claim=f"The repair estimate is €{estimate.amount_eur}, dated {estimate.date}.",
                confidence=1, attributes=estimate.model_dump(mode="json"),
            ))
    return ExtractedEvidence(
        claim_id=claim.claim_id, policy_id=claim.policy_id, evidences=evidence, issues=issues,
    )


def build_evidence(
    claim: Claim, policy: Policy, clauses: list[Clause], attachment: tuple[str, bytes] | None,
) -> EvidenceStore:
    return enrich_evidence(extract_evidence(claim, attachment), policy, clauses)


def enrich_evidence(extracted: ExtractedEvidence, policy: Policy, clauses: list[Clause]) -> EvidenceStore:
    evidence = list(extracted.evidences)
    by_id = {item.evidence_id: item for item in evidence}
    incident = by_id["ev-form-incident"].attributes
    reported_amount = Decimal(by_id["ev-form-amount"].attributes["amount_eur"])
    evidence.insert(2, Evidence(
        evidence_id="ev-policy-terms", source_type="contract", source_ref=policy.policy_id,
        claim=f"Coverage: {', '.join(policy.coverage)}. Deductible: €{policy.deductible_eur}.",
        confidence=1, attributes=policy.model_dump(mode="json"),
    ))
    issues = [issue.message for issue in extracted.issues]
    signals = []
    score = 0.0
    estimate_evidence = by_id.get("ev-estimate")
    if estimate_evidence is not None and incident["type"] == "collision":
        estimate = Estimate.model_validate(estimate_evidence.attributes)
        incident_date = date.fromisoformat(incident["date"])
        if reported_amount != estimate.amount_eur:
            signals.append(f"Reported amount (€{reported_amount}) differs from estimate (€{estimate.amount_eur}).")
            score += 0.45
        if estimate.date < incident_date:
            signals.append(f"Estimate date ({estimate.date}) predates the incident ({incident_date}).")
            score += 0.45

    queries = (
        ["mechanical failure"] if incident["type"] == "mechanical_failure"
        else ["collision damage", "deductible"]
    )
    if issues:
        queries.append("evidence requirement")
    if signals:
        queries.append("fraud review")
    for query in queries:
        clause = retrieve_clause(clauses, query)
        evidence.append(Evidence(
            evidence_id=f"ev-policy-{clause.clause_id.lower()}", source_type="contract",
            source_ref=f"auto-policy-synthetic.md#{clause.clause_id}", claim=clause.text,
            confidence=1, attributes={"clause_id": clause.clause_id},
        ))
    return EvidenceStore(
        claim_id=extracted.claim_id, evidences=evidence,
        fraud=FraudRisk(score=score, signals=signals, assessment="not_assessed" if issues else "assessed"),
        consistency=Consistency(
            status="inconsistent" if signals else "ambiguous" if issues else "consistent",
            issues=issues + signals,
        ),
    )


def decide(store: EvidenceStore) -> Decision:
    """The decision stage has no access to files or the original request."""
    evidence = {item.evidence_id: item for item in store.evidences}
    incident = evidence["ev-form-incident"].attributes
    policy = Policy.model_validate(evidence["ev-policy-terms"].attributes)
    incident_date = date.fromisoformat(incident["date"])
    route = "automatic"
    verdict = "not_covered"
    eligible = None
    citations = ["ev-form-incident", "ev-policy-terms"]

    if incident["type"] == "mechanical_failure":
        explanation = "Mechanical failure without an insured collision is excluded."
        citations.append("ev-policy-c-02")
    elif store.fraud.signals:
        verdict, route = "undetermined", "fraud_review"
        explanation = "The claim and estimate conflict. A reviewer should investigate; this does not establish fraud."
        citations.extend(["ev-form-amount", "ev-estimate", "ev-policy-c-01", "ev-policy-c-04"])
    elif store.consistency.issues:
        verdict, route = "undetermined", "human_review"
        explanation = f"{store.consistency.issues[0]} A reviewer needs to check the claim."
        citations.extend(["ev-estimate-status", "ev-policy-c-03"])
    elif "collision_damage" not in policy.coverage or not policy.effective_from <= incident_date <= policy.effective_to:
        explanation = "The policy does not provide active collision coverage for this incident."
        citations.append("ev-policy-c-01")
    else:
        verdict = "covered"
        estimate = Estimate.model_validate(evidence["ev-estimate"].attributes)
        eligible = max(Decimal(0), estimate.amount_eur - policy.deductible_eur)
        explanation = f"Collision covered. The €{estimate.amount_eur} estimate less the €{policy.deductible_eur} deductible leaves €{eligible} eligible."
        citations.extend(["ev-estimate", "ev-policy-c-01", "ev-policy-c-05"])

    if len(evidence) != len(store.evidences) or not set(citations).issubset(evidence):
        raise ValueError("The decision contains an invalid evidence reference.")
    clauses = [evidence[key].attributes["clause_id"] for key in citations if "clause_id" in evidence[key].attributes]
    return Decision(
        claim_id=store.claim_id, decision=verdict, route=route, fraud_score=store.fraud.score,
        fraud_signals=store.fraud.signals, eligible_amount_eur=eligible, citations=citations,
        policy_clauses=clauses, confidence=0.5 if route != "automatic" else 0.9,
        needs_human_review=route != "automatic", explanation=explanation,
    )
