export type Evidence = {
  evidence_id: string;
  source_type: "form" | "pdf" | "image" | "contract";
  source_ref: string;
  claim: string;
  confidence: number;
  attributes: Record<string, unknown>;
};

export type Detection = {
  label: string;
  confidence: number;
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
    consistency: { status: string; issues: string[] };
  };
  policy_support: {
    status: string;
    interpretation: string | null;
    quotes: { quote: string; evidence_id: string }[];
  };
  photo_analysis: {
    status: "not_provided" | "disabled" | "invalid_image" | "unavailable" | "rejected" | "analyzed";
    evidence: Evidence | null;
  };
};

export type ClaimOptions = { policy_ids: string[]; demo_ids: string[] };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, init);
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`The API returned an unreadable response (${response.status}).`);
  }
  if (!response.ok) {
    const detail = (payload as { detail?: unknown }).detail;
    if (Array.isArray(detail)) {
      throw new Error(detail.map((issue: { loc?: string[]; msg?: string }) =>
        `${issue.loc?.at(-1) ?? "Input"}: ${issue.msg ?? "Invalid value"}`).join("\n"));
    }
    throw new Error(typeof detail === "string" ? detail : `Request failed (${response.status}).`);
  }
  return payload as T;
}

export const claimApi = {
  options: () => request<ClaimOptions>("options"),
  demo: (claimId: string) => request<ClaimResultData>(`demo/${encodeURIComponent(claimId)}`),
  submit: (body: FormData) => request<ClaimResultData>("claims", { method: "POST", body }),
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
