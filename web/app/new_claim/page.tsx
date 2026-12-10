"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Upload } from "lucide-react";
import type { DragEvent, FormEvent } from "react";
import { claimApi, type ClaimOptions, type ClaimResultData } from "@/lib/claim-api";
import { ClaimResult, ResultSkeleton } from "@/app/claim-result";
import { VcShell } from "@/components/vc-shell";
import {
  btnPrimary,
  btnPrimaryLg,
  btnPrimaryNav,
  btnSecondary,
  btnSecondarySm,
  hint,
  label,
  sectionTitle,
  select as selectCls,
  textInput,
  textarea as textareaCls,
} from "@/components/vc-ui";

const MAX_BYTES = 5 * 1024 * 1024;

const STEPS = [
  { label: "01 Incident", title: "Incident", hint: "Provide the incident details" },
  { label: "02 Documents", title: "Documents", hint: "Add an estimate or a photo" },
  { label: "03 Confirm", title: "Confirm", hint: "Check the details and submit" },
  { label: "04 Decision", title: "Decision", hint: "Read the review" },
];

const INCIDENT_TYPES: Record<string, string> = {
  collision: "Collision",
  mechanical_failure: "Mechanical failure",
};

const STEP_COPY: Record<number, { title: string; body: string }> = {
  1: {
    title: "Incident details",
    body: "The policy and incident date decide which contract clauses apply. Claims with missing or conflicting details go to a human reviewer.",
  },
  2: {
    title: "Supporting documents",
    body: "Both files are optional. An estimate and a photo let us check the amount and the damage against your description. Without them, the claim may go to a human reviewer.",
  },
  3: {
    title: "Check your claim",
    body: "Go back to change anything. Once you submit, the review runs right away.",
  },
};

const eur = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

const today = () => new Date().toLocaleDateString("en-CA");

function accepted(file: File, accept: string) {
  return accept.split(",").some((rule) => {
    const r = rule.trim().toLowerCase();
    return r.startsWith(".") ? file.name.toLowerCase().endsWith(r) : file.type === r;
  });
}

