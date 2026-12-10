"use client";

import { useEffect, useState } from "react";
import type { DragEvent, FormEvent } from "react";
import {
  ArrowRight,
  FilePlus2,
  Files,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { claimApi, vehicleParts, type ClaimOptions, type ClaimResultData } from "@/lib/claim-api";
import { ClaimResult, ResultSkeleton } from "./claim-result";

export default function Home() {
  const [options, setOptions] = useState<ClaimOptions>({ policy_ids: [], demo_ids: [] });
  const [policyId, setPolicyId] = useState("");
  const [demoId, setDemoId] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<ClaimResultData | null>(null);
  const [fileName, setFileName] = useState("");
  const [photoName, setPhotoName] = useState("");
  const [submittedPhoto, setSubmittedPhoto] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    claimApi.options()
      .then((data) => {
        setOptions(data);
        setPolicyId(data.policy_ids[0] ?? "");
        setDemoId(data.demo_ids[0] ?? "");
      })
      .catch(() => setError("Could not load sample claims. The claim service is unavailable."));
  }, []);

  async function review(load: () => Promise<ClaimResultData>, photo: File | (() => File | null) | null = null) {
    setBusy(true);
    setError("");
    setStatus("Reviewing your claim…");
    setResult(null);
    try {
      const data = await load();
      setSubmittedPhoto(typeof photo === "function" ? photo() : photo);
      setResult(data);
      setStatus("Your claim review is ready.");
      window.setTimeout(() => document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (cause) {
      setStatus("");
      setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function submitClaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    if (!body.get("estimate") || (body.get("estimate") as File).size === 0) body.delete("estimate");
    const photo = body.get("photo");
    if (!(photo instanceof File) || photo.size === 0) body.delete("photo");
    void review(() => claimApi.submit(body), photo instanceof File && photo.size > 0 ? photo : null);
  }

  function submitDemo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void review(() => claimApi.demo(demoId));
  }

  function submitMultimodal() {
    let photo: File | null = null;
    void review(async () => {
      const [estimateResponse, photoResponse] = await Promise.all([
        fetch("/demo/repair-estimate.pdf"), fetch("/demo/damage.jpg"),
      ]);
      if (!estimateResponse.ok || !photoResponse.ok) throw new Error("The sample attachments could not be loaded.");
      photo = new File([await photoResponse.blob()], "damage.jpg", { type: "image/jpeg" });
      const body = new FormData();
      const fields = {
        policy_id: "POL-SYN-AUTO-001",
        incident_date: "2026-09-18",
        incident_type: "collision",
        description: "The front bumper was damaged in a low-speed collision.",
        reported_part: "front_bumper",
        estimated_amount_eur: "1850.00",
      };
      for (const [name, value] of Object.entries(fields)) body.set(name, value);
      body.set("estimate", await estimateResponse.blob(), "repair-estimate.pdf");
      body.set("photo", photo);
      return claimApi.submit(body);
    }, () => photo);
  }

  function handleEstimateDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    const input = document.getElementById("estimate") as HTMLInputElement | null;
    if (!file || !input) return;

    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    setFileName(file.name);
  }

  function startNewReview() {
    setResult(null);
    setError("");
    setStatus("");
    setFileName("");
    setPhotoName("");
    setSubmittedPhoto(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className={`app-shell ${sidebarOpen ? "sidebar-open" : "sidebar-collapsed"}`}>
      <aside className="sidebar" aria-label="Main navigation">
        <a className="brand" href="#top" aria-label="VeriClaim overview">
          <span className="brand-mark">v</span>
          <span className="brand-copy"><b>vericlaim</b><small>Claims workspace</small></span>
        </a>
        <div className="nav-caption">Workspace</div>
        <nav className="nav-list">
          <a className="nav-item active" href="#top" aria-current="page" title={sidebarOpen ? undefined : "Overview"}>
            <LayoutDashboard aria-hidden="true" /><span>Overview</span>
          </a>
          <a className="nav-item" href="#new-claim" title={sidebarOpen ? undefined : "New claim"}>
            <FilePlus2 aria-hidden="true" /><span>New claim</span>
          </a>
          <a className="nav-item" href="#sample-claims" title={sidebarOpen ? undefined : "Sample claims"}>
            <Files aria-hidden="true" /><span>Sample claims</span>
          </a>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy"><ShieldCheck aria-hidden="true" /><span>Synthetic data only</span></div>
          <div className="account"><span className="avatar">VC</span><span className="account-copy"><b>VeriClaim team</b><small>Claims operations</small></span></div>
        </div>
      </aside>

      <section className="main-area" id="top">
        <header className="topbar">
          <div className="topbar-leading">
            <Button
              variant="ghost"
              size="icon"
              className="sidebar-toggle"
              aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              {sidebarOpen ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
            </Button>
            <a href="/reviews">Review queue</a>
            <a href="/evaluation">Evaluation</a>
          </div>
        </header>

        <div className="content">
          <p className="sr-only" role="status">{status}</p>
          {error && <p className="error" role="alert">{error}</p>}
          {result ? (
            <ClaimResult result={result} photoFile={submittedPhoto} onNewReview={startNewReview} />
          ) : (
            <>
              <div className="eyebrow">Claim review</div>
              <h1>Get a clear answer<br />in seconds.</h1>
              <p className="intro">Submit a claim for a fast, evidence-backed review.</p>

              <div className="review-options">
                <Card className="demo-card" id="sample-claims">
                  <CardHeader className="demo-heading">
                    <div><CardTitle>Try a sample</CardTitle><CardDescription>Preview a complete review using synthetic claim data.</CardDescription></div>
                  </CardHeader>
                  <CardContent className="demo-content">
                    <div className="multimodal-demo">
                      <h2>Collision evidence review</h2>
                      <p>A collision form, scanned estimate, and damage photo. The claim is saved to the review queue when it needs a reviewer.</p>
                      <Button type="button" onClick={submitMultimodal} disabled={busy}>Run multimodal case</Button>
                      <small>Photo by <a href="https://commons.wikimedia.org/wiki/File:Broken_car_front_bumper.jpg">Santeri Viinamäki</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, cropped.</small>
                    </div>
                    <form className="sample-form" onSubmit={submitDemo}>
                      <div className="field">
                        <Label htmlFor="demo">Sample claim</Label>
                        <NativeSelect id="demo" className="form-select" value={demoId} onChange={(event) => setDemoId(event.target.value)} required>
                          {options.demo_ids.length
                            ? options.demo_ids.map((id) => <option key={id} value={id}>{id}</option>)
                            : <option value="">Loading claims…</option>}
                        </NativeSelect>
                      </div>
                      <Button type="submit" className="sample-button" disabled={busy || options.demo_ids.length === 0}>
                        Run sample review <ArrowRight aria-hidden="true" />
                      </Button>
                    </form>
                  </CardContent>
                </Card>

                <Card className="claim-card" id="new-claim">
                  <CardHeader className="card-heading">
                    <div><CardTitle>New claim</CardTitle><CardDescription>Enter the incident details to begin.</CardDescription></div>
                  </CardHeader>
                  <CardContent className="claim-form">
                    <form onSubmit={submitClaim}>
                      <div className="fields">
                        <div className="field">
                          <Label htmlFor="policy">Policy</Label>
                          <NativeSelect id="policy" name="policy_id" className="form-select" value={policyId} onChange={(event) => setPolicyId(event.target.value)} required>
                            <option value="" disabled>Choose a policy</option>
                            {options.policy_ids.map((id) => <option key={id} value={id}>{id}</option>)}
                          </NativeSelect>
                        </div>
                        <div className="field">
                          <Label htmlFor="date">Incident date</Label>
                          <Input id="date" name="incident_date" type="date" className="form-input" defaultValue={new Date().toLocaleDateString("en-CA")} required />
                        </div>
                        <div className="field">
                          <Label htmlFor="type">Incident type</Label>
                          <NativeSelect id="type" name="incident_type" className="form-select" defaultValue="collision">
                            <option value="collision">Collision</option>
                            <option value="mechanical_failure">Mechanical failure</option>
                          </NativeSelect>
                        </div>
                        <div className="field">
                          <Label htmlFor="amount">Claimed amount <span className="muted">(EUR)</span></Label>
                          <Input id="amount" name="estimated_amount_eur" type="number" min="0" step="0.01" className="form-input" placeholder="1,550.00" required />
                        </div>
                        <div className="field wide">
                          <Label htmlFor="reported-part">Reported damaged part <span className="muted">(optional)</span></Label>
                          <NativeSelect id="reported-part" name="reported_part" className="form-select" defaultValue="">
                            <option value="">Not specified</option>
                            {vehicleParts.map((part) => <option key={part} value={part}>{part.replaceAll("_", " ")}</option>)}
                          </NativeSelect>
                        </div>
                        <div className="field wide">
                          <Label htmlFor="description">What happened?</Label>
                          <Textarea id="description" name="description" maxLength={2000} className="form-textarea" placeholder="Briefly describe the incident." required />
                          <small className="field-hint">Up to 2,000 characters.</small>
                        </div>
                        <div className="field wide">
                          <Label htmlFor="estimate">Repair estimate <span className="muted">(optional)</span></Label>
                          <label
                            className={`file-drop${dragging ? " dragging" : ""}`}
                            htmlFor="estimate"
                            onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
                            onDragOver={(event) => event.preventDefault()}
                            onDragLeave={(event) => {
                              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
                            }}
                            onDrop={handleEstimateDrop}
                          >
                            <span className="upload-icon"><Upload aria-hidden="true" /></span>
                            <span className="upload-copy"><b>{fileName || "Drop your estimate here"}</b><small>or choose a PDF or TXT file · up to 5 MB</small></span>
                            <Input id="estimate" name="estimate" type="file" accept=".txt,.pdf" className="file-input" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} />
                          </label>
                          <small className="field-hint">Text, searchable PDF, or scanned PDF with one total in EUR and one date (YYYY-MM-DD).</small>
                        </div>
                        <div className="field wide">
                          <Label htmlFor="photo">Damage photo <span className="muted">(optional)</span></Label>
                          <Input id="photo" name="photo" type="file" accept="image/jpeg,image/png" className="form-input" onChange={(event) => setPhotoName(event.target.files?.[0]?.name ?? "")} />
                          <small className="field-hint">{photoName || "JPEG or PNG, up to 5 MB. Detections appear with the evidence."}</small>
                        </div>
                      </div>
                      <div className="form-footer">
                        <span>Synthetic demo data only</span>
                        <Button type="submit" variant="outline" size="lg" className="action-button secondary-action" disabled={busy || options.policy_ids.length === 0}>
                          Review claim <ArrowRight aria-hidden="true" />
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              </div>
              {busy && <ResultSkeleton />}
              <p className="footnote">VeriClaim is a prototype for synthetic claims.</p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
