
"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { ClaimResultData, Evidence } from "@/lib/claim-api";
import {
  btnSecondary,
  btnSecondarySm,
  caption,
  sectionTitle,
} from "@/components/vc-ui";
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
  if (
    typeof item.attributes.clause_id === "string" &&
    item.attributes.clause_id.startsWith("A-")
  ) {
    return `Amendment ${item.attributes.clause_id}`;
  }

  if (typeof item.attributes.clause_id === "string") {
    return `Rule ${item.attributes.clause_id}`;
  }

  if (item.evidence_id === "ev-form-incident") return "Incident";
  if (item.evidence_id === "ev-form-amount") return "Claim amount";

  if (
    item.evidence_id === "ev-estimate" ||
    item.evidence_id === "ev-estimate-status"
  ) {
    return "Repair estimate";
  }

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

const statsCell = "min-w-0 py-5 pr-5";

const statsDivider =
  "min-w-0 border-l border-vc-line px-5 py-5 max-[640px]:border-l-0 max-[640px]:border-t max-[640px]:px-0";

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

  const citedIds = new Set(decision.citations);

  const usedEvidence = store.evidences.filter((item) =>
    citedIds.has(item.evidence_id)
  );

  const otherEvidence = store.evidences.filter(
    (item) => !citedIds.has(item.evidence_id)
  );

  const visibleEvidence = showOtherEvidence
    ? [...usedEvidence, ...otherEvidence]
    : usedEvidence;

  const amountEvidence = store.evidences.find(
    (item) => item.evidence_id === "ev-form-amount"
  );

  const claimAmount = amountEvidence?.claim;
  const eligibleAmount = decision.eligible_amount_eur;
  const policyTerms = store.evidences.find((item) => item.evidence_id === "ev-policy-terms")?.attributes;

  const fraudNotAssessed = store.fraud.assessment === "not_assessed";
  const fraudScore = fraudNotAssessed
    ? "—"
    : decision.fraud_score.toFixed(2);

  function renderEvidence(item: Evidence) {
    return (
      <li
        id={item.evidence_id}
        key={item.evidence_id}
        className="group grid scroll-mt-6 grid-cols-[145px_minmax(0,1fr)] items-start gap-4 border-b border-vc-line py-3 transition-colors target:bg-vc-field hover:bg-vc-field/50 max-[640px]:grid-cols-1 max-[640px]:gap-1"
      >
        <span className="font-vc-mono text-[10px] uppercase leading-5 tracking-wide text-vc-text2">
          {evidenceLabel(item)}
        </span>

        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-sm leading-5 text-vc-ink">{formatEvidenceDates(item.claim)}</p>
          <small className="font-vc-mono text-vc-text2">{item.evidence_id} · {item.source_ref}</small>
        </div>
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      {/* Decision summary */}
      <header className="relative overflow-hidden">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <span
              className="group inline-flex h-[27px] items-center gap-2 border border-vc-line bg-vc-field px-3 font-vc-mono text-[11px] uppercase leading-4 text-vc-ink"
              data-status={decision.decision}
            >
              <span
                aria-hidden="true"
                className="size-[8px] shrink-0 bg-vc-accent group-data-[status=covered]:bg-vc-ok group-data-[status=not_covered]:bg-vc-bad"
              />
              {verdictLabels[decision.decision]}
            </span>

            <h2 className="mt-4 text-3xl font-medium leading-tight tracking-[-0.04em] text-vc-ink">
              {verdictLabels[decision.decision]}
            </h2>

            <p
              className="mt-2 max-w-[58ch] text-sm leading-6 text-vc-text2"
              role="status"
            >
              {firstSentence(decision.explanation)}
            </p>
            {eligibleAmount !== null && typeof policyTerms?.deductible_eur === "number" && (
              <p className="mt-2 text-sm text-vc-text2">
                {euro.format(policyTerms.deductible_eur)} deductible
                {typeof policyTerms.amendment_clause_id === "string" && ` · Amendment ${policyTerms.amendment_clause_id}`}
              </p>
            )}
            {usedEvidence.length > 0 && (
              <nav aria-label="Decision citations" className="mt-3 flex flex-wrap gap-2">
                {usedEvidence.map((item) => (
                  <a key={item.evidence_id} href={`#${item.evidence_id}`} className="border border-vc-line px-2 py-1 text-xs text-vc-accent">
                    {evidenceLabel(item)}
                  </a>
                ))}
              </nav>
            )}
          </div>

          <div className="shrink-0 border-l-2 border-vc-accent pl-5 sm:min-w-[180px]">
            <p className={caption}>Eligible amount</p>
            <p className="mt-2 text-3xl font-medium leading-none tracking-[-0.05em] text-vc-ink">
              {eligibleAmount === null
                ? "—"
                : euro.format(Number(eligibleAmount))}
            </p>
          </div>
        </div>
      </header>

      {/* Financial summary */}
      <section aria-label="Claim summary">
        <dl className="grid grid-cols-3 border-y border-vc-line max-[640px]:grid-cols-1">
          <div className={statsCell}>
            <dt className={caption}>Claimed amount</dt>
            <dd className="mt-2 text-xl font-medium tracking-[-0.04em] text-vc-ink">
              {claimAmount
                ? formatEvidenceDates(claimAmount).replace(
                    /^Customer reports\s*/i,
                    ""
                  )
                : "—"}
            </dd>
          </div>

          <div className={statsDivider}>
            <dt className={caption}>Eligible amount</dt>
            <dd className="mt-2 text-xl font-medium tracking-[-0.04em] text-vc-ink">
              {eligibleAmount === null
                ? "—"
                : euro.format(Number(eligibleAmount))}
            </dd>
          </div>

          <div className={statsDivider}>
            <dt className={caption}>Evidence used</dt>
            <dd className="mt-2 text-xl font-medium tracking-[-0.04em] text-vc-ink">
              {usedEvidence.length}
            </dd>
          </div>
        </dl>
      </section>

      {/* Fraud assessment */}
      <section aria-labelledby="fraud-title" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 id="fraud-title" className={sectionTitle}>
              Fraud assessment
            </h3>
            <p className="mt-1 text-xs text-vc-text2">
              {fraudNotAssessed
                ? "Assessment unavailable"
                : decision.fraud_signals.length
                  ? "Potential issues identified"
                  : "No issues identified"}
            </p>
          </div>

          <div className="text-right">
            <p className={caption}>Risk score</p>
            <p className="mt-1 font-vc-mono text-3xl leading-none tracking-tight text-vc-ink">
              {fraudScore}
            </p>
          </div>
        </div>

        {fraudNotAssessed ? (
          <div className="border border-vc-line bg-vc-field px-4 py-3">
            <p className="text-sm text-vc-text2">
              Insufficient repair evidence to assess fraud risk.
            </p>
          </div>
        ) : decision.fraud_signals.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {decision.fraud_signals.map((signal) => (
              <li
                key={signal}
                className="flex items-start gap-3 border border-vc-line bg-vc-white p-4"
              >
                <span className="mt-1.5 size-2 shrink-0 bg-vc-accent" />

                <p className="text-sm font-medium leading-5 text-vc-ink">
                  {signal}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-center gap-3 border border-vc-line bg-vc-white p-4">
            <span className="size-2 shrink-0 bg-vc-ok" />
            <p className="text-sm font-medium text-vc-ink">
              No fraud signals detected
            </p>
          </div>
        )}
      </section>

      {/* Policy review */}
      <section aria-label="Policy review">
        <ReviewEvidence result={result} />
        {support.status === "generated" ? (
          <details open className="border-t border-vc-line pt-4">
            <summary className="cursor-pointer text-sm font-medium">Policy interpretation</summary>
            <p className="mt-3 text-sm text-vc-text2">{support.interpretation}</p>
            <ul className="mt-2 space-y-2">
              {support.quotes.map(({ quote, evidence_id }) => (
                <li key={`${evidence_id}:${quote}`} className="text-sm text-vc-text2">
                  {quote} · <code>{evidence_id}</code>
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <div className="border-t border-vc-line pt-4 text-sm">
            <h3 className="font-medium">Policy interpretation</h3>
            <p className="mt-2 text-vc-text2">
              {support.status === "disabled" ? "Policy model is disabled."
                : support.status === "rejected" ? "The model response failed validation."
                : "The policy model could not be reached or timed out."}
              {" "}The decision uses the cited policy rules.
            </p>
          </div>
        )}
      </section>

      {/* Evidence */}
      <section id="used-evidence" aria-labelledby="evidence-title">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className={sectionTitle} id="evidence-title">
            Evidence considered
          </h3>

          <span className={caption}>
            {usedEvidence.length} used
          </span>
        </div>

        {usedEvidence.length > 0 ? (
          <ul className="mt-3 border-t border-vc-line">
            {visibleEvidence.map(renderEvidence)}

            {otherEvidence.length > 0 && (
              <li className="py-3">
                <button
                  type="button"
                  className={btnSecondarySm}
                  aria-expanded={showOtherEvidence}
                  onClick={() => setShowOtherEvidence((shown) => !shown)}
                >
                  {showOtherEvidence
                    ? "Show less"
                    : `Show ${otherEvidence.length} more`}

                  {showOtherEvidence ? (
                    <ChevronUp aria-hidden="true" size={14} />
                  ) : (
                    <ChevronDown aria-hidden="true" size={14} />
                  )}
                </button>
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-vc-text2">
            No evidence cited.
          </p>
        )}
      </section>

      {/* Photo analysis */}
      {result.photo_analysis.status !== "not_provided" && (
        <div className="border border-vc-line bg-vc-white p-5 sm:p-6">
          <PhotoEvidence analysis={result.photo_analysis} file={photoFile} />
        </div>
      )}

      {/* Review process */}
      <section aria-label="Review process">
        <SpecialistTimings workflow={result.workflow} />
      </section>

      {/* Actions */}
      <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-vc-line pt-6">
        {saved && decision.route !== "automatic" ? (
          <Link
            className={btnSecondary}
            href={`/reviews?claim=${encodeURIComponent(store.claim_id)}`}
          >
            Open reviewer workspace
          </Link>
        ) : (
          <span />
        )}

        <button
          type="button"
          className={btnSecondary}
          onClick={onNewReview}
        >
          New review
        </button>
      </footer>
      {/* Raw JSON output */}
      <details className="border-t border-vc-line pt-5">
        <summary className="cursor-pointer text-sm font-medium text-vc-text2 transition-colors hover:text-vc-ink">
          Raw JSON response
        </summary>

        <pre className="mt-4 max-h-[520px] overflow-auto border border-vc-line bg-vc-field p-4 font-vc-mono text-xs leading-6 text-vc-text2">
          {JSON.stringify(result, null, 2)}
        </pre>
      </details>
    </div>
  );
}

export function ResultSkeleton() {
  return (
    <div
      className="grid gap-5"
      aria-label="Reviewing claim"
      aria-busy="true"
    >
      <span className="block h-[27px] w-[110px] bg-vc-line" />
      <span className="block h-[34px] w-[240px] max-w-[70%] bg-vc-line" />
      <span className="block h-4 w-[320px] max-w-[90%] bg-vc-line" />
      <span className="block h-20 w-full bg-vc-line" />
      <span className="block h-20 w-full bg-vc-line" />
      <span className="block h-20 w-full bg-vc-line" />

      <span className="sr-only">
        Reviewing your claim. Results will appear here when complete.
      </span>
    </div>
  );
}
