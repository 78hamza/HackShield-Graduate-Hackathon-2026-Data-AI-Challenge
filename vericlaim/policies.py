import json
import re
from datetime import date
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

DATA = Path(__file__).resolve().parents[1] / "data"
SYNTHETIC = DATA / "synthetic-dataset"


class Policy(BaseModel):
    policy_id: str
    effective_from: date
    effective_to: date
    coverage: list[str]
    deductible_eur: int = Field(ge=0)
    version_id: str = "base"
    amendment_clause_id: str | None = None


class PolicyAmendment(BaseModel):
    policy_id: str
    version_id: str
    effective_from: date
    effective_to: date
    clause_id: str = Field(pattern=r"^A-\d+$")
    amends: Literal["C-05"]
    deductible_eur: int = Field(ge=0)


class Clause(BaseModel):
    clause_id: str
    title: str
    text: str
    document: str = "auto-policy-synthetic.md"

    @property
    def source_ref(self) -> str:
        return f"{self.document}#{self.clause_id}"


def load_policies() -> dict[str, Policy]:
    policies = [Policy.model_validate(row) for row in json.loads((SYNTHETIC / "policies.json").read_text())]
    return {policy.policy_id: policy for policy in policies}


def load_clauses() -> list[Clause]:
    clauses = []
    for name in ("auto-policy-synthetic.md", "auto-policy-amendments.md"):
        contract = (SYNTHETIC / "contracts" / name).read_text()
        parts = re.split(r"^## Clause ([CA]-\d+) - (.+)$", contract, flags=re.MULTILINE)
        clauses.extend(
            Clause(clause_id=parts[i], title=parts[i + 1], text=parts[i + 2].strip(), document=name)
            for i in range(1, len(parts), 3)
        )
    if len({clause.clause_id for clause in clauses}) != len(clauses):
        raise ValueError("Duplicate policy clause IDs.")
    return clauses


@lru_cache(maxsize=1)
def load_amendments() -> tuple[PolicyAmendment, ...]:
    policies = load_policies()
    clauses = {clause.clause_id: clause for clause in load_clauses()}
    rows = json.loads((SYNTHETIC / "policy-amendments.json").read_text())
    amendments = sorted(
        (PolicyAmendment.model_validate(row) for row in rows),
        key=lambda row: (row.policy_id, row.effective_from),
    )
    last_end: dict[str, date] = {}
    for row in amendments:
        base = policies.get(row.policy_id)
        if (
            base is None
            or row.clause_id not in clauses
            or row.amends not in clauses
            or not base.effective_from <= row.effective_from <= row.effective_to <= base.effective_to
            or (row.policy_id in last_end and row.effective_from <= last_end[row.policy_id])
        ):
            raise ValueError(f"Invalid or overlapping amendment {row.clause_id}.")
        # The authored amendment text and machine-readable terms must agree before use.
        text = clauses[row.clause_id].text
        amount = re.search(r"\bThe collision deductible is €(\d+)\b", text)
        if not amount or int(amount.group(1)) != row.deductible_eur or not all(
            term in text for term in (row.policy_id, row.amends, str(row.effective_from), str(row.effective_to))
        ):
            raise ValueError(f"Amendment {row.clause_id} text and terms disagree.")
        last_end[row.policy_id] = row.effective_to
    return tuple(amendments)


def select_policy_version(policy: Policy, incident_date: date) -> Policy:
    for amendment in load_amendments():
        if amendment.policy_id == policy.policy_id and amendment.effective_from <= incident_date <= amendment.effective_to:
            return policy.model_copy(update={
                "version_id": amendment.version_id,
                "amendment_clause_id": amendment.clause_id,
                "deductible_eur": amendment.deductible_eur,
            })
    return policy


def retrieve_clause(clauses: list[Clause], query: str) -> Clause:
    """Rank section headings by keyword overlap, then use the full retrieved section."""
    terms = set(re.findall(r"[a-z]+", query.lower()))
    ranked = sorted(
        (clause for clause in clauses if clause.clause_id.startswith("C-")),
        key=lambda clause: len(terms & set(re.findall(r"[a-z]+", clause.title.lower()))),
        reverse=True,
    )
    if not ranked or not terms.intersection(re.findall(r"[a-z]+", ranked[0].title.lower())):
        raise ValueError(f"No policy section matches {query!r}")
    return ranked[0]
