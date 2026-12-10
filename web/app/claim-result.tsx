"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import type { ClaimResultData, Evidence } from "@/lib/claim-api";
import { btnSecondary, btnSecondarySm, caption, sectionTitle } from "@/components/vc-ui";
import { ReviewEvidence, SpecialistTimings } from "./review-evidence";
import { PhotoEvidence } from "./photo-evidence";

const verdictLabels = {
  covered: "Approved",
  not_covered: "Rejected",
  undetermined: "Needs review",
} as const;

function firstSentence(text: string) {
  return text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

function evidenceLabel(item: Evidence) {
  if (typeof item.attributes.clause_id === "string" && item.attributes.clause_id.startsWith("A-")) {
    return `Amendment ${item.attributes.clause_id}`;
  }
  if (typeof item.attributes.clause_id === "string") return `Rule ${item.attributes.clause_id}`;
  if (item.evidence_id === "ev-form-incident") return "Incident";
  if (item.evidence_id === "ev-form-amount") return "Claim amount";
  if (item.evidence_id === "ev-estimate" || item.evidence_id === "ev-estimate-status") return "Repair estimate";
  if (item.evidence_id === "ev-policy-terms") return "Coverage";
  if (item.evidence_id === "ev-photo-observation") return "Damage photo";
  return item.source_type === "contract" ? "Policy" : "Claim details";
}

function formatEvidenceDates(text: string) {
  return text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (value) => {
    const [year, month, day] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(year, month - 1, day)));
  });
}

const euro = new Intl.NumberFormat("en-IE", {
  style: "currency",
  currency: "EUR",
});

const statsCell = "min-w-0 py-4 pr-4";
const statsDivider = "min-w-0 border-l border-vc-line py-4 pl-4 pr-4 max-[640px]:border-l-0 max-[640px]:border-t max-[640px]:pl-0";

