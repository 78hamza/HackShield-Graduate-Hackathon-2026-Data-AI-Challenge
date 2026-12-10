import re
import unicodedata
from datetime import date
from decimal import Decimal
from io import BytesIO
from typing import Literal

from pydantic import BaseModel, Field, model_validator
from pypdf import PdfReader
from pypdf.errors import PyPdfError

from .ocr import OCRLowQualityError, OCRUnavailableError
from .policies import Clause, Policy

MAX_ESTIMATE_BYTES = 5 * 1024 * 1024


VehiclePart = Literal[
    "front_left_fender", "front_right_fender", "front_left_door", "front_right_door",
    "rear_left_door", "rear_right_door", "front_bumper", "rear_bumper", "windshield",
]


class Incident(BaseModel):
    date: date
    type: Literal["collision", "mechanical_failure"]
    description: str = Field(min_length=1, max_length=2000)
    reported_part: VehiclePart | None = None


class Claim(BaseModel):
    claim_id: str = Field(min_length=1, max_length=80)
    policy_id: str
    incident: Incident
    estimated_amount_eur: Decimal = Field(ge=0, max_digits=12, decimal_places=2)


class Estimate(BaseModel):
    amount_eur: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    date: date
    repair_items: list[str] = Field(default_factory=list)
    repair_parts: list[str] = Field(default_factory=list)
    field_sources: dict[str, str] = Field(default_factory=dict)
    extraction_method: Literal["text", "ocr"] = "text"


class Evidence(BaseModel):
    evidence_id: str = Field(pattern=r"^ev-[a-z0-9-]+$")
    source_type: Literal["form", "pdf", "image", "audio", "contract"]
    source_ref: str = Field(min_length=1)
    claim: str = Field(min_length=1)
    confidence: float = Field(ge=0, le=1)
    attributes: dict = Field(default_factory=dict)


class ExtractionIssue(BaseModel):
    code: Literal["missing_document", "extraction_failed", "ocr_unavailable", "low_quality"]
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
    findings: list["ConsistencyFinding"] = Field(default_factory=list)


class ConsistencyFinding(BaseModel):
    code: str
    message: str
    evidence_ids: list[str]


class EvidenceStore(BaseModel):
    claim_id: str
    domain: Literal["auto"] = "auto"
    evidences: list[Evidence]
    fraud: FraudRisk
    consistency: Consistency

    @model_validator(mode="after")
    def unique_and_grounded(self) -> "EvidenceStore":
        ids = [item.evidence_id for item in self.evidences]
        if len(ids) != len(set(ids)):
            raise ValueError("Evidence IDs must be unique.")
        if any(not set(finding.evidence_ids).issubset(ids) for finding in self.consistency.findings):
            raise ValueError("A consistency finding references missing evidence.")
        return self


class Decision(BaseModel):
    claim_id: str
    decision: Literal["covered", "not_covered", "undetermined"]
    route: Literal["automatic", "human_review", "fraud_review"]
    fraud_score: float = Field(ge=0, le=1)
    fraud_signals: list[str]
    eligible_amount_eur: Decimal | None = None
    citations: list[str]
    policy_clauses: list[str]
    confidence: float = Field(ge=0, le=1)
    needs_human_review: bool
    explanation: str = Field(min_length=1)


class Analysis(BaseModel):
    decision: Decision
    evidence_store: EvidenceStore


def _plain(value: str) -> str:
    return "".join(
        char for char in unicodedata.normalize("NFKD", value.lower())
        if not unicodedata.combining(char)
    )


PART_ALIASES = {
    "front_left_fender": (
        "aile avant gauche", "front left fender", "left front fender",
    ),
    "front_right_fender": (
        "aile avant droite", "front right fender", "right front fender",
    ),
    "front_left_door": (
        "portiere avant gauche", "porte avant gauche", "front left door", "left front door",
    ),
    "front_right_door": (
        "portiere avant droite", "porte avant droite", "front right door", "right front door",
    ),
    "rear_left_door": (
        "portiere arriere gauche", "porte arriere gauche",
        "rear left door", "left rear door", "back left door",
    ),
    "rear_right_door": (
        "portiere arriere droite", "porte arriere droite",
        "rear right door", "right rear door", "back right door",
    ),
    "front_bumper": (
        "pare-chocs avant", "pare choc avant", "front bumper",
    ),
    "rear_bumper": (
        "pare-chocs arriere", "pare choc arriere", "rear bumper", "back bumper",
    ),
    "windshield": (
        "pare-brise", "windshield", "windscreen", "front glass",
    ),
}


def normalize_repair_parts(text: str) -> list[str]:
    value = _plain(text).replace("-", " ").replace("_", " ")
    return [
        part for part, aliases in PART_ALIASES.items()
        if part.replace("_", " ") in value
        or any(_plain(alias).replace("-", " ") in value for alias in aliases)
    ]


