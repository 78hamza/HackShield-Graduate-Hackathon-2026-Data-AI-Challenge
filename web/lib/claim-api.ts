export type Evidence = {
  evidence_id: string;
  source_type: "form" | "pdf" | "image" | "audio" | "contract";
  source_ref: string;
  claim: string;
  confidence: number;
  attributes: Record<string, unknown>;
};

export type Detection = {
  label: string;
  confidence: number;
  part?: string;
  box_xyxy: [number, number, number, number];
};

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
    evidences: Evidence[];
    fraud: { assessment: "assessed" | "not_assessed"; score: number; signals: string[] };
    consistency: { status: string; issues: string[]; findings?: { code: string; message: string; evidence_ids: string[] }[] };
  };
  workflow: Workflow;
  policy_support: {
    status: string;
    interpretation: string | null;
    quotes: { quote: string; evidence_id: string }[];
  };
  photo_analysis: PhotoAnalysis;
};

export type PhotoAnalysis = {
  status: "not_provided" | "disabled" | "invalid_image" | "unavailable" | "rejected" | "analyzed";
  evidence: Evidence | null;
  part_status?: "not_configured" | "unavailable" | "rejected" | "analyzed";
  part_localization?: {
    status: "not_assessed" | "no_detections" | "unlocated" | "partial" | "located";
    total_detections: number;
    located_detections: number;
    parts: string[];
  };
};

export type ClaimOptions = { policy_ids: string[]; demo_ids: string[] };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, init);
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Could not read the API response (${response.status}). Check that FastAPI is running and Next.js is using its URL.`);
  }
  if (!response.ok) {
    const detail = (payload as { detail?: unknown } | null)?.detail;
    if (Array.isArray(detail)) {
      throw new Error(detail.map((issue: { loc?: string[]; msg?: string }) =>
        `${issue.loc?.at(-1) ?? "Input"}: ${issue.msg ?? "Invalid value"}`).join("\n"));
    }
    if (detail && typeof detail === "object" && "run_id" in detail && typeof detail.run_id === "string") {
      throw new Error(`Claim processing failed. Run ID: ${detail.run_id}`);
    }
    throw new Error(typeof detail === "string" ? detail : `Request failed (${response.status}).`);
  }
  return payload as T;
}

export const claimApi = {
  options: () => request<ClaimOptions>("options"),
  demo: (claimId: string) => request<ClaimResultData>(`demo/${encodeURIComponent(claimId)}`),
  submit: (body: FormData) => request<ClaimResultData>("claims", { method: "POST", body }),
  multimodal: async () => {
    const [estimate, image] = await Promise.all([
      fetch("/demo/repair-estimate.pdf"), fetch("/demo/damage.jpg"),
    ]);
    if (!estimate.ok || !image.ok) throw new Error("The sample attachments could not be loaded.");
    const photoFile = new File([await image.blob()], "damage.jpg", { type: "image/jpeg" });
    const body = new FormData();
    body.set("policy_id", "POL-SYN-AUTO-001");
    body.set("incident_date", "2026-09-18");
    body.set("incident_type", "collision");
    body.set("description", "The front bumper was damaged in a low-speed collision.");
    body.set("reported_part", "front_bumper");
    body.set("estimated_amount_eur", "1850.00");
    body.set("estimate", await estimate.blob(), "repair-estimate.pdf");
    body.set("photo", photoFile);
    const result = await request<ClaimResultData>("claims", { method: "POST", body });
    return { result, photoFile };
  },
};

export function photoDetections(evidence: Evidence | null): Detection[] {
  const value = evidence?.attributes.detections;
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Detection =>
    typeof item === "object" && item !== null &&
    typeof item.label === "string" && typeof item.confidence === "number" &&
    Array.isArray(item.box_xyxy) && item.box_xyxy.length === 4 &&
    item.box_xyxy.every((coordinate: unknown) => typeof coordinate === "number"));
}

export type Workflow = {
  state: string;
  total_ms: number;
  stages: { name: string; status: string; duration_ms: number }[];
};

export type Resolution = {
  reviewer: string;
  outcome: "covered" | "not_covered" | "request_more_evidence";
  note: string;
};

export type ReviewTask = {
  claim_id: string;
  status: "pending" | "resolved";
  reviewer: string | null;
  outcome: Resolution["outcome"] | null;
  note: string | null;
  decision: ClaimResultData["decision"] | null;
};

type SavedRun = { result: ClaimResultData | null; workflow: Workflow };
type RunMetrics = {
  runs: number; pending_reviews: number; failed: number; p95_ms: number | null;
  stage_failures: Record<string, number>;
  stage_timings?: Record<string, { observations: number; p95_ms: number; statuses: Record<string, number> }>;
};

export const vehicleParts = [
  "front_bumper", "rear_bumper", "front_left_fender", "front_right_fender",
  "front_left_door", "front_right_door", "rear_left_door", "rear_right_door", "windshield",
];

export const reviewApi = {
  queue: (key: string) => request<ReviewTask[]>("reviews", { headers: { "X-Review-Key": key }, cache: "no-store" }),
  metrics: (key: string) => request<RunMetrics>("metrics", { headers: { "X-Review-Key": key }, cache: "no-store" }),
  claim: (key: string, id: string) => request<SavedRun>(`claims/${encodeURIComponent(id)}`, {
    headers: { "X-Review-Key": key }, cache: "no-store",
  }),
  resolve: (key: string, id: string, resolution: Resolution) =>
    request<ReviewTask>(`reviews/${encodeURIComponent(id)}/resolve`, {
      method: "POST", headers: { "X-Review-Key": key, "Content-Type": "application/json" },
      body: JSON.stringify(resolution),
    }),
  source: async (key: string, id: string, kind: "estimate" | "photo") => {
    const response = await fetch(`/api/claims/${encodeURIComponent(id)}/sources/${kind}`, {
      headers: { "X-Review-Key": key }, cache: "no-store",
    });
    if (response.status === 404) throw new Error("The original attachment is unavailable for this claim.");
    if (!response.ok) throw new Error(`Could not open the attachment (${response.status}).`);
    const encodedName = response.headers.get("Content-Disposition")?.split("filename*=UTF-8''")[1];
    const filename = encodedName ? decodeURIComponent(encodedName) : kind;
    return new File([await response.blob()], filename);
  },
};
