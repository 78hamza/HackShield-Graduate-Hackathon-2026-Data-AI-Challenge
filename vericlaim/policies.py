import json
import re
from datetime import date
from pathlib import Path

from pydantic import BaseModel

DATA = Path(__file__).resolve().parents[1] / "data"
SYNTHETIC = DATA / "synthetic-dataset"


class Policy(BaseModel):
    policy_id: str
    effective_from: date
    effective_to: date
    coverage: list[str]
    deductible_eur: int


class Clause(BaseModel):
    clause_id: str
    title: str
    text: str


def load_policies() -> dict[str, Policy]:
    policies = [Policy.model_validate(row) for row in json.loads((SYNTHETIC / "policies.json").read_text())]
    return {policy.policy_id: policy for policy in policies}


def load_clauses() -> list[Clause]:
    contract = (SYNTHETIC / "contracts" / "auto-policy-synthetic.md").read_text()
    parts = re.split(r"^## Clause (C-\d+) - (.+)$", contract, flags=re.MULTILINE)
    return [
        Clause(clause_id=parts[i], title=parts[i + 1], text=parts[i + 2].strip())
        for i in range(1, len(parts), 3)
    ]


def retrieve_clause(clauses: list[Clause], query: str) -> Clause:
    """Rank section headings by keyword overlap, then use the full retrieved section."""
    terms = set(re.findall(r"[a-z]+", query.lower()))
    ranked = sorted(
        clauses,
        key=lambda clause: len(terms & set(re.findall(r"[a-z]+", clause.title.lower()))),
        reverse=True,
    )
    if not ranked or not terms.intersection(re.findall(r"[a-z]+", ranked[0].title.lower())):
        raise ValueError(f"No policy section matches {query!r}")
    return ranked[0]
