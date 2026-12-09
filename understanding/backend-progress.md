# Backend progress and remaining work

## Added now

- **Scanned estimate path:** PDFs with almost no selectable text use optional OCR. OCR writes page/line references; unavailable, unreadable and timed-out scans become explicit extraction issues and human review. Enable with `uv sync --extra ocr` plus the Tesseract executable; set `OCR_LANG` for installed languages.
- **Review access:** saved claims, review tasks, review resolution and metrics require a `REVIEW_API_KEY` of at least 16 characters in the `X-Review-Key` header. The API returns `503` until a key is configured, and `401` for a missing or wrong key.
- **Photo part hook:** an optional `YOLO_PART_WEIGHTS` model can label car parts. The backend attaches a part to a damage box only when boxes overlap enough and both detections have adequate confidence. Without a part model, generic damage labels remain unlocated.

## Still needed before a convincing advanced demo

1. Train or obtain a **car-part detector** with the part names understood by `normalize_repair_parts()`; evaluate damage and part models on held-out annotated photos on the vision machine. Tune the overlap and confidence thresholds there. No vision tests were run here.
2. Test OCR on actual scanned repair estimates in the intended languages and layouts. The local tests cover the OCR handoff and failure states with a mocked recognizer; Tesseract is not installed on this machine.
3. For a shared deployment, replace the single review key with reviewer identities, permissions and an audit trail. The current key protects the local demo API; it is not a multi-user login system.
4. Measure decisions and latency on a separate test set. The four bundled synthetic cases are development fixtures and do not establish real-world accuracy.
5. Add policy versions, amendments and linked exceptions before using contracts beyond the single synthetic corpus. Clause retrieval currently searches that corpus only.
6. Move long OCR/vision work to a durable job worker before handling many simultaneous claims. The current coordinator runs synchronously with a bounded in-process specialist pool; a process restart can interrupt a run.
7. Ask the frontend teammate to build the reviewer and metrics screens on the existing review endpoints. Keep the review key on a trusted server, never in browser code.

## Where to extend

`claims.py` owns extraction and provenance; `ocr.py` owns scanned-PDF OCR; `vision.py` owns image findings; `audit.py` owns cross-source comparisons; `gate.py` validates decisions; `auth.py` protects review routes. Keep new specialist outputs in the EvidenceStore and keep `adjudication.py` file-blind.
