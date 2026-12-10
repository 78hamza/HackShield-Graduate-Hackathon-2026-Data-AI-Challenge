"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { VcShell } from "@/components/vc-shell";
import { btnPrimary, btnPrimaryNavLink, btnSecondarySm } from "@/components/vc-ui";
import { reviewApi, type Resolution, type ReviewTask } from "@/lib/claim-api";
import { PhotoEvidence } from "../photo-evidence";
import { ReviewEvidence, SpecialistTimings } from "../review-evidence";

type SavedRun = Awaited<ReturnType<typeof reviewApi.claim>>;
type Metrics = Awaited<ReturnType<typeof reviewApi.metrics>>;

const outcomes = { covered: "Covered", not_covered: "Not covered", request_more_evidence: "Request more evidence" };

export default function Reviews() {
  const [key, setKey] = useState("");
  const [tasks, setTasks] = useState<ReviewTask[] | null>(null);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [task, setTask] = useState<ReviewTask | null>(null);
  const [run, setRun] = useState<SavedRun | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function act(load: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete the request."); }
    finally { setBusy(false); }
  }

  async function open(item: ReviewTask) {
    const record = await reviewApi.claim(key, item.claim_id);
    setPhoto(null);
    setTask(item);
    setRun(record);
  }

  function refresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const requested = new URLSearchParams(window.location.search).get("claim");
    void act(async () => {
      const [queue, currentMetrics] = await Promise.all([reviewApi.queue(key), reviewApi.metrics(key)]);
      setTasks(queue);
      setMetrics(currentMetrics);
      const candidate = queue.find((item) => item.claim_id === (task?.claim_id ?? requested));
      if (candidate) await open(candidate);
      else if (requested) setMessage("This claim has no saved review task. Submit a new claim or run the multimodal case to create one.");
    });
  }

  function resolve(event: FormEvent<HTMLFormElement>, item: ReviewTask) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void act(async () => {
      const updated = await reviewApi.resolve(key, item.claim_id, {
        reviewer: String(fields.get("reviewer")).trim(),
        outcome: String(fields.get("outcome")) as Resolution["outcome"],
        note: String(fields.get("note")).trim(),
      });
      setTask(updated);
      setTasks((queue) => queue?.map((entry) => entry.claim_id === updated.claim_id ? updated : entry) ?? []);
      setMetrics(await reviewApi.metrics(key));
      setMessage("Review outcome saved.");
    });
  }

  function loadSource(kind: "estimate" | "photo", item: ReviewTask) {
    void act(async () => {
      const file = await reviewApi.source(key, item.claim_id, kind);
      if (kind === "photo" && run?.result?.photo_analysis.status !== "invalid_image") {
        setPhoto(file);
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  return (
    <VcShell actions={<nav aria-label="Workspace" className="flex gap-2">
      <Link href="/evaluation" className={btnSecondarySm}>Evaluation</Link>
      <Link href="/claims/new" className={`${btnPrimaryNavLink} max-[520px]:hidden`}>New claim</Link>
    </nav>}>
      <div className="review-page">
        <h1>Review queue</h1>
        <form className="review-key" onSubmit={refresh}>
          <label>Review access key<input type="password" value={key} onChange={(event) => {
            setKey(event.target.value);
            setTasks(null);
            setTask(null);
            setRun(null);
            setMetrics(null);
            setPhoto(null);
          }} required disabled={busy} /></label>
          <button className={btnPrimary} disabled={busy}>{tasks ? "Refresh queue" : "Open queue"}</button>
        </form>
        {busy && <p role="status">Loading…</p>}
        {error && <p role="alert" className="review-error">{error}</p>}
        {message && <p role="status">{message}</p>}
        {metrics && <p className="review-block">{metrics.pending_reviews} pending · {metrics.runs} saved runs · {metrics.failed} failed · p95 {metrics.p95_ms === null ? "unavailable" : `${metrics.p95_ms} ms`}</p>}
        {metrics?.stage_timings && Object.keys(metrics.stage_timings).length > 0 && (
          <details className="review-block">
            <summary>Live stage metrics</summary>
            <ul className="review-timings">
              {Object.entries(metrics.stage_timings).map(([stage, row]) => (
                <li key={stage}>
                  <span>{stage.replaceAll("_", " ")}</span>
                  <span>{Object.entries(row.statuses).map(([status, count]) => `${status.replaceAll("_", " ")} ${count}`).join(" · ")}</span>
                  <code>{row.p95_ms} ms p95</code>
                </li>
              ))}
            </ul>
          </details>
        )}
        {tasks && (
          <div className="review-layout">
            <section aria-label="Review tasks">
              {tasks.length === 0 && <p>No saved review tasks.</p>}
              {tasks.map((item) => <button key={item.claim_id} type="button" className="review-task" aria-pressed={item.claim_id === task?.claim_id} disabled={busy} onClick={() => void act(() => open(item))}>
                <strong>{item.status === "resolved" ? "Resolved" : item.decision?.route === "fraud_review" ? "Fraud review" : "Human review"}</strong>
                <code>{item.claim_id}</code>
              </button>)}
            </section>
            {task && run && (
              <article>
                <h2>Claim <code>{task.claim_id}</code></h2>
                {run.result && <>
                  <p>{run.result.decision.explanation}</p>
                  <ReviewEvidence result={run.result} />
                  <div className="review-nav">
                    <button type="button" className={btnSecondarySm} disabled={busy} onClick={() => loadSource("estimate", task)}>Download original estimate</button>
                    {run.result.photo_analysis.status !== "not_provided" && <button type="button" className={btnSecondarySm} disabled={busy} onClick={() => loadSource("photo", task)}>Open original photo</button>}
                  </div>
                  <PhotoEvidence analysis={run.result.photo_analysis} file={photo} />
                  <details className="review-block">
                    <summary>Cited evidence</summary>
                    {run.result.evidence_store.evidences.filter((item) => run.result?.decision.citations.includes(item.evidence_id)).map((item) => <p key={item.evidence_id}><code>{item.evidence_id}</code> · {item.claim}<br /><small>{item.source_ref}</small></p>)}
                  </details>
                </>}
                <SpecialistTimings workflow={run.workflow} />
                {task.status === "pending" ? (
                  <form key={task.claim_id} className="review-resolution review-block" onSubmit={(event) => resolve(event, task)}>
                    <h2>Record reviewer outcome</h2>
                    <label>Reviewer name<input name="reviewer" maxLength={100} required /></label>
                    <label>Outcome<select name="outcome" defaultValue="request_more_evidence">
                      {Object.entries(outcomes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select></label>
                    <label>Reason<textarea name="note" rows={4} maxLength={2000} required /></label>
                    <button className={btnPrimary} disabled={busy}>Save outcome</button>
                  </form>
                ) : <section className="review-block"><h2>{task.outcome ? outcomes[task.outcome] : "Resolved"}</h2><p>{task.note}</p><small>Recorded by {task.reviewer}</small></section>}
              </article>
            )}
          </div>
        )}
      </div>
    </VcShell>
  );
}
