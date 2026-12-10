"""Score independently labelled synthetic cases through the real multipart API."""

import asyncio
import json
import os
from collections import defaultdict
from contextlib import ExitStack
from decimal import Decimal
from math import ceil
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient

from vericlaim.main import app
from vericlaim.ocr import OCRUnavailableError

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / "web/public/demo"
REPORT = ROOT / "web/data/evaluation.json"
COMMON = {"ev-form-incident", "ev-policy-terms"}
SUPPORT = {
    "covered": {"ev-estimate", "ev-policy-c-01", "ev-policy-c-05"},
    "inactive": {"ev-policy-c-01"},
    "excluded": {"ev-policy-c-02"},
    "missing": {"ev-estimate-status", "ev-policy-c-03"},
    "fraud": {"ev-form-amount", "ev-estimate", "ev-policy-c-01", "ev-policy-c-04"},
    "part": {"ev-estimate", "ev-policy-c-03"},
}


def p95(values: list[float]) -> float:
    return round(sorted(values)[ceil(len(values) * .95) - 1], 2)


async def evaluate_case(client: AsyncClient, case: dict, temporary: Path) -> dict:
    form = {
        "policy_id": case.get("policy_id", "POL-SYN-AUTO-001"),
        "incident_type": case.get("type", "collision"),
        "incident_date": case["incident_date"],
        "description": case["description"],
        "estimated_amount_eur": case["amount"],
        "reported_part": case.get("part", ""),
    }
    files = {}
    expected_fields = {}
    if estimate := case.get("estimate"):
        date, amount, part = estimate
        files["estimate"] = ("estimate.txt", f"Date: {date}\nTotal: {amount} EUR\nRepairs: {part}\n".encode())
        expected_fields = {"date": date, "amount_eur": Decimal(amount), "repair_parts": [part.replace(" ", "_")]}

    scenario = case.get("degraded")
    with ExitStack() as stack:
        if scenario == "corrupt_pdf":
            files["estimate"] = ("corrupt.pdf", b"not a PDF")
        if scenario == "ocr_outage":
            files["estimate"] = ("scan.pdf", (DEMO / "repair-estimate.pdf").read_bytes())
            stack.enter_context(patch("vericlaim.ocr.ocr_pdf_pages", side_effect=OCRUnavailableError("Simulated OCR outage.")))
        if scenario == "models_offline":
            files["photo"] = ("damage.jpg", (DEMO / "damage.jpg").read_bytes())
            stack.enter_context(patch.dict(os.environ, {
                "LLM_MODEL": "offline-test", "LLM_BASE_URL": "http://127.0.0.1:0/v1",
                "YOLO_WEIGHTS": str(temporary / "missing-model.pt"),
            }))
        if scenario == "corrupt_photo":
            files["photo"] = ("corrupt.jpg", b"not an image")
        started = perf_counter()
        response = await client.post("/api/claims", data=form, files=files)
        latency = (perf_counter() - started) * 1000
        if not response.is_success:
            raise RuntimeError(f"{case['id']}: {response.status_code} {response.text}")

    result = response.json()
    decision = result["decision"]
    evidence = {item["evidence_id"]: item for item in result["evidence_store"]["evidences"]}
    citations = set(decision["citations"])
    supported = COMMON | SUPPORT[case["support"]]
    attributes = evidence.get("ev-estimate", {}).get("attributes", {})
    fields_correct = sum(
        key in attributes and (Decimal(attributes[key]) if isinstance(expected, Decimal) else attributes[key]) == expected
        for key, expected in expected_fields.items()
    )
    stages = result["workflow"]["stages"]
    observed = {stage["name"]: stage["status"] for stage in stages}
    return {
        "id": case["id"], "scenario": case["description"],
        "decision": decision["decision"], "route": decision["route"], "expected_route": case["expected"][1],
        "decision_correct": decision["decision"] == case["expected"][0],
        "route_correct": decision["route"] == case["expected"][1],
        "fraud_expected": case["fraud"], "fraud_flagged": decision["route"] == "fraud_review",
        "citations": len(citations), "valid_citations": len(citations & evidence.keys()),
        "supported_citations": len(citations & supported),
        "support_complete": supported.issubset(citations),
        "fields_correct": fields_correct, "fields_total": len(expected_fields),
        "latency_ms": round(latency, 2), "degraded": scenario,
        "expected_stages_observed": all(observed.get(name) == state for name, state in case.get("stages", {}).items()),
        "stages": stages,
    }


async def main() -> None:
    cases = json.loads((ROOT / "data/evaluation/cases.json").read_text())
    with TemporaryDirectory() as folder:
        temporary = Path(folder)
        with patch.dict(os.environ, {
            "VERICLAIM_DB_PATH": str(temporary / "scorecard.sqlite3"),
            "LLM_MODEL": "", "YOLO_WEIGHTS": "",
        }):
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
                rows = [await evaluate_case(client, case, temporary) for case in cases]
    stage_times: dict[str, list[float]] = defaultdict(list)
    for row in rows:
        for stage in row["stages"]:
            stage_times[stage["name"]].append(stage["duration_ms"])
    metrics = {
        "decision_correct": sum(row["decision_correct"] for row in rows),
        "route_correct": sum(row["route_correct"] for row in rows),
        "valid_citations": sum(row["valid_citations"] for row in rows),
        "supported_citations": sum(row["supported_citations"] for row in rows),
        "support_complete": sum(row["support_complete"] for row in rows),
        "citations": sum(row["citations"] for row in rows),
        "fields_correct": sum(row["fields_correct"] for row in rows),
        "fields_total": sum(row["fields_total"] for row in rows),
        "fraud_false_positives": sum(row["fraud_flagged"] and not row["fraud_expected"] for row in rows),
        "fraud_false_negatives": sum(row["fraud_expected"] and not row["fraud_flagged"] for row in rows),
        "fraud_negatives": sum(not row["fraud_expected"] for row in rows),
        "p95_ms": p95([row["latency_ms"] for row in rows]),
        "stage_p95_ms": {name: p95(values) for name, values in stage_times.items()},
    }
    REPORT.write_text(json.dumps({"metrics": metrics, "cases": rows}, indent=2) + "\n")
    print(json.dumps(metrics, indent=2))
    if not all(row["expected_stages_observed"] for row in rows):
        raise SystemExit("One or more degradation scenarios behaved differently than documented.")


if __name__ == "__main__":
    asyncio.run(main())
