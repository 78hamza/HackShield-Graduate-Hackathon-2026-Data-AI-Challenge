"use client";

import { useEffect, useState } from "react";
import { photoDetections, type ClaimResultData } from "@/lib/claim-api";
import { sectionTitle } from "@/components/vc-ui";

const statusMessages: Record<ClaimResultData["photo_analysis"]["status"], string> = {
  not_provided: "No photo submitted.",
  disabled: "Photo received, but the detector is not configured.",
  invalid_image: "The photo could not be read. Upload a JPEG or PNG up to 5 MB.",
  unavailable: "The detector is unavailable. The photo was not assessed.",
  rejected: "The detector returned invalid results. The photo was not assessed.",
  analyzed: "Photo analysis completed.",
};

export function PhotoEvidence({ analysis, file }: {
  analysis: ClaimResultData["photo_analysis"];
  file: File | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || analysis.status === "invalid_image") return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setUrl(null);
    };
  }, [file, analysis.status]);

  const detections = photoDetections(analysis.evidence);
  const localization = analysis.part_localization;
  const partModelMessage = {
    not_configured: "Part detector is not configured.",
    unavailable: "Part detector is unavailable.",
    rejected: "Part detector returned invalid results.",
    analyzed: null,
  }[analysis.part_status ?? "not_configured"];
  if (analysis.status === "not_provided") return null;

  return (
    <section className="border-t border-vc-line pt-6" aria-label="Photo analysis">
      <h3 className={sectionTitle}>Photo analysis</h3>
      <p className="mt-2 text-sm leading-5 text-vc-text2">{statusMessages[analysis.status]}</p>
      {url && (
        <div className="relative mt-4 w-fit max-w-full border border-vc-line">
          {/* The blob URL is local to the submitted file and is revoked on unmount. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Submitted vehicle damage" className="block h-auto max-w-full" />
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {detections.map((detection, index) => {
              const [left, top, right, bottom] = detection.box_xyxy;
              return <span key={index} className="absolute flex items-start justify-start border-2 border-vc-accent font-vc-mono text-[10px] leading-[14px] text-vc-white [text-shadow:0_1px_2px_#000]" style={{
                left: `${left * 100}%`, top: `${top * 100}%`,
                width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%`,
              }}>{index + 1}</span>;
            })}
          </div>
        </div>
      )}
      {analysis.status === "analyzed" && (
        <>
          {partModelMessage && <p className="mt-2 text-vc-text2">{partModelMessage}</p>}
          {localization && localization.total_detections > 0 && (
            <p className="mt-2 text-vc-text2">
              {localization.located_detections} of {localization.total_detections} detections linked to a part
              {localization.parts.length > 0 && ` · ${localization.parts.map((part) => part.replaceAll("_", " ")).join(", ")}`}
            </p>
          )}
          <p className="mt-2 text-sm leading-5 text-vc-text2">{detections.length ? `${detections.length} detection${detections.length === 1 ? "" : "s"}` : "No damage detected. This does not prove the vehicle is undamaged."}</p>
          {detections.length > 0 && <ol className="mt-2 list-decimal pl-5 text-sm leading-5 text-vc-ink">
            {detections.map((detection, index) => <li key={index}>
              {detection.label}{detection.part ? ` · ${detection.part.replaceAll("_", " ")}` : ""} · {Math.round(detection.confidence * 100)}% model confidence
            </li>)}
          </ol>}
          {analysis.evidence && <p className="mt-2 text-sm leading-5 text-vc-text2">Evidence ID: <code className="font-vc-mono text-xs">{analysis.evidence.evidence_id}</code></p>}
        </>
      )}
    </section>
  );
}
