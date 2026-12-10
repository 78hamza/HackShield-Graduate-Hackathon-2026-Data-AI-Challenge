"use client";

import { useEffect, useState } from "react";
import { photoDetections, type PhotoAnalysis } from "@/lib/claim-api";

const analysisStatus: Record<PhotoAnalysis["status"], string> = {
  not_provided: "No damage photo was submitted.",
  disabled: "Photo received. The damage detector is disabled.",
  invalid_image: "The damage photo could not be read.",
  unavailable: "The damage detector is unavailable.",
  rejected: "The damage detector returned invalid results.",
  analyzed: "Photo analysis completed.",
};

const partStatus = {
  not_configured: "The vehicle part detector is not configured.",
  unavailable: "The vehicle part detector is unavailable.",
  rejected: "The vehicle part detector returned invalid results.",
  analyzed: null,
};

type PhotoEvidenceProps = {
  analysis: PhotoAnalysis;
  file: File | null;
};

export function PhotoEvidence({ analysis, file }: PhotoEvidenceProps) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (!file || analysis.status === "invalid_image") {
      setImageUrl(null);
      return;
    }

    const url = URL.createObjectURL(file);
    setImageUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [file, analysis.status]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
      if (event.key === "+" || event.key === "=") {
        setZoom((value) => Math.min(value + 0.25, 3));
      }
      if (event.key === "-") {
        setZoom((value) => Math.max(value - 0.25, 1));
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  function closeViewer() {
    setIsOpen(false);
    setZoom(1);
  }

  const detections = photoDetections(analysis.evidence);
  const localization = analysis.part_localization;
  if (analysis.status === "not_provided") return null;

  return (
    <>
      <section className="space-y-5">
        {/* Section heading */}
        <div>
          <p className="text-[11px] font-vc-mono uppercase tracking-[0.12em] text-neutral-500">
            Visual evidence
          </p>
          <h3 className="mt-1.5 text-base font-semibold tracking-tight text-neutral-950">
            Damage photo analysis
          </h3>
        </div>

        {/* Full-width photo */}
        {imageUrl ? (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label="Open damage photo"
            className="group relative block w-full cursor-zoom-in overflow-hidden border border-vc-line bg-vc-bg text-left"
          >
            <img
              src={imageUrl}
              alt="Uploaded vehicle damage"
              className="block h-[280px] w-full object-cover sm:h-[360px]"
            />

            <span className="absolute bottom-3 right-3 rounded-md bg-black/70 px-3 py-2 text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
              View full image
            </span>
          </button>
        ) : (
          <div className="flex h-56 w-full items-center justify-center border border-vc-line bg-vc-bg text-sm text-neutral-500">
            No damage photo available
          </div>
        )}

        <div className="space-y-4">
          <p className="text-sm leading-6 text-neutral-700">
            {analysis.evidence?.claim ?? analysisStatus[analysis.status]}
          </p>
          {analysis.status === "analyzed" && analysis.part_status && partStatus[analysis.part_status] && (
            <p className="text-sm text-neutral-600">{partStatus[analysis.part_status]}</p>
          )}
          {localization && localization.total_detections > 0 && (
            <p className="text-sm text-neutral-600">
              {localization.located_detections} of {localization.total_detections} damage detections linked to a vehicle part
              {localization.parts.length > 0 && ` · ${localization.parts.map((part) => part.replaceAll("_", " ")).join(", ")}`}
            </p>
          )}
          {detections.length > 0 && (
            <ol className="list-decimal divide-y divide-vc-line border-y border-vc-line pl-5 text-sm text-vc-ink">
              {detections.map((detection, index) => (
                <li key={index} className="py-2">
                  {detection.label.replaceAll("_", " ")}
                  {detection.part && ` · ${detection.part.replaceAll("_", " ")}`}
                  { ` · ${Math.round(detection.confidence * 100)}% detector confidence` }
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      {/* Full-screen image viewer */}
      {isOpen && imageUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Damage photo viewer"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeViewer();
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-neutral-950/95 p-4"
        >
          {/* Viewer controls */}
          <div className="absolute right-5 top-5 z-10 flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setZoom((value) => Math.max(value - 0.25, 1))
              }
              disabled={zoom <= 1}
              aria-label="Zoom out"
              className="flex size-9 items-center justify-center border border-white/20 text-lg text-white transition hover:bg-white/10 disabled:opacity-30"
            >
              −
            </button>

            <span className="min-w-12 text-center font-vc-mono text-xs text-white">
              {Math.round(zoom * 100)}%
            </span>

            <button
              type="button"
              onClick={() =>
                setZoom((value) => Math.min(value + 0.25, 3))
              }
              disabled={zoom >= 3}
              aria-label="Zoom in"
              className="flex size-9 items-center justify-center border border-white/20 text-lg text-white transition hover:bg-white/10 disabled:opacity-30"
            >
              +
            </button>

            <button
              type="button"
              onClick={() => setZoom(1)}
              className="ml-2 border border-white/20 px-3 py-2 font-vc-mono text-[11px] text-white transition hover:bg-white/10"
            >
              Reset
            </button>

            <button
              type="button"
              onClick={closeViewer}
              aria-label="Close viewer"
              className="ml-2 flex size-9 items-center justify-center bg-white text-xl text-neutral-950 transition hover:bg-neutral-200"
            >
              ×
            </button>
          </div>

          {/* Image */}
          <div className="flex h-full w-full items-center justify-center overflow-auto pt-12">
            <div
              className="relative max-w-full shrink-0"
              style={{ transform: `scale(${zoom})`, transition: "transform 180ms ease" }}
            >
              <img
                src={imageUrl}
                alt="Full-size vehicle damage"
                draggable={false}
                className="block h-auto max-h-[calc(100svh-7rem)] w-auto max-w-full"
              />
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {detections.map(({ box_xyxy: [left, top, right, bottom] }, index) => (
                  <span
                    key={index}
                    className="absolute border-2 border-vc-accent"
                    style={{
                      left: `${left * 100}%`, top: `${top * 100}%`,
                      width: `${(right - left) * 100}%`, height: `${(bottom - top) * 100}%`,
                    }}
                  >
                    <span className="absolute left-0 top-0 bg-vc-accent px-1 text-xs text-white">{index + 1}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