export function ClaimResult({
  result,
  photoFile,
  saved,
  onNewReview,
}: {
  result: ClaimResultData;
  photoFile: File | null;
  saved: boolean;
  onNewReview: () => void;
}) {
  const [showOtherEvidence, setShowOtherEvidence] = useState(false);
  const { decision, evidence_store: store, policy_support: support } = result;
  const reason = firstSentence(decision.explanation);

  const citedIds = new Set(decision.citations);
  const usedEvidence = store.evidences.filter((item) => citedIds.has(item.evidence_id));
  const otherEvidence = store.evidences.filter((item) => !citedIds.has(item.evidence_id));
  const visibleEvidence = showOtherEvidence ? [...usedEvidence, ...otherEvidence] : usedEvidence;

  const amountEvidence = store.evidences.find((item) => item.evidence_id === "ev-form-amount");
  const terms = store.evidences.find((item) => item.evidence_id === "ev-policy-terms")?.attributes;
  const claimAmount = amountEvidence?.claim;
  const eligibleAmount = decision.eligible_amount_eur;
  const fraudNotAssessed = store.fraud.assessment === "not_assessed";
  const noFraudSignals = !fraudNotAssessed && decision.fraud_score === 0;
  const fraudScore = fraudNotAssessed ? "—" : decision.fraud_score.toFixed(2);

  const fraudDescription = fraudNotAssessed
    ? "Repair evidence is missing or unreadable."
    : noFraudSignals
      ? "No fraud signals were identified by the rules-based check."
      : decision.fraud_signals.length
        ? decision.fraud_signals.join(" · ")
        : "Rules-based assessment; this is not proof of fraud.";

  function renderEvidence(item: Evidence) {
    const reference = `${item.evidence_id} · ${item.source_ref}`;
    const evidenceValue = formatEvidenceDates(item.claim);

    return (
      <li
        className="grid scroll-mt-6 grid-cols-[150px_minmax(0,1fr)_auto] gap-4 border-b border-vc-line py-3 target:bg-vc-field max-[860px]:grid-cols-[140px_minmax(0,1fr)] max-[520px]:grid-cols-1 max-[520px]:gap-1"
        id={item.evidence_id}
        key={item.evidence_id}
        title={reference}
        aria-label={reference}
      >
        <span className="overflow-hidden text-ellipsis whitespace-nowrap font-vc-mono text-[11px] leading-5 uppercase text-vc-text2">
          {evidenceLabel(item)}
        </span>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm leading-5 text-vc-ink">{evidenceValue}</p>
          <small className="font-vc-mono text-vc-text2">{item.source_ref}</small>
        </div>
        <code className="font-vc-mono text-xs leading-5 text-vc-text3 max-[860px]:col-start-2 max-[520px]:col-start-1 [overflow-wrap:anywhere]">{item.evidence_id}</code>
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col items-start gap-3">
        <span
          className="group inline-flex h-[27px] items-center gap-2 border border-[#d9d9d9] bg-vc-field px-[11px] font-vc-mono text-xs leading-4 uppercase text-vc-ink"
          data-status={decision.decision}
        >
          <span
            aria-hidden="true"
            className="size-[9px] shrink-0 bg-vc-accent group-data-[status=covered]:bg-vc-ok group-data-[status=not_covered]:bg-vc-bad"
          />
          {verdictLabels[decision.decision]}
        </span>
        <h2 className="text-2xl font-medium leading-[30px] tracking-[-0.03em] text-vc-ink">
          {verdictLabels[decision.decision]}
        </h2>
        <p className="max-w-[62ch] text-sm leading-[21px] text-vc-text2" role="status">{reason}</p>
        {typeof terms?.deductible_eur === "number" && (
          <p className="text-sm leading-5 text-vc-text2">
            {result.policy_id} · {typeof terms.amendment_clause_id === "string" ? `Amendment ${terms.amendment_clause_id}` : "Base policy"}
            {` · ${euro.format(terms.deductible_eur)} deductible`}
          </p>
        )}
        {usedEvidence.length > 0 && (
          <nav className="flex flex-wrap gap-2" aria-label="Decision citations">
            {usedEvidence.map((item) => (
              <a key={item.evidence_id} href={`#${item.evidence_id}`} className="border border-vc-line px-2 py-1 text-xs text-vc-accent">
                {evidenceLabel(item)}
              </a>
            ))}
          </nav>
        )}
      </header>

      <dl className="grid grid-cols-3 border-y border-vc-line max-[640px]:grid-cols-1">
        <div className={statsCell}>
          <dt className={caption}>Claimed amount</dt>
          <dd className="mt-2 text-2xl font-medium leading-[30px] tracking-[-0.03em] text-vc-ink">
            {claimAmount ? formatEvidenceDates(claimAmount).replace(/^Customer reports\s*/i, "") : "Not provided"}
          </dd>
        </div>
        <div className={statsDivider}>
          <dt className={caption}>Eligible amount</dt>
          <dd className="mt-2 text-2xl font-medium leading-[30px] tracking-[-0.03em] text-vc-ink">
            {eligibleAmount === null ? "—" : euro.format(Number(eligibleAmount))}
          </dd>
        </div>
        <div className={statsDivider}>
          <dt className={caption}>Evidence used</dt>
          <dd className="mt-2 text-2xl font-medium leading-[30px] tracking-[-0.03em] text-vc-ink">
            {usedEvidence.length}
          </dd>
        </div>
      </dl>

      <section className="border-b border-vc-line pb-4 pt-2" aria-label="Fraud assessment">
        <p className={caption}>Fraud risk score</p>
        <p className="mt-2 font-vc-mono text-[40px] leading-[44px] text-vc-ink">{fraudScore}</p>
        <p className="mt-2 text-sm leading-[21px] text-vc-text2">{fraudDescription}</p>
        {!fraudNotAssessed && decision.fraud_signals.length > 0 && (
          <ul className="mt-4 border-t border-vc-line">
            {decision.fraud_signals.map((signal) => (
              <li key={signal} className="border-b border-vc-line py-3 text-sm leading-5 text-vc-ink">
                {signal}
              </li>
            ))}
          </ul>
        )}
      </section>

      <ReviewEvidence result={result} />
      {saved && decision.route !== "automatic" && (
        <Link className={`${btnSecondary} self-start`} href={`/reviews?claim=${encodeURIComponent(store.claim_id)}`}>
          Open reviewer workspace
        </Link>
      )}
      <section id="used-evidence" aria-labelledby="evidence-title">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className={sectionTitle} id="evidence-title">Evidence considered</h3>
          <span className={caption}>{usedEvidence.length} used</span>
        </div>

        {usedEvidence.length > 0 ? (
          <ul className="mt-4 border-t border-vc-line">
            {visibleEvidence.map(renderEvidence)}
            {otherEvidence.length > 0 && (
              <li className="border-b border-vc-line py-3">
                <button
                  type="button"
                  className={btnSecondarySm}
                  aria-expanded={showOtherEvidence}
                  onClick={() => setShowOtherEvidence((shown) => !shown)}
                >
                  {showOtherEvidence ? "Show less" : `Show ${otherEvidence.length} more`}
                  {showOtherEvidence ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
                </button>
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-4 text-sm leading-5 text-vc-text2">No evidence items were cited in this decision.</p>
        )}
      </section>

      <PhotoEvidence analysis={result.photo_analysis} file={photoFile} />
      <SpecialistTimings workflow={result.workflow} />

      <details className="border-t border-vc-line pt-4 [&[open]_summary_svg]:rotate-90">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-vc-mono text-xs leading-4 uppercase text-vc-text2 [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="size-4 stroke-[1.5] transition-transform" />
          <span>Technical details</span>
        </summary>
        <div className="mt-4 grid gap-6">
          <section>
            <h3 className={`${caption} mb-2`}>Policy interpretation</h3>
            <p className="text-sm leading-5 text-vc-text2">
              {support.status === "generated"
                ? support.interpretation
                : "Using retrieved clauses and deterministic rules. No policy model is configured."}
            </p>
            {support.quotes.length > 0 && (
              <ul className="mt-2 list-disc pl-5">
                {support.quotes.map((quote) => (
                  <li key={quote.evidence_id} className="text-sm leading-5 text-vc-text2">
                    {quote.quote} — <a className="underline underline-offset-[3px]" href={`#${quote.evidence_id}`}>{quote.evidence_id}</a>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className={`${caption} mb-2`}>EvidenceStore JSON</h3>
            <pre className="mt-2 max-h-[280px] max-w-full overflow-auto whitespace-pre-wrap border border-vc-line bg-vc-white p-4 font-vc-mono text-xs leading-4 text-vc-text2 [overflow-wrap:anywhere]">
              {JSON.stringify(store, null, 2)}
            </pre>
          </section>
        </div>
      </details>

      <div className="flex justify-start">
        <button type="button" className={btnSecondary} onClick={onNewReview}>
          New review
        </button>
      </div>
    </div>
  );
}

export function ResultSkeleton() {
  return (
    <div className="grid gap-4" aria-label="Reviewing claim" aria-busy="true">
      <span className="block h-[27px] w-[110px] bg-vc-line" />
      <span className="block h-[30px] w-[240px] max-w-[70%] bg-vc-line" />
      <span className="block h-3.5 w-[320px] max-w-[90%] bg-vc-line" />
      <span className="block h-11 w-full bg-vc-line" />
      <span className="block h-11 w-full bg-vc-line" />
      <span className="block h-11 w-full bg-vc-line" />
      <span className="sr-only">Reviewing your claim. Results will appear here when complete.</span>
    </div>
  );
}
