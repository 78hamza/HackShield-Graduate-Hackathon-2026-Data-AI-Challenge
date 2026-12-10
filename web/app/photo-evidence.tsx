"use client";

import { useEffect, useState } from "react";
import { photoDetections, type ClaimResultData } from "@/lib/claim-api";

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
  if (analysis.status === "not_provided") return null;

  return (
    <section className="photo-evidence" aria-label="Photo analysis">
      <h2>Photo analysis</h2>
      <p>{statusMessages[analysis.status]}</p>
      {url && (
        <div className="photo-preview">
          {/* The blob URL is local to the submitted file and is revoked on unmount. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Submitted vehicle damage" />
          <div className="photo-boxes" aria-hidden="true">
            {detections.map((detection, index) => {
              const [left, top, right, bottom] = detection.box_xyxy;
              return <span key={index} style={{
                left: `${left * 100}%`, top: `${top * 100}%`,
                width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%`,
              }}>{index + 1}</span>;
            })}
          </div>
        </div>
      )}
      {analysis.status === "analyzed" && (
        <>
          <p>{detections.length ? `${detections.length} detection${detections.length === 1 ? "" : "s"}` : "No damage detected. This does not prove the vehicle is undamaged."}</p>
          {detections.length > 0 && <ol className="photo-detection-list">
            {detections.map((detection, index) => <li key={index}>
              {detection.label}{detection.part ? ` · ${detection.part.replaceAll("_", " ")}` : ""} · {Math.round(detection.confidence * 100)}% model confidence
            </li>)}
          </ol>}
          {analysis.evidence && <p>Evidence ID: <code>{analysis.evidence.evidence_id}</code></p>}
        </>
      )}
    </section>
  );
}
