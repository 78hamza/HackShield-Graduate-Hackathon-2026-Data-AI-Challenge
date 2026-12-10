"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, FileText, Image as ImageIcon } from "lucide-react";
import type { DragEvent, FormEvent } from "react";
import { claimApi, vehicleParts, type ClaimOptions, type ClaimResultData } from "@/lib/claim-api";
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

const STEPS = ["Incident", "Documents", "Confirm", "Decision"];

const INCIDENT_TYPES: Record<string, string> = {
  collision: "Collision",
  mechanical_failure: "Mechanical failure",
};

const POLICY_DEMOS: Record<string, string> = {
  "CLM-POLICY-BEFORE": "Before deductible amendment · June 30",
  "CLM-POLICY-AFTER": "After deductible amendment · July 1",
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

/* Shared class strings */
const alertCls =
  "flex items-center gap-2.5 border border-vc-bad bg-vc-white px-3.5 py-3 text-sm leading-5 text-vc-ink before:size-[9px] before:shrink-0 before:bg-vc-bad before:content-['']";
const bracket = "pointer-events-none absolute size-3 border-[#8e8e8e]";
const monoCaption = "font-vc-mono text-[10px] leading-[14px] tracking-[0.02em] uppercase";
const summaryRow =
  "grid grid-cols-[180px_minmax(0,1fr)] gap-4 border-b border-vc-line py-3.5 max-[640px]:grid-cols-1 max-[640px]:gap-1";
const summaryTerm = "font-vc-mono text-[11px] leading-[14px] uppercase text-vc-text2";
const summaryValue = "text-sm font-medium leading-5 text-vc-ink";

const eur = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

const today = () => new Date().toLocaleDateString("en-CA");

function accepted(file: File, accept: string) {
  return accept.split(",").some((rule) => {
    const r = rule.trim().toLowerCase();
    return r.startsWith(".") ? file.name.toLowerCase().endsWith(r) : file.type === r;
  });
}

function size(file: File) {
  return file.size < 1024 * 1024
    ? `${Math.max(1, Math.round(file.size / 1024))} KB`
    : `${(file.size / 1024 / 1024).toFixed(1)} MB`;
}

type DocSlotProps = {
  id: string;
  index: string;
  label: string;
  kind: "document" | "image";
  accept: string;
  acceptHelp: string;
  prompt: string;
  formats: string[];
  hint: string;
  file: File | null;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
};

/* One upload slot. Same fixed height empty or filled, so the step never shifts. */
function DocSlot({
  id,
  index,
  label: slotLabel,
  kind,
  accept,
  acceptHelp,
  prompt,
  formats,
  hint: slotHint,
  file,
  onChange,
  onError,
}: DocSlotProps) {
  const [dragging, setDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const Icon = kind === "image" ? ImageIcon : FileText;

  useEffect(() => {
    if (!file || kind !== "image") {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, kind]);

  function take(next: File | undefined) {
    if (!next) return;
    if (!accepted(next, accept)) return onError(`${next.name}: ${acceptHelp}`);
    if (next.size === 0) return onError(`${next.name} is empty.`);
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
    <div className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-vc-mono text-[11px] leading-[14px] uppercase text-vc-ink">
          {index} {slotLabel}
        </span>
        <span className={`${monoCaption} text-vc-text3`}>Optional</span>
      </div>

      <div className="relative">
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
          className="flex h-[176px] cursor-pointer flex-col items-center justify-center gap-3 border border-dashed border-[#bdbdbd] hover:border-2 duration-200 hover:bg-neutral-200/60 hover:border-vc-accent bg-vc-field px-4 text-center transition-colors hover:border-[#a8a8a8] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-vc-ink data-[dragging=true]:border-solid data-[dragging=true]:border-vc-accent data-[dragging=true]:bg-vc-accent/[0.06] data-[filled=true]:border-solid data-[filled=true]:border-[#d0d0d0] data-[filled=true]:bg-vc-white"
        >
          {file ? (
            <>
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden border border-vc-line bg-vc-field">
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previewUrl} alt="" className="size-full object-cover" />
                ) : (
                  <Icon aria-hidden="true" className="size-5 stroke-[1.5] text-vc-ink" />
                )}
              </span>
              <span className="block min-w-0 max-w-full">
                <b className="block truncate text-sm font-medium leading-5 text-vc-ink">{file.name}</b>
                <small className={`mt-0.5 block text-vc-text2 ${monoCaption}`}>
                  {size(file)} · Click or drop to replace
                </small>
              </span>
            </>
          ) : (
            <>
              <span className="grid size-10 shrink-0 place-items-center border border-neutral-400 ">
                <Icon aria-hidden="true" className="size-4 stroke-[1.5] text-vc-ink" />
              </span>
              <span className="block">
                <b className="block text-sm font-normal leading-5 text-vc-ink">{prompt}</b>
                <small className="mt-0.5 block text-[13px] leading-5 text-vc-text2">
                  or <span className="text-vc-ink underline underline-offset-2">choose a file</span>
                </small>
              </span>
              <span className="flex flex-wrap justify-center gap-1.5">
                {formats.map((format) => (
                  <span key={format} className={`border border-vc-line px-1.5 py-px text-vc-text2 ${monoCaption}`}>
                    {format}
                  </span>
                ))}
              </span>
            </>
          )}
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
          <button type="button" className={`${btnSecondarySm} absolute right-2 top-2 bg-vc-white`} onClick={clear}>
            Remove
          </button>
        )}
      </div>

      <small className={`${hint} block`}>{slotHint}</small>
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
  const [saved, setSaved] = useState(false);

  const [policyId, setPolicyId] = useState("");
  const [incidentDate, setIncidentDate] = useState(today());
  const [incidentType, setIncidentType] = useState("collision");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [reportedPart, setReportedPart] = useState("");
  const [estimate, setEstimate] = useState<File | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);

  const [sampleOpen, setSampleOpen] = useState(false);
  const [demoId, setDemoId] = useState("");

  const panelRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    claimApi.options()
      .then((data) => {
        setOptions(data);
        setPolicyId(data.policy_ids[0] ?? "");
        setDemoId(data.demo_ids[0] ?? "");
      })
      .catch(() => setError("Could not load sample claims. The claim service is unavailable."));
  }, []);

  // Bring the panel into view when the step changes, but not on first load.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panelRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [step]);

  async function review(
    load: () => Promise<{ result: ClaimResultData; photoFile: File | null }>,
    from: number,
    persist: boolean,
  ) {
    setBusy(true);
    setError("");
    setStatus("Reviewing your claim…");
    setSampleOpen(false);
    setStep(4);
    try {
      const { result, photoFile } = await load();
      setSubmittedPhoto(photoFile);
      setSaved(persist);
      setResult(result);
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
    if (incidentType === "collision" && reportedPart) body.set("reported_part", reportedPart);
    if (estimate) body.set("estimate", estimate);
    if (photo) body.set("photo", photo);
    return body;
  }

  function handleNext(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step < 3) return setStep(step + 1);
    const body = buildBody();
    void review(async () => ({ result: await claimApi.submit(body), photoFile: photo }), 3, true);
  }

  function handleBack() {
    setError("");
    if (step === 4) setResult(null);
    setStep((current) => Math.max(1, current - 1));
  }

  function runSample(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void review(async () => ({ result: await claimApi.demo(demoId), photoFile: null }), step, false);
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
    setReportedPart("");
    setEstimate(null);
    setPhoto(null);
    setStep(1);
  }

  const copy = STEP_COPY[step];

  const summary: [string, string][] = [
    ["Policy", policyId],
    ["Incident date", incidentDate],
    ["Incident type", INCIDENT_TYPES[incidentType]],
    ["Claimed amount", amount ? eur.format(Number(amount)) : "—"],
    ...(incidentType === "collision" && reportedPart ? [["Damaged part", reportedPart.replaceAll("_", " ")] as [string, string]] : []),
    ["Description", description],
    ["Repair estimate", estimate ? estimate.name : "Not provided"],
    ["Damage photo", photo ? photo.name : "Not provided"],
  ];

  return (
    <VcShell
      actions={
        <>
          <Link href="/reviews" className={`${btnSecondarySm} mr-2 max-[520px]:hidden`}>Review queue</Link>
          <button
            type="button"
            className={btnPrimaryNav}
            disabled={busy}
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
                  ? options.demo_ids.map((id) => <option key={id} value={id}>{POLICY_DEMOS[id] ?? id}</option>)
                  : <option value="">Loading claims…</option>}
              </select>
              <button type="submit" className={`${btnPrimary} w-full`} disabled={busy || options.demo_ids.length === 0}>
                Run sample review
              </button>
              <button type="button" className={`${btnSecondary} w-full`} disabled={busy}
                onClick={() => void review(claimApi.multimodal, step, true)}>
                Run multimodal case
              </button>
              <Link className={`${btnSecondarySm} min-[521px]:hidden`} href="/reviews">Review queue</Link>
              <small className="text-vc-text2">Demo photo by <a className="underline" href="https://commons.wikimedia.org/wiki/File:Broken_car_front_bumper.jpg">Santeri Viinamäki</a>, <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, cropped.</small>
            </form>
          )}
        </>
      }
    >
      <section id="new-claim" aria-label="New claim" className="shrink-0">
        {/* Section header: sits on the page background, clear of the navbar */}
        <header className="flex flex-col items-center px-6 pb-12 pt-20 text-center max-[640px]:px-4 max-[640px]:pb-10 max-[640px]:pt-14">
          <span className="relative inline-flex h-[27px] items-center gap-2 border border-[#d9d9d9] bg-vc-field px-[11px] font-vc-mono text-xs uppercase leading-4 text-vc-ink after:absolute after:-bottom-px after:left-[30%] after:h-px after:w-8 after:bg-[linear-gradient(90deg,transparent,var(--color-vc-accent),transparent)] after:content-['']">
            <span aria-hidden="true" className="size-[9px] bg-vc-accent" />
            New claim
          </span>
          <h2 className="mt-4 text-[clamp(28px,3.4vw,40px)] uppercase font-medium leading-[1.02] tracking-[-0.04em] text-vc-ink text-balance">
            Submit a car claim
          </h2>
          <p className="mt-4 max-w-[34em] text-sm leading-[21px] tracking-[-0.005em] text-vc-text2 text-balance">
            Add the incident details and your documents. You will see the decision and the evidence behind it.
          </p>
        </header>

        {/* Form panel: fixed width, fixed body height on steps 1 to 3 */}
        <div
          ref={panelRef}
          className="relative mx-auto mb-16 w-[calc(90%-3rem)] scroll-mt-6 border border-vc-line bg-vc-white max-[640px]:mb-10 max-[640px]:w-[calc(100%-5rem)]"
        >
          <span aria-hidden="true" className={`${bracket} -left-px -top-px border-l-[1.5px] border-t-[1.5px]`} />
          <span aria-hidden="true" className={`${bracket} -right-px -top-px border-r-[1.5px] border-t-[1.5px]`} />
          <span aria-hidden="true" className={`${bracket} -bottom-px -left-px border-b-[1.5px] border-l-[1.5px]`} />
          <span aria-hidden="true" className={`${bracket} -bottom-px -right-px border-b-[1.5px] border-r-[1.5px]`} />

          <ol className="grid h-11 grid-cols-4 border-b border-vc-line" aria-label="Claim steps">
            {STEPS.map((title, index) => {
              const n = index + 1;
              const state = n < step ? "done" : n === step ? "current" : "todo";
              return (
                <li
                  key={title}
                  data-state={state}
                  aria-current={state === "current" ? "step" : undefined}
                  className="group flex h-full min-w-0 items-center gap-2 border-r border-vc-line px-4 font-vc-mono text-xs leading-4 uppercase text-vc-text3 transition-colors last:border-r-0 data-[state=current]:border-vc-accent data-[state=current]:bg-vc-accent data-[state=current]:text-white data-[state=done]:text-vc-text2 max-[640px]:px-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="size-[9px] shrink-0 border border-vc-text3 bg-transparent group-data-[state=current]:border-white group-data-[state=current]:bg-white group-data-[state=done]:bg-vc-text3"
                  />
                  <span className={`whitespace-nowrap ${state === "current" ? "max-[640px]:hidden" : ""}`}>
                    {String(n).padStart(2, "0")}
                  </span>
                  <span className={`truncate whitespace-nowrap ${state === "current" ? "" : "max-[640px]:hidden"}`}>
                    {title}
                  </span>
                </li>
              );
            })}
          </ol>

          <p className="sr-only" role="status">{status}</p>

          {step < 4 ? (
            <form onSubmit={handleNext}>
              <div className="h-[560px] overflow-y-auto px-8 py-10 max-[860px]:h-auto max-[640px]:px-4 max-[640px]:py-8">
                {error && <p className={`${alertCls} mb-6`} role="alert">{error}</p>}

                <div className="grid grid-cols-[240px_minmax(0,1fr)] max-[860px]:grid-cols-1">
                  <aside className="min-w-0 border-r border-vc-line pr-8 max-[860px]:border-b max-[860px]:border-r-0 max-[860px]:pb-6 max-[860px]:pr-0">
                    <h3 className={sectionTitle}>{copy.title}</h3>
                    <p className="mt-4 text-sm leading-[1.7] text-vc-text2">{copy.body}</p>
                  </aside>

                  <div className="min-w-0 pl-10 max-[860px]:pl-0 max-[860px]:pt-6">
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
                        {incidentType === "collision" && (
                          <div className="col-span-full min-w-0">
                            <label htmlFor="reported-part" className={label}>Damaged part (optional)</label>
                            <select id="reported-part" className={selectCls} value={reportedPart} onChange={(event) => setReportedPart(event.target.value)}>
                              <option value="">Not specified</option>
                              {vehicleParts.map((part) => <option key={part} value={part}>{part.replaceAll("_", " ")}</option>)}
                            </select>
                          </div>
                        )}
                        <div className="col-span-full min-w-0">
                          <label htmlFor="description" className={label}>What happened?</label>
                          <textarea id="description" className={textareaCls} maxLength={2000} placeholder="Briefly describe the incident." value={description} onChange={(event) => setDescription(event.target.value)} required />
                          <small className={hint}>{description.length}/2000 characters</small>
                        </div>
                      </div>
                    )}

                    {step === 2 && (
                      <div className="grid gap-6">
                        <div className="grid grid-cols-1 gap-10 max-[640px]:grid-cols-1">
                          <DocSlot
                            id="estimate"
                            index="01"
                            label="Repair estimate"
                            kind="document"
                            accept=".txt,.pdf"
                            acceptHelp="Use a PDF or TXT file."
                            prompt="Drop your estimate here"
                            formats={["PDF", "TXT", "Max 5 MB"]}
                            hint="One total in EUR and one date (YYYY-MM-DD)."
                            file={estimate}
                            onChange={setEstimate}
                            onError={setFileError}
                          />
                          <DocSlot
                            id="photo"
                            index="02"
                            label="Damage photo"
                            kind="image"
                            accept="image/jpeg,image/png"
                            acceptHelp="Use a JPEG or PNG file."
                            prompt="Drop your damage photo here"
                            formats={["JPG", "PNG", "Max 5 MB"]}
                            hint="Detected damage appears with the evidence."
                            file={photo}
                            onChange={setPhoto}
                            onError={setFileError}
                          />
                        </div>
                        {fileError && <p className={alertCls} role="alert">{fileError}</p>}
                      </div>
                    )}

                    {step === 3 && (
                      <dl className="border-t border-vc-line">
                        {summary.map(([term, value]) => (
                          <div key={term} className={summaryRow}>
                            <dt className={summaryTerm}>{term}</dt>
                            <dd className={`${summaryValue} ${term === "Description" ? "whitespace-pre-wrap" : ""}`}>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-vc-line px-8 py-5 max-[640px]:flex-col-reverse max-[640px]:items-stretch max-[640px]:px-4">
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
            <div id="result" className="px-8 py-10 max-[640px]:px-4 max-[640px]:py-8">
              {error && <p className={`${alertCls} mb-6`} role="alert">{error}</p>}
              {busy && <ResultSkeleton />}
              {!busy && result && <ClaimResult result={result} photoFile={submittedPhoto} saved={saved} onNewReview={startNewReview} />}
            </div>
          )}
        </div>
      </section>
    </VcShell>
  );
}
