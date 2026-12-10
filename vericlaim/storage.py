"""Local, replaceable persistence for synthetic claim runs and human review tasks."""

import json
import os
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime, timezone
from math import ceil
from pathlib import Path

from .workflow import WorkflowTrace


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _connect() -> sqlite3.Connection:
    default_path = Path(__file__).resolve().parents[1] / "data" / "vericlaim.sqlite3"
    path = Path(os.getenv("VERICLAIM_DB_PATH", str(default_path)))
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA busy_timeout=5000")
    connection.executescript("""
        CREATE TABLE IF NOT EXISTS runs (
            claim_id TEXT PRIMARY KEY,
            run_id TEXT NOT NULL,
            state TEXT NOT NULL,
            result_json TEXT,
            trace_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS reviews (
            claim_id TEXT PRIMARY KEY REFERENCES runs(claim_id),
            status TEXT NOT NULL,
            reviewer TEXT,
            outcome TEXT,
            note TEXT,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sources (
            claim_id TEXT NOT NULL REFERENCES runs(claim_id),
            kind TEXT NOT NULL,
            filename TEXT NOT NULL,
            content BLOB NOT NULL,
            PRIMARY KEY (claim_id, kind)
        );
    """)
    return connection


def save_run(
    claim_id: str, trace: WorkflowTrace, result: dict | None = None,
    *, sources: dict[str, tuple[str, bytes]] | None = None,
) -> None:
    with closing(_connect()) as connection, connection:
        connection.execute(
            "INSERT OR REPLACE INTO runs (claim_id, run_id, state, result_json, trace_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (claim_id, trace.run_id, trace.state, json.dumps(result) if result else None,
             trace.model_dump_json(), _now()),
        )
        for kind, (filename, content) in (sources or {}).items():
            connection.execute(
                "INSERT OR REPLACE INTO sources (claim_id, kind, filename, content) VALUES (?, ?, ?, ?)",
                (claim_id, kind, filename, content),
            )
        if trace.state == "needs_human_review":
            connection.execute(
                "INSERT OR IGNORE INTO reviews (claim_id, status, updated_at) VALUES (?, 'pending', ?)",
                (claim_id, _now()),
            )


def get_run(claim_id: str) -> dict | None:
    with closing(_connect()) as connection, connection:
        row = connection.execute(
            "SELECT claim_id, state, result_json, trace_json, created_at FROM runs WHERE claim_id = ?",
            (claim_id,),
        ).fetchone()
    if row is None:
        return None
    return {
        "claim_id": row["claim_id"], "state": row["state"],
        "result": json.loads(row["result_json"]) if row["result_json"] else None,
        "workflow": json.loads(row["trace_json"]), "created_at": row["created_at"],
    }


def get_source(claim_id: str, kind: str) -> tuple[str, bytes] | None:
    with closing(_connect()) as connection:
        row = connection.execute(
            "SELECT filename, content FROM sources WHERE claim_id = ? AND kind = ?", (claim_id, kind),
        ).fetchone()
    return (row["filename"], row["content"]) if row else None


def list_reviews() -> list[dict]:
    with closing(_connect()) as connection, connection:
        rows = connection.execute(
            "SELECT r.claim_id, r.status, r.reviewer, r.outcome, r.note, r.updated_at, u.result_json "
            "FROM reviews r JOIN runs u ON r.claim_id = u.claim_id ORDER BY r.updated_at DESC"
        ).fetchall()
    return [{
        "claim_id": row["claim_id"], "status": row["status"],
        "reviewer": row["reviewer"], "outcome": row["outcome"],
        "note": row["note"], "updated_at": row["updated_at"],
        "decision": json.loads(row["result_json"])["decision"] if row["result_json"] else None,
    } for row in rows]


def resolve_review(claim_id: str, reviewer: str, outcome: str, note: str) -> dict | None:
    with closing(_connect()) as connection, connection:
        changed = connection.execute(
            "UPDATE reviews SET status = 'resolved', reviewer = ?, outcome = ?, note = ?, updated_at = ? "
            "WHERE claim_id = ? AND status = 'pending'",
            (reviewer, outcome, note, _now(), claim_id),
        ).rowcount
    if not changed:
        return None
    return next(item for item in list_reviews() if item["claim_id"] == claim_id)


def run_metrics() -> dict:
    with closing(_connect()) as connection, connection:
        rows = connection.execute("SELECT state, trace_json FROM runs").fetchall()
        pending = connection.execute("SELECT COUNT(*) FROM reviews WHERE status = 'pending'").fetchone()[0]
    traces = [json.loads(row["trace_json"]) for row in rows]
    durations = sorted(trace["total_ms"] for trace in traces)
    failures: Counter[str] = Counter()
    stage_durations: dict[str, list[float]] = defaultdict(list)
    stage_statuses: dict[str, Counter[str]] = defaultdict(Counter)
    for trace in traces:
        for stage in trace["stages"]:
            name, status = stage["name"], stage["status"]
            stage_durations[name].append(stage["duration_ms"])
            stage_statuses[name][status] += 1
            if status in {"failed", "extraction_failed", "ocr_unavailable", "low_quality", "unavailable", "rejected", "invalid_image"}:
                failures[name] += 1
    return {
        "runs": len(rows),
        "completed": sum(row["state"] == "completed" for row in rows),
        "needs_human_review": sum(row["state"] == "needs_human_review" for row in rows),
        "failed": sum(row["state"] == "failed" for row in rows),
        "pending_reviews": pending,
        "average_ms": round(sum(durations) / len(durations), 2) if durations else None,
        "p95_ms": durations[max(0, ceil(len(durations) * 0.95) - 1)] if durations else None,
        "stage_failures": dict(failures),
        "stage_timings": {
            name: {
                "observations": len(samples),
                "p95_ms": sorted(samples)[ceil(len(samples) * 0.95) - 1],
                "statuses": dict(stage_statuses[name]),
            }
            for name, samples in stage_durations.items()
        },
    }
