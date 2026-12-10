import asyncio
from pathlib import Path

from httpx import ASGITransport, AsyncClient
from pypdf import PdfReader

from vericlaim.main import app


ASSETS = Path(__file__).resolve().parents[1] / "web/public/demo"


def test_multimodal_conflict_can_be_resolved_with_access_to_original_sources(tmp_path, monkeypatch):
    async def exercise():
        key = "test-review-key-123"
        monkeypatch.setenv("REVIEW_API_KEY", key)
        monkeypatch.setenv("VERICLAIM_DB_PATH", str(tmp_path / "reviews.sqlite3"))
        monkeypatch.delenv("YOLO_WEIGHTS", raising=False)
        monkeypatch.delenv("LLM_MODEL", raising=False)
        estimate = ASSETS / "repair-estimate.pdf"
        assert not PdfReader(estimate).pages[0].extract_text().strip()
        monkeypatch.setattr(
            "vericlaim.ocr.ocr_pdf_pages",
            lambda _: ["Estimate date: 2026-09-19\nRepairs: rear bumper\nTotal: 1850.00 EUR"],
        )
        headers = {"X-Review-Key": key}
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            submitted = await client.post("/api/claims", data={
                "policy_id": "POL-SYN-AUTO-001", "incident_date": "2026-09-18",
                "incident_type": "collision", "description": "Front bumper damage.",
                "estimated_amount_eur": "1850.00", "reported_part": "front_bumper",
            }, files={
                "estimate": (estimate.name, estimate.read_bytes()),
                "photo": ("damage.jpg", (ASSETS / "damage.jpg").read_bytes()),
            })
            assert submitted.status_code == 200, submitted.text
            data = submitted.json()
            assert data["decision"]["route"] == "human_review"
            assert data["decision"]["eligible_amount_eur"] is None
            assert data["photo_analysis"]["status"] == "disabled"
            finding, = data["evidence_store"]["consistency"]["findings"]
            assert finding["code"] == "form_estimate_part_mismatch"
            assert finding["evidence_ids"] == ["ev-form-incident", "ev-estimate"]
            assert "ev-policy-c-03" in data["decision"]["citations"]

            claim_id = data["decision"]["claim_id"]
            source = f"/api/claims/{claim_id}/sources/estimate"
            assert (await client.get(source)).status_code == 401
            attachment = await client.get(source, headers=headers)
            assert attachment.content == estimate.read_bytes()
            assert attachment.headers["cache-control"] == "private, no-store"
            queue = await client.get("/api/reviews", headers=headers)
            assert queue.json()[0]["claim_id"] == claim_id
            assert queue.json()[0]["status"] == "pending"
            resolution_url = f"/api/reviews/{claim_id}/resolve"
            resolution = {"reviewer": "Reviewer", "outcome": "request_more_evidence", "note": "   "}
            assert (await client.post(resolution_url, headers=headers, json=resolution)).status_code == 422
            resolution["note"] = "Request a corrected estimate for the front bumper."
            resolved = await client.post(resolution_url, headers=headers, json=resolution)
            assert resolved.json()["status"] == "resolved"
            assert resolved.json()["note"] == resolution["note"]
            assert (await client.post(resolution_url, headers=headers, json=resolution)).status_code == 404
            assert (await client.get("/api/metrics", headers=headers)).json()["pending_reviews"] == 0

    asyncio.run(exercise())
