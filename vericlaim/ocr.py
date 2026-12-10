"""Optional, bounded OCR for scanned PDF estimates."""

import os
import shutil
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from threading import Lock


class OCRUnavailableError(ValueError):
    pass


class OCRLowQualityError(ValueError):
    pass


_pdfium_lock = Lock()  # PDFium calls are not thread-safe.
MAX_OCR_PIXELS = 12_000_000


OCR_RUNTIME_DIR = Path(__file__).resolve().parents[1] / ".ocr-runtime"


@dataclass(frozen=True)
class TesseractRuntime:
    executable: str
    tessdata: Path | None = None

    def languages(self) -> set[str]:
        env = os.environ.copy()
        if self.tessdata is not None:
            env["TESSDATA_PREFIX"] = str(self.tessdata)
        result = subprocess.run(
            [self.executable, "--list-langs"], env=env,
            capture_output=True, text=True, check=True, timeout=10,
        )
        return {line.strip() for line in result.stdout.splitlines()[1:]}

    @contextmanager
    def configure_data(self) -> Iterator[None]:
        # pytesseract inherits the process environment. Keep this scoped to the locked OCR work.
        if self.tessdata is None:
            yield
            return
        previous = os.environ.get("TESSDATA_PREFIX")
        os.environ["TESSDATA_PREFIX"] = str(self.tessdata)
        try:
            yield
        finally:
            if previous is None:
                os.environ.pop("TESSDATA_PREFIX", None)
            else:
                os.environ["TESSDATA_PREFIX"] = previous


def local_tesseract(prefix: Path) -> TesseractRuntime | None:
    binary = prefix / ("Library/bin/tesseract.exe" if os.name == "nt" else "bin/tesseract")
    executable = shutil.which(str(binary))
    if executable is None:
        return None
    data_directories = (prefix / "share/tessdata", prefix / "Library/share/tessdata")
    tessdata = next((path for path in data_directories if path.is_dir()), data_directories[0])
    return TesseractRuntime(executable, tessdata)


def find_tesseract(languages: set[str]) -> TesseractRuntime:
    candidates = []
    local = local_tesseract(OCR_RUNTIME_DIR / "tesseract")
    if configured := os.getenv("TESSERACT_CMD"):
        executable = shutil.which(str(Path(configured).expanduser().resolve()))
        if executable is None:
            raise OCRUnavailableError("TESSERACT_CMD does not point to an executable Tesseract binary.")
        candidates.append(local if local and Path(local.executable) == Path(executable) else TesseractRuntime(executable))
    else:
        if local is not None:
            candidates.append(local)
        system_paths = (
            shutil.which("tesseract"),
            shutil.which("tesseract", path=str(Path(sys.executable).parent)),
        )
        candidates.extend(TesseractRuntime(path) for path in dict.fromkeys(system_paths) if path)

    failures = []
    for runtime in candidates:
        try:
            missing = languages - runtime.languages()
        except (OSError, subprocess.SubprocessError):
            failures.append("the Tesseract executable could not list its languages")
            continue
        if not missing:
            return runtime
        failures.append(f"missing language data for {', '.join(sorted(missing))}")

    if failures:
        raise OCRUnavailableError("Tesseract unavailable: " + "; ".join(failures) + ". Run make setup to prepare OCR.")
    raise OCRUnavailableError("Tesseract executable not found. Run make setup to install OCR locally.")


def ocr_pdf_pages(content: bytes) -> list[str]:
    try:
        import pypdfium2 as pdfium
        import pytesseract
    except ImportError as error:
        raise OCRUnavailableError("Scanned PDF OCR is not installed. Install the OCR extra and Tesseract.") from error

    language = os.getenv("OCR_LANG") or "eng"
    pages: list[str] = []
    try:
        # Lock all PDFium operations, including closing its objects. Other specialists still run.
        with _pdfium_lock:
            runtime = find_tesseract(set(language.split("+")))
            pytesseract.pytesseract.tesseract_cmd = runtime.executable
            document = pdfium.PdfDocument(content)
            try:
                if len(document) > 10:
                    raise ValueError("Estimates must have at most 10 pages.")
                for index in range(len(document)):
                    page = document[index]
                    try:
                        bitmap = page.render(scale=2)
                        try:
                            image = bitmap.to_pil().copy()
                        finally:
                            bitmap.close()
                    finally:
                        page.close()
                    try:
                        if image.width * image.height > MAX_OCR_PIXELS:
                            raise OCRLowQualityError("The scanned PDF page is too large for OCR.")
                        with runtime.configure_data():
                            pages.append(pytesseract.image_to_string(image, lang=language, timeout=10))
                    finally:
                        image.close()
            finally:
                document.close()
    except pytesseract.TesseractNotFoundError as error:
        raise OCRUnavailableError("Tesseract is not installed or not on PATH.") from error
    except pytesseract.TesseractError as error:
        raise OCRUnavailableError("Tesseract could not run with the configured OCR language.") from error
    except RuntimeError as error:
        raise OCRLowQualityError("OCR timed out on the scanned PDF.") from error
    if not any(page.strip() for page in pages):
        raise OCRLowQualityError("OCR found no readable text in the scanned PDF.")
    return pages
