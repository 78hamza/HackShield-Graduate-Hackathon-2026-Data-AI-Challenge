import type { ClaimResultData, Evidence, Workflow } from "@/lib/claim-api";

const sourceLabels: Record<string, string> = {
  form: "Claim form",
  pdf: "Repair estimate",
  image: "Damage photo",
  contract: "Policy",
  audio: "Audio",
};

function getEvidenceHighlight(item: Evidence) {
  const { reported_part, repair_parts } = item.attributes;

  const parts =
    item.source_type === "pdf" && Array.isArray(repair_parts)
      ? repair_parts
      : typeof reported_part === "string"
        ? [reported_part]
        : [];

  if (parts.length === 0) return item.claim;

  return parts
    .map((part) => part.replaceAll("_", " "))
    .join(", ");
}

function getSourceLocation(item: Evidence) {
  const ref = item.source_ref;
  if (!ref) return "";

  const [resource, fragment = ""] = ref.split("#");
  const name = resource.split("/").pop() || resource;
  const page = fragment.match(/(?:^|&)page=(\d+)/)?.[1];

  if (page) return `${name} · Page ${page}`;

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

  const evidenceIds = [
    ...new Set(findings.flatMap((finding) => finding.evidence_ids)),
  ].slice(0, 4);

  return (
    <section className="py-10">
      <h2 className="text-2xl font-medium text-vc-ink">
        What needs checking
      </h2>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {evidenceIds.map((id) => {
          const item = sources.get(id);
          if (!item) return null;

          return (
            <article
              key={id}
              className="min-w-0 border border-vc-line p-4 transition-colors hover:border-vc-accent/50"
            >
              <p className="text-sm font-medium text-vc-bracket">
                {sourceLabels[item.source_type] ?? "Evidence"}
              </p>

              <p className="mt-2 text-lg font-medium capitalize text-vc-ink">
                {getEvidenceHighlight(item)}
              </p>

              <p className="mt-4 border-t border-vc-line pt-3 text-sm text-vc-text2">
                {getSourceLocation(item)}
              </p>
            </article>
          );
        })}
      </div>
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