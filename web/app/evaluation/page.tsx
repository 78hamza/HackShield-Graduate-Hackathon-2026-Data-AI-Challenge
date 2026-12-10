import Link from "next/link";
import { VcShell } from "@/components/vc-shell";
import { btnPrimaryNavLink, btnSecondarySm } from "@/components/vc-ui";
import report from "@/data/evaluation.json";

export default function Evaluation() {
  const { metrics, cases } = report;
  return (
    <VcShell actions={<nav aria-label="Workspace" className="flex gap-2">
      <Link href="/reviews" className={btnSecondarySm}>Review queue</Link>
      <Link href="/claims/new" className={`${btnPrimaryNavLink} max-[520px]:hidden`}>New claim</Link>
    </nav>}>
      <div className="review-page">
        <h1>Evaluation scorecard</h1>
        <p>{cases.length} separate synthetic cases submitted through the multipart API. Timings include local HTTP handling and persistence.</p>
        <section className="review-block">
          <h2>Results</h2>
          <ul>
            <li>Correct decisions · {metrics.decision_correct} / {cases.length}</li>
            <li>Correct routes · {metrics.route_correct} / {cases.length}</li>
            <li>Citation IDs resolved · {metrics.valid_citations} / {metrics.citations}</li>
            <li>Citations supported by the fixture rubric · {metrics.supported_citations} / {metrics.citations}</li>
            <li>Cases with all required evidence · {metrics.support_complete} / {cases.length}</li>
            <li>Exact extracted estimate fields · {metrics.fields_correct} / {metrics.fields_total}</li>
            <li>Fraud referrals on negative cases · {metrics.fraud_false_positives} / {metrics.fraud_negatives}</li>
            <li>Missed fraud referrals · {metrics.fraud_false_negatives}</li>
            <li>End-to-end local p95 · {metrics.p95_ms} ms</li>
          </ul>
          <p>These are synthetic labels. Citation support uses an explicit case rubric. The outage cases exercise fallback behavior. OCR accuracy and YOLO part accuracy require separate measurements.</p>
        </section>
        <section className="review-block">
          <h2>Policy version and amendment checks</h2>
          <ul>
            <li>Correct versions · {metrics.policy_versions_correct} / {metrics.policy_cases}</li>
            <li>Correct payouts · {metrics.policy_payouts_correct} / {metrics.policy_cases}</li>
            <li>Required clauses retrieved · {metrics.policy_required_found} / {metrics.policy_required_total}</li>
            <li>Cases with the right clause citations · {metrics.policy_citations_correct} / {metrics.policy_cases}</li>
            <li>Out-of-scope amendments retrieved · {metrics.policy_out_of_scope}</li>
          </ul>
        </section>
        <section className="review-block">
          <h2>Case results</h2>
          <div className="evaluation-table"><table>
            <thead><tr><th scope="col">Case</th><th scope="col">Scenario</th><th scope="col">Decision</th><th scope="col">Route</th><th scope="col">Latency</th></tr></thead>
            <tbody>{cases.map((row) => <tr key={row.id}>
              <th scope="row">{row.id}</th>
              <td>{row.scenario}{row.degraded && !row.expected_stages_observed && <p>Expected fallback state missing</p>}</td>
              <td>{row.decision.replaceAll("_", " ")}{!row.decision_correct && " (incorrect)"}</td>
              <td>{row.route.replaceAll("_", " ")}{!row.route_correct && ` · expected ${row.expected_route.replaceAll("_", " ")}`}</td>
              <td>{row.latency_ms} ms</td>
            </tr>)}</tbody>
          </table></div>
        </section>
        <section className="review-block">
          <h2>Stage p95</h2>
          <p>Includes completed, skipped, and degraded observations.</p>
          <ul className="review-timings">{Object.entries(metrics.stage_p95_ms).map(([stage, milliseconds]) => <li key={stage}><span>{stage.replaceAll("_", " ")}</span><code>{milliseconds} ms</code></li>)}</ul>
        </section>
      </div>
    </VcShell>
  );
}
