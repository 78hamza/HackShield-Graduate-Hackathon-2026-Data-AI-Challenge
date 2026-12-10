import type { ClaimResultData, Evidence, Workflow } from "@/lib/claim-api";

const sourceLabels = { form: "Claim form", pdf: "Repair estimate", image: "Damage photo", contract: "Policy", audio: "Audio" };

function evidenceDetails(item: Evidence) {
  const { reported_part, repair_parts, field_sources, extraction_method, detections } = item.attributes;
  const parts = Array.isArray(repair_parts) ? repair_parts : typeof reported_part === "string" ? [reported_part] : [];
  const located = Array.isArray(detections) ? detections.flatMap((detection) =>
    typeof detection?.part === "string" ? [detection.part] : []) : [];
  const labels = [...new Set([...parts, ...located].filter((part): part is string => typeof part === "string"))];
  return (
    <>
      {labels.length > 0 && <p>Vehicle parts: {labels.map((part) => part.replaceAll("_", " ")).join(", ")}</p>}
      {extraction_method === "ocr" && <p>Extracted from scan with OCR</p>}
      {field_sources && typeof field_sources === "object" && Object.entries(field_sources).map(([field, ref]) =>
        typeof ref === "string" && <small key={field}>{field.replaceAll("_", " ")} · {ref}</small>)}
    </>
  );
}

export function ReviewEvidence({ result }: { result: ClaimResultData }) {
  const store = result.evidence_store;
  const findings = store.consistency.findings ?? [];
  const sources = new Map(store.evidences.map((item) => [item.evidence_id, item]));
  return (
    <>
      {findings.length > 0 && <section className="review-block">
        <h2>What needs checking</h2>
        {findings.map((finding) => <div key={finding.code} className="review-finding">
          <p>{finding.message}</p>
          <div className="review-grid">
            {finding.evidence_ids.map((id) => {
              const item = sources.get(id);
              if (!item) return <p key={id}>Source unavailable · {id}</p>;
              return <div key={id} className="review-source">
                <h3>{sourceLabels[item.source_type]}</h3>
                <p>{item.claim}</p>
                {evidenceDetails(item)}
                <code>{id}</code>
                <small>{item.source_ref}</small>
              </div>;
            })}
          </div>
        </div>)}
      </section>}
    </>
  );
}

export function SpecialistTimings({ workflow }: { workflow: Workflow }) {
  return (
    <details className="review-block">
      <summary>Processing stages · {workflow.total_ms.toFixed(1)} ms</summary>
      <ul className="review-timings">
        {workflow.stages.map((stage) => <li key={stage.name}>
          <span>{stage.name.replaceAll("_", " ")}</span>
          <span>{stage.status.replaceAll("_", " ")}</span>
          <code>{stage.duration_ms.toFixed(1)} ms</code>
        </li>)}
      </ul>
    </details>
  );
}