function size(file: File) {
  return file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`;
}

type FileFieldProps = {
  id: string;
  label: string;
  accept: string;
  acceptHelp: string;
  prompt: string;
  detail: string;
  hint: string;
  file: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
};

function FileField({
  id,
  label: fieldLabel,
  accept,
  acceptHelp,
  prompt,
  detail,
  hint: fieldHint,
  file,
  onChange,
  onError,
}: FileFieldProps) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function take(next: File | undefined) {
    if (!next) return;
    if (!accepted(next, accept)) return onError(`${next.name}: ${acceptHelp}`);
    if (next.size > MAX_BYTES) return onError(`${next.name} is larger than 5 MB.`);
    onError("");
    onChange(next);
  }

  function drop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    take(event.dataTransfer.files[0]);
  }

  function clear() {
    if (inputRef.current) inputRef.current.value = "";
    onError("");
    onChange(null);
  }

  return (
    <div className="col-span-full min-w-0">
      <span className={label}>
        {fieldLabel} <span className="text-vc-text3">(optional)</span>
      </span>
      <div className="flex gap-2">
        <label
          htmlFor={id}
          data-dragging={dragging}
          data-filled={Boolean(file)}
          onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={drop}
          className="relative flex min-w-0 flex-1 cursor-pointer items-center gap-3 border border-dashed border-[#bdbdbd] bg-vc-field p-3.5 transition-colors hover:border-[#a8a8a8] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vc-ink data-[dragging=true]:border-solid data-[dragging=true]:border-vc-accent data-[dragging=true]:bg-vc-accent/[0.06]"
        >
          <span className="inline-flex shrink-0 text-vc-ink">
            <Upload aria-hidden="true" className="size-4 stroke-[1.5]" />
          </span>
          <span className="min-w-0">
            <b className="block truncate text-sm font-normal leading-5 text-vc-ink">
              {file ? file.name : prompt}
            </b>
            <small className="mt-0.5 block truncate font-vc-mono text-[10px] leading-[14px] tracking-[0.02em] uppercase text-vc-text2">
              {file ? size(file) : detail}
            </small>
          </span>
          <input
            ref={inputRef}
            id={id}
            type="file"
            accept={accept}
            className="sr-only"
            onChange={(event) => take(event.target.files?.[0])}
          />
        </label>
        {file && (
          <button type="button" className={`${btnSecondarySm} self-center`} onClick={clear}>
            Remove
          </button>
        )}
      </div>
      <small className={hint}>{fieldHint}</small>
    </div>
  );
}

export default function NewClaimPage() {
  const [options, setOptions] = useState<ClaimOptions>({ policy_ids: [], demo_ids: [] });
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [fileError, setFileError] = useState("");
  const [result, setResult] = useState<ClaimResultData | null>(null);
  const [submittedPhoto, setSubmittedPhoto] = useState<File | null>(null);

  const [policyId, setPolicyId] = useState("");
  const [incidentDate, setIncidentDate] = useState(today());
  const [incidentType, setIncidentType] = useState("collision");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [estimate, setEstimate] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);

  const [sampleOpen, setSampleOpen] = useState(false);
  const [demoId, setDemoId] = useState("");

  useEffect(() => {
    claimApi.options()
      .then((data) => {
        setOptions(data);
        setPolicyId(data.policy_ids[0] ?? "");
        setDemoId(data.demo_ids[0] ?? "");
      })
      .catch(() => setError("Could not load sample claims. The claim service is unavailable."));
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  async function review(load: () => Promise<ClaimResultData>, photoFile: File | null, from: number) {
    setBusy(true);
    setError("");
    setStatus("Reviewing your claim…");
    setResult(null);
    setStep(4);
    try {
      const data = await load();
      setSubmittedPhoto(photoFile);
      setResult(data);
      setStatus("Your claim review is ready.");
    } catch (cause) {
      setStatus("");
      setStep(from);
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function buildBody() {
    const body = new FormData();
    body.set("policy_id", policyId);
    body.set("incident_date", incidentDate);
    body.set("incident_type", incidentType);
    body.set("estimated_amount_eur", amount);
    body.set("description", description);
    if (estimate) body.set("estimate", estimate);
    if (photo) body.set("photo", photo);
    return body;
  }

  function handleNext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step < 3) return setStep(step + 1);
    void review(() => claimApi.submit(buildBody()), photo, 3);
  }

  function handleBack() {
    setError("");
    if (step === 4) setResult(null);
    setStep((current) => Math.max(1, current - 1));
  }

  function runSample(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void review(() => claimApi.demo(demoId), null, step);
  }

  function startNewReview() {
    setResult(null);
    setError("");
    setStatus("");
    setFileError("");
    setSubmittedPhoto(null);
    setIncidentDate(today());
    setIncidentType("collision");
    setAmount("");
    setDescription("");
    setEstimate(null);
    setPhoto(null);
    setStep(1);
  }

  const copy = STEP_COPY[step];

  return (
    <VcShell
      actions={
        <>
          <button
            type="button"
            className={btnPrimaryNav}
            aria-expanded={sampleOpen}
            aria-controls="sample-panel"
            onClick={() => setSampleOpen((open) => !open)}
          >
            Run a sample
          </button>

          {sampleOpen && (
            <form
              id="sample-panel"
              onSubmit={runSample}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSampleOpen(false);
              }}
              className="absolute right-0 top-[calc(100%+8px)] z-30 grid w-80 gap-3 border border-vc-line bg-vc-white p-4 max-[640px]:w-[min(320px,calc(100vw-32px))]"
            >
              <span className={label}>Sample claim</span>
              <select
                id="sample-demo"
                className={selectCls}
                aria-label="Sample claim"
                value={demoId}
                onChange={(event) => setDemoId(event.target.value)}
              >
                {options.demo_ids.length
                  ? options.demo_ids.map((id) => <option key={id} value={id}>{id}</option>)
                  : <option value="">Loading claims…</option>}
              </select>
              <button type="submit" className={`${btnPrimary} w-full`} disabled={busy || options.demo_ids.length === 0}>
                Run sample review
              </button>
            </form>
          )}
        </>
      }
    >
      <section
        className="shrink-0 border-t border-vc-line"
        id="new-claim"
        aria-label="New claim"
      >
        <ol className="grid h-11 grid-cols-4 border-b border-vc-line" aria-label="Claim steps">
          {STEPS.map((item, index) => {
            const n = index + 1;
            const state = n < step ? "done" : n === step ? "current" : "todo";
            return (
              <li
                key={item.title}
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                className="group flex h-full min-w-0 items-center gap-2 border-r border-vc-line px-3.5 font-vc-mono text-xs leading-4 uppercase text-vc-text3 last:border-r-0 data-[state=current]:text-vc-ink data-[state=done]:text-vc-ink max-[640px]:px-2.5"
              >
                <span
                  aria-hidden="true"
                  className="size-[9px] shrink-0 border border-vc-text3 bg-transparent group-data-[state=current]:border-vc-accent group-data-[state=current]:bg-vc-accent group-data-[state=done]:border-vc-ink group-data-[state=done]:bg-vc-ink"
                />
                <span className={`whitespace-nowrap ${state === "current" ? "max-[640px]:hidden" : ""}`}>{String(n).padStart(2, "0")}</span>
                <span className={`truncate whitespace-nowrap ${state === "current" ? "" : "max-[640px]:hidden"}`}>
                  {item.title}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="min-h-[calc(100svh-141px)] px-6 pb-12 pt-10 max-[640px]:px-4 max-[640px]:pb-10 max-[640px]:pt-8">
          <p className="sr-only" role="status">{status}</p>

          {error && (
            <p
              className="mb-6 flex items-center gap-2.5 border border-vc-bad bg-vc-white px-3.5 py-3 text-sm leading-5 text-vc-ink before:size-[9px] before:shrink-0 before:bg-vc-bad before:content-['']"
              role="alert"
            >
              {error}
            </p>
          )}

          {step < 4 ? (
            <form onSubmit={handleNext}>
              <div className="grid grid-cols-[264px_minmax(0,1fr)] items-start gap-12 max-[860px]:grid-cols-1 max-[860px]:gap-6">
                <aside className="min-w-0">
                  <h2 className={sectionTitle}>{copy.title}</h2>
                  <p className="mt-4 text-sm leading-[1.7] text-vc-text2">{copy.body}</p>
                </aside>

                <div className="min-w-0">
                  {step === 1 && (
                    <div className="grid grid-cols-2 gap-6 max-[640px]:grid-cols-1">
                      <div className="min-w-0">
                        <label htmlFor="policy" className={label}>Policy</label>
                        <select id="policy" className={selectCls} value={policyId} onChange={(event) => setPolicyId(event.target.value)} required>
                          <option value="" disabled>{options.policy_ids.length ? "Choose a policy" : "Loading policies…"}</option>
                          {options.policy_ids.map((id) => <option key={id} value={id}>{id}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label htmlFor="date" className={label}>Incident date</label>
                        <input id="date" type="date" className={textInput} value={incidentDate} onChange={(event) => setIncidentDate(event.target.value)} required />
                      </div>
                      <hr className="col-span-full h-0 border-0 border-t border-vc-line" />
                      <div className="min-w-0">
                        <label htmlFor="type" className={label}>Incident type</label>
                        <select id="type" className={selectCls} value={incidentType} onChange={(event) => setIncidentType(event.target.value)}>
                          {Object.entries(INCIDENT_TYPES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                        </select>
                      </div>
                      <div className="min-w-0">
                        <label htmlFor="amount" className={label}>
                          Claimed amount <span className="text-vc-text3">(EUR)</span>
                        </label>
                        <input id="amount" type="number" min="0" step="0.01" className={textInput} placeholder="1550.00" value={amount} onChange={(event) => setAmount(event.target.value)} required />
                      </div>
                      <div className="col-span-full min-w-0">
                        <label htmlFor="description" className={label}>What happened?</label>
                        <textarea id="description" className={textareaCls} maxLength={2000} placeholder="Briefly describe the incident." value={description} onChange={(event) => setDescription(event.target.value)} required />
                        <small className={hint}>{description.length}/2000 characters</small>
                      </div>
                    </div>
                  )}

                  {step === 2 && (
                    <div className="grid grid-cols-1 gap-6">
                      <FileField
                        id="estimate"
                        label="Repair estimate"
                        accept=".txt,.pdf"
                        acceptHelp="Use a PDF or TXT file."
                        prompt="Drop your estimate here"
                        detail="or choose a PDF or TXT file, up to 5 MB"
                        hint="Text or searchable PDF with one total in EUR and one date (YYYY-MM-DD)."
                        file={estimate}
                        onChange={setEstimate}
                        onError={setFileError}
                      />
                      <FileField
                        id="photo"
                        label="Damage photo"
                        accept="image/jpeg,image/png"
                        acceptHelp="Use a JPEG or PNG file."
                        prompt="Drop your damage photo here"
                        detail="or choose a JPEG or PNG file, up to 5 MB"
                        hint="Detected damage appears with the evidence."
                        file={photo}
                        onChange={setPhoto}
                        onError={setFileError}
                      />
                      {fileError && (
                        <p className="col-span-full flex items-center gap-2.5 border border-vc-bad bg-vc-white px-3.5 py-3 text-sm leading-5 text-vc-ink before:size-[9px] before:shrink-0 before:bg-vc-bad before:content-['']" role="alert">
                          {fileError}
                        </p>
                      )}
                    </div>
                  )}

                  {step === 3 && (
                    <dl className="border-t border-vc-line">
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Policy</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{policyId}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Incident date</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{incidentDate}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Incident type</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{INCIDENT_TYPES[incidentType]}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Claimed amount</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{amount ? eur.format(Number(amount)) : "—"}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Description</dt>
                        <dd className="whitespace-pre-wrap text-sm font-medium leading-5 text-vc-ink">{description}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Repair estimate</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{estimate ? estimate.name : "Not provided"}</dd>
                      </div>
                      <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1">
                        <dt className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2">Damage photo</dt>
                        <dd className="text-sm font-medium leading-5 text-vc-ink">{photo ? photo.name : "Not provided"}</dd>
                      </div>
                    </dl>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 pt-10 max-[640px]:flex-col max-[640px]:items-stretch">
                <button
                  type="button"
                  className={`${btnSecondary} max-[640px]:w-full`}
                  onClick={handleBack}
                  disabled={step === 1 || busy}
                >
                  <ArrowLeft aria-hidden="true" />
                  Back
                </button>
                <button
                  type="submit"
                  className={`${btnPrimaryLg} max-[640px]:w-full`}
                  disabled={busy || options.policy_ids.length === 0}
                >
                  {step === 3 ? "Submit claim" : "Next"}
                </button>
              </div>
            </form>
          ) : (
            <div id="result">
              {busy && <ResultSkeleton />}
              {!busy && result && <ClaimResult result={result} photoFile={submittedPhoto} onNewReview={startNewReview} />}
            </div>
          )}
        </div>
      </section>
    </VcShell>
  );
}
