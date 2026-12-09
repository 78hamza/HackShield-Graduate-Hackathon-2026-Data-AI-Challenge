"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export type ClaimResultData = {
  policy_id: string;
  decision: {
    decision: "covered" | "not_covered" | "undetermined";
    route: "automatic" | "human_review" | "fraud_review";
    eligible_amount_eur: number | string | null;
    explanation: string;
    fraud_score: number;
    fraud_signals: string[];
    citations: string[];
  };
  evidence_store: {
    claim_id: string;
    evidences: {
      evidence_id: string;
      source_type: "form" | "pdf" | "contract";
      claim: string;
      source_ref: string;
      attributes: Record<string, string>;
    }[];
    fraud: { assessment: string };
    consistency: { issues: string[] };
  };
  policy_support: {
    status: string;
    interpretation: string | null;
    quotes: { quote: string; evidence_id: string }[];
  };
};

const verdictLabels = {
  covered: "Approved",
  not_covered: "Rejected",
  undetermined: "Needs review",
};

function firstSentence(text: string) {
  return text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;
}

function evidenceLabel(item: ClaimResultData["evidence_store"]["evidences"][number]) {
  if (item.attributes.clause_id) return `Rule ${item.attributes.clause_id}`;
  if (item.evidence_id === "ev-form-incident") return "Incident";
  if (item.evidence_id === "ev-form-amount") return "Claim amount";
  if (item.evidence_id === "ev-estimate" || item.evidence_id === "ev-estimate-status") return "Repair estimate";
  if (item.evidence_id === "ev-policy-terms") return "Coverage";
  return item.source_type === "contract" ? "Policy" : "Claim details";
}

function formatEvidenceDates(text: string) {
  return text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (value) => {
    const [year, month, day] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
      .format(new Date(Date.UTC(year, month - 1, day)));
  });
}

export function ClaimResult({ result, onNewReview }: { result: ClaimResultData; onNewReview: () => void }) {
  const [showOtherEvidence, setShowOtherEvidence] = useState(false);
  const { decision, evidence_store: store, policy_support: support } = result;
  const reason = firstSentence(decision.explanation);
  const citedIds = new Set(decision.citations);
  const usedEvidence = store.evidences.filter((item) => citedIds.has(item.evidence_id));
  const otherEvidence = store.evidences.filter((item) => !citedIds.has(item.evidence_id));
  const visibleEvidence = showOtherEvidence ? [...usedEvidence, ...otherEvidence] : usedEvidence;
  const amount = decision.eligible_amount_eur;

  function reviewEvidence() {
    document.getElementById("used-evidence")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderEvidence(item: ClaimResultData["evidence_store"]["evidences"][number]) {
    const reference = `${item.evidence_id} · ${item.source_ref}`;
    const evidenceValue = item.evidence_id === "ev-estimate-status" && item.claim === reason
      ? "Missing"
      : formatEvidenceDates(item.claim);

    return (
      <li className="evidence-row" id={item.evidence_id} key={item.evidence_id} title={reference} aria-label={reference}>
        <span className="evidence-label">{evidenceLabel(item)}</span>
        <span className="evidence-value">{evidenceValue}</span>
      </li>
    );
  }

  const fraudRisk = decision.fraud_score === 0
    ? "No fraud signals"
    : `Fraud risk ${decision.fraud_score.toFixed(2)} / 1${decision.fraud_signals.length ? ` · ${decision.fraud_signals.join(" · ")}` : ""} · Rules-based, not proof of fraud.`;

  return (
    <div className="result-page" id="result">
      <header className="result-page-header">
        <div>
          <p className="result-meta">{store.claim_id} · Policy {result.policy_id}</p>
          <h1 className={`${decision.decision}`}>
            <span className="status-dot" aria-hidden="true" />
            {verdictLabels[decision.decision]}
          </h1>
        </div>
      </header>

      <p className="decision-reason">{reason}</p>
      <div className="result-actions">
        <Button type="button" className="next-action-button" onClick={reviewEvidence}>Review evidence</Button>
        <Button type="button" variant="outline" className="new-review-button" onClick={onNewReview}>New review</Button>
      </div>
      {amount !== null && (
        <p className="eligible-amount">
          Eligible amount <strong>{new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(Number(amount))}</strong>
        </p>
      )}

      <section className="evidence-section" id="used-evidence">
        <div className="evidence-heading">
          <h2>Evidence</h2>
          <span>{usedEvidence.length} used{otherEvidence.length > 0 ? ` · ${otherEvidence.length} more` : ""}</span>
        </div>
        <ul className="evidence-list">{visibleEvidence.map(renderEvidence)}
          {otherEvidence.length > 0 && (
            <li className="evidence-toggle-row">
              <Button
                type="button"
                variant="ghost"
                className="show-evidence-button"
                aria-expanded={showOtherEvidence}
                onClick={() => setShowOtherEvidence((shown) => !shown)}
              >
                {showOtherEvidence ? "Show less" : `Show ${otherEvidence.length} more`}
                {showOtherEvidence ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
              </Button>
            </li>
          )}
        </ul>
      </section>

      <details className="technical-details">
        <summary><ChevronRight aria-hidden="true" /><span>Technical details</span></summary>
        <div className="technical-content">
          <section>
            <h2>Policy interpretation</h2>
            <p>{support.status === "generated"
              ? support.interpretation
              : "Using retrieved clauses and deterministic rules. No policy model is configured."}</p>
            {support.quotes.length > 0 && (
              <ul>{support.quotes.map((quote) => (
                <li key={quote.evidence_id}>{quote.quote} — <a href={`#${quote.evidence_id}`}>{quote.evidence_id}</a></li>
              ))}</ul>
            )}
          </section>
          <section>
            <h2>EvidenceStore JSON</h2>
            <pre>{JSON.stringify(store, null, 2)}</pre>
          </section>
        </div>
      </details>

      <p className="fraud-risk-note">{fraudRisk}</p>
    </div>
  );
}

export function ResultSkeleton() {
  return (
    <Card className="result-skeleton" aria-label="Reviewing claim" aria-busy="true">
      <div className="skeleton-heading"><Skeleton className="skeleton-kicker" /><Skeleton className="skeleton-pill" /></div>
      <Skeleton className="skeleton-title" />
      <Skeleton className="skeleton-copy" />
      <div className="skeleton-body">
        <div><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line short" /><Skeleton className="skeleton-line medium" /></div>
        <div><Skeleton className="skeleton-line" /><Skeleton className="skeleton-line medium" /><Skeleton className="skeleton-line short" /></div>
      </div>
      <span className="sr-only">Reviewing your claim. Results will appear here when complete.</span>
    </Card>
  );
}
