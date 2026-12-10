"""Optional, bounded OCR for scanned PDF estimates."""

import os
import shutil
import sys
from pathlib import Path
from threading import Lock


class OCRUnavailableError(ValueError):
    pass


class OCRLowQualityError(ValueError):
    pass


_pdfium_lock = Lock()  # PDFium calls are not thread-safe.
MAX_OCR_PIXELS = 12_000_000


def _tesseract_executable() -> str:
    if configured := os.getenv("TESSERACT_CMD"):
        executable = shutil.which(str(Path(configured).expanduser().resolve()))
        if executable is None:
            raise OCRUnavailableError("TESSERACT_CMD does not point to an executable Tesseract binary.")
        return executable
    executable = shutil.which("tesseract") or shutil.which("tesseract", path=str(Path(sys.executable).parent))
    if executable is None:
        raise OCRUnavailableError("Tesseract is not installed or not on PATH. Install it or set TESSERACT_CMD.")
    return executable


def ocr_pdf_pages(content: bytes) -> list[str]:
    try:
        import pypdfium2 as pdfium
        import pytesseract
    except ImportError as error:
        raise OCRUnavailableError("Scanned PDF OCR is not installed. Install the OCR extra and Tesseract.") from error

    pages: list[str] = []
    try:
        # Lock all PDFium operations, including closing its objects. Other specialists still run.
        with _pdfium_lock:
            pytesseract.pytesseract.tesseract_cmd = _tesseract_executable()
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
                        pages.append(pytesseract.image_to_string(
                            image, lang=os.getenv("OCR_LANG") or "eng", timeout=10,
                        ))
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
