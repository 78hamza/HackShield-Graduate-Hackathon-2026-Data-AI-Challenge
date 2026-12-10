"""Replay fixed cases without modifying the dashboard or using live models."""
import asyncio
import json
import os
from collections import Counter, defaultdict
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient
from pydantic import ValidationError

from scripts.evaluate_scorecard import ROOT, evaluate_case
from vericlaim import rag
from vericlaim.main import ClaimResult, app

OUT = ROOT / "results"


def save(name, value):
    (OUT / name).write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


async def measure(client, path, tmp):
    scores = Counter()
    stages = defaultdict(Counter)
    rows = []
    errors = 0
    retries = 0
    for case in json.loads(path.read_text()):
        responses = []

        async def capture(response):
            await response.aread()
            responses.append(response.json())

        client.event_hooks["response"] = [capture]
        with patch("vericlaim.rag.urlopen", wraps=rag.urlopen) as calls:
            row = await evaluate_case(client, case, tmp)
            retries += max(0, calls.call_count - 1)
        data, = responses
        try:
            ClaimResult.model_validate(data)
        except ValidationError:
            errors += 1
        decision = data["decision"]
        fraud = data["evidence_store"]["fraud"]
        score = str(fraud["score"]) if fraud["assessment"] == "assessed" else "not_assessed"
        scores[score] += 1
        for stage in row["stages"]:
            stages[stage["name"]][stage["status"]] += 1
        result = {k: row[k] for k in ("id", "decision", "route", "decision_correct", "route_correct")}
        result["score"] = score
        if "payout" in case:
            actual = decision["eligible_amount_eur"]
            result["payout"] = actual
            result["payout_correct"] = actual is not None and Decimal(actual) == Decimal(case["payout"])
        rows.append(result)

    rates = {}
    for stage, statuses in stages.items():
        attempts = sum(statuses.values()) - sum(statuses[k] for k in ("disabled", "not_provided", "missing_document"))
        failures = attempts - sum(statuses[k] for k in ("completed", "analyzed", "generated"))
        rates[stage] = dict(statuses=statuses, attempts=attempts, failures=failures,
                            failure_pct=round(100*failures/attempts, 2) if attempts else None)
    return dict(scores=scores, stages=rates, schema_errors=errors, extra_llm_requests=retries,
                decisions_correct=sum(r["decision_correct"] for r in rows),
                routes_correct=sum(r["route_correct"] for r in rows), cases=rows)


async def main():
    with TemporaryDirectory() as folder, patch.dict(os.environ, {
        "VERICLAIM_DB_PATH": str(Path(folder) / "audit.sqlite3"),
        "LLM_MODEL": "", "LLM_API_KEY": "", "YOLO_WEIGHTS": "", "YOLO_PART_WEIGHTS": "",
    }):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            response = await client.get("/api/demo/CLM-SYN-001")
            response.raise_for_status()
            save("example-decision.json", response.json()["decision"])
            for source, name in [(ROOT / "data/evaluation/cases.json", "audit.json"),
                                 (OUT / "challenge-cases.json", "challenge-results.json")]:
                report = await measure(client, source, Path(folder))
                save(name, report)
                print(name, report["scores"], report["decisions_correct"], report["routes_correct"])


if __name__ == "__main__":
    asyncio.run(main())
