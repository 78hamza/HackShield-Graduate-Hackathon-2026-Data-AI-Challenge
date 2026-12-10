import type { ClaimResultData, Evidence, Workflow } from "@/lib/claim-api";

const sourceLabels: Record<string, string> = {
  form: "Claim form",
  pdf: "Repair estimate",
  image: "Damage photo",
  contract: "Policy",
  audio: "Audio",
};

function getEvidenceHighlight(item: Evidence, result: ClaimResultData) {
  const { reported_part, repair_parts } = item.attributes;

  const parts =
    item.evidence_id === "ev-photo-observation"
      ? result.photo_analysis.part_localization?.parts ?? []
      : item.source_type === "pdf" && Array.isArray(repair_parts)
      ? repair_parts
      : typeof reported_part === "string"
        ? [reported_part]
        : [];

  if (parts.length === 0) return item.claim;

  return parts.filter((part): part is string => typeof part === "string").map((part) => part.replaceAll("_", " ")).join(", ") || item.claim;
}

function getSourceLocation(item: Evidence) {
  const ref = item.source_ref;
  if (!ref) return "";

  const [resource, fragment = ""] = ref.split("#");
  const name = resource.split("/").pop() || resource;
  const page = fragment.match(/(?:^|&)page=(\d+)/)?.[1];

  if (page) {
    const ocrLine = fragment.match(/(?:^|&)ocr_line=(\d+)/)?.[1];
    const line = fragment.match(/(?:^|&)line=(\d+)/)?.[1];
    return [name, `Page ${page}`, ocrLine ? `OCR line ${ocrLine}` : line ? `Line ${line}` : null].filter(Boolean).join(" · ");
  }

  const section = fragment
    .split(/[/?&]/)
    .filter(Boolean)
    .join(" · ");

  return section ? `${name} · ${section}` : name;
}

export function ReviewEvidence({
  result,
}: {
  result: ClaimResultData;
}) {
  const findings = result.evidence_store.consistency.findings ?? [];

  const sources = new Map(
    result.evidence_store.evidences.map((item) => [item.evidence_id, item]),
  );

  if (!findings.length) return null;

  return (
    <section className="py-10">
      <h2 className="text-2xl font-medium text-vc-ink">
        What needs checking
      </h2>

      {findings.map((finding) => (
        <div key={finding.code} className="mt-5">
          <p className="text-sm leading-6 text-vc-ink">{finding.message}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {finding.evidence_ids.map((id) => {
              const item = sources.get(id);
              if (!item) return <p key={id} className="text-sm text-vc-text2">Evidence unavailable · {id}</p>;
              const highlight = getEvidenceHighlight(item, result);
              return (
                <article key={id} className="min-w-0 border border-vc-line p-4 transition-colors hover:border-vc-accent/50">
                  <p className="text-sm font-medium text-vc-bracket">
                    {sourceLabels[item.source_type] ?? "Evidence"}
                  </p>
                  <p className="mt-2 text-lg font-medium text-vc-ink [overflow-wrap:anywhere]">{highlight}</p>
                  {highlight !== item.claim && (
                    <p className="mt-2 text-sm text-vc-text2 [overflow-wrap:anywhere]">{item.claim}</p>
                  )}
                  <p className="mt-4 border-t border-vc-line pt-3 text-sm text-vc-text2 [overflow-wrap:anywhere]">
                    {getSourceLocation(item)}
                    <code className="mt-1 block font-vc-mono text-xs">{id}</code>
                  </p>
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

export function SpecialistTimings({
  workflow,
}: {
  workflow: Workflow;
}) {
  return (
    <details className="review-block">
      <summary>
        Processing stages · {workflow.total_ms.toFixed(1)} ms
      </summary>

      <ul className="review-timings">
        {workflow.stages.map((stage) => (
          <li key={stage.name}>
            <span>{stage.name.replaceAll("_", " ")}</span>
            <span>{stage.status.replaceAll("_", " ")}</span>
            <code>{stage.duration_ms.toFixed(1)} ms</code>
          </li>
        ))}
      </ul>
    </details>
  );
}