def read_estimate(content: bytes, filename: str) -> Estimate:
    if not content or len(content) > MAX_ESTIMATE_BYTES:
        raise ValueError("The estimate is empty or exceeds 5 MB.")
    method: Literal["text", "ocr"] = "text"
    if filename.lower().endswith(".pdf"):
        try:
            reader = PdfReader(BytesIO(content))
            if len(reader.pages) > 10:
                raise ValueError("Estimates must have at most 10 pages.")
            pages = [page.extract_text() or "" for page in reader.pages]
        except (PyPdfError, OSError, ValueError) as error:
            raise ValueError("Could not read the PDF estimate.") from error
    elif filename.lower().endswith(".txt"):
        try:
            pages = [content.decode("utf-8")]
        except UnicodeDecodeError as error:
            raise ValueError("The text estimate must be UTF-8.") from error
    else:
        raise ValueError("Upload a text-based PDF or a UTF-8 text estimate.")

    if filename.lower().endswith(".pdf") and sum(len(page.strip()) for page in pages) < 20:
        from .ocr import ocr_pdf_pages

        pages = ocr_pdf_pages(content)
        method = "ocr"

    totals: list[tuple[str, str]] = []
    dates: list[tuple[str, str]] = []
    repair_items: list[str] = []
    item_refs: list[str] = []
    for page_number, page_text in enumerate(pages, start=1):
        for line_number, line in enumerate(page_text.splitlines(), start=1):
            ref = (
                f"{filename}#page={page_number}&{'ocr_line' if method == 'ocr' else 'line'}={line_number}"
                if filename.lower().endswith(".pdf") else f"{filename}#line={line_number}"
            )
            total = re.fullmatch(r"\s*(?:Montant total TTC|Total(?: TTC)?)\s*:\s*(\d+(?:[.,]\d{1,2})?)\s*(?:EUR|€)\s*", line, re.IGNORECASE)
            estimate_date = re.fullmatch(r"\s*(?:Date du devis|Estimate date|Date)\s*:\s*(\d{4}-\d{2}-\d{2})\s*", line, re.IGNORECASE)
            area = re.fullmatch(r"\s*(?:Zone|Repair areas?|Repairs?|Items?)\s*:\s*(.+?)\s*", line, re.IGNORECASE)
            if total:
                totals.append((total.group(1), ref))
            if estimate_date:
                dates.append((estimate_date.group(1), ref))
            if area:
                repair_items.extend(item.strip() for item in re.split(r"\s*(?:,|;|\bet\b|\band\b)\s*", area.group(1), flags=re.IGNORECASE) if item.strip())
                item_refs.append(ref)
    if len(totals) != 1 or len(dates) != 1:
        raise ValueError("Could not identify one estimate total in EUR and one estimate date.")
    try:
        estimate_date = date.fromisoformat(dates[0][0])
    except ValueError as error:
        raise ValueError("The estimate date is invalid.") from error
    parts = list(dict.fromkeys(part for item in repair_items for part in normalize_repair_parts(item)))
    field_sources = {"amount_eur": totals[0][1], "date": dates[0][1]}
    if item_refs:
        field_sources["repair_items"] = ", ".join(item_refs)
    return Estimate(
        amount_eur=Decimal(totals[0][0].replace(",", ".")), date=estimate_date,
        repair_items=repair_items, repair_parts=parts, field_sources=field_sources,
        extraction_method=method,
    )


def extract_evidence(claim: Claim, attachment: tuple[str, bytes] | None) -> ExtractedEvidence:
    incident = claim.incident
    incident_attributes = {"type": incident.type, "date": incident.date.isoformat(), "policy_id": claim.policy_id}
    if incident.reported_part is not None:
        incident_attributes["reported_part"] = incident.reported_part
    evidence = [
        Evidence(
            evidence_id="ev-form-incident", source_type="form", source_ref="claim#/incident",
            claim=f"Reported {claim.incident.type} on {claim.incident.date}: {claim.incident.description}",
            confidence=1, attributes=incident_attributes,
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
            code = (
                "ocr_unavailable" if isinstance(error, OCRUnavailableError)
                else "low_quality" if isinstance(error, OCRLowQualityError)
                else "extraction_failed"
            )
            message = str(error)
            issues.append(ExtractionIssue(code=code, evidence_id=status_id, message=message))
            evidence.append(Evidence(
                evidence_id=status_id, source_type="pdf", source_ref=name,
                claim=message, confidence=1,
            ))
        else:
            evidence.append(Evidence(
                evidence_id="ev-estimate", source_type="pdf", source_ref=estimate.field_sources["amount_eur"],
                claim=f"The repair estimate is €{estimate.amount_eur}, dated {estimate.date}.",
                confidence=0.8 if estimate.extraction_method == "ocr" else 1,
                attributes=estimate.model_dump(mode="json"),
            ))
    return ExtractedEvidence(
        claim_id=claim.claim_id, policy_id=claim.policy_id, evidences=evidence, issues=issues,
    )


def build_evidence(
    claim: Claim, policy: Policy, clauses: list[Clause], attachment: tuple[str, bytes] | None,
) -> EvidenceStore:
    return enrich_evidence(extract_evidence(claim, attachment), policy, clauses)


def enrich_evidence(extracted: ExtractedEvidence, policy: Policy, clauses: list[Clause]) -> EvidenceStore:
    from .audit import assess
    from .policy_agent import assemble_evidence

    fraud, consistency = assess(extracted)
    return assemble_evidence(extracted, policy, clauses, fraud, consistency)


def assemble_evidence(
    extracted: ExtractedEvidence, policy: Policy, clauses: list[Clause],
    fraud: FraudRisk, consistency: Consistency,
) -> EvidenceStore:
    from .policy_agent import assemble_evidence as assemble

    return assemble(extracted, policy, clauses, fraud, consistency)


def decide(store: EvidenceStore) -> Decision:
    """Compatibility import for code that still uses claims.decide."""
    from .adjudication import decide as adjudicate

    return adjudicate(store)
