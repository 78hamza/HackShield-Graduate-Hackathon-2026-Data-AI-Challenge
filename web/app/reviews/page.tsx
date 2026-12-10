
"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { VcShell } from "@/components/vc-shell";
import { btnPrimary, btnSecondarySm } from "@/components/vc-ui";
import {
  reviewApi,
  type Resolution,
  type ReviewTask,
} from "@/lib/claim-api";
import { PhotoEvidence } from "../photo-evidence";
import { ReviewEvidence } from "../review-evidence";

type SavedRun = Awaited<ReturnType<typeof reviewApi.claim>>;

const outcomes: Record<Resolution["outcome"], string> = {
  covered: "Covered",
  not_covered: "Not covered",
  request_more_evidence: "Request more evidence",
};

function taskLabel(item: ReviewTask) {
  return item.decision?.route === "fraud_review"
    ? "Fraud review"
    : "Human review";
}

export default function Reviews() {
  const [key, setKey] = useState("");
  const [search, setSearch] = useState("");
  const [tasks, setTasks] = useState<ReviewTask[] | null>(null);
  const [task, setTask] = useState<ReviewTask | null>(null);
  const [run, setRun] = useState<SavedRun | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const filteredTasks = (tasks ?? []).filter((item) =>
    item.claim_id.toLowerCase().includes(search.trim().toLowerCase()),
  );

  async function act(load: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");

    try {
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not complete the request.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function open(item: ReviewTask) {
    const record = await reviewApi.claim(key, item.claim_id);

    setTask(item);
    setRun(record);
    setPhoto(null);
  }

  function refresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const requested = new URLSearchParams(window.location.search).get("claim");

    void act(async () => {
      const queue = await reviewApi.queue(key);
      setTasks(queue);

      const candidate =
        queue.find(
          (item) => item.claim_id === (task?.claim_id ?? requested),
        ) ?? (!task && !requested ? queue[0] : undefined);

      if (candidate) {
        await open(candidate);
      } else {
        setTask(null);
        setRun(null);
        setPhoto(null);

        if (requested) {
          setMessage("This claim has no saved review task.");
        }
      }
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
      setTasks((queue) =>
        queue?.map((entry) =>
          entry.claim_id === updated.claim_id ? updated : entry,
        ) ?? [],
      );

      setMessage("Review outcome saved.");
    });
  }

  function loadSource(kind: "estimate" | "photo", item: ReviewTask) {
    void act(async () => {
      const file = await reviewApi.source(key, item.claim_id, kind);

      if (
        kind === "photo" &&
        run?.result?.photo_analysis.status !== "invalid_image"
      ) {
        setPhoto(file);
        return;
      }

      const url = URL.createObjectURL(file);
      const link = document.createElement("a");

      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  function resetAccessKey(value: string) {
    setKey(value);
    setSearch("");
    setTasks(null);
    setTask(null);
    setRun(null);
    setPhoto(null);
    setError("");
    setMessage("");
  }

  const result = run?.result;

  return (
    <VcShell
      actions={
        <nav aria-label="Workspace">
          <Link href="/evaluation" className={btnSecondarySm}>
            Evaluation
          </Link>
        </nav>
      }
    >
      <main className="mx-auto w-full max-w-4xl px-5 pb-24 pt-12 sm:px-8">

        {/* Page header */}
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-vc-ink">
            Claim review
          </h1>
          <p className="text-sm text-vc-text2">
            Review the evidence and record your decision.
          </p>
        </header>

        {/* Access */}
        <form
          onSubmit={refresh}
          className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          {!tasks && (
            <label className="min-w-0 flex-1 text-sm font-medium text-vc-ink">
              Review access key
              <input
                type="password"
                value={key}
                onChange={(event) => resetAccessKey(event.target.value)}
                required
                disabled={busy}
                autoComplete="current-password"
                className="mt-2 block h-11 w-full border border-vc-line bg-vc-white px-3 text-sm font-normal outline-none transition-colors focus:border-vc-accent"
              />
            </label>
          )}

          <button
            className={`${btnPrimary} h-11`}
            disabled={busy}
          >
            {tasks ? "Refresh queue" : "Open queue"}
          </button>
        </form>

        {/* Feedback */}
        {(busy || error || message) && (
          <div className="mt-4 space-y-2">
            {busy && (
              <p role="status" className="text-sm text-vc-text2">
                Loading…
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-vc-bad">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="text-sm text-vc-text2">
                {message}
              </p>
            )}
          </div>
        )}

        {/* Claim selection */}
        {tasks && (
          <section className="mt-9 grid gap-4 border-b border-vc-line pb-7 sm:grid-cols-2">
            <label className="text-sm font-medium text-vc-ink">
              Search claim
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Enter claim ID..."
                className="mt-2 block h-11 w-full border border-vc-line bg-vc-white px-3 text-sm font-normal outline-none transition-colors focus:border-vc-accent"
              />
            </label>

            <label className="text-sm font-medium text-vc-ink">
              Select claim
              <select
                value={task?.claim_id ?? ""}
                disabled={busy}
                onChange={(event) => {
                  const selected = filteredTasks.find(
                    (item) => item.claim_id === event.target.value,
                  );
                  if (selected) void act(() => open(selected));
                }}
                className="mt-2 block h-11 w-full border border-vc-line bg-vc-white px-3 text-sm font-normal outline-none transition-colors focus:border-vc-accent"
              >
                <option value="">
                  {filteredTasks.length
                    ? "Choose a claim"
                    : "No matching claims"}
                </option>
                {filteredTasks.map((item) => (
                  <option key={item.claim_id} value={item.claim_id}>
                    {item.claim_id} · {item.status}
                  </option>
                ))}
              </select>
            </label>
          </section>
        )}

        {/* Selected claim */}
        {tasks && (
          !task || !run ? (
            <p className="py-12 text-sm text-vc-text2">
              {tasks.length
                ? "Select a claim to review."
                : "No saved review tasks."}
            </p>
          ) : (
            <article className="mt-9">

              {/* Claim identity */}
              <header className="border-b border-vc-line pb-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold tracking-tight text-vc-ink">
                    {task.claim_id}
                  </h2>

                  <span className="text-sm text-vc-text2">
                    {task.status === "pending" ? taskLabel(task) : "Resolved"}
                  </span>
                </div>
              </header>

              {result ? (
                <div className="space-y-10 pt-4 pb-8">
                  <p className="text-sm leading-6 text-vc-text2">{result.decision.explanation}</p>

                  {/* What needs checking */}
                  <section>
                    <ReviewEvidence result={result} />
                  </section>

                  {/* Original files */}
                  <section>
                    <h3 className="text-base font-semibold text-vc-ink">
                      Original evidence
                    </h3>

                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        className={btnSecondarySm}
                        disabled={busy}
                        onClick={() => loadSource("estimate", task)}
                      >
                        Download repair estimate
                      </button>

                      {result.photo_analysis.status !== "not_provided" && (
                        <button
                          type="button"
                          className={btnSecondarySm}
                          disabled={busy}
                          onClick={() => loadSource("photo", task)}
                        >
                          {result.photo_analysis.status === "invalid_image"
                            ? "Download damage photo"
                            : "Load damage photo"}
                        </button>
                      )}
                    </div>
                  </section>

                  {/* Photo */}
                  {result.photo_analysis.status !== "not_provided" && (
                    <section>
                      <PhotoEvidence
                        analysis={result.photo_analysis}
                        file={photo}
                      />
                    </section>
                  )}
                </div>
              ) : (
                <p className="py-8 text-sm text-vc-text2">
                  No review result is available for this claim.
                </p>
              )}

              {/* Reviewer form */}
              <section className="mt-4 border-t-2 border-vc-line pt-9">
                {task.status === "pending" ? (
                  <form
                    key={task.claim_id}
                    onSubmit={(event) => resolve(event, task)}
                    className="max-w-2xl"
                  >
                    <h2 className="text-xl font-semibold tracking-tight text-vc-ink">
                      Record reviewer outcome
                    </h2>

                    <div className="mt-7 grid gap-5 sm:grid-cols-2">
                      <label className="text-sm font-medium text-vc-ink">
                        Reviewer name
                        <input
                          name="reviewer"
                          maxLength={100}
                          required
                          className="mt-2 block h-11 w-full border border-vc-line bg-vc-white px-3 text-sm font-normal outline-none transition-colors focus:border-vc-accent"
                        />
                      </label>

                      <label className="text-sm font-medium text-vc-ink">
                        Outcome
                        <select
                          name="outcome"
                          defaultValue="request_more_evidence"
                          className="mt-2 block h-11 w-full border border-vc-line bg-vc-white px-3 text-sm font-normal outline-none transition-colors focus:border-vc-accent"
                        >
                          {Object.entries(outcomes).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="mt-5 block text-sm font-medium text-vc-ink">
                      Reason
                      <textarea
                        name="note"
                        rows={4}
                        maxLength={2000}
                        required
                        className="mt-2 block w-full resize-y border border-vc-line bg-vc-white p-3 text-sm font-normal leading-6 outline-none transition-colors focus:border-vc-accent"
                      />
                    </label>

                    <button
                      className={`${btnPrimary} mt-6`}
                      disabled={busy}
                    >
                      Save outcome
                    </button>
                  </form>
                ) : (
                  <div className="max-w-2xl">
                    <p className="text-sm text-vc-text2">
                      Reviewer outcome
                    </p>
                    <h2 className="mt-2 text-xl font-semibold text-vc-ink">
                      {task.outcome
                        ? outcomes[task.outcome]
                        : "Resolved"}
                    </h2>

                    {task.note && (
                      <p className="mt-3 text-sm leading-7 text-vc-text2">
                        {task.note}
                      </p>
                    )}

                    <p className="mt-4 text-sm text-vc-text3">
                      Recorded by {task.reviewer}
                    </p>
                  </div>
                )}
              </section>
            </article>
          )
        )}
      </main>
    </VcShell>
  );
}